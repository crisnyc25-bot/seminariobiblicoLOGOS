import type { Express } from "express";
import type { AuthenticatedRequest, ServerRouteDeps } from "../types.ts";
import { getDbClientForRequest, UUID_REGEX } from "../types.ts";
import { recordSensitiveAuditEvent } from "../services/auditLogService.ts";

const VALID_REQUEST_CATEGORIES = new Set([
  "absence_justification",
  "regular_certificate",
  "payment_extension",
  "academic_inquiry",
  "certificate_request",
  "academic_consultation",
  "other",
]);

const VALID_REQUEST_STATUSES = new Set([
  "pending",
  "in_review",
  "approved",
  "rejected",
]);

const REQUEST_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  in_review: "En Revisión",
  approved: "Aprobada",
  rejected: "Rechazada",
};

const REQUEST_CATEGORY_LABELS: Record<string, string> = {
  absence_justification: "Justificación de Inasistencia",
  regular_certificate: "Certificado de Alumno Regular",
  payment_extension: "Prórroga / Convenio de Pago",
  academic_inquiry: "Consulta Académica o Secretaría",
  certificate_request: "Solicitud de Certificado",
  academic_consultation: "Consulta Académica / Docente",
  other: "Otra Solicitud",
};

const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function registerStaffMutationsRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    requireAdmin,
    extractMissingColumnName,
  } = deps;

  // --- Progreso modular propio del estudiante ---
  app.post("/api/profile/progress", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const moduleId = typeof req.body?.module_id === "string" ? req.body.module_id.trim().slice(0, 120) : "";
      const completed = Boolean(req.body?.completed);
      if (!moduleId) {
        return res.status(400).json({ error: "Identificador de módulo inválido." });
      }

      const dbClient = getDbClientForRequest(req, deps);
      const { error } = await dbClient
        .from("user_progress")
        .upsert(
          { user_id: req.authUser!.id, module_id: moduleId, completed },
          { onConflict: "user_id,module_id" }
        );

      if (error) throw error;
      return res.json({ success: true });
    } catch (error: any) {
      console.error("Error guardando progreso del estudiante:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el progreso." });
    }
  });

  // --- Creación de solicitud formal de alumno (vinculada al usuario autenticado) ---
  app.post("/api/requests", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const category = typeof body.category === "string" ? body.category.trim() : "";
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 3000) : "";
      const relatedModule =
        typeof body.related_module === "string" && body.related_module.trim()
          ? body.related_module.trim().slice(0, 140)
          : null;
      const relatedDate =
        typeof body.related_date === "string" && DATE_ISO_REGEX.test(body.related_date.trim())
          ? body.related_date.trim()
          : null;
      const rawAttachment =
        typeof body.attachment_url === "string" && body.attachment_url.trim()
          ? body.attachment_url.trim().slice(0, 500)
          : null;

      if (!VALID_REQUEST_CATEGORIES.has(category)) {
        return res.status(400).json({ error: "Categoría de solicitud inválida." });
      }
      if (subject.length < 4) {
        return res.status(400).json({ error: "Ingresa un asunto breve de al menos 4 caracteres." });
      }
      if (description.length < 10) {
        return res.status(400).json({ error: "Explica tu solicitud con al menos 10 caracteres." });
      }

      let safeAttachment: string | null = null;
      if (rawAttachment) {
        if (rawAttachment.startsWith("storage://")) {
          if (!rawAttachment.startsWith(`storage://${req.authUser!.id}/`)) {
            return res.status(403).json({ error: "Adjunto de almacenamiento no autorizado." });
          }
          safeAttachment = rawAttachment;
        } else {
          try {
            const parsedUrl = new URL(rawAttachment);
            if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
              safeAttachment = parsedUrl.toString();
            } else {
              return res.status(400).json({ error: "El enlace adjunto debe usar https:// o http://." });
            }
          } catch {
            return res.status(400).json({ error: "El enlace adjunto no es una URL válida." });
          }
        }
      }

      const dbClient = getDbClientForRequest(req, deps);
      const { data, error } = await dbClient
        .from("student_requests")
        .insert([
          {
            user_id: req.authUser!.id,
            student_name: req.authUser!.full_name || "Estudiante",
            category,
            subject,
            description,
            related_module: category === "absence_justification" ? relatedModule : null,
            related_date:
              category === "absence_justification" || category === "payment_extension"
                ? relatedDate
                : null,
            attachment_url: safeAttachment,
            status: "pending",
          },
        ])
        .select()
        .single();

      if (error) throw error;
      return res.status(201).json({ success: true, request: data });
    } catch (error: any) {
      console.error("Error creando solicitud estudiantil:", error);
      return res.status(500).json({ error: error?.message || "No se pudo enviar la solicitud." });
    }
  });

  // --- Revisión de solicitud por docente/administrador (con crédito opcional de asistencia) ---
  app.patch(
    "/api/staff/requests/:requestId",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const requestId = String(
          Array.isArray(req.params.requestId) ? req.params.requestId[0] : req.params.requestId || ""
        ).trim();
        if (!UUID_REGEX.test(requestId)) {
          return res.status(400).json({ error: "Identificador de solicitud inválido." });
        }

        const newStatus = typeof req.body?.status === "string" ? req.body.status.trim() : "";
        if (!VALID_REQUEST_STATUSES.has(newStatus)) {
          return res.status(400).json({ error: "Estado de solicitud inválido." });
        }

        const staffResponse =
          typeof req.body?.staff_response === "string" && req.body.staff_response.trim()
            ? req.body.staff_response.trim().slice(0, 2000)
            : null;
        const alsoCreditAttendance = Boolean(req.body?.alsoCreditAttendance);

        const dbClient = getDbClientForRequest(req, deps);
        const { data: existingReq, error: fetchErr } = await dbClient
          .from("student_requests")
          .select("*")
          .eq("id", requestId)
          .maybeSingle();

        if (fetchErr) throw fetchErr;
        if (!existingReq) {
          return res.status(404).json({ error: "Solicitud no encontrada." });
        }

        const nowIso = new Date().toISOString();
        const { data: updatedReq, error: updateErr } = await dbClient
          .from("student_requests")
          .update({
            status: newStatus,
            staff_response: staffResponse,
            reviewed_by: req.authUser!.id,
            reviewed_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", requestId)
          .select()
          .single();

        if (updateErr) throw updateErr;

        let attendanceCredited = false;
        if (
          alsoCreditAttendance &&
          existingReq.category === "absence_justification" &&
          existingReq.related_module &&
          existingReq.related_date
        ) {
          let studentYearLabel = "1° Año";
          try {
            const { data: studentProf } = await dbClient
              .from("profiles")
              .select("year_level, current_group_level")
              .eq("id", existingReq.user_id)
              .maybeSingle();
            const yr = Number((studentProf as any)?.current_group_level || (studentProf as any)?.year_level || 1);
            studentYearLabel = `${Math.min(6, Math.max(1, yr))}° Año`;
          } catch {
            // fallback a 1° Año
          }

          const { data: dupAtt } = await dbClient
            .from("attendance")
            .select("id")
            .eq("user_id", existingReq.user_id)
            .eq("module", existingReq.related_module)
            .eq("class_date", existingReq.related_date)
            .maybeSingle();

          if (!dupAtt) {
            const parsedDateIso = DATE_ISO_REGEX.test(String(existingReq.related_date))
              ? `${existingReq.related_date}T12:00:00.000Z`
              : nowIso;
            const { error: attErr } = await dbClient.from("attendance").insert([
              {
                user_id: existingReq.user_id,
                year: studentYearLabel,
                module: existingReq.related_module,
                class_date: existingReq.related_date,
                timestamp: parsedDateIso,
                source: "justified_request",
              },
            ]);
            if (!attErr) {
              attendanceCredited = true;
            }
          } else {
            attendanceCredited = true;
          }
        }

        // Notificar al alumno en su tablón directo (no bloqueante)
        try {
          const statusLabel = REQUEST_STATUS_LABELS[newStatus] || newStatus;
          const catLabel = REQUEST_CATEGORY_LABELS[existingReq.category] || existingReq.category;
          await dbClient.from("announcements").insert([
            {
              title: `Solicitud ${statusLabel}: ${existingReq.subject}`,
              content: staffResponse
                ? `Tu solicitud (${catLabel}) fue marcada como ${statusLabel}.\n\nRespuesta: ${staffResponse}`
                : `Tu solicitud (${catLabel}) cambió a estado: ${statusLabel}.`,
              type: newStatus === "rejected" ? "reminder" : "info",
              target_type: "student",
              target_id: existingReq.user_id,
              author: req.authUser!.full_name || "Secretaría Académica",
            },
          ]);
        } catch {
          // No bloquear si falla notificación secundaria
        }

        await recordSensitiveAuditEvent(deps, req, {
          category: attendanceCredited ? "attendance" : "users",
          action: "student_request_reviewed",
          entity_type: "student_request",
          entity_id: requestId,
          target_user_id: existingReq.user_id,
          target_label: existingReq.student_name || null,
          summary: `Solicitud "${existingReq.subject}" marcada como ${REQUEST_STATUS_LABELS[newStatus] || newStatus}${attendanceCredited ? " (con asistencia acreditada)" : ""}.`,
          details: {
            previous_status: existingReq.status,
            new_status: newStatus,
            category: existingReq.category,
            attendance_credited: attendanceCredited,
            related_module: existingReq.related_module || null,
            related_date: existingReq.related_date || null,
          },
        });

        return res.json({
          success: true,
          request: updatedReq,
          attendanceCredited,
        });
      } catch (error: any) {
        console.error("Error actualizando solicitud estudiantil:", error);
        return res.status(500).json({ error: error?.message || "No se pudo actualizar la solicitud." });
      }
    }
  );

  // --- Asistencias manuales y eliminación (Staff) ---
  app.post(
    "/api/staff/attendance",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const targetUserId = typeof body.user_id === "string" ? body.user_id.trim() : "";
        const moduleName = typeof body.module === "string" ? body.module.trim().slice(0, 140) : "";
        const classDate = typeof body.class_date === "string" ? body.class_date.trim() : "";
        const yearStr = typeof body.year === "string" && body.year.trim() ? body.year.trim().slice(0, 40) : "2026";
        const source = typeof body.source === "string" && body.source.trim() ? body.source.trim().slice(0, 40) : "Manual";

        if (!UUID_REGEX.test(targetUserId) || !moduleName || !DATE_ISO_REGEX.test(classDate)) {
          return res.status(400).json({ error: "Datos de asistencia inválidos (usuario, módulo o fecha)." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { data: existingRecord, error: checkErr } = await dbClient
          .from("attendance")
          .select("id")
          .eq("user_id", targetUserId)
          .eq("class_date", classDate)
          .eq("module", moduleName)
          .maybeSingle();

        if (checkErr) throw checkErr;
        if (existingRecord) {
          return res.status(409).json({
            error: `Ya existe un registro de asistencia para "${moduleName}" el día ${classDate}.`,
          });
        }

        const { data, error } = await dbClient
          .from("attendance")
          .insert([
            {
              user_id: targetUserId,
              year: yearStr,
              module: moduleName,
              class_date: classDate,
              source,
              timestamp: new Date().toISOString(),
            },
          ])
          .select()
          .single();

        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "attendance",
          action: "attendance_created",
          entity_type: "attendance",
          entity_id: (data as any)?.id || null,
          target_user_id: targetUserId,
          summary: `Asistencia registrada manualmente en "${moduleName}" (${classDate}).`,
          details: {
            module: moduleName,
            class_date: classDate,
            year: yearStr,
            source,
          },
        });
        return res.status(201).json({ success: true, attendance: data });
      } catch (error: any) {
        console.error("Error registrando asistencia en staff API:", error);
        return res.status(500).json({ error: error?.message || "No se pudo registrar la asistencia." });
      }
    }
  );

  app.delete(
    "/api/staff/attendance/:attendanceId",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const attendanceId = String(
          Array.isArray(req.params.attendanceId) ? req.params.attendanceId[0] : req.params.attendanceId || ""
        ).trim();
        if (!attendanceId) {
          return res.status(400).json({ error: "Identificador de asistencia inválido." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("attendance").delete().eq("id", attendanceId);
        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "attendance",
          action: "attendance_deleted",
          entity_type: "attendance",
          entity_id: attendanceId,
          summary: `Registro de asistencia #${attendanceId} eliminado.`,
          details: { attendance_id: attendanceId },
        });
        return res.json({ success: true });
      } catch (error: any) {
        console.error("Error eliminando asistencia:", error);
        return res.status(500).json({ error: error?.message || "No se pudo eliminar la asistencia." });
      }
    }
  );

  // --- Comunicados y avisos institucionales / directos (Staff) ---
  app.post(
    "/api/staff/announcements",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
        const content = typeof body.content === "string" ? body.content.trim().slice(0, 4000) : "";
        const type = typeof body.type === "string" && body.type.trim() ? body.type.trim().slice(0, 40) : "info";
        const targetType = typeof body.target_type === "string" && body.target_type.trim()
          ? body.target_type.trim().slice(0, 40)
          : "global";
        const rawTargetId = typeof body.target_id === "string" && body.target_id.trim()
          ? body.target_id.trim().slice(0, 80)
          : null;

        if (!title || !content) {
          return res.status(400).json({ error: "El título y el mensaje del comunicado son obligatorios." });
        }
        if (targetType === "student" && (!rawTargetId || !UUID_REGEX.test(rawTargetId))) {
          return res.status(400).json({ error: "Selecciona un estudiante válido para el comunicado directo." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { data, error } = await dbClient
          .from("announcements")
          .insert([
            {
              title,
              content,
              type,
              author: req.authUser!.full_name || "Dirección Académica",
              target_type: targetType,
              target_id: targetType === "global" || targetType === "all" ? null : rawTargetId,
            },
          ])
          .select()
          .single();

        if (error) throw error;
        return res.status(201).json({ success: true, announcement: data });
      } catch (error: any) {
        console.error("Error creando comunicado:", error);
        return res.status(500).json({ error: error?.message || "No se pudo publicar el comunicado." });
      }
    }
  );

  app.delete(
    "/api/staff/announcements/:announcementId",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const announcementId = String(
          Array.isArray(req.params.announcementId)
            ? req.params.announcementId[0]
            : req.params.announcementId || ""
        ).trim();
        if (!announcementId) {
          return res.status(400).json({ error: "Identificador de comunicado inválido." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("announcements").delete().eq("id", announcementId);
        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "system",
          action: "announcement_deleted",
          entity_type: "announcement",
          entity_id: announcementId,
          summary: `Comunicado #${announcementId} eliminado por administración/docencia.`,
          details: { announcement_id: announcementId },
        });
        return res.json({ success: true });
      } catch (error: any) {
        console.error("Error eliminando comunicado:", error);
        return res.status(500).json({ error: error?.message || "No se pudo eliminar el comunicado." });
      }
    }
  );

  // --- Avance automático de índice de módulo del estudiante ---
  app.patch(
    "/api/staff/students/:studentId/module-index",
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const studentId = String(
          Array.isArray(req.params.studentId) ? req.params.studentId[0] : req.params.studentId || ""
        ).trim();
        const nextIndex = Number(req.body?.current_module_index);
        if (!UUID_REGEX.test(studentId) || !Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex > 24) {
          return res.status(400).json({ error: "Datos inválidos para actualizar el módulo en curso." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient
          .from("profiles")
          .update({ current_module_index: nextIndex, updated_at: new Date().toISOString() })
          .eq("id", studentId);

        if (error) {
          if (extractMissingColumnName(error) === "updated_at") {
            const retry = await dbClient
              .from("profiles")
              .update({ current_module_index: nextIndex })
              .eq("id", studentId);
            if (retry.error) throw retry.error;
          } else {
            throw error;
          }
        }
        await recordSensitiveAuditEvent(deps, req, {
          category: "users",
          action: "student_module_index_updated",
          entity_type: "profile",
          entity_id: studentId,
          target_user_id: studentId,
          summary: `Índice de módulo actual del alumno ajustado a módulo #${nextIndex + 1}.`,
          details: { current_module_index: nextIndex },
        });
        return res.json({ success: true, current_module_index: nextIndex });
      } catch (error: any) {
        console.error("Error actualizando índice modular:", error);
        return res.status(500).json({ error: error?.message || "No se pudo actualizar el índice modular." });
      }
    }
  );

  // --- Tesorería Institucional: Ingresos, Egresos e Histórico (Solo Administradores) ---
  app.post(
    "/api/admin/finances/income",
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const itemName = typeof body.item_name === "string" ? body.item_name.trim().slice(0, 200) : "";
        const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 80) : "Mensualidad";
        const amount = Number(body.amount);
        const rawUserId = typeof body.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : null;

        if (!itemName) {
          return res.status(400).json({ error: "La descripción del ingreso es obligatoria." });
        }
        if (!Number.isFinite(amount) || amount < 0 || amount > 50000000) {
          return res.status(400).json({ error: "Monto de ingreso inválido." });
        }
        if (rawUserId && !UUID_REGEX.test(rawUserId)) {
          return res.status(400).json({ error: "Alumno seleccionado inválido." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const nowIso = new Date().toISOString();
        let schemaWarning: string | undefined;

        let { error } = await dbClient.from("payments").insert([
          {
            user_id: rawUserId,
            item_name: itemName,
            amount: Math.round(amount),
            category,
            status: "paid",
            updated_at: nowIso,
          },
        ]);

        if (error) {
          const msg = String(error.message || "").toLowerCase();
          if (msg.includes("amount") || msg.includes("category") || msg.includes("column")) {
            const retry = await dbClient.from("payments").insert([
              {
                user_id: rawUserId,
                item_name: itemName,
                status: "paid",
                updated_at: nowIso,
              },
            ]);
            if (retry.error) throw retry.error;
            schemaWarning = "Ingreso registrado (faltan columnas amount/category en DB).";
          } else {
            throw error;
          }
        }

        await recordSensitiveAuditEvent(deps, req, {
          category: "payments",
          action: "finance_income_created",
          entity_type: "payment",
          target_user_id: rawUserId,
          summary: `Ingreso registrado en tesorería: "${itemName}" por $${Math.round(amount).toLocaleString("es-CL")} CLP (${category}).`,
          details: {
            item_name: itemName,
            category,
            amount_clp: Math.round(amount),
            user_id: rawUserId,
          },
        });

        return res.status(201).json({ success: true, schemaWarning });
      } catch (error: any) {
        const msg = String(error?.message || "");
        if (msg.toLowerCase().includes("user_id") && msg.toLowerCase().includes("null")) {
          return res.status(400).json({
            error: 'Selecciona un alumno para este ingreso o registra totales institucionales generales en la pestaña "Histórico".',
          });
        }
        console.error("Error registrando ingreso:", error);
        return res.status(500).json({ error: msg || "Error al registrar ingreso." });
      }
    }
  );

  app.post(
    "/api/admin/finances/expenses",
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const description = typeof body.description === "string" ? body.description.trim().slice(0, 220) : "";
        const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 80) : "Operacional";
        const amount = Number(body.amount);
        const year = Number(body.year) || new Date().getFullYear();
        const dateStr =
          typeof body.date === "string" && DATE_ISO_REGEX.test(body.date.trim())
            ? body.date.trim()
            : new Date().toISOString().split("T")[0];

        if (!description) {
          return res.status(400).json({ error: "La descripción del egreso es obligatoria." });
        }
        if (!Number.isFinite(amount) || amount < 0 || amount > 50000000) {
          return res.status(400).json({ error: "Monto de egreso inválido." });
        }

        const finalDescription = description.includes(String(year)) ? description : `${description} ${year}`;
        const dbClient = getDbClientForRequest(req, deps);
        let schemaWarning: string | undefined;

        let { error } = await dbClient.from("expenses").insert([
          {
            description: finalDescription,
            amount: Math.round(amount),
            category,
            date: dateStr,
            year,
          },
        ]);

        if (error) {
          const msg = String(error.message || "").toLowerCase();
          if (msg.includes("amount") || msg.includes("category") || msg.includes("column")) {
            const retry = await dbClient.from("expenses").insert([
              {
                description: finalDescription,
                date: dateStr,
                year,
              },
            ]);
            if (retry.error) throw retry.error;
            schemaWarning = "Gasto registrado (faltan columnas amount/category en DB).";
          } else {
            throw error;
          }
        }

        await recordSensitiveAuditEvent(deps, req, {
          category: "payments",
          action: "finance_expense_created",
          entity_type: "expense",
          summary: `Egreso registrado en tesorería: "${finalDescription}" por $${Math.round(amount).toLocaleString("es-CL")} CLP (${category}).`,
          details: {
            description: finalDescription,
            category,
            amount_clp: Math.round(amount),
            date: dateStr,
            year,
          },
        });

        return res.status(201).json({ success: true, schemaWarning });
      } catch (error: any) {
        console.error("Error registrando gasto:", error);
        return res.status(500).json({ error: error?.message || "Error al registrar gasto." });
      }
    }
  );

  app.post(
    "/api/admin/finances/history",
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const year = Number(body.year);
        const totalIncome = Number(body.total_income ?? 0);
        const totalExpense = Number(body.total_expense ?? 0);
        const totalStudents = Number(body.total_students ?? 0);
        const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : "";

        if (!Number.isInteger(year) || year < 1990 || year > 2100) {
          return res.status(400).json({ error: "Año de registro histórico inválido." });
        }
        if (!Number.isFinite(totalIncome) || totalIncome < 0 || !Number.isFinite(totalExpense) || totalExpense < 0) {
          return res.status(400).json({ error: "Montos históricos inválidos." });
        }

        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("historical_data").insert([
          {
            year,
            total_income: Math.round(totalIncome),
            total_expense: Math.round(totalExpense),
            total_students: Math.max(0, Math.round(totalStudents)),
            notes: notes || null,
          },
        ]);

        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "payments",
          action: "finance_history_created",
          entity_type: "historical_data",
          summary: `Registro histórico ${year} guardado (Ingresos: $${Math.round(totalIncome).toLocaleString("es-CL")}, Egresos: $${Math.round(totalExpense).toLocaleString("es-CL")}).`,
          details: {
            year,
            total_income: Math.round(totalIncome),
            total_expense: Math.round(totalExpense),
            total_students: Math.max(0, Math.round(totalStudents)),
          },
        });
        return res.status(201).json({ success: true });
      } catch (error: any) {
        console.error("Error guardando registro histórico:", error);
        return res.status(500).json({ error: error?.message || "Error al guardar registro histórico." });
      }
    }
  );
}
