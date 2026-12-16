import type { Express } from "express";
import type {
  AuthenticatedRequest,
  InstitutionalSettingsServer,
  ServerRouteDeps,
} from "../types.ts";
import { getDbClientForRequest, UUID_REGEX } from "../types.ts";
import { recordSensitiveAuditEvent } from "../services/auditLogService.ts";

export function registerGeneralAdminRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    requireAdmin,
    requireGeneralAdmin,
    getSupabaseUrl,
    hasSupabaseAdminConfig,
    getSupabaseAdmin,
    getSupabaseAnonServerClient,
    extractMissingColumnName,
    isEnvGeneralAdminEmail,
    mutateProfileWithFallback,
    defaultInstitutionalSettings,
    loadInstitutionalSettingsFromDb,
    setMaintenanceOverride,
    setInstitutionalSettingsCache,
    getMemoryFallbackLabels,
  } = deps;

  async function findAllGeneralAdminIds(): Promise<string[]> {
    const ids = new Set<string>();
    if (!getSupabaseUrl()) return [];
    const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAnonServerClient();

    try {
      let profileAdminsRes = await client
        .from("profiles")
        .select("id, role, is_general_admin, email")
        .ilike("role", "admin");

      if (profileAdminsRes.error && extractMissingColumnName(profileAdminsRes.error)) {
        profileAdminsRes = (await client
          .from("profiles")
          .select("id, role, is_general_admin")
          .ilike("role", "admin")) as any;
      }

      if (!profileAdminsRes.error && Array.isArray(profileAdminsRes.data)) {
        for (const row of profileAdminsRes.data as any[]) {
          if (Boolean(row.is_general_admin) || isEnvGeneralAdminEmail(row.email)) {
            ids.add(row.id);
          }
        }
      }
    } catch {
      // Ignorar si falta la columna is_general_admin aún
    }

    if (hasSupabaseAdminConfig()) {
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 500 });
        for (const u of listData?.users || []) {
          if (u.app_metadata?.is_general_admin === true || isEnvGeneralAdminEmail(u.email)) {
            ids.add(u.id);
          }
        }
      } catch {
        // Ignorar fallo transitorio de listado auth
      }
    }

    return Array.from(ids);
  }

  app.get("/api/admin/general-admin-ids", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const ids = await findAllGeneralAdminIds();
      return res.json({
        ids,
        hasAnyGeneralAdmin: ids.length > 0,
        viewerRole: req.authUser?.role || null,
        viewerIsGeneralAdmin: Boolean(req.authUser?.is_general_admin),
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || "No se pudo consultar el listado." });
    }
  });

  // Activación única de primer Administrador General si aún no existe ninguno en el sistema
  app.post("/api/general-admin/claim", strictAdminLimiter, requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY para activar el Administrador General.",
        });
      }

      const existingIds = await findAllGeneralAdminIds();
      if (existingIds.length > 0 && !existingIds.includes(req.authUser!.id)) {
        return res.status(403).json({
          error: "Ya existe un Administrador General configurado. Solicítale que te asigne permisos desde Administración.",
        });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { data: authLookup } = await supabaseAdmin.auth.admin.getUserById(req.authUser!.id);
      if (authLookup?.user) {
        await supabaseAdmin.auth.admin.updateUserById(req.authUser!.id, {
          app_metadata: {
            ...(authLookup.user.app_metadata || {}),
            is_general_admin: true,
          },
        });
      }

      await mutateProfileWithFallback(
        supabaseAdmin,
        "update",
        { is_general_admin: true, updated_at: new Date().toISOString() },
        req.authUser!.id
      );

      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "general_admin_claimed",
        entity_type: "profile",
        entity_id: req.authUser!.id,
        target_user_id: req.authUser!.id,
        target_label: req.authUser!.full_name || req.authUser!.email,
        summary: `Perfil Administrador General activado por ${req.authUser!.full_name || req.authUser!.email}.`,
      });

      return res.json({ success: true });
    } catch (error: any) {
      console.error("Error reclamando Administrador General:", error);
      return res.status(500).json({ error: error?.message || "No se pudo activar el perfil de Administrador General." });
    }
  });

  // Opción 1 exclusiva del Administrador General: Eliminar a un alumno permanentemente
  app.delete("/api/general-admin/students/:userId", strictAdminLimiter, requireAuth, requireGeneralAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const targetUserId = String(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId || "");
      if (!UUID_REGEX.test(targetUserId)) {
        return res.status(400).json({ error: "Identificador de alumno inválido." });
      }
      if (targetUserId === req.authUser!.id) {
        return res.status(400).json({ error: "No puedes eliminar tu propia cuenta." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets para eliminar estudiantes.",
        });
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { data: targetProfile, error: targetErr } = await supabaseAdmin
        .from("profiles")
        .select("id, role, full_name, email")
        .eq("id", targetUserId)
        .maybeSingle();

      if (targetErr) throw targetErr;
      if (!targetProfile) {
        return res.status(404).json({ error: "Alumno no encontrado." });
      }
      if (String(targetProfile.role || "").toLowerCase() !== "student") {
        return res.status(403).json({
          error: "Por seguridad, esta herramienta solo permite eliminar cuentas con rol Estudiante.",
        });
      }

      const userTables: Array<{ table: string; col: string }> = [
        { table: "attendance", col: "user_id" },
        { table: "grades", col: "user_id" },
        { table: "payments", col: "user_id" },
        { table: "user_progress", col: "user_id" },
        { table: "student_module_progress", col: "user_id" },
        { table: "student_requests", col: "user_id" },
        { table: "community_comments", col: "author_id" },
        { table: "community_posts", col: "author_id" },
        { table: "activity_logs", col: "user_id" },
        { table: "verifiable_certificates", col: "student_id" },
      ];

      for (const spec of userTables) {
        try {
          await supabaseAdmin.from(spec.table).delete().eq(spec.col, targetUserId);
        } catch {
          // Ignorar tablas no existentes o columnas distintas
        }
      }

      const { error: profDelErr } = await supabaseAdmin
        .from("profiles")
        .delete()
        .eq("id", targetUserId);

      if (profDelErr) throw profDelErr;

      const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
      if (authDelErr && !String(authDelErr.message || "").toLowerCase().includes("not found")) {
        console.warn("[GeneralAdmin Delete] Perfil eliminado pero Auth devolvió:", authDelErr.message);
      }

      const deletedName = targetProfile.full_name || targetProfile.email || "Estudiante";
      await recordSensitiveAuditEvent(deps, req, {
        category: "users",
        action: "student_deleted_permanently",
        entity_type: "profile",
        entity_id: targetUserId,
        target_label: deletedName,
        summary: `Alumno "${deletedName}" (${targetProfile.email || targetUserId}) eliminado permanentemente junto con su historial.`,
        details: {
          deleted_user_id: targetUserId,
          deleted_email: targetProfile.email || null,
          deleted_name: targetProfile.full_name || null,
        },
      });

      return res.json({
        success: true,
        deletedStudentName: deletedName,
      });
    } catch (error: any) {
      console.error("Error eliminando estudiante:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar al estudiante." });
    }
  });

  // Opción 2 exclusiva del Administrador General: Restringir toda la web en modo mantención
  app.put("/api/general-admin/maintenance", strictAdminLimiter, requireAuth, requireGeneralAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const maintenanceMode = Boolean(body.maintenance_mode);
      const rawMessage = typeof body.maintenance_message === "string" ? body.maintenance_message.trim().slice(0, 500) : "";
      const rawVerse = typeof body.maintenance_verse === "string" ? body.maintenance_verse.trim().slice(0, 300) : "";

      const maintenanceMessage = rawMessage || defaultInstitutionalSettings.maintenance_message;
      const maintenanceVerse = rawVerse || defaultInstitutionalSettings.maintenance_verse;

      const currentLoaded = await loadInstitutionalSettingsFromDb(true);
      const nextSettings: InstitutionalSettingsServer = {
        ...currentLoaded.settings,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        maintenance_verse: maintenanceVerse,
        updated_at: new Date().toISOString(),
      };

      setMaintenanceOverride({
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        maintenance_verse: maintenanceVerse,
      });

      const dbClient = getDbClientForRequest(req, deps);
      let persistedInDb = false;

      try {
        const { error } = await dbClient
          .from("institutional_settings")
          .upsert(
            {
              id: "default",
              maintenance_mode: maintenanceMode,
              maintenance_message: maintenanceMessage,
              maintenance_verse: maintenanceVerse,
              updated_by: req.authUser!.id,
              updated_at: nextSettings.updated_at,
            },
            { onConflict: "id" }
          );
        if (!error) {
          persistedInDb = true;
        } else if (!extractMissingColumnName(error)) {
          throw error;
        }
      } catch (dbErr: any) {
        const code = String((dbErr as any)?.code || "");
        const msg = String(dbErr?.message || "").toLowerCase();
        if (code !== "42P01" && code !== "PGRST204" && code !== "42703" && !msg.includes("column")) {
          throw dbErr;
        }
      }

      setInstitutionalSettingsCache({
        settings: nextSettings,
        migrationPending: !persistedInDb,
        expiresAt: Date.now() + 60 * 1000,
      });

      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "maintenance_mode_updated",
        entity_type: "institutional_settings",
        entity_id: "default",
        target_label: maintenanceMode ? "Mantención Activada" : "Web Pública",
        summary: `Modo mantención ${maintenanceMode ? "ACTIVADO (web restringida)" : "DESACTIVADO (web pública)"}.`,
        details: {
          maintenance_mode: maintenanceMode,
          persisted_in_db: persistedInDb,
        },
      });

      return res.json({
        success: true,
        settings: nextSettings,
        persistedInDb,
      });
    } catch (error: any) {
      console.error("Error actualizando modo mantención:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el modo mantención." });
    }
  });

  // Monitor de Salud SQL en Supabase
  app.get("/api/admin/schema-health", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const client = getDbClientForRequest(req, deps);

      const probes: Array<{ id: string; label: string; table: string; column: string; category: string }> = [
        { id: "general_admin", label: "Rol Administrador General", table: "profiles", column: "is_general_admin", category: "Seguridad" },
        { id: "site_cms_config", label: "CMS y textos autoadministrables", table: "institutional_settings", column: "site_cms_config", category: "Sistema" },
        { id: "maintenance_mode", label: "Modo Mantención Web persistente", table: "institutional_settings", column: "maintenance_mode", category: "Sistema" },
        { id: "rotation_schedule", label: "Cronograma de Rotación Anual", table: "institutional_settings", column: "annual_rotation_schedule", category: "Académico" },
        { id: "chat_polls_col", label: "Columna de encuestas en chat", table: "community_posts", column: "poll_data", category: "Comunidad" },
        { id: "chat_polls_votes", label: "Tabla de votos de encuestas", table: "community_poll_votes", column: "id", category: "Comunidad" },
        { id: "financial_agreements", label: "Becas, descuentos y convenios", table: "student_financial_agreements", column: "id", category: "Finanzas" },
        { id: "module_playlists", label: "Catálogo de playlists por ciclo", table: "module_playlists", column: "module_id", category: "Clases" },
        { id: "academic_cycles", label: "Ciclos académicos configurables", table: "academic_cycles", column: "year", category: "Clases" },
        { id: "admissions_tracking", label: "Admisión V2 (seguimiento y firma)", table: "admissions_applications", column: "tracking_code", category: "Admisión" },
        { id: "academic_validations", label: "Convalidaciones de ramos", table: "academic_validations", column: "id", category: "Académico" },
        { id: "verifiable_certificates", label: "Certificados verificables QR", table: "verifiable_certificates", column: "id", category: "Académico" },
        { id: "audit_logs", label: "Historial de auditoría sensible", table: "audit_logs", column: "id", category: "Seguridad" },
        { id: "push_subscriptions", label: "Notificaciones Push en celular/PC", table: "push_subscriptions", column: "id", category: "Notificaciones" },
        { id: "calendar_events", label: "Calendario académico por nivel", table: "calendar_events", column: "id", category: "Académico" },
      ];

      const checks = await Promise.all(
        probes.map(async (probe) => {
          try {
            const { error } = await client.from(probe.table).select(probe.column).limit(1);
            if (!error) {
              return { ...probe, ok: true, detail: "Operativo en Supabase" };
            }
            const msg = String(error.message || "").toLowerCase();
            const code = String((error as any).code || "");
            const missing =
              code === "42P01" ||
              code === "PGRST204" ||
              code === "42703" ||
              msg.includes("does not exist") ||
              msg.includes("schema cache") ||
              msg.includes("column");
            return {
              ...probe,
              ok: false,
              detail: missing ? "Pendiente de ejecutar script SQL" : error.message || "Error al verificar",
            };
          } catch (err: any) {
            return {
              ...probe,
              ok: false,
              detail: err?.message || "No se pudo consultar",
            };
          }
        })
      );

      const memoryFallbacksActive = getMemoryFallbackLabels();

      return res.json({
        checkedAt: new Date().toISOString(),
        allHealthy: checks.every((c) => c.ok) && memoryFallbacksActive.length === 0,
        checks,
        memoryFallbacksActive,
      });
    } catch (error: any) {
      console.error("Error verificando salud SQL:", error);
      return res.status(500).json({ error: "No se pudo verificar el estado de la base de datos." });
    }
  });

  // Exportación integral de respaldo institucional (exclusiva Administrador General)
  app.get("/api/general-admin/backup-export", strictAdminLimiter, requireAuth, requireGeneralAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "El respaldo integral requiere SUPABASE_SERVICE_ROLE_KEY configurada en el servidor.",
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const [
        profilesRes,
        gradesRes,
        paymentsRes,
        agreementsRes,
        validationsRes,
        settingsRes,
        admissionsRes,
      ] = await Promise.all([
        supabaseAdmin.from("profiles").select("*").order("full_name", { ascending: true }),
        supabaseAdmin.from("grades").select("*").order("date", { ascending: false }),
        supabaseAdmin.from("payments").select("*"),
        supabaseAdmin.from("student_financial_agreements").select("*"),
        supabaseAdmin.from("academic_validations").select("*"),
        supabaseAdmin.from("institutional_settings").select("*"),
        supabaseAdmin.from("admissions_applications").select("*").order("created_at", { ascending: false }),
      ]);

      try {
        await supabaseAdmin.from("user_activity").insert([
          {
            user_id: req.authUser!.id,
            user_name: req.authUser?.full_name || req.authUser?.email || "Administrador General",
            activity_type: "report",
            details: "Descarga de respaldo institucional JSON completo.",
            created_at: new Date().toISOString(),
          },
        ]);
      } catch {
        // No bloqueante
      }

      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "backup_exported",
        entity_type: "backup",
        summary: `Respaldo institucional JSON completo descargado (${(profilesRes.data || []).length} perfiles).`,
        details: {
          profiles_count: (profilesRes.data || []).length,
          grades_count: (gradesRes.data || []).length,
          payments_count: (paymentsRes.data || []).length,
        },
      });

      return res.json({
        version: "2.0",
        exportedAt: new Date().toISOString(),
        exportedBy: req.authUser?.full_name || req.authUser?.email || req.authUser?.id,
        data: {
          institutional_settings: settingsRes.data || [],
          profiles: profilesRes.data || [],
          grades: gradesRes.data || [],
          payments: paymentsRes.data || [],
          student_financial_agreements: agreementsRes.data || [],
          academic_validations: validationsRes.data || [],
          admissions_applications: admissionsRes.data || [],
        },
      });
    } catch (error: any) {
      console.error("Error exportando respaldo institucional:", error);
      return res.status(500).json({ error: error?.message || "No se pudo generar el respaldo." });
    }
  });
}
