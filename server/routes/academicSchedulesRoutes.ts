import crypto from "crypto";
import type { Express } from "express";
import type { AuthenticatedRequest, ServerRouteDeps } from "../types.ts";
import {
  getDbClientForRequest,
  isMissingRelationOrSchemaErr,
  UUID_REGEX,
} from "../types.ts";
import { recordSensitiveAuditEvent } from "../services/auditLogService.ts";

const VALID_AGREEMENT_TYPES = new Set(["scholarship", "family_discount", "fixed_fee", "payment_agreement"]);
const VALID_AGREEMENT_SCOPES = new Set(["monthly", "enrollment", "both"]);

export function registerAcademicSchedulesRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    extractMissingColumnName,
    loadInstitutionalSettingsFromDb,
    sanitizeAnnualRotationScheduleServer,
    getDefaultRotationScheduleServer,
    setRotationScheduleOverride,
    setInstitutionalSettingsCache,
  } = deps;

  const fallbackFinancialAgreements: any[] = [];

  // ============================================================================
  // CRONOGRAMA DE ROTACIÓN ANUAL (MÓDULOS DEL AÑO EN 1° A 6° AÑO)
  // ============================================================================
  app.get("/api/rotation-schedule", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb();
      const academicYear = loaded.settings.academic_year || 2026;
      const baseSchedule = loaded.settings.annual_rotation_schedule
        ? sanitizeAnnualRotationScheduleServer(loaded.settings.annual_rotation_schedule, academicYear)
        : getDefaultRotationScheduleServer(academicYear);

      try {
        const dbClient = getDbClientForRequest(req, deps);
        const { data: profRows } = await dbClient
          .from("module_professors")
          .select("module_name, professor_name");

        if (Array.isArray(profRows) && profRows.length > 0) {
          const profMap = new Map<string, string>();
          for (const r of profRows as any[]) {
            if (r?.module_name && r?.professor_name) {
              profMap.set(String(r.module_name).trim().toLowerCase(), String(r.professor_name).trim());
            }
          }
          baseSchedule.cells = baseSchedule.cells.map((cell: any) => {
            if (cell.professor_name) return cell;
            const foundProf = profMap.get(String(cell.module_name || "").trim().toLowerCase());
            return foundProf ? { ...cell, professor_name: foundProf } : cell;
          });
        }
      } catch {
        // Silencioso si module_professors aún no existe
      }

      return res.json({
        schedule: baseSchedule,
        academic_year: academicYear,
        migrationPending: loaded.migrationPending,
      });
    } catch (error: any) {
      console.error("Error cargando cronograma de rotación anual:", error);
      return res.status(500).json({ error: "No se pudo cargar el cronograma de rotación anual." });
    }
  });

  app.put("/api/admin/rotation-schedule", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb();
      const defaultYear = loaded.settings.academic_year || 2026;
      const sanitized = sanitizeAnnualRotationScheduleServer(
        {
          ...(req.body?.schedule || req.body || {}),
          updated_at: new Date().toISOString(),
          updated_by_name: req.authUser!.full_name || "Equipo SBL",
        },
        defaultYear
      );

      setRotationScheduleOverride(sanitized);
      let migrationPending = false;
      const dbClient = getDbClientForRequest(req, deps);

      const { error } = await dbClient
        .from("institutional_settings")
        .upsert(
          {
            id: "default",
            annual_rotation_schedule: sanitized,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (error) {
        const missingCol = extractMissingColumnName(error);
        if (
          missingCol === "annual_rotation_schedule" ||
          isMissingRelationOrSchemaErr(error, "institutional_settings")
        ) {
          migrationPending = true;
        } else {
          throw error;
        }
      }

      setInstitutionalSettingsCache(null);

      await recordSensitiveAuditEvent(deps, req, {
        category: "settings",
        action: "rotation_schedule_updated",
        entity_type: "rotation_schedule",
        entity_id: String(sanitized.academic_year || defaultYear),
        target_label: `Ciclo ${sanitized.academic_year || defaultYear}`,
        summary: `Cronograma de rotación anual ${sanitized.academic_year || defaultYear} actualizado.`,
        details: {
          academic_year: sanitized.academic_year || defaultYear,
          periods_count: Array.isArray(sanitized.periods) ? sanitized.periods.length : 0,
          cells_count: Array.isArray(sanitized.cells) ? sanitized.cells.length : 0,
        },
      });

      return res.json({
        success: true,
        schedule: sanitized,
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error guardando cronograma de rotación anual:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el cronograma de rotación." });
    }
  });

  // ============================================================================
  // GESTIÓN DE BECAS, DESCUENTOS FAMILIARES Y CONVENIOS DE PAGO
  // ============================================================================
  app.get("/api/my/financial-agreement", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const dbClient = getDbClientForRequest(req, deps);

      let agreements: any[] = [];
      let migrationPending = false;

      const { data, error } = await dbClient
        .from("student_financial_agreements")
        .select("*")
        .eq("user_id", userId)
        .eq("is_active", true)
        .order("academic_year", { ascending: false })
        .order("updated_at", { ascending: false });

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
          migrationPending = true;
          agreements = fallbackFinancialAgreements
            .filter((a) => a.user_id === userId && a.is_active)
            .sort((a, b) => Number(b.academic_year) - Number(a.academic_year));
        } else {
          throw error;
        }
      } else {
        agreements = data || [];
      }

      return res.json({
        agreement: agreements[0] || null,
        agreements,
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error cargando convenio financiero del alumno:", error);
      return res.status(500).json({ error: "No se pudo cargar tu beneficio o convenio vigente." });
    }
  });

  app.get("/api/admin/financial-agreements", apiLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const dbClient = getDbClientForRequest(req, deps);

      let rows: any[] = [];
      let migrationPending = false;

      const { data, error } = await dbClient
        .from("student_financial_agreements")
        .select("*")
        .order("academic_year", { ascending: false })
        .order("updated_at", { ascending: false });

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
          migrationPending = true;
          rows = [...fallbackFinancialAgreements];
        } else {
          throw error;
        }
      } else {
        rows = data || [];
      }

      const userIds = Array.from(new Set(rows.map((r) => String(r.user_id)).filter(Boolean)));
      const profileMap = new Map<string, any>();
      if (userIds.length > 0) {
        const { data: profilesData } = await dbClient
          .from("profiles")
          .select("id, full_name, email, year_level, current_group_level")
          .in("id", userIds);
        for (const p of profilesData || []) {
          profileMap.set(String((p as any).id), p);
        }
      }

      const agreements = rows.map((r) => {
        const p = profileMap.get(String(r.user_id));
        return {
          ...r,
          student_name: p?.full_name || r.student_name || "Estudiante",
          student_email: p?.email || r.student_email || "",
          student_year: p ? Number(p.current_group_level || p.year_level || 1) : r.student_year || null,
        };
      });

      return res.json({ agreements, migrationPending });
    } catch (error: any) {
      console.error("Error listando becas y convenios:", error);
      return res.status(500).json({ error: "No se pudo cargar el listado de becas y convenios." });
    }
  });

  app.post("/api/admin/financial-agreements", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const recordId = typeof body.id === "string" && UUID_REGEX.test(body.id.trim()) ? body.id.trim() : null;
      const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
      const agreementType = typeof body.agreement_type === "string" ? body.agreement_type.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const appliesTo = typeof body.applies_to === "string" && VALID_AGREEMENT_SCOPES.has(body.applies_to.trim())
        ? body.applies_to.trim()
        : "both";
      const academicYear = Number(body.academic_year) || 2026;

      if (!UUID_REGEX.test(userId)) {
        return res.status(400).json({ error: "Selecciona un estudiante válido." });
      }
      if (!VALID_AGREEMENT_TYPES.has(agreementType)) {
        return res.status(400).json({ error: "Tipo de beneficio o convenio inválido." });
      }
      if (title.length < 2) {
        return res.status(400).json({ error: "Ingresa un nombre descriptivo para la beca o convenio." });
      }
      if (!Number.isInteger(academicYear) || academicYear < 2000 || academicYear > 2100) {
        return res.status(400).json({ error: "Año académico inválido." });
      }

      const rawPct = Number(body.discount_percent ?? 0);
      if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 100) {
        return res.status(400).json({ error: "El porcentaje de descuento debe estar entre 0% y 100%." });
      }
      const discountPercent = Math.round(rawPct * 100) / 100;

      const parseOptFee = (v: unknown): number | null => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 2000000) return NaN;
        return Math.round(n);
      };

      const customEnrollmentClp = parseOptFee(body.custom_enrollment_clp);
      const customMonthlyClp = parseOptFee(body.custom_monthly_clp);
      if (Number.isNaN(customEnrollmentClp) || Number.isNaN(customMonthlyClp)) {
        return res.status(400).json({ error: "Los montos especiales en CLP deben estar entre $0 y $2.000.000." });
      }

      const validFrom = typeof body.valid_from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.valid_from.trim())
        ? body.valid_from.trim()
        : null;
      const validUntil = typeof body.valid_until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.valid_until.trim())
        ? body.valid_until.trim()
        : null;

      const payload: Record<string, any> = {
        user_id: userId,
        agreement_type: agreementType,
        title,
        discount_percent: discountPercent,
        custom_enrollment_clp: customEnrollmentClp,
        custom_monthly_clp: customMonthlyClp,
        applies_to: appliesTo,
        academic_year: academicYear,
        valid_from: validFrom,
        valid_until: validUntil,
        installments_note:
          typeof body.installments_note === "string" && body.installments_note.trim()
            ? body.installments_note.trim().slice(0, 240)
            : null,
        notes:
          typeof body.notes === "string" && body.notes.trim()
            ? body.notes.trim().slice(0, 600)
            : null,
        is_active: body.is_active !== false,
        created_by: req.authUser!.id,
        created_by_name: req.authUser!.full_name || "Administración SBL",
        updated_at: new Date().toISOString(),
      };

      const dbClient = getDbClientForRequest(req, deps);
      let saved: any = null;
      let migrationPending = false;

      if (recordId) {
        const { data, error } = await dbClient
          .from("student_financial_agreements")
          .update(payload)
          .eq("id", recordId)
          .select()
          .single();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
            migrationPending = true;
            const idx = fallbackFinancialAgreements.findIndex((a) => a.id === recordId);
            saved = { id: recordId, created_at: new Date().toISOString(), ...payload };
            if (idx >= 0) fallbackFinancialAgreements[idx] = saved;
            else fallbackFinancialAgreements.unshift(saved);
          } else {
            throw error;
          }
        } else {
          saved = data;
        }
      } else {
        const { data, error } = await dbClient
          .from("student_financial_agreements")
          .insert([{ ...payload, created_at: new Date().toISOString() }])
          .select()
          .single();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
            migrationPending = true;
            saved = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...payload };
            fallbackFinancialAgreements.unshift(saved);
          } else {
            throw error;
          }
        } else {
          saved = data;
        }
      }

      const { data: studentProfile } = await dbClient
        .from("profiles")
        .select("id, full_name, email, year_level, current_group_level")
        .eq("id", userId)
        .maybeSingle();

      const resolvedStudentName = studentProfile?.full_name || "Estudiante";
      await recordSensitiveAuditEvent(deps, req, {
        category: "scholarships",
        action: recordId ? "agreement_updated" : "agreement_created",
        entity_type: "financial_agreement",
        entity_id: saved?.id || recordId || null,
        target_user_id: userId,
        target_label: resolvedStudentName,
        summary: `${recordId ? "Convenio/Beca actualizado" : "Convenio/Beca asignado"} para ${resolvedStudentName}: "${title}" (${discountPercent}% desc.).`,
        details: {
          agreement_type: agreementType,
          title,
          discount_percent: discountPercent,
          custom_enrollment_clp: customEnrollmentClp,
          custom_monthly_clp: customMonthlyClp,
          applies_to: appliesTo,
          academic_year: academicYear,
          is_active: payload.is_active,
        },
      });

      return res.json({
        success: true,
        agreement: {
          ...saved,
          student_name: resolvedStudentName,
          student_email: studentProfile?.email || "",
          student_year: studentProfile
            ? Number(studentProfile.current_group_level || studentProfile.year_level || 1)
            : null,
        },
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error guardando beca/convenio:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el beneficio o convenio." });
    }
  });

  app.delete("/api/admin/financial-agreements/:id", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(id)) {
        return res.status(400).json({ error: "Identificador de convenio inválido." });
      }

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient
        .from("student_financial_agreements")
        .delete()
        .eq("id", id);

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
          migrationPending = true;
          const idx = fallbackFinancialAgreements.findIndex((a) => a.id === id);
          if (idx >= 0) fallbackFinancialAgreements.splice(idx, 1);
        } else {
          throw error;
        }
      }

      await recordSensitiveAuditEvent(deps, req, {
        category: "scholarships",
        action: "agreement_deleted",
        entity_type: "financial_agreement",
        entity_id: id,
        summary: `Beca o convenio financiero #${id} eliminado.`,
        details: { agreement_id: id },
      });

      return res.json({ success: true, migrationPending });
    } catch (error: any) {
      console.error("Error eliminando beca/convenio:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el convenio." });
    }
  });
}
