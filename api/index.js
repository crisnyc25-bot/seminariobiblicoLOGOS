// server.ts
import express from "express";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { google } from "googleapis";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { Readable } from "stream";
import crypto5 from "crypto";
import { createClient } from "@supabase/supabase-js";

// server/types.ts
var UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var ALLOWED_ROLES = /* @__PURE__ */ new Set(["student", "teacher", "admin"]);
function isMissingRelationOrSchemaErr(err, tableHint) {
  const code = String(err?.code || "");
  const msg = String(err?.message || "").toLowerCase();
  return code === "42P01" || code === "PGRST205" || code === "42703" || msg.includes("does not exist") || msg.includes(tableHint.toLowerCase());
}
function extractBearerTokenFromReq(req) {
  const authHeader = req.headers.authorization || "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}
function getDbClientForRequest(req, deps) {
  if (deps.hasSupabaseAdminConfig()) {
    return deps.getSupabaseAdmin();
  }
  const token = extractBearerTokenFromReq(req);
  return deps.getSupabaseAuthClient(token);
}

// server/services/auditLogService.ts
import crypto from "crypto";
var VALID_AUDIT_CATEGORIES = /* @__PURE__ */ new Set([
  "grades",
  "attendance",
  "payments",
  "scholarships",
  "users",
  "admissions",
  "validations",
  "settings",
  "system"
]);
var MAX_MEMORY_AUDIT_LOGS = 300;
var memoryAuditLogs = [];
var auditMigrationPending = false;
var SENSITIVE_KEY_REGEX = /(password|secret|token|service_role|api_key|private_key)/i;
function sanitizeDetailValue(val, depth = 0) {
  if (val === null || val === void 0) return null;
  if (typeof val === "boolean" || typeof val === "number") {
    return Number.isFinite(val) || typeof val === "boolean" ? val : null;
  }
  if (typeof val === "string") {
    return val.trim().slice(0, 320);
  }
  if (depth >= 2) {
    return String(val).slice(0, 160);
  }
  if (Array.isArray(val)) {
    return val.slice(0, 15).map((item) => sanitizeDetailValue(item, depth + 1));
  }
  if (typeof val === "object") {
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(val)) {
      if (count >= 20) break;
      const cleanKey = String(k).trim().slice(0, 60);
      if (!cleanKey) continue;
      if (SENSITIVE_KEY_REGEX.test(cleanKey)) {
        out[cleanKey] = "[protegido]";
      } else {
        out[cleanKey] = sanitizeDetailValue(v, depth + 1);
      }
      count++;
    }
    return out;
  }
  return String(val).slice(0, 160);
}
function sanitizeAuditDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return {};
  }
  const sanitized = sanitizeDetailValue(details, 0);
  return sanitized && typeof sanitized === "object" && !Array.isArray(sanitized) ? sanitized : {};
}
function hasMemoryAuditFallback() {
  return auditMigrationPending && memoryAuditLogs.length > 0;
}
function getMemoryAuditLogs() {
  return memoryAuditLogs;
}
async function resolveProfileLabel(deps, req, userId) {
  if (!userId) return null;
  try {
    const dbClient = getDbClientForRequest(req, deps);
    const { data } = await dbClient.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
    if (!data) return null;
    const name = String(data.full_name || "").trim();
    const email = String(data.email || "").trim();
    return name || email || null;
  } catch {
    return null;
  }
}
async function recordSensitiveAuditEvent(deps, req, input) {
  try {
    const actor = req.authUser;
    const cleanCategory = VALID_AUDIT_CATEGORIES.has(input.category) ? input.category : "system";
    const cleanAction = String(input.action || "sensitive_change").trim().slice(0, 80);
    const cleanEntityType = String(input.entity_type || "record").trim().slice(0, 60);
    const cleanEntityId = input.entity_id ? String(input.entity_id).trim().slice(0, 120) : null;
    const cleanTargetUserId = input.target_user_id ? String(input.target_user_id).trim() : null;
    let cleanTargetLabel = input.target_label ? String(input.target_label).trim().slice(0, 160) : null;
    if (!cleanTargetLabel && cleanTargetUserId) {
      cleanTargetLabel = await resolveProfileLabel(deps, req, cleanTargetUserId);
    }
    const cleanSummary = String(input.summary || cleanAction).trim().slice(0, 500);
    const cleanDetails = sanitizeAuditDetails(input.details);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: crypto.randomUUID(),
      actor_id: actor?.id || null,
      actor_name: (actor?.full_name || actor?.email || "Administraci\xF3n SBL").trim().slice(0, 140),
      actor_email: actor?.email ? actor.email.trim().slice(0, 160) : null,
      actor_role: actor?.role || "system",
      category: cleanCategory,
      action: cleanAction,
      entity_type: cleanEntityType,
      entity_id: cleanEntityId,
      target_user_id: cleanTargetUserId,
      target_label: cleanTargetLabel,
      summary: cleanSummary,
      details: cleanDetails,
      created_at: nowIso
    };
    try {
      const dbClient = getDbClientForRequest(req, deps);
      const { error } = await dbClient.from("audit_logs").insert([
        {
          id: record.id,
          actor_id: record.actor_id,
          actor_name: record.actor_name,
          actor_email: record.actor_email,
          actor_role: record.actor_role,
          category: record.category,
          action: record.action,
          entity_type: record.entity_type,
          entity_id: record.entity_id,
          target_user_id: record.target_user_id,
          target_label: record.target_label,
          summary: record.summary,
          details: record.details,
          created_at: record.created_at
        }
      ]);
      if (!error) {
        auditMigrationPending = false;
        return;
      }
      if (isMissingRelationOrSchemaErr(error, "audit_logs")) {
        auditMigrationPending = true;
      } else {
        console.warn("[AuditLog] No se pudo persistir evento en Supabase:", error.message || error);
      }
    } catch (dbErr) {
      if (isMissingRelationOrSchemaErr(dbErr, "audit_logs")) {
        auditMigrationPending = true;
      } else {
        console.warn("[AuditLog] Error escribiendo audit_logs:", dbErr?.message || dbErr);
      }
    }
    memoryAuditLogs.unshift(record);
    if (memoryAuditLogs.length > MAX_MEMORY_AUDIT_LOGS) {
      memoryAuditLogs.length = MAX_MEMORY_AUDIT_LOGS;
    }
  } catch (err) {
    console.warn("[AuditLog] Error inesperado registrando auditor\xEDa:", err);
  }
}

// server/routes/staffMutationsRoutes.ts
var VALID_REQUEST_CATEGORIES = /* @__PURE__ */ new Set([
  "absence_justification",
  "regular_certificate",
  "payment_extension",
  "academic_inquiry",
  "certificate_request",
  "academic_consultation",
  "other"
]);
var VALID_REQUEST_STATUSES = /* @__PURE__ */ new Set([
  "pending",
  "in_review",
  "approved",
  "rejected"
]);
var REQUEST_STATUS_LABELS = {
  pending: "Pendiente",
  in_review: "En Revisi\xF3n",
  approved: "Aprobada",
  rejected: "Rechazada"
};
var REQUEST_CATEGORY_LABELS = {
  absence_justification: "Justificaci\xF3n de Inasistencia",
  regular_certificate: "Certificado de Alumno Regular",
  payment_extension: "Pr\xF3rroga / Convenio de Pago",
  academic_inquiry: "Consulta Acad\xE9mica o Secretar\xEDa",
  certificate_request: "Solicitud de Certificado",
  academic_consultation: "Consulta Acad\xE9mica / Docente",
  other: "Otra Solicitud"
};
var DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
function registerStaffMutationsRoutes(app, deps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireStaff: requireStaff2,
    requireAdmin: requireAdmin2,
    extractMissingColumnName: extractMissingColumnName2
  } = deps;
  app.post("/api/profile/progress", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const moduleId = typeof req.body?.module_id === "string" ? req.body.module_id.trim().slice(0, 120) : "";
      const completed = Boolean(req.body?.completed);
      if (!moduleId) {
        return res.status(400).json({ error: "Identificador de m\xF3dulo inv\xE1lido." });
      }
      const dbClient = getDbClientForRequest(req, deps);
      const { error } = await dbClient.from("user_progress").upsert(
        { user_id: req.authUser.id, module_id: moduleId, completed },
        { onConflict: "user_id,module_id" }
      );
      if (error) throw error;
      return res.json({ success: true });
    } catch (error) {
      console.error("Error guardando progreso del estudiante:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el progreso." });
    }
  });
  app.post("/api/requests", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const body = req.body || {};
      const category = typeof body.category === "string" ? body.category.trim() : "";
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 3e3) : "";
      const relatedModule = typeof body.related_module === "string" && body.related_module.trim() ? body.related_module.trim().slice(0, 140) : null;
      const relatedDate = typeof body.related_date === "string" && DATE_ISO_REGEX.test(body.related_date.trim()) ? body.related_date.trim() : null;
      const rawAttachment = typeof body.attachment_url === "string" && body.attachment_url.trim() ? body.attachment_url.trim().slice(0, 500) : null;
      if (!VALID_REQUEST_CATEGORIES.has(category)) {
        return res.status(400).json({ error: "Categor\xEDa de solicitud inv\xE1lida." });
      }
      if (subject.length < 4) {
        return res.status(400).json({ error: "Ingresa un asunto breve de al menos 4 caracteres." });
      }
      if (description.length < 10) {
        return res.status(400).json({ error: "Explica tu solicitud con al menos 10 caracteres." });
      }
      let safeAttachment = null;
      if (rawAttachment) {
        if (rawAttachment.startsWith("storage://")) {
          if (!rawAttachment.startsWith(`storage://${req.authUser.id}/`)) {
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
            return res.status(400).json({ error: "El enlace adjunto no es una URL v\xE1lida." });
          }
        }
      }
      const dbClient = getDbClientForRequest(req, deps);
      const { data, error } = await dbClient.from("student_requests").insert([
        {
          user_id: req.authUser.id,
          student_name: req.authUser.full_name || "Estudiante",
          category,
          subject,
          description,
          related_module: category === "absence_justification" ? relatedModule : null,
          related_date: category === "absence_justification" || category === "payment_extension" ? relatedDate : null,
          attachment_url: safeAttachment,
          status: "pending"
        }
      ]).select().single();
      if (error) throw error;
      return res.status(201).json({ success: true, request: data });
    } catch (error) {
      console.error("Error creando solicitud estudiantil:", error);
      return res.status(500).json({ error: error?.message || "No se pudo enviar la solicitud." });
    }
  });
  app.patch(
    "/api/staff/requests/:requestId",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const requestId = String(
          Array.isArray(req.params.requestId) ? req.params.requestId[0] : req.params.requestId || ""
        ).trim();
        if (!UUID_REGEX.test(requestId)) {
          return res.status(400).json({ error: "Identificador de solicitud inv\xE1lido." });
        }
        const newStatus = typeof req.body?.status === "string" ? req.body.status.trim() : "";
        if (!VALID_REQUEST_STATUSES.has(newStatus)) {
          return res.status(400).json({ error: "Estado de solicitud inv\xE1lido." });
        }
        const staffResponse = typeof req.body?.staff_response === "string" && req.body.staff_response.trim() ? req.body.staff_response.trim().slice(0, 2e3) : null;
        const alsoCreditAttendance = Boolean(req.body?.alsoCreditAttendance);
        const dbClient = getDbClientForRequest(req, deps);
        const { data: existingReq, error: fetchErr } = await dbClient.from("student_requests").select("*").eq("id", requestId).maybeSingle();
        if (fetchErr) throw fetchErr;
        if (!existingReq) {
          return res.status(404).json({ error: "Solicitud no encontrada." });
        }
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const { data: updatedReq, error: updateErr } = await dbClient.from("student_requests").update({
          status: newStatus,
          staff_response: staffResponse,
          reviewed_by: req.authUser.id,
          reviewed_at: nowIso,
          updated_at: nowIso
        }).eq("id", requestId).select().single();
        if (updateErr) throw updateErr;
        let attendanceCredited = false;
        if (alsoCreditAttendance && existingReq.category === "absence_justification" && existingReq.related_module && existingReq.related_date) {
          let studentYearLabel = "1\xB0 A\xF1o";
          try {
            const { data: studentProf } = await dbClient.from("profiles").select("year_level, current_group_level").eq("id", existingReq.user_id).maybeSingle();
            const yr = Number(studentProf?.current_group_level || studentProf?.year_level || 1);
            studentYearLabel = `${Math.min(6, Math.max(1, yr))}\xB0 A\xF1o`;
          } catch {
          }
          const { data: dupAtt } = await dbClient.from("attendance").select("id").eq("user_id", existingReq.user_id).eq("module", existingReq.related_module).eq("class_date", existingReq.related_date).maybeSingle();
          if (!dupAtt) {
            const parsedDateIso = DATE_ISO_REGEX.test(String(existingReq.related_date)) ? `${existingReq.related_date}T12:00:00.000Z` : nowIso;
            const { error: attErr } = await dbClient.from("attendance").insert([
              {
                user_id: existingReq.user_id,
                year: studentYearLabel,
                module: existingReq.related_module,
                class_date: existingReq.related_date,
                timestamp: parsedDateIso,
                source: "justified_request"
              }
            ]);
            if (!attErr) {
              attendanceCredited = true;
            }
          } else {
            attendanceCredited = true;
          }
        }
        try {
          const statusLabel = REQUEST_STATUS_LABELS[newStatus] || newStatus;
          const catLabel = REQUEST_CATEGORY_LABELS[existingReq.category] || existingReq.category;
          await dbClient.from("announcements").insert([
            {
              title: `Solicitud ${statusLabel}: ${existingReq.subject}`,
              content: staffResponse ? `Tu solicitud (${catLabel}) fue marcada como ${statusLabel}.

Respuesta: ${staffResponse}` : `Tu solicitud (${catLabel}) cambi\xF3 a estado: ${statusLabel}.`,
              type: newStatus === "rejected" ? "reminder" : "info",
              target_type: "student",
              target_id: existingReq.user_id,
              author: req.authUser.full_name || "Secretar\xEDa Acad\xE9mica"
            }
          ]);
        } catch {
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
            related_date: existingReq.related_date || null
          }
        });
        return res.json({
          success: true,
          request: updatedReq,
          attendanceCredited
        });
      } catch (error) {
        console.error("Error actualizando solicitud estudiantil:", error);
        return res.status(500).json({ error: error?.message || "No se pudo actualizar la solicitud." });
      }
    }
  );
  app.post(
    "/api/staff/attendance",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const targetUserId = typeof body.user_id === "string" ? body.user_id.trim() : "";
        const moduleName = typeof body.module === "string" ? body.module.trim().slice(0, 140) : "";
        const classDate = typeof body.class_date === "string" ? body.class_date.trim() : "";
        const yearStr = typeof body.year === "string" && body.year.trim() ? body.year.trim().slice(0, 40) : "2026";
        const source = typeof body.source === "string" && body.source.trim() ? body.source.trim().slice(0, 40) : "Manual";
        if (!UUID_REGEX.test(targetUserId) || !moduleName || !DATE_ISO_REGEX.test(classDate)) {
          return res.status(400).json({ error: "Datos de asistencia inv\xE1lidos (usuario, m\xF3dulo o fecha)." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const { data: existingRecord, error: checkErr } = await dbClient.from("attendance").select("id").eq("user_id", targetUserId).eq("class_date", classDate).eq("module", moduleName).maybeSingle();
        if (checkErr) throw checkErr;
        if (existingRecord) {
          return res.status(409).json({
            error: `Ya existe un registro de asistencia para "${moduleName}" el d\xEDa ${classDate}.`
          });
        }
        const { data, error } = await dbClient.from("attendance").insert([
          {
            user_id: targetUserId,
            year: yearStr,
            module: moduleName,
            class_date: classDate,
            source,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          }
        ]).select().single();
        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "attendance",
          action: "attendance_created",
          entity_type: "attendance",
          entity_id: data?.id || null,
          target_user_id: targetUserId,
          summary: `Asistencia registrada manualmente en "${moduleName}" (${classDate}).`,
          details: {
            module: moduleName,
            class_date: classDate,
            year: yearStr,
            source
          }
        });
        return res.status(201).json({ success: true, attendance: data });
      } catch (error) {
        console.error("Error registrando asistencia en staff API:", error);
        return res.status(500).json({ error: error?.message || "No se pudo registrar la asistencia." });
      }
    }
  );
  app.delete(
    "/api/staff/attendance/:attendanceId",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const attendanceId = String(
          Array.isArray(req.params.attendanceId) ? req.params.attendanceId[0] : req.params.attendanceId || ""
        ).trim();
        if (!attendanceId) {
          return res.status(400).json({ error: "Identificador de asistencia inv\xE1lido." });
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
          details: { attendance_id: attendanceId }
        });
        return res.json({ success: true });
      } catch (error) {
        console.error("Error eliminando asistencia:", error);
        return res.status(500).json({ error: error?.message || "No se pudo eliminar la asistencia." });
      }
    }
  );
  app.post(
    "/api/staff/announcements",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
        const content = typeof body.content === "string" ? body.content.trim().slice(0, 4e3) : "";
        const type = typeof body.type === "string" && body.type.trim() ? body.type.trim().slice(0, 40) : "info";
        const targetType = typeof body.target_type === "string" && body.target_type.trim() ? body.target_type.trim().slice(0, 40) : "global";
        const rawTargetId = typeof body.target_id === "string" && body.target_id.trim() ? body.target_id.trim().slice(0, 80) : null;
        if (!title || !content) {
          return res.status(400).json({ error: "El t\xEDtulo y el mensaje del comunicado son obligatorios." });
        }
        if (targetType === "student" && (!rawTargetId || !UUID_REGEX.test(rawTargetId))) {
          return res.status(400).json({ error: "Selecciona un estudiante v\xE1lido para el comunicado directo." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const { data, error } = await dbClient.from("announcements").insert([
          {
            title,
            content,
            type,
            author: req.authUser.full_name || "Direcci\xF3n Acad\xE9mica",
            target_type: targetType,
            target_id: targetType === "global" || targetType === "all" ? null : rawTargetId
          }
        ]).select().single();
        if (error) throw error;
        return res.status(201).json({ success: true, announcement: data });
      } catch (error) {
        console.error("Error creando comunicado:", error);
        return res.status(500).json({ error: error?.message || "No se pudo publicar el comunicado." });
      }
    }
  );
  app.delete(
    "/api/staff/announcements/:announcementId",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const announcementId = String(
          Array.isArray(req.params.announcementId) ? req.params.announcementId[0] : req.params.announcementId || ""
        ).trim();
        if (!announcementId) {
          return res.status(400).json({ error: "Identificador de comunicado inv\xE1lido." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("announcements").delete().eq("id", announcementId);
        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "system",
          action: "announcement_deleted",
          entity_type: "announcement",
          entity_id: announcementId,
          summary: `Comunicado #${announcementId} eliminado por administraci\xF3n/docencia.`,
          details: { announcement_id: announcementId }
        });
        return res.json({ success: true });
      } catch (error) {
        console.error("Error eliminando comunicado:", error);
        return res.status(500).json({ error: error?.message || "No se pudo eliminar el comunicado." });
      }
    }
  );
  app.patch(
    "/api/staff/students/:studentId/module-index",
    strictAdminLimiter,
    requireAuth2,
    requireStaff2,
    async (req, res) => {
      try {
        const studentId = String(
          Array.isArray(req.params.studentId) ? req.params.studentId[0] : req.params.studentId || ""
        ).trim();
        const nextIndex = Number(req.body?.current_module_index);
        if (!UUID_REGEX.test(studentId) || !Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex > 24) {
          return res.status(400).json({ error: "Datos inv\xE1lidos para actualizar el m\xF3dulo en curso." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("profiles").update({ current_module_index: nextIndex, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", studentId);
        if (error) {
          if (extractMissingColumnName2(error) === "updated_at") {
            const retry = await dbClient.from("profiles").update({ current_module_index: nextIndex }).eq("id", studentId);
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
          summary: `\xCDndice de m\xF3dulo actual del alumno ajustado a m\xF3dulo #${nextIndex + 1}.`,
          details: { current_module_index: nextIndex }
        });
        return res.json({ success: true, current_module_index: nextIndex });
      } catch (error) {
        console.error("Error actualizando \xEDndice modular:", error);
        return res.status(500).json({ error: error?.message || "No se pudo actualizar el \xEDndice modular." });
      }
    }
  );
  app.post(
    "/api/admin/finances/income",
    strictAdminLimiter,
    requireAuth2,
    requireAdmin2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const itemName = typeof body.item_name === "string" ? body.item_name.trim().slice(0, 200) : "";
        const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 80) : "Mensualidad";
        const amount = Number(body.amount);
        const rawUserId = typeof body.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : null;
        if (!itemName) {
          return res.status(400).json({ error: "La descripci\xF3n del ingreso es obligatoria." });
        }
        if (!Number.isFinite(amount) || amount < 0 || amount > 5e7) {
          return res.status(400).json({ error: "Monto de ingreso inv\xE1lido." });
        }
        if (rawUserId && !UUID_REGEX.test(rawUserId)) {
          return res.status(400).json({ error: "Alumno seleccionado inv\xE1lido." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        let schemaWarning;
        let { error } = await dbClient.from("payments").insert([
          {
            user_id: rawUserId,
            item_name: itemName,
            amount: Math.round(amount),
            category,
            status: "paid",
            updated_at: nowIso
          }
        ]);
        if (error) {
          const msg = String(error.message || "").toLowerCase();
          if (msg.includes("amount") || msg.includes("category") || msg.includes("column")) {
            const retry = await dbClient.from("payments").insert([
              {
                user_id: rawUserId,
                item_name: itemName,
                status: "paid",
                updated_at: nowIso
              }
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
          summary: `Ingreso registrado en tesorer\xEDa: "${itemName}" por $${Math.round(amount).toLocaleString("es-CL")} CLP (${category}).`,
          details: {
            item_name: itemName,
            category,
            amount_clp: Math.round(amount),
            user_id: rawUserId
          }
        });
        return res.status(201).json({ success: true, schemaWarning });
      } catch (error) {
        const msg = String(error?.message || "");
        if (msg.toLowerCase().includes("user_id") && msg.toLowerCase().includes("null")) {
          return res.status(400).json({
            error: 'Selecciona un alumno para este ingreso o registra totales institucionales generales en la pesta\xF1a "Hist\xF3rico".'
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
    requireAuth2,
    requireAdmin2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const description = typeof body.description === "string" ? body.description.trim().slice(0, 220) : "";
        const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 80) : "Operacional";
        const amount = Number(body.amount);
        const year = Number(body.year) || (/* @__PURE__ */ new Date()).getFullYear();
        const dateStr = typeof body.date === "string" && DATE_ISO_REGEX.test(body.date.trim()) ? body.date.trim() : (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        if (!description) {
          return res.status(400).json({ error: "La descripci\xF3n del egreso es obligatoria." });
        }
        if (!Number.isFinite(amount) || amount < 0 || amount > 5e7) {
          return res.status(400).json({ error: "Monto de egreso inv\xE1lido." });
        }
        const finalDescription = description.includes(String(year)) ? description : `${description} ${year}`;
        const dbClient = getDbClientForRequest(req, deps);
        let schemaWarning;
        let { error } = await dbClient.from("expenses").insert([
          {
            description: finalDescription,
            amount: Math.round(amount),
            category,
            date: dateStr,
            year
          }
        ]);
        if (error) {
          const msg = String(error.message || "").toLowerCase();
          if (msg.includes("amount") || msg.includes("category") || msg.includes("column")) {
            const retry = await dbClient.from("expenses").insert([
              {
                description: finalDescription,
                date: dateStr,
                year
              }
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
          summary: `Egreso registrado en tesorer\xEDa: "${finalDescription}" por $${Math.round(amount).toLocaleString("es-CL")} CLP (${category}).`,
          details: {
            description: finalDescription,
            category,
            amount_clp: Math.round(amount),
            date: dateStr,
            year
          }
        });
        return res.status(201).json({ success: true, schemaWarning });
      } catch (error) {
        console.error("Error registrando gasto:", error);
        return res.status(500).json({ error: error?.message || "Error al registrar gasto." });
      }
    }
  );
  app.post(
    "/api/admin/finances/history",
    strictAdminLimiter,
    requireAuth2,
    requireAdmin2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const year = Number(body.year);
        const totalIncome = Number(body.total_income ?? 0);
        const totalExpense = Number(body.total_expense ?? 0);
        const totalStudents = Number(body.total_students ?? 0);
        const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1e3) : "";
        if (!Number.isInteger(year) || year < 1990 || year > 2100) {
          return res.status(400).json({ error: "A\xF1o de registro hist\xF3rico inv\xE1lido." });
        }
        if (!Number.isFinite(totalIncome) || totalIncome < 0 || !Number.isFinite(totalExpense) || totalExpense < 0) {
          return res.status(400).json({ error: "Montos hist\xF3ricos inv\xE1lidos." });
        }
        const dbClient = getDbClientForRequest(req, deps);
        const { error } = await dbClient.from("historical_data").insert([
          {
            year,
            total_income: Math.round(totalIncome),
            total_expense: Math.round(totalExpense),
            total_students: Math.max(0, Math.round(totalStudents)),
            notes: notes || null
          }
        ]);
        if (error) throw error;
        await recordSensitiveAuditEvent(deps, req, {
          category: "payments",
          action: "finance_history_created",
          entity_type: "historical_data",
          summary: `Registro hist\xF3rico ${year} guardado (Ingresos: $${Math.round(totalIncome).toLocaleString("es-CL")}, Egresos: $${Math.round(totalExpense).toLocaleString("es-CL")}).`,
          details: {
            year,
            total_income: Math.round(totalIncome),
            total_expense: Math.round(totalExpense),
            total_students: Math.max(0, Math.round(totalStudents))
          }
        });
        return res.status(201).json({ success: true });
      } catch (error) {
        console.error("Error guardando registro hist\xF3rico:", error);
        return res.status(500).json({ error: error?.message || "Error al guardar registro hist\xF3rico." });
      }
    }
  );
}

// server/routes/bibleRoutes.ts
var BibleLRUCache = class {
  constructor(maxItems = 200) {
    this.cache = /* @__PURE__ */ new Map();
    this.maxItems = maxItems;
  }
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }
  set(key, value, ttlMs) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxItems) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== void 0) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
};
function registerBibleRoutes(app, deps) {
  const { bibleLimiter, bibleSearchLimiter } = deps;
  const bibleCache = new BibleLRUCache(200);
  const inflightBibleRequests = /* @__PURE__ */ new Map();
  async function fetchFromApiBible(endpointPath, timeoutMs = 1e4) {
    const apiKey = process.env.API_BIBLE_KEY;
    if (!apiKey || apiKey.trim() === "") {
      const err = new Error("La clave de API.Bible (API_BIBLE_KEY) no est\xE1 configurada en las variables de entorno del servidor.");
      err.code = "KEY_MISSING";
      err.status = 503;
      throw err;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`https://rest.api.bible/v1${endpointPath}`, {
        headers: {
          "api-key": apiKey.trim(),
          "Accept": "application/json"
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!response.ok) {
        const err = new Error(`API.Bible respondi\xF3 con estado ${response.status}`);
        err.httpStatus = response.status;
        if (response.status === 401 || response.status === 403) {
          err.code = "UNAUTHORIZED";
          err.status = response.status;
          err.message = "Clave de API.Bible no v\xE1lida o sin autorizaci\xF3n para este recurso.";
        } else if (response.status === 429) {
          err.code = "QUOTA_EXCEEDED";
          err.status = 429;
          err.message = "Se ha alcanzado la cuota de consultas de API.Bible. Intente m\xE1s tarde.";
        } else if (response.status === 404) {
          err.code = "NOT_FOUND";
          err.status = 404;
          err.message = "El recurso solicitado no existe en API.Bible.";
        } else {
          err.code = "API_ERROR";
          err.status = response.status;
          err.message = `Error en el servicio de API.Bible (${response.status}).`;
        }
        throw err;
      }
      return await response.json();
    } catch (error) {
      clearTimeout(timer);
      if (error.name === "AbortError") {
        const err = new Error("Tiempo de espera agotado al conectar con API.Bible.");
        err.code = "UNAVAILABLE";
        err.status = 504;
        throw err;
      }
      if (!error.code) {
        error.code = "UNAVAILABLE";
        error.status = 502;
        error.message = "El servicio de API.Bible no se encuentra disponible temporalmente.";
      }
      throw error;
    }
  }
  async function fetchBibleCached(cacheKey, ttlMs, fetcher) {
    const cached = bibleCache.get(cacheKey);
    if (cached !== null) {
      return cached;
    }
    if (inflightBibleRequests.has(cacheKey)) {
      return inflightBibleRequests.get(cacheKey);
    }
    const promise = fetcher().then((data) => {
      bibleCache.set(cacheKey, data, ttlMs);
      return data;
    }).finally(() => {
      inflightBibleRequests.delete(cacheKey);
    });
    inflightBibleRequests.set(cacheKey, promise);
    return promise;
  }
  app.get("/api/bible/versions", bibleLimiter, async (_req, res) => {
    const cacheKey = "versions:spa";
    const TTL_VERSIONS = 24 * 60 * 60 * 1e3;
    try {
      const data = await fetchBibleCached(cacheKey, TTL_VERSIONS, async () => {
        const raw = await fetchFromApiBible("/bibles?language=spa&include-full-details=true");
        const list = Array.isArray(raw?.data) ? raw.data : [];
        return list.map((v) => ({
          id: String(v.id || ""),
          abbreviation: String(v.abbreviationLocal || v.abbreviation || v.id || ""),
          abbreviationLocal: v.abbreviationLocal ? String(v.abbreviationLocal) : void 0,
          name: String(v.nameLocal || v.name || ""),
          nameLocal: v.nameLocal ? String(v.nameLocal) : void 0,
          language: String(v.language?.id || "spa"),
          description: String(v.description || ""),
          copyright: String(v.copyright || "")
        })).filter((v) => v.id);
      });
      res.json({ versions: data });
    } catch (error) {
      console.error("Error en /api/bible/versions:", error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener versiones de la Biblia."
      });
    }
  });
  app.get("/api/bible/books", bibleLimiter, async (req, res) => {
    const bibleId = req.query.bibleId;
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;
    if (!bibleId || !safeIdRegex.test(bibleId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "El par\xE1metro bibleId es requerido y debe ser un identificador v\xE1lido."
      });
    }
    const cacheKey = `books:${bibleId}`;
    const TTL_BOOKS = 24 * 60 * 60 * 1e3;
    try {
      const data = await fetchBibleCached(cacheKey, TTL_BOOKS, async () => {
        const raw = await fetchFromApiBible(`/bibles/${encodeURIComponent(bibleId)}/books?include-chapters=true`);
        const list = Array.isArray(raw?.data) ? raw.data : [];
        return list.map((b) => ({
          id: String(b.id || ""),
          name: String(b.name || b.nameLong || b.id || ""),
          abbreviation: String(b.abbreviation || b.id || ""),
          chapters: Array.isArray(b.chapters) ? b.chapters.map((c) => ({
            id: String(c.id || ""),
            number: String(c.number || "")
          })).filter((c) => c.id && c.number !== "intro") : []
        })).filter((b) => b.id);
      });
      res.json({ books: data });
    } catch (error) {
      console.error(`Error en /api/bible/books (${bibleId}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener libros de la Biblia."
      });
    }
  });
  app.get("/api/bible/chapter", bibleLimiter, async (req, res) => {
    const bibleId = req.query.bibleId;
    const chapterId = req.query.chapterId;
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;
    const safeChapterIdRegex = /^[a-zA-Z0-9_.-]{1,64}$/;
    if (!bibleId || !safeIdRegex.test(bibleId) || !chapterId || !safeChapterIdRegex.test(chapterId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "Los par\xE1metros bibleId y chapterId son requeridos y deben ser v\xE1lidos."
      });
    }
    const cacheKey = `chapter:${bibleId}:${chapterId}`;
    const TTL_CHAPTER = 6 * 60 * 60 * 1e3;
    try {
      const data = await fetchBibleCached(cacheKey, TTL_CHAPTER, async () => {
        const endpoint = `/bibles/${encodeURIComponent(bibleId)}/chapters/${encodeURIComponent(chapterId)}?content-type=text&include-notes=false&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true`;
        const raw = await fetchFromApiBible(endpoint);
        const ch = raw?.data || {};
        return {
          id: String(ch.id || chapterId),
          reference: String(ch.reference || ""),
          content: String(ch.content || ""),
          verseCount: typeof ch.verseCount === "number" ? ch.verseCount : 0,
          copyright: String(ch.copyright || ""),
          next: ch.next ? { id: String(ch.next.id || ""), number: String(ch.next.number || "") } : null,
          previous: ch.previous ? { id: String(ch.previous.id || ""), number: String(ch.previous.number || "") } : null
        };
      });
      res.json(data);
    } catch (error) {
      console.error(`Error en /api/bible/chapter (${bibleId}/${chapterId}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener el cap\xEDtulo de la Biblia."
      });
    }
  });
  app.get("/api/bible/search", bibleSearchLimiter, async (req, res) => {
    const bibleId = req.query.bibleId;
    const rawQuery = (req.query.query || "").trim();
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;
    if (!bibleId || !safeIdRegex.test(bibleId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "El par\xE1metro bibleId es requerido y debe ser un identificador v\xE1lido."
      });
    }
    if (!rawQuery || rawQuery.length < 3 || rawQuery.length > 80) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "La consulta de b\xFAsqueda debe tener entre 3 y 80 caracteres."
      });
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 20);
    const offset = Math.min(Math.max(parseInt(req.query.offset) || 0, 0), 1e3);
    const cacheKey = `search:${bibleId}:${rawQuery}:${limit}:${offset}`;
    const TTL_SEARCH = 15 * 60 * 1e3;
    try {
      const data = await fetchBibleCached(cacheKey, TTL_SEARCH, async () => {
        const endpoint = `/bibles/${encodeURIComponent(bibleId)}/search?query=${encodeURIComponent(rawQuery)}&limit=${limit}&offset=${offset}&sort=relevance&fuzziness=AUTO`;
        const raw = await fetchFromApiBible(endpoint);
        const s = raw?.data || {};
        const verses = Array.isArray(s.verses) ? s.verses.map((v) => ({
          id: String(v.id || ""),
          bookId: String(v.bookId || ""),
          chapterId: String(v.chapterId || ""),
          reference: String(v.reference || ""),
          text: String(v.text || "")
        })) : [];
        const passages = Array.isArray(s.passages) ? s.passages.map((p) => ({
          id: String(p.id || ""),
          bookId: String(p.bookId || ""),
          chapterId: String(p.chapterId || ""),
          reference: String(p.reference || ""),
          content: String(p.content || ""),
          verseCount: typeof p.verseCount === "number" ? p.verseCount : 0
        })) : [];
        return {
          query: rawQuery,
          total: typeof s.total === "number" ? s.total : verses.length + passages.length,
          verseCount: typeof s.verseCount === "number" ? s.verseCount : verses.length,
          limit,
          offset,
          verses,
          passages
        };
      });
      res.json(data);
    } catch (error) {
      console.error(`Error en /api/bible/search (${bibleId}/${rawQuery}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al realizar la b\xFAsqueda b\xEDblica."
      });
    }
  });
}

// server/routes/generalAdminRoutes.ts
function registerGeneralAdminRoutes(app, deps) {
  const {
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireStaff: requireStaff2,
    requireAdmin: requireAdmin2,
    requireGeneralAdmin: requireGeneralAdmin2,
    getSupabaseUrl: getSupabaseUrl2,
    hasSupabaseAdminConfig: hasSupabaseAdminConfig2,
    getSupabaseAdmin: getSupabaseAdmin2,
    getSupabaseAnonServerClient: getSupabaseAnonServerClient2,
    extractMissingColumnName: extractMissingColumnName2,
    isEnvGeneralAdminEmail: isEnvGeneralAdminEmail2,
    mutateProfileWithFallback: mutateProfileWithFallback2,
    defaultInstitutionalSettings,
    loadInstitutionalSettingsFromDb: loadInstitutionalSettingsFromDb2,
    setMaintenanceOverride,
    setInstitutionalSettingsCache,
    getMemoryFallbackLabels
  } = deps;
  async function findAllGeneralAdminIds() {
    const ids = /* @__PURE__ */ new Set();
    if (!getSupabaseUrl2()) return [];
    const client = hasSupabaseAdminConfig2() ? getSupabaseAdmin2() : getSupabaseAnonServerClient2();
    try {
      let profileAdminsRes = await client.from("profiles").select("id, role, is_general_admin, email").ilike("role", "admin");
      if (profileAdminsRes.error && extractMissingColumnName2(profileAdminsRes.error)) {
        profileAdminsRes = await client.from("profiles").select("id, role, is_general_admin").ilike("role", "admin");
      }
      if (!profileAdminsRes.error && Array.isArray(profileAdminsRes.data)) {
        for (const row of profileAdminsRes.data) {
          if (Boolean(row.is_general_admin) || isEnvGeneralAdminEmail2(row.email)) {
            ids.add(row.id);
          }
        }
      }
    } catch {
    }
    if (hasSupabaseAdminConfig2()) {
      try {
        const supabaseAdmin = getSupabaseAdmin2();
        const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 500 });
        for (const u of listData?.users || []) {
          if (u.app_metadata?.is_general_admin === true || isEnvGeneralAdminEmail2(u.email)) {
            ids.add(u.id);
          }
        }
      } catch {
      }
    }
    return Array.from(ids);
  }
  app.get("/api/admin/general-admin-ids", requireAuth2, requireStaff2, async (req, res) => {
    try {
      const ids = await findAllGeneralAdminIds();
      return res.json({
        ids,
        hasAnyGeneralAdmin: ids.length > 0,
        viewerRole: req.authUser?.role || null,
        viewerIsGeneralAdmin: Boolean(req.authUser?.is_general_admin)
      });
    } catch (error) {
      return res.status(500).json({ error: error?.message || "No se pudo consultar el listado." });
    }
  });
  app.post("/api/general-admin/claim", strictAdminLimiter, requireAuth2, requireAdmin2, async (req, res) => {
    try {
      if (!hasSupabaseAdminConfig2()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY para activar el Administrador General."
        });
      }
      const existingIds = await findAllGeneralAdminIds();
      if (existingIds.length > 0 && !existingIds.includes(req.authUser.id)) {
        return res.status(403).json({
          error: "Ya existe un Administrador General configurado. Solic\xEDtale que te asigne permisos desde Administraci\xF3n."
        });
      }
      const supabaseAdmin = getSupabaseAdmin2();
      const { data: authLookup } = await supabaseAdmin.auth.admin.getUserById(req.authUser.id);
      if (authLookup?.user) {
        await supabaseAdmin.auth.admin.updateUserById(req.authUser.id, {
          app_metadata: {
            ...authLookup.user.app_metadata || {},
            is_general_admin: true
          }
        });
      }
      await mutateProfileWithFallback2(
        supabaseAdmin,
        "update",
        { is_general_admin: true, updated_at: (/* @__PURE__ */ new Date()).toISOString() },
        req.authUser.id
      );
      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "general_admin_claimed",
        entity_type: "profile",
        entity_id: req.authUser.id,
        target_user_id: req.authUser.id,
        target_label: req.authUser.full_name || req.authUser.email,
        summary: `Perfil Administrador General activado por ${req.authUser.full_name || req.authUser.email}.`
      });
      return res.json({ success: true });
    } catch (error) {
      console.error("Error reclamando Administrador General:", error);
      return res.status(500).json({ error: error?.message || "No se pudo activar el perfil de Administrador General." });
    }
  });
  app.delete("/api/general-admin/students/:userId", strictAdminLimiter, requireAuth2, requireGeneralAdmin2, async (req, res) => {
    try {
      const targetUserId = String(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId || "");
      if (!UUID_REGEX.test(targetUserId)) {
        return res.status(400).json({ error: "Identificador de alumno inv\xE1lido." });
      }
      if (targetUserId === req.authUser.id) {
        return res.status(400).json({ error: "No puedes eliminar tu propia cuenta." });
      }
      if (!hasSupabaseAdminConfig2()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets para eliminar estudiantes."
        });
      }
      const supabaseAdmin = getSupabaseAdmin2();
      const { data: targetProfile, error: targetErr } = await supabaseAdmin.from("profiles").select("id, role, full_name, email").eq("id", targetUserId).maybeSingle();
      if (targetErr) throw targetErr;
      if (!targetProfile) {
        return res.status(404).json({ error: "Alumno no encontrado." });
      }
      if (String(targetProfile.role || "").toLowerCase() !== "student") {
        return res.status(403).json({
          error: "Por seguridad, esta herramienta solo permite eliminar cuentas con rol Estudiante."
        });
      }
      const userTables = [
        { table: "attendance", col: "user_id" },
        { table: "grades", col: "user_id" },
        { table: "payments", col: "user_id" },
        { table: "user_progress", col: "user_id" },
        { table: "student_module_progress", col: "user_id" },
        { table: "student_requests", col: "user_id" },
        { table: "community_comments", col: "author_id" },
        { table: "community_posts", col: "author_id" },
        { table: "activity_logs", col: "user_id" },
        { table: "verifiable_certificates", col: "student_id" }
      ];
      for (const spec of userTables) {
        try {
          await supabaseAdmin.from(spec.table).delete().eq(spec.col, targetUserId);
        } catch {
        }
      }
      const { error: profDelErr } = await supabaseAdmin.from("profiles").delete().eq("id", targetUserId);
      if (profDelErr) throw profDelErr;
      const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
      if (authDelErr && !String(authDelErr.message || "").toLowerCase().includes("not found")) {
        console.warn("[GeneralAdmin Delete] Perfil eliminado pero Auth devolvi\xF3:", authDelErr.message);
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
          deleted_name: targetProfile.full_name || null
        }
      });
      return res.json({
        success: true,
        deletedStudentName: deletedName
      });
    } catch (error) {
      console.error("Error eliminando estudiante:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar al estudiante." });
    }
  });
  app.put("/api/general-admin/maintenance", strictAdminLimiter, requireAuth2, requireGeneralAdmin2, async (req, res) => {
    try {
      const body = req.body || {};
      const maintenanceMode = Boolean(body.maintenance_mode);
      const rawMessage = typeof body.maintenance_message === "string" ? body.maintenance_message.trim().slice(0, 500) : "";
      const rawVerse = typeof body.maintenance_verse === "string" ? body.maintenance_verse.trim().slice(0, 300) : "";
      const maintenanceMessage = rawMessage || defaultInstitutionalSettings.maintenance_message;
      const maintenanceVerse = rawVerse || defaultInstitutionalSettings.maintenance_verse;
      const currentLoaded = await loadInstitutionalSettingsFromDb2(true);
      const nextSettings = {
        ...currentLoaded.settings,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        maintenance_verse: maintenanceVerse,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      setMaintenanceOverride({
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        maintenance_verse: maintenanceVerse
      });
      const dbClient = getDbClientForRequest(req, deps);
      let persistedInDb = false;
      try {
        const { error } = await dbClient.from("institutional_settings").upsert(
          {
            id: "default",
            maintenance_mode: maintenanceMode,
            maintenance_message: maintenanceMessage,
            maintenance_verse: maintenanceVerse,
            updated_by: req.authUser.id,
            updated_at: nextSettings.updated_at
          },
          { onConflict: "id" }
        );
        if (!error) {
          persistedInDb = true;
        } else if (!extractMissingColumnName2(error)) {
          throw error;
        }
      } catch (dbErr) {
        const code = String(dbErr?.code || "");
        const msg = String(dbErr?.message || "").toLowerCase();
        if (code !== "42P01" && code !== "PGRST204" && code !== "42703" && !msg.includes("column")) {
          throw dbErr;
        }
      }
      setInstitutionalSettingsCache({
        settings: nextSettings,
        migrationPending: !persistedInDb,
        expiresAt: Date.now() + 60 * 1e3
      });
      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "maintenance_mode_updated",
        entity_type: "institutional_settings",
        entity_id: "default",
        target_label: maintenanceMode ? "Mantenci\xF3n Activada" : "Web P\xFAblica",
        summary: `Modo mantenci\xF3n ${maintenanceMode ? "ACTIVADO (web restringida)" : "DESACTIVADO (web p\xFAblica)"}.`,
        details: {
          maintenance_mode: maintenanceMode,
          persisted_in_db: persistedInDb
        }
      });
      return res.json({
        success: true,
        settings: nextSettings,
        persistedInDb
      });
    } catch (error) {
      console.error("Error actualizando modo mantenci\xF3n:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el modo mantenci\xF3n." });
    }
  });
  app.get("/api/admin/schema-health", requireAuth2, requireStaff2, async (req, res) => {
    try {
      const client = getDbClientForRequest(req, deps);
      const probes = [
        { id: "general_admin", label: "Rol Administrador General", table: "profiles", column: "is_general_admin", category: "Seguridad" },
        { id: "site_cms_config", label: "CMS y textos autoadministrables", table: "institutional_settings", column: "site_cms_config", category: "Sistema" },
        { id: "maintenance_mode", label: "Modo Mantenci\xF3n Web persistente", table: "institutional_settings", column: "maintenance_mode", category: "Sistema" },
        { id: "rotation_schedule", label: "Cronograma de Rotaci\xF3n Anual", table: "institutional_settings", column: "annual_rotation_schedule", category: "Acad\xE9mico" },
        { id: "chat_polls_col", label: "Columna de encuestas en chat", table: "community_posts", column: "poll_data", category: "Comunidad" },
        { id: "chat_polls_votes", label: "Tabla de votos de encuestas", table: "community_poll_votes", column: "id", category: "Comunidad" },
        { id: "financial_agreements", label: "Becas, descuentos y convenios", table: "student_financial_agreements", column: "id", category: "Finanzas" },
        { id: "module_playlists", label: "Cat\xE1logo de playlists por ciclo", table: "module_playlists", column: "module_id", category: "Clases" },
        { id: "academic_cycles", label: "Ciclos acad\xE9micos configurables", table: "academic_cycles", column: "year", category: "Clases" },
        { id: "admissions_tracking", label: "Admisi\xF3n V2 (seguimiento y firma)", table: "admissions_applications", column: "tracking_code", category: "Admisi\xF3n" },
        { id: "academic_validations", label: "Convalidaciones de ramos", table: "academic_validations", column: "id", category: "Acad\xE9mico" },
        { id: "verifiable_certificates", label: "Certificados verificables QR", table: "verifiable_certificates", column: "id", category: "Acad\xE9mico" },
        { id: "audit_logs", label: "Historial de auditor\xEDa sensible", table: "audit_logs", column: "id", category: "Seguridad" },
        { id: "push_subscriptions", label: "Notificaciones Push en celular/PC", table: "push_subscriptions", column: "id", category: "Notificaciones" },
        { id: "calendar_events", label: "Calendario acad\xE9mico por nivel", table: "calendar_events", column: "id", category: "Acad\xE9mico" }
      ];
      const checks = await Promise.all(
        probes.map(async (probe) => {
          try {
            const { error } = await client.from(probe.table).select(probe.column).limit(1);
            if (!error) {
              return { ...probe, ok: true, detail: "Operativo en Supabase" };
            }
            const msg = String(error.message || "").toLowerCase();
            const code = String(error.code || "");
            const missing = code === "42P01" || code === "PGRST204" || code === "42703" || msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("column");
            return {
              ...probe,
              ok: false,
              detail: missing ? "Pendiente de ejecutar script SQL" : error.message || "Error al verificar"
            };
          } catch (err) {
            return {
              ...probe,
              ok: false,
              detail: err?.message || "No se pudo consultar"
            };
          }
        })
      );
      const memoryFallbacksActive = getMemoryFallbackLabels();
      return res.json({
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        allHealthy: checks.every((c) => c.ok) && memoryFallbacksActive.length === 0,
        checks,
        memoryFallbacksActive
      });
    } catch (error) {
      console.error("Error verificando salud SQL:", error);
      return res.status(500).json({ error: "No se pudo verificar el estado de la base de datos." });
    }
  });
  app.get("/api/general-admin/backup-export", strictAdminLimiter, requireAuth2, requireGeneralAdmin2, async (req, res) => {
    try {
      if (!hasSupabaseAdminConfig2()) {
        return res.status(503).json({
          error: "El respaldo integral requiere SUPABASE_SERVICE_ROLE_KEY configurada en el servidor."
        });
      }
      const supabaseAdmin = getSupabaseAdmin2();
      const [
        profilesRes,
        gradesRes,
        paymentsRes,
        agreementsRes,
        validationsRes,
        settingsRes,
        admissionsRes
      ] = await Promise.all([
        supabaseAdmin.from("profiles").select("*").order("full_name", { ascending: true }),
        supabaseAdmin.from("grades").select("*").order("date", { ascending: false }),
        supabaseAdmin.from("payments").select("*"),
        supabaseAdmin.from("student_financial_agreements").select("*"),
        supabaseAdmin.from("academic_validations").select("*"),
        supabaseAdmin.from("institutional_settings").select("*"),
        supabaseAdmin.from("admissions_applications").select("*").order("created_at", { ascending: false })
      ]);
      try {
        await supabaseAdmin.from("user_activity").insert([
          {
            user_id: req.authUser.id,
            user_name: req.authUser?.full_name || req.authUser?.email || "Administrador General",
            activity_type: "report",
            details: "Descarga de respaldo institucional JSON completo.",
            created_at: (/* @__PURE__ */ new Date()).toISOString()
          }
        ]);
      } catch {
      }
      await recordSensitiveAuditEvent(deps, req, {
        category: "system",
        action: "backup_exported",
        entity_type: "backup",
        summary: `Respaldo institucional JSON completo descargado (${(profilesRes.data || []).length} perfiles).`,
        details: {
          profiles_count: (profilesRes.data || []).length,
          grades_count: (gradesRes.data || []).length,
          payments_count: (paymentsRes.data || []).length
        }
      });
      return res.json({
        version: "2.0",
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        exportedBy: req.authUser?.full_name || req.authUser?.email || req.authUser?.id,
        data: {
          institutional_settings: settingsRes.data || [],
          profiles: profilesRes.data || [],
          grades: gradesRes.data || [],
          payments: paymentsRes.data || [],
          student_financial_agreements: agreementsRes.data || [],
          academic_validations: validationsRes.data || [],
          admissions_applications: admissionsRes.data || []
        }
      });
    } catch (error) {
      console.error("Error exportando respaldo institucional:", error);
      return res.status(500).json({ error: error?.message || "No se pudo generar el respaldo." });
    }
  });
}

// server/routes/calendarAndPushRoutes.ts
import crypto2 from "crypto";
import * as webpushModule from "web-push";
var webpush = webpushModule.default ?? webpushModule;
var VALID_CALENDAR_CATEGORIES = /* @__PURE__ */ new Set([
  "class",
  "exam",
  "assignment",
  "payment",
  "special",
  "holiday"
]);
var DATE_ISO_REGEX2 = /^\d{4}-\d{2}-\d{2}$/;
var TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
function sanitizePushPreferences(raw) {
  return {
    calendar: raw?.calendar !== false,
    announcements: raw?.announcements !== false,
    academic: raw?.academic !== false,
    chat: raw?.chat !== false
  };
}
function isValidPushEndpointUrl(endpointRaw) {
  if (typeof endpointRaw !== "string") return null;
  const trimmed = endpointRaw.trim();
  if (!trimmed || trimmed.length > 2e3) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "::1" || host.endsWith(".local") || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
function maskPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    const tail = u.pathname.slice(-8);
    return `${u.hostname}/\u2026${tail}`;
  } catch {
    return "Dispositivo web";
  }
}
function inferDeviceLabel(uaRaw, customLabelRaw) {
  if (typeof customLabelRaw === "string" && customLabelRaw.trim()) {
    return customLabelRaw.trim().slice(0, 60);
  }
  const ua = String(uaRaw || "").toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "iPhone / iPad";
  if (/android/.test(ua)) return "Android";
  if (/mac os x|macintosh/.test(ua)) return "Mac";
  if (/windows/.test(ua)) return "Windows PC";
  if (/linux/.test(ua)) return "Linux";
  return "Navegador Web";
}
function registerCalendarAndPushRoutes(app, deps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireStaff: requireStaff2,
    hasSupabaseAdminConfig: hasSupabaseAdminConfig2,
    getSupabaseAdmin: getSupabaseAdmin2
  } = deps;
  const inMemoryCalendarEvents = /* @__PURE__ */ new Map();
  const inMemoryDeletedCalendarIds = /* @__PURE__ */ new Set();
  const inMemoryPushSubscriptions = /* @__PURE__ */ new Map();
  let cachedVapidKeys = null;
  const normalizeVapidSubject = (raw) => {
    const cleaned = String(raw || "").trim().replace(/^['"]|['"]$/g, "").trim();
    if (/^(mailto:|https:\/\/)/i.test(cleaned)) return cleaned;
    return "mailto:contacto@seminariologos.cl";
  };
  const sanitizeVapidKey = (raw) => String(raw || "").trim().replace(/^['"]|['"]$/g, "").trim();
  async function getOrInitVapidConfig() {
    const envPublic = sanitizeVapidKey(process.env.VAPID_PUBLIC_KEY);
    const envPrivate = sanitizeVapidKey(process.env.VAPID_PRIVATE_KEY);
    const envSubject = normalizeVapidSubject(process.env.VAPID_SUBJECT);
    if (envPublic && envPrivate) {
      try {
        webpush.setVapidDetails(envSubject, envPublic, envPrivate);
        return {
          publicKey: envPublic,
          privateKey: envPrivate,
          subject: envSubject,
          migrationPending: false,
          ephemeralKeys: false
        };
      } catch (err) {
        console.warn("[WebPush VAPID] Variables VAPID de entorno inv\xE1lidas, usando respaldo:", err);
      }
    }
    if (cachedVapidKeys) {
      try {
        webpush.setVapidDetails(
          cachedVapidKeys.subject,
          cachedVapidKeys.publicKey,
          cachedVapidKeys.privateKey
        );
        return cachedVapidKeys;
      } catch {
        cachedVapidKeys = null;
      }
    }
    let migrationPending = false;
    if (hasSupabaseAdminConfig2()) {
      try {
        const supabaseAdmin = getSupabaseAdmin2();
        const { data, error } = await supabaseAdmin.from("push_vapid_config").select("public_key, private_key, subject").eq("id", "default").maybeSingle();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_vapid_config")) {
            migrationPending = true;
          }
        } else if (data?.public_key && data?.private_key) {
          const dbPub = sanitizeVapidKey(data.public_key);
          const dbPriv = sanitizeVapidKey(data.private_key);
          const dbSubject = normalizeVapidSubject(data.subject || envSubject);
          if (dbPub && dbPriv) {
            try {
              webpush.setVapidDetails(dbSubject, dbPub, dbPriv);
              cachedVapidKeys = {
                publicKey: dbPub,
                privateKey: dbPriv,
                subject: dbSubject,
                migrationPending: false,
                ephemeralKeys: false
              };
              return cachedVapidKeys;
            } catch (err) {
              console.warn("[WebPush VAPID] Clave almacenada en push_vapid_config inv\xE1lida, regenerando:", err);
            }
          }
        }
      } catch {
        migrationPending = true;
      }
    }
    const generated = webpush.generateVAPIDKeys();
    let persisted = false;
    if (hasSupabaseAdminConfig2() && !migrationPending) {
      try {
        const supabaseAdmin = getSupabaseAdmin2();
        const { error: upsertErr } = await supabaseAdmin.from("push_vapid_config").upsert(
          {
            id: "default",
            public_key: generated.publicKey,
            private_key: generated.privateKey,
            subject: envSubject,
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          },
          { onConflict: "id" }
        );
        if (upsertErr) {
          if (isMissingRelationOrSchemaErr(upsertErr, "push_vapid_config")) {
            migrationPending = true;
          }
        } else {
          persisted = true;
        }
      } catch {
        migrationPending = true;
      }
    }
    webpush.setVapidDetails(envSubject, generated.publicKey, generated.privateKey);
    cachedVapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
      migrationPending,
      ephemeralKeys: !persisted
    };
    return cachedVapidKeys;
  }
  async function dispatchWebPushNotifications(opts) {
    let sent = 0;
    let failed = 0;
    let deactivated = 0;
    try {
      const vapid = await getOrInitVapidConfig();
      const dbSubsMap = /* @__PURE__ */ new Map();
      if (hasSupabaseAdminConfig2()) {
        try {
          const supabaseAdmin = getSupabaseAdmin2();
          const { data, error } = await supabaseAdmin.from("push_subscriptions").select("*").eq("is_active", true);
          if (!error && Array.isArray(data)) {
            for (const row of data) {
              if (row?.endpoint && row?.p256dh && row?.auth) {
                dbSubsMap.set(row.endpoint, {
                  id: String(row.id),
                  user_id: String(row.user_id),
                  endpoint: String(row.endpoint),
                  p256dh: String(row.p256dh),
                  auth: String(row.auth),
                  user_agent: row.user_agent || null,
                  device_label: row.device_label || "Dispositivo Web",
                  preferences: sanitizePushPreferences(row.preferences),
                  is_active: true,
                  last_notified_at: row.last_notified_at || null,
                  created_at: row.created_at || (/* @__PURE__ */ new Date()).toISOString(),
                  updated_at: row.updated_at || (/* @__PURE__ */ new Date()).toISOString()
                });
              }
            }
          }
        } catch {
        }
      }
      for (const [ep, memSub] of inMemoryPushSubscriptions.entries()) {
        if (memSub.is_active) {
          dbSubsMap.set(ep, memSub);
        }
      }
      let candidates = Array.from(dbSubsMap.values());
      if (candidates.length === 0) {
        return { sent: 0, failed: 0, deactivated: 0 };
      }
      const excludedSet = new Set(opts.excludeUserIds || []);
      if (opts.excludeUserId) excludedSet.add(opts.excludeUserId);
      candidates = candidates.filter((sub) => {
        if (excludedSet.has(sub.user_id)) return false;
        if (sub.preferences && sub.preferences[opts.preferenceKey] === false) return false;
        if (opts.targetUserIds && opts.targetUserIds.length > 0) {
          return opts.targetUserIds.includes(sub.user_id);
        }
        return true;
      });
      if (candidates.length > 0 && (opts.targetYearLevel !== void 0 && opts.targetYearLevel !== null || opts.targetRoles && opts.targetRoles.length > 0)) {
        if (hasSupabaseAdminConfig2()) {
          const uniqueUserIds = Array.from(new Set(candidates.map((c) => c.user_id)));
          const { data: profiles } = await getSupabaseAdmin2().from("profiles").select("id, role, year_level, current_group_level").in("id", uniqueUserIds);
          const allowedUserIds = /* @__PURE__ */ new Set();
          for (const p of profiles || []) {
            const pRole = String(p?.role || "student").toLowerCase();
            if (opts.targetRoles && opts.targetRoles.length > 0 && !opts.targetRoles.includes(pRole)) {
              continue;
            }
            if (opts.targetYearLevel !== void 0 && opts.targetYearLevel !== null) {
              const isStaffProfile = pRole === "teacher" || pRole === "admin";
              const yr = Number(p?.year_level || 1);
              const grp = p?.current_group_level ? Number(p.current_group_level) : yr;
              if (opts.preferenceKey === "chat") {
                if (!isStaffProfile && grp !== opts.targetYearLevel) {
                  continue;
                }
              } else if (!isStaffProfile && yr !== opts.targetYearLevel && grp !== opts.targetYearLevel) {
                continue;
              }
            }
            allowedUserIds.add(String(p.id));
          }
          candidates = candidates.filter((sub) => allowedUserIds.has(sub.user_id));
        }
      }
      if (candidates.length === 0) {
        return { sent: 0, failed: 0, deactivated: 0 };
      }
      const payload = JSON.stringify({
        title: String(opts.title || "Seminario B\xEDblico Logos").slice(0, 120),
        body: String(opts.body || "").slice(0, 240),
        tab: opts.tab || "dashboard",
        url: `/?tab=${encodeURIComponent(opts.tab || "dashboard")}`,
        tag: opts.tag || `sbl-${opts.preferenceKey}`
      });
      const expiredEndpoints = [];
      const deliveredEndpoints = [];
      await Promise.all(
        candidates.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth
                }
              },
              payload,
              {
                TTL: 60 * 60 * 12,
                vapidDetails: {
                  subject: vapid.subject,
                  publicKey: vapid.publicKey,
                  privateKey: vapid.privateKey
                }
              }
            );
            sent += 1;
            deliveredEndpoints.push(sub.endpoint);
          } catch (err) {
            const status = Number(err?.statusCode || 0);
            if (status === 404 || status === 410) {
              deactivated += 1;
              expiredEndpoints.push(sub.endpoint);
              inMemoryPushSubscriptions.delete(sub.endpoint);
            } else {
              failed += 1;
            }
          }
        })
      );
      if (hasSupabaseAdminConfig2()) {
        const supabaseAdmin = getSupabaseAdmin2();
        if (expiredEndpoints.length > 0) {
          await supabaseAdmin.from("push_subscriptions").update({ is_active: false, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).in("endpoint", expiredEndpoints);
        }
        if (deliveredEndpoints.length > 0) {
          await supabaseAdmin.from("push_subscriptions").update({ last_notified_at: (/* @__PURE__ */ new Date()).toISOString() }).in("endpoint", deliveredEndpoints);
        }
      }
    } catch (err) {
      console.warn("[WebPush Dispatch] Error no bloqueante:", err);
    }
    return { sent, failed, deactivated };
  }
  app.get("/api/calendar/events", requireAuth2, async (req, res) => {
    try {
      const dbClient = getDbClientForRequest(req, deps);
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      const studentYear = req.authUser.student_year || 1;
      let migrationPending = false;
      const mergedMap = /* @__PURE__ */ new Map();
      try {
        const { data, error } = await dbClient.from("calendar_events").select("*").order("event_date", { ascending: true }).order("start_time", { ascending: true });
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
            migrationPending = true;
          } else {
            throw error;
          }
        } else if (Array.isArray(data)) {
          for (const row of data) {
            if (!row?.id || inMemoryDeletedCalendarIds.has(String(row.id))) continue;
            mergedMap.set(String(row.id), {
              id: String(row.id),
              title: String(row.title || ""),
              description: String(row.description || ""),
              event_date: String(row.event_date || "").slice(0, 10),
              start_time: row.start_time ? String(row.start_time) : null,
              end_time: row.end_time ? String(row.end_time) : null,
              category: VALID_CALENDAR_CATEGORIES.has(row.category) ? row.category : "class",
              target_year_level: row.target_year_level !== null && row.target_year_level !== void 0 ? Number(row.target_year_level) : null,
              module_name: row.module_name ? String(row.module_name) : null,
              location_or_link: row.location_or_link ? String(row.location_or_link) : null,
              is_urgent: Boolean(row.is_urgent),
              created_by: row.created_by ? String(row.created_by) : null,
              author_name: String(row.author_name || "Docente"),
              created_at: String(row.created_at || (/* @__PURE__ */ new Date()).toISOString()),
              updated_at: String(row.updated_at || row.created_at || (/* @__PURE__ */ new Date()).toISOString())
            });
          }
        }
      } catch (err) {
        if (isMissingRelationOrSchemaErr(err, "calendar_events")) {
          migrationPending = true;
        } else {
          throw err;
        }
      }
      for (const [id, ev] of inMemoryCalendarEvents.entries()) {
        if (!inMemoryDeletedCalendarIds.has(id)) {
          mergedMap.set(id, ev);
        }
      }
      const events = Array.from(mergedMap.values()).filter((ev) => isStaff || ev.target_year_level === null || ev.target_year_level === studentYear).sort((a, b) => {
        if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
        return (a.start_time || "99:99").localeCompare(b.start_time || "99:99");
      });
      return res.json({ events, migrationPending });
    } catch (error) {
      console.error("Error obteniendo eventos del calendario:", error);
      return res.status(500).json({ error: error?.message || "No se pudo cargar el calendario." });
    }
  });
  app.post("/api/calendar/events", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 2e3) : "";
      const eventDate = typeof body.event_date === "string" ? body.event_date.trim().slice(0, 10) : "";
      const startTime = typeof body.start_time === "string" && TIME_HHMM_REGEX.test(body.start_time.trim()) ? body.start_time.trim() : null;
      const endTime = typeof body.end_time === "string" && TIME_HHMM_REGEX.test(body.end_time.trim()) ? body.end_time.trim() : null;
      const category = VALID_CALENDAR_CATEGORIES.has(body.category) ? body.category : "class";
      const rawYear = body.target_year_level;
      let targetYearLevel = null;
      if (rawYear !== null && rawYear !== void 0 && rawYear !== "" && rawYear !== "all") {
        const parsed = Number(rawYear);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
          return res.status(400).json({ error: "El nivel acad\xE9mico debe estar entre 1\xB0 y 6\xB0 A\xF1o." });
        }
        targetYearLevel = parsed;
      }
      const moduleName = typeof body.module_name === "string" && body.module_name.trim() ? body.module_name.trim().slice(0, 120) : null;
      const locationOrLink = typeof body.location_or_link === "string" && body.location_or_link.trim() ? body.location_or_link.trim().slice(0, 200) : null;
      const isUrgent = Boolean(body.is_urgent);
      const sendPush = Boolean(body.sendPush);
      if (!title || title.length < 3) {
        return res.status(400).json({ error: "El t\xEDtulo del evento debe tener al menos 3 caracteres." });
      }
      if (!DATE_ISO_REGEX2.test(eventDate)) {
        return res.status(400).json({ error: "La fecha del evento debe tener formato AAAA-MM-DD." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const newRecord = {
        id: crypto2.randomUUID(),
        title,
        description,
        event_date: eventDate,
        start_time: startTime,
        end_time: endTime,
        category,
        target_year_level: targetYearLevel,
        module_name: moduleName,
        location_or_link: locationOrLink,
        is_urgent: isUrgent,
        created_by: req.authUser.id,
        author_name: req.authUser.full_name || "Docente",
        created_at: nowIso,
        updated_at: nowIso
      };
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let savedEvent = newRecord;
      const { data, error } = await dbClient.from("calendar_events").insert([newRecord]).select().single();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
          migrationPending = true;
          inMemoryCalendarEvents.set(newRecord.id, newRecord);
        } else {
          throw error;
        }
      } else if (data) {
        savedEvent = data;
      }
      let pushResult = { sent: 0, failed: 0, deactivated: 0 };
      if (sendPush) {
        const yearBadge = targetYearLevel ? `${targetYearLevel}\xB0 A\xF1o` : "Todos los niveles";
        const formattedDate = eventDate.split("-").reverse().join("/");
        pushResult = await dispatchWebPushNotifications({
          title: `Agenda SBL (${yearBadge}): ${title}`,
          body: `${formattedDate}${startTime ? ` \xB7 ${startTime} hrs` : ""}${moduleName ? ` \xB7 ${moduleName}` : ""}`,
          tab: "calendar",
          tag: `sbl-calendar-${savedEvent.id}`,
          preferenceKey: "calendar",
          targetYearLevel
        });
      }
      return res.status(201).json({
        success: true,
        event: savedEvent,
        migrationPending,
        pushResult
      });
    } catch (error) {
      console.error("Error creando evento en calendario:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el evento." });
    }
  });
  app.put("/api/calendar/events/:id", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const eventId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(eventId)) {
        return res.status(400).json({ error: "Identificador de evento inv\xE1lido." });
      }
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 2e3) : "";
      const eventDate = typeof body.event_date === "string" ? body.event_date.trim().slice(0, 10) : "";
      const startTime = typeof body.start_time === "string" && TIME_HHMM_REGEX.test(body.start_time.trim()) ? body.start_time.trim() : null;
      const endTime = typeof body.end_time === "string" && TIME_HHMM_REGEX.test(body.end_time.trim()) ? body.end_time.trim() : null;
      const category = VALID_CALENDAR_CATEGORIES.has(body.category) ? body.category : "class";
      const rawYear = body.target_year_level;
      let targetYearLevel = null;
      if (rawYear !== null && rawYear !== void 0 && rawYear !== "" && rawYear !== "all") {
        const parsed = Number(rawYear);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
          return res.status(400).json({ error: "El nivel acad\xE9mico debe estar entre 1\xB0 y 6\xB0 A\xF1o." });
        }
        targetYearLevel = parsed;
      }
      const moduleName = typeof body.module_name === "string" && body.module_name.trim() ? body.module_name.trim().slice(0, 120) : null;
      const locationOrLink = typeof body.location_or_link === "string" && body.location_or_link.trim() ? body.location_or_link.trim().slice(0, 200) : null;
      const isUrgent = Boolean(body.is_urgent);
      const sendPush = Boolean(body.sendPush);
      if (!title || title.length < 3 || !DATE_ISO_REGEX2.test(eventDate)) {
        return res.status(400).json({ error: "T\xEDtulo v\xE1lido y fecha AAAA-MM-DD son obligatorios." });
      }
      const patch = {
        title,
        description,
        event_date: eventDate,
        start_time: startTime,
        end_time: endTime,
        category,
        target_year_level: targetYearLevel,
        module_name: moduleName,
        location_or_link: locationOrLink,
        is_urgent: isUrgent,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let updatedEvent = null;
      const { data, error } = await dbClient.from("calendar_events").update(patch).eq("id", eventId).select().maybeSingle();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
          migrationPending = true;
        } else {
          throw error;
        }
      } else {
        updatedEvent = data;
      }
      if (!updatedEvent) {
        const existingMem = inMemoryCalendarEvents.get(eventId);
        if (existingMem) {
          updatedEvent = { ...existingMem, ...patch };
          inMemoryCalendarEvents.set(eventId, updatedEvent);
        }
      }
      if (!updatedEvent && !migrationPending) {
        return res.status(404).json({ error: "Evento no encontrado." });
      }
      let pushResult = { sent: 0, failed: 0, deactivated: 0 };
      if (sendPush && updatedEvent) {
        const yearBadge = targetYearLevel ? `${targetYearLevel}\xB0 A\xF1o` : "Todos los niveles";
        const formattedDate = eventDate.split("-").reverse().join("/");
        pushResult = await dispatchWebPushNotifications({
          title: `Actualizaci\xF3n Agenda (${yearBadge}): ${title}`,
          body: `${formattedDate}${startTime ? ` \xB7 ${startTime} hrs` : ""}`,
          tab: "calendar",
          tag: `sbl-calendar-${eventId}`,
          preferenceKey: "calendar",
          targetYearLevel
        });
      }
      return res.json({ success: true, event: updatedEvent, migrationPending, pushResult });
    } catch (error) {
      console.error("Error actualizando evento:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el evento." });
    }
  });
  app.delete("/api/calendar/events/:id", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const eventId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(eventId)) {
        return res.status(400).json({ error: "Identificador de evento inv\xE1lido." });
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("calendar_events").delete().eq("id", eventId);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }
      inMemoryCalendarEvents.delete(eventId);
      inMemoryDeletedCalendarIds.add(eventId);
      return res.json({ success: true, migrationPending });
    } catch (error) {
      console.error("Error eliminando evento:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el evento." });
    }
  });
  app.get("/api/push/public-key", requireAuth2, async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, max-age=0");
      const vapid = await getOrInitVapidConfig();
      return res.json({
        publicKey: vapid.publicKey,
        migrationPending: vapid.migrationPending,
        ephemeralKeys: vapid.ephemeralKeys
      });
    } catch (error) {
      console.error("Error obteniendo clave p\xFAblica VAPID:", error);
      return res.status(500).json({ error: error?.message || "No se pudo inicializar Web Push en el servidor." });
    }
  });
  app.get("/api/push/subscriptions", requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const merged = /* @__PURE__ */ new Map();
      let migrationPending = false;
      if (hasSupabaseAdminConfig2()) {
        const { data, error } = await getSupabaseAdmin2().from("push_subscriptions").select("*").eq("user_id", userId).eq("is_active", true).order("updated_at", { ascending: false });
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
            migrationPending = true;
          } else {
            throw error;
          }
        } else if (Array.isArray(data)) {
          for (const row of data) {
            merged.set(row.endpoint, {
              id: String(row.id),
              user_id: String(row.user_id),
              endpoint: String(row.endpoint),
              p256dh: String(row.p256dh),
              auth: String(row.auth),
              user_agent: row.user_agent || null,
              device_label: String(row.device_label || "Navegador Web"),
              preferences: sanitizePushPreferences(row.preferences),
              is_active: Boolean(row.is_active),
              last_notified_at: row.last_notified_at || null,
              created_at: String(row.created_at || (/* @__PURE__ */ new Date()).toISOString()),
              updated_at: String(row.updated_at || (/* @__PURE__ */ new Date()).toISOString())
            });
          }
        }
      }
      for (const [ep, memSub] of inMemoryPushSubscriptions.entries()) {
        if (memSub.user_id === userId && memSub.is_active) {
          merged.set(ep, memSub);
        }
      }
      const devices = Array.from(merged.values()).map((sub) => ({
        id: sub.id,
        device_label: sub.device_label,
        endpoint_preview: maskPushEndpoint(sub.endpoint),
        preferences: sub.preferences,
        is_active: sub.is_active,
        created_at: sub.created_at,
        last_notified_at: sub.last_notified_at
      }));
      return res.json({ devices, migrationPending });
    } catch (error) {
      console.error("Error listando suscripciones push:", error);
      return res.status(500).json({ error: "No se pudieron obtener tus dispositivos suscritos." });
    }
  });
  app.post("/api/push/subscribe", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const body = req.body || {};
      const sub = body.subscription || body;
      const endpoint = isValidPushEndpointUrl(sub?.endpoint);
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
      const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";
      if (!endpoint || !p256dh || !auth || p256dh.length > 512 || auth.length > 512) {
        return res.status(400).json({ error: "Suscripci\xF3n Push inv\xE1lida o incompleta." });
      }
      const prefs = sanitizePushPreferences(body.preferences);
      const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 300) : null;
      const deviceLabel = inferDeviceLabel(ua, body.deviceLabel);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const record = {
        id: crypto2.randomUUID(),
        user_id: req.authUser.id,
        endpoint,
        p256dh,
        auth,
        user_agent: ua,
        device_label: deviceLabel,
        preferences: prefs,
        is_active: true,
        last_notified_at: null,
        created_at: nowIso,
        updated_at: nowIso
      };
      let migrationPending = false;
      if (hasSupabaseAdminConfig2()) {
        const { data, error } = await getSupabaseAdmin2().from("push_subscriptions").upsert(
          {
            user_id: record.user_id,
            endpoint: record.endpoint,
            p256dh: record.p256dh,
            auth: record.auth,
            user_agent: record.user_agent,
            device_label: record.device_label,
            preferences: record.preferences,
            is_active: true,
            updated_at: nowIso
          },
          { onConflict: "endpoint" }
        ).select("id").maybeSingle();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
            migrationPending = true;
            inMemoryPushSubscriptions.set(endpoint, record);
          } else {
            throw error;
          }
        } else {
          if (data?.id) record.id = String(data.id);
          inMemoryPushSubscriptions.set(endpoint, record);
        }
      } else {
        inMemoryPushSubscriptions.set(endpoint, record);
      }
      return res.json({
        success: true,
        migrationPending,
        device: {
          id: record.id,
          device_label: record.device_label,
          endpoint_preview: maskPushEndpoint(record.endpoint),
          preferences: record.preferences,
          is_active: true,
          created_at: record.created_at,
          last_notified_at: null
        }
      });
    } catch (error) {
      console.error("Error registrando suscripci\xF3n push:", error);
      return res.status(500).json({ error: error?.message || "No se pudo activar las notificaciones push." });
    }
  });
  app.patch("/api/push/preferences", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const prefs = sanitizePushPreferences(req.body?.preferences);
      let migrationPending = false;
      for (const memSub of inMemoryPushSubscriptions.values()) {
        if (memSub.user_id === userId) {
          memSub.preferences = prefs;
          memSub.updated_at = (/* @__PURE__ */ new Date()).toISOString();
        }
      }
      if (hasSupabaseAdminConfig2()) {
        const { error } = await getSupabaseAdmin2().from("push_subscriptions").update({ preferences: prefs, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("user_id", userId).eq("is_active", true);
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
            migrationPending = true;
          } else {
            throw error;
          }
        }
      }
      return res.json({ success: true, preferences: prefs, migrationPending });
    } catch (error) {
      console.error("Error actualizando preferencias push:", error);
      return res.status(500).json({ error: "No se pudieron guardar las preferencias." });
    }
  });
  app.post("/api/push/unsubscribe", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
      const subscriptionId = typeof req.body?.subscriptionId === "string" ? req.body.subscriptionId.trim() : "";
      for (const [ep, memSub] of inMemoryPushSubscriptions.entries()) {
        if (memSub.user_id === userId && (endpoint && ep === endpoint || subscriptionId && memSub.id === subscriptionId || !endpoint && !subscriptionId)) {
          inMemoryPushSubscriptions.delete(ep);
        }
      }
      if (hasSupabaseAdminConfig2()) {
        let query = getSupabaseAdmin2().from("push_subscriptions").delete().eq("user_id", userId);
        if (endpoint) {
          query = query.eq("endpoint", endpoint);
        } else if (subscriptionId && UUID_REGEX.test(subscriptionId)) {
          query = query.eq("id", subscriptionId);
        }
        const { error } = await query;
        if (error && !isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
          throw error;
        }
      }
      return res.json({ success: true });
    } catch (error) {
      console.error("Error desuscribiendo push:", error);
      return res.status(500).json({ error: "No se pudo desactivar la notificaci\xF3n en este dispositivo." });
    }
  });
  app.post("/api/push/test", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const result = await dispatchWebPushNotifications({
        title: "Seminario B\xEDblico Logos",
        body: `\xA1Notificaciones activas para ${req.authUser.full_name || "tu cuenta"}! Recibir\xE1s avisos acad\xE9micos y eventos del calendario.`,
        tab: "calendar",
        tag: "sbl-push-test",
        preferenceKey: "calendar",
        targetUserIds: [req.authUser.id]
      });
      if (result.sent === 0) {
        return res.status(400).json({
          error: "No hay dispositivos activos suscritos en este momento para tu cuenta. Activa primero las notificaciones en este dispositivo."
        });
      }
      return res.json({ success: true, result });
    } catch (error) {
      console.error("Error enviando notificaci\xF3n push de prueba:", error);
      return res.status(500).json({ error: "No se pudo enviar la notificaci\xF3n de prueba." });
    }
  });
  app.post("/api/staff/push-broadcast", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 240) : "";
      const tab = typeof body.tab === "string" && /^[a-z_]{2,32}$/.test(body.tab) ? body.tab : "announcements";
      const audience = typeof body.audience === "string" ? body.audience : "all";
      const category = body.category === "calendar" || body.category === "academic" ? body.category : "announcements";
      const targetYearLevel = audience === "year" && Number.isInteger(Number(body.targetYearLevel)) ? Number(body.targetYearLevel) : null;
      if (!title || title.length < 3 || !message || message.length < 4) {
        return res.status(400).json({ error: "Ingresa un t\xEDtulo (m\xEDn. 3 caracteres) y un mensaje (m\xEDn. 4 caracteres)." });
      }
      if (audience === "year" && (!targetYearLevel || targetYearLevel < 1 || targetYearLevel > 6)) {
        return res.status(400).json({ error: "Selecciona un nivel v\xE1lido entre 1\xB0 y 6\xB0 A\xF1o." });
      }
      const targetRoles = audience === "staff" ? ["teacher", "admin"] : audience === "students" ? ["student"] : void 0;
      const result = await dispatchWebPushNotifications({
        title,
        body: message,
        tab,
        tag: `sbl-broadcast-${Date.now()}`,
        preferenceKey: category,
        targetYearLevel,
        targetRoles
      });
      return res.json({ success: true, ...result });
    } catch (error) {
      console.error("Error en /api/staff/push-broadcast:", error);
      return res.status(500).json({ error: error?.message || "No se pudo emitir la notificaci\xF3n push." });
    }
  });
  return { dispatchWebPushNotifications };
}

// server/routes/retentionAndPrayerRoutes.ts
import crypto3 from "crypto";
var VALID_HIGHLIGHT_TONES = /* @__PURE__ */ new Set(["gold", "cyan", "emerald", "rose"]);
var VALID_PASTORAL_CATEGORIES = /* @__PURE__ */ new Set(["pastoral", "academic", "financial", "attendance"]);
var VALID_PASTORAL_STATUSES = /* @__PURE__ */ new Set(["active", "resolved"]);
var VALID_PRAYER_CATEGORIES = /* @__PURE__ */ new Set(["health", "family", "studies", "ministry", "gratitude", "general"]);
var DATE_ISO_REGEX3 = /^\d{4}-\d{2}-\d{2}$/;
function sanitizeBibleNoteInput(raw) {
  const verseKey = typeof raw?.verse_key === "string" ? raw.verse_key.trim().slice(0, 80) : "";
  const bookId = typeof raw?.book_id === "string" ? raw.book_id.trim().slice(0, 32) : "";
  const chapterId = typeof raw?.chapter_id === "string" ? raw.chapter_id.trim().slice(0, 64) : "";
  const versionId = typeof raw?.version_id === "string" ? raw.version_id.trim().slice(0, 64) : "";
  const versionLabel = typeof raw?.version_label === "string" ? raw.version_label.trim().slice(0, 80) : "";
  const reference = typeof raw?.reference === "string" ? raw.reference.trim().slice(0, 120) : "";
  const verseNum = typeof raw?.verse_num === "string" ? raw.verse_num.trim().slice(0, 20) : "";
  const verseText = typeof raw?.verse_text === "string" ? raw.verse_text.trim().slice(0, 2500) : "";
  const highlight = typeof raw?.highlight === "string" && VALID_HIGHLIGHT_TONES.has(raw.highlight) ? raw.highlight : null;
  const bookmarked = Boolean(raw?.bookmarked);
  const note = typeof raw?.note === "string" ? raw.note.trim().slice(0, 3e3) : "";
  const moduleTag = typeof raw?.module_tag === "string" && raw.module_tag.trim() ? raw.module_tag.trim().slice(0, 120) : null;
  return {
    verseKey,
    bookId,
    chapterId,
    versionId,
    versionLabel,
    reference,
    verseNum,
    verseText,
    highlight,
    bookmarked,
    note,
    moduleTag
  };
}
function serializePrayerRow(row, supporterSet, viewerId, viewerIsStaff) {
  const isAnon = Boolean(row.is_anonymous);
  const isMine = row.user_id === viewerId;
  return {
    id: String(row.id),
    author_name: isAnon ? "Hermano/a en Cristo" : String(row.author_name || "Estudiante"),
    is_anonymous: isAnon,
    is_mine: isMine,
    can_manage: isMine || viewerIsStaff,
    category: VALID_PRAYER_CATEGORIES.has(row.category) ? row.category : "general",
    title: String(row.title || ""),
    content: String(row.content || ""),
    is_answered: Boolean(row.is_answered),
    answered_testimony: row.answered_testimony ? String(row.answered_testimony) : null,
    answered_at: row.answered_at || null,
    pray_count: supporterSet.size,
    i_am_praying: supporterSet.has(viewerId),
    created_at: String(row.created_at || (/* @__PURE__ */ new Date()).toISOString()),
    updated_at: String(row.updated_at || row.created_at || (/* @__PURE__ */ new Date()).toISOString())
  };
}
function registerRetentionAndPrayerRoutes(app, deps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireStaff: requireStaff2,
    hasSupabaseAdminConfig: hasSupabaseAdminConfig2,
    getSupabaseAdmin: getSupabaseAdmin2
  } = deps;
  const inMemoryBibleNotes = /* @__PURE__ */ new Map();
  const inMemoryPastoralLogs = /* @__PURE__ */ new Map();
  const inMemoryPrayerRequests = /* @__PURE__ */ new Map();
  const inMemoryPrayerSupporters = /* @__PURE__ */ new Map();
  const inMemoryReadingProgress = /* @__PURE__ */ new Map();
  function getUserBibleNotesMap(userId) {
    let map = inMemoryBibleNotes.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      inMemoryBibleNotes.set(userId, map);
    }
    return map;
  }
  function getUserReadingMap(userId) {
    let map = inMemoryReadingProgress.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      inMemoryReadingProgress.set(userId, map);
    }
    return map;
  }
  app.get("/api/bible-notes", requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let notes = [];
      const { data, error } = await dbClient.from("bible_study_notes").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).limit(500);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
          notes = Array.from(getUserBibleNotesMap(userId).values()).sort(
            (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
          );
        } else {
          throw error;
        }
      } else {
        notes = data || [];
      }
      return res.json({ notes, migrationPending });
    } catch (error) {
      console.error("Error cargando cuaderno exeg\xE9tico:", error);
      return res.status(500).json({ error: "No se pudo cargar tu cuaderno exeg\xE9tico." });
    }
  });
  app.post("/api/bible-notes", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const item = sanitizeBibleNoteInput(req.body || {});
      if (!item.verseKey || !item.chapterId || !item.reference) {
        return res.status(400).json({ error: "Datos del vers\xEDculo incompletos." });
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      if (!item.highlight && !item.bookmarked && !item.note) {
        getUserBibleNotesMap(userId).delete(item.verseKey);
        const { error: delErr } = await dbClient.from("bible_study_notes").delete().eq("user_id", userId).eq("verse_key", item.verseKey);
        if (delErr) {
          if (isMissingRelationOrSchemaErr(delErr, "bible_study_notes")) {
            migrationPending = true;
          } else {
            throw delErr;
          }
        }
        return res.json({ success: true, deleted: true, migrationPending });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const rowPayload = {
        user_id: userId,
        verse_key: item.verseKey,
        book_id: item.bookId || item.chapterId.split(".")[0] || "",
        chapter_id: item.chapterId,
        version_id: item.versionId || "",
        version_label: item.versionLabel || "",
        reference: item.reference,
        verse_num: item.verseNum || "1",
        verse_text: item.verseText || "",
        highlight: item.highlight,
        bookmarked: item.bookmarked,
        note: item.note,
        module_tag: item.moduleTag,
        updated_at: nowIso
      };
      const { data, error } = await dbClient.from("bible_study_notes").upsert(rowPayload, { onConflict: "user_id,verse_key" }).select().maybeSingle();
      let savedRecord = data;
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
          savedRecord = {
            id: crypto3.randomUUID(),
            ...rowPayload,
            created_at: nowIso
          };
          getUserBibleNotesMap(userId).set(item.verseKey, savedRecord);
        } else {
          throw error;
        }
      }
      return res.json({ success: true, record: savedRecord || rowPayload, migrationPending });
    } catch (error) {
      console.error("Error guardando nota exeg\xE9tica:", error);
      return res.status(500).json({ error: "No se pudo guardar en tu cuaderno exeg\xE9tico." });
    }
  });
  app.post("/api/bible-notes/sync", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
      if (rawItems.length === 0) {
        return res.json({ success: true, syncedCount: 0, migrationPending: false });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payloadRows = [];
      for (const raw of rawItems) {
        const item = sanitizeBibleNoteInput(raw);
        if (!item.verseKey || !item.chapterId || !item.reference) continue;
        if (!item.highlight && !item.bookmarked && !item.note) continue;
        payloadRows.push({
          user_id: userId,
          verse_key: item.verseKey,
          book_id: item.bookId || item.chapterId.split(".")[0] || "",
          chapter_id: item.chapterId,
          version_id: item.versionId || "",
          version_label: item.versionLabel || "",
          reference: item.reference,
          verse_num: item.verseNum || "1",
          verse_text: item.verseText || "",
          highlight: item.highlight,
          bookmarked: item.bookmarked,
          note: item.note,
          module_tag: item.moduleTag,
          updated_at: nowIso
        });
      }
      if (payloadRows.length === 0) {
        return res.json({ success: true, syncedCount: 0, migrationPending: false });
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("bible_study_notes").upsert(payloadRows, { onConflict: "user_id,verse_key" });
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
          const memMap = getUserBibleNotesMap(userId);
          for (const row of payloadRows) {
            if (!memMap.has(row.verse_key)) {
              memMap.set(row.verse_key, { id: crypto3.randomUUID(), ...row, created_at: nowIso });
            }
          }
        } else {
          throw error;
        }
      }
      return res.json({ success: true, syncedCount: payloadRows.length, migrationPending });
    } catch (error) {
      console.error("Error sincronizando cuaderno b\xEDblico:", error);
      return res.status(500).json({ error: "No se pudo sincronizar el cuaderno local." });
    }
  });
  app.delete("/api/bible-notes/:verseKey", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const verseKey = decodeURIComponent(String(req.params.verseKey || "")).trim().slice(0, 80);
      if (!verseKey) {
        return res.status(400).json({ error: "Clave de vers\xEDculo inv\xE1lida." });
      }
      getUserBibleNotesMap(userId).delete(verseKey);
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("bible_study_notes").delete().eq("user_id", userId).eq("verse_key", verseKey);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }
      return res.json({ success: true, migrationPending });
    } catch (error) {
      console.error("Error eliminando nota exeg\xE9tica:", error);
      return res.status(500).json({ error: "No se pudo eliminar la nota exeg\xE9tica." });
    }
  });
  app.get("/api/retention-logs", requireAuth2, requireStaff2, async (req, res) => {
    try {
      const studentId = typeof req.query.studentId === "string" ? req.query.studentId.trim() : "";
      if (studentId && !UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Identificador de estudiante inv\xE1lido." });
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let logs = [];
      let query = dbClient.from("retention_pastoral_logs").select("*").order("created_at", { ascending: false }).limit(400);
      if (studentId) {
        query = query.eq("student_id", studentId);
      }
      const { data, error } = await query;
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "retention_pastoral_logs")) {
          migrationPending = true;
          logs = Array.from(inMemoryPastoralLogs.values()).filter((row) => !studentId || row.student_id === studentId).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        } else {
          throw error;
        }
      } else {
        logs = data || [];
      }
      return res.json({ logs, migrationPending });
    } catch (error) {
      console.error("Error cargando bit\xE1cora pastoral:", error);
      return res.status(500).json({ error: "No se pudo cargar la bit\xE1cora de acompa\xF1amiento." });
    }
  });
  app.post("/api/retention-logs", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const body = req.body || {};
      const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
      const category = typeof body.category === "string" && VALID_PASTORAL_CATEGORIES.has(body.category) ? body.category : "pastoral";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 2e3) : "";
      const rawDate = typeof body.follow_up_date === "string" ? body.follow_up_date.trim() : "";
      const followUpDate = rawDate && DATE_ISO_REGEX3.test(rawDate) ? rawDate : null;
      const status = body.status === "resolved" ? "resolved" : "active";
      if (!UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Estudiante inv\xE1lido." });
      }
      if (!note || note.length < 3) {
        return res.status(400).json({ error: "Escribe una nota de seguimiento (m\xEDn. 3 caracteres)." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const record = {
        id: crypto3.randomUUID(),
        student_id: studentId,
        author_id: req.authUser.id,
        author_name: req.authUser.full_name || "Docente",
        category,
        note,
        follow_up_date: followUpDate,
        status,
        created_at: nowIso,
        updated_at: nowIso
      };
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let saved = record;
      const { data, error } = await dbClient.from("retention_pastoral_logs").insert([record]).select().single();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "retention_pastoral_logs")) {
          migrationPending = true;
          inMemoryPastoralLogs.set(record.id, record);
        } else {
          throw error;
        }
      } else if (data) {
        saved = data;
      }
      return res.status(201).json({ success: true, log: saved, migrationPending });
    } catch (error) {
      console.error("Error guardando bit\xE1cora pastoral:", error);
      return res.status(500).json({ error: "No se pudo registrar la nota pastoral." });
    }
  });
  app.patch("/api/retention-logs/:id", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const logId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(logId)) {
        return res.status(400).json({ error: "Identificador de nota inv\xE1lido." });
      }
      const body = req.body || {};
      const patch = { updated_at: (/* @__PURE__ */ new Date()).toISOString() };
      if (typeof body.status === "string" && VALID_PASTORAL_STATUSES.has(body.status)) {
        patch.status = body.status;
      }
      if (typeof body.category === "string" && VALID_PASTORAL_CATEGORIES.has(body.category)) {
        patch.category = body.category;
      }
      if (typeof body.note === "string" && body.note.trim().length >= 3) {
        patch.note = body.note.trim().slice(0, 2e3);
      }
      if (body.follow_up_date === null || body.follow_up_date === "") {
        patch.follow_up_date = null;
      } else if (typeof body.follow_up_date === "string" && DATE_ISO_REGEX3.test(body.follow_up_date.trim())) {
        patch.follow_up_date = body.follow_up_date.trim();
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let updated = null;
      const { data, error } = await dbClient.from("retention_pastoral_logs").update(patch).eq("id", logId).select().maybeSingle();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "retention_pastoral_logs")) {
          migrationPending = true;
        } else {
          throw error;
        }
      } else {
        updated = data;
      }
      if (!updated && inMemoryPastoralLogs.has(logId)) {
        updated = { ...inMemoryPastoralLogs.get(logId), ...patch };
        inMemoryPastoralLogs.set(logId, updated);
      }
      if (!updated) {
        return res.status(404).json({ error: "Registro de bit\xE1cora no encontrado." });
      }
      return res.json({ success: true, log: updated, migrationPending });
    } catch (error) {
      console.error("Error actualizando bit\xE1cora pastoral:", error);
      return res.status(500).json({ error: "No se pudo actualizar el seguimiento." });
    }
  });
  app.delete("/api/retention-logs/:id", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const logId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(logId)) {
        return res.status(400).json({ error: "Identificador de nota inv\xE1lido." });
      }
      inMemoryPastoralLogs.delete(logId);
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("retention_pastoral_logs").delete().eq("id", logId);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "retention_pastoral_logs")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }
      return res.json({ success: true, migrationPending });
    } catch (error) {
      console.error("Error eliminando bit\xE1cora pastoral:", error);
      return res.status(500).json({ error: "No se pudo eliminar la nota pastoral." });
    }
  });
  app.get("/api/prayer-wall", requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let rows = [];
      const supportersByPrayer = /* @__PURE__ */ new Map();
      const { data, error } = await dbClient.from("prayer_requests").select("*").order("created_at", { ascending: false }).limit(100);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "prayer_requests")) {
          migrationPending = true;
          rows = Array.from(inMemoryPrayerRequests.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          for (const [pId, set] of inMemoryPrayerSupporters.entries()) {
            supportersByPrayer.set(pId, new Set(set));
          }
        } else {
          throw error;
        }
      } else {
        rows = data || [];
        if (rows.length > 0) {
          const ids = rows.map((r) => r.id);
          const { data: supRows, error: supErr } = await dbClient.from("prayer_supporters").select("prayer_id, user_id").in("prayer_id", ids);
          if (!supErr && Array.isArray(supRows)) {
            for (const s of supRows) {
              const pId = String(s.prayer_id);
              const set = supportersByPrayer.get(pId) || /* @__PURE__ */ new Set();
              set.add(String(s.user_id));
              supportersByPrayer.set(pId, set);
            }
          }
        }
      }
      const prayers = rows.map(
        (row) => serializePrayerRow(row, supportersByPrayer.get(String(row.id)) || /* @__PURE__ */ new Set(), userId, isStaff)
      );
      return res.json({ prayers, migrationPending });
    } catch (error) {
      console.error("Error cargando Muro de Oraci\xF3n:", error);
      return res.status(500).json({ error: "No se pudo cargar el Muro Vivo de Oraci\xF3n." });
    }
  });
  app.post("/api/prayer-wall", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const content = typeof body.content === "string" ? body.content.trim().slice(0, 1800) : "";
      const category = typeof body.category === "string" && VALID_PRAYER_CATEGORIES.has(body.category) ? body.category : "general";
      const isAnonymous = Boolean(body.is_anonymous);
      if (!title || title.length < 3 || !content || content.length < 5) {
        return res.status(400).json({ error: "Ingresa un t\xEDtulo y describe tu petici\xF3n o motivo de gratitud." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const newRow = {
        id: crypto3.randomUUID(),
        user_id: userId,
        author_name: req.authUser.full_name || "Estudiante",
        is_anonymous: isAnonymous,
        category,
        title,
        content,
        is_answered: false,
        answered_testimony: null,
        answered_at: null,
        created_at: nowIso,
        updated_at: nowIso
      };
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let savedRow = newRow;
      const { data, error } = await dbClient.from("prayer_requests").insert([newRow]).select().single();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "prayer_requests")) {
          migrationPending = true;
          inMemoryPrayerRequests.set(newRow.id, newRow);
        } else {
          throw error;
        }
      } else if (data) {
        savedRow = data;
      }
      return res.status(201).json({
        success: true,
        prayer: serializePrayerRow(savedRow, /* @__PURE__ */ new Set(), userId, isStaff),
        migrationPending
      });
    } catch (error) {
      console.error("Error publicando petici\xF3n de oraci\xF3n:", error);
      return res.status(500).json({ error: "No se pudo publicar tu petici\xF3n en el Muro." });
    }
  });
  app.post("/api/prayer-wall/:id/pray", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petici\xF3n inv\xE1lido." });
      }
      const userId = req.authUser.id;
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let iAmPraying = false;
      let prayCount = 0;
      const { data: existingSup, error: checkErr } = await dbClient.from("prayer_supporters").select("prayer_id").eq("prayer_id", prayerId).eq("user_id", userId).maybeSingle();
      if (checkErr) {
        if (isMissingRelationOrSchemaErr(checkErr, "prayer_supporters")) {
          migrationPending = true;
          const memSet = inMemoryPrayerSupporters.get(prayerId) || /* @__PURE__ */ new Set();
          if (memSet.has(userId)) {
            memSet.delete(userId);
            iAmPraying = false;
          } else {
            memSet.add(userId);
            iAmPraying = true;
          }
          inMemoryPrayerSupporters.set(prayerId, memSet);
          prayCount = memSet.size;
        } else {
          throw checkErr;
        }
      } else {
        if (existingSup) {
          await dbClient.from("prayer_supporters").delete().eq("prayer_id", prayerId).eq("user_id", userId);
          iAmPraying = false;
        } else {
          await dbClient.from("prayer_supporters").insert([{ prayer_id: prayerId, user_id: userId }]);
          iAmPraying = true;
        }
        const { count } = await dbClient.from("prayer_supporters").select("*", { count: "exact", head: true }).eq("prayer_id", prayerId);
        prayCount = Number(count || 0);
      }
      return res.json({
        success: true,
        prayer_id: prayerId,
        i_am_praying: iAmPraying,
        pray_count: prayCount,
        migrationPending
      });
    } catch (error) {
      console.error("Error registrando apoyo en oraci\xF3n:", error);
      return res.status(500).json({ error: "No se pudo registrar tu apoyo en oraci\xF3n." });
    }
  });
  app.patch("/api/prayer-wall/:id/answer", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petici\xF3n inv\xE1lido." });
      }
      const userId = req.authUser.id;
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      const isAnswered = req.body?.is_answered !== false;
      const testimony = typeof req.body?.answered_testimony === "string" ? req.body.answered_testimony.trim().slice(0, 1200) : null;
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const patch = {
        is_answered: isAnswered,
        answered_testimony: isAnswered ? testimony || null : null,
        answered_at: isAnswered ? (/* @__PURE__ */ new Date()).toISOString() : null,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      const { data: existingRow, error: fetchErr } = await dbClient.from("prayer_requests").select("*").eq("id", prayerId).maybeSingle();
      if (fetchErr) {
        if (isMissingRelationOrSchemaErr(fetchErr, "prayer_requests")) {
          migrationPending = true;
          const mem = inMemoryPrayerRequests.get(prayerId);
          if (!mem) return res.status(404).json({ error: "Petici\xF3n no encontrada." });
          if (mem.user_id !== userId && !isStaff) {
            return res.status(403).json({ error: "Solo el autor o un docente pueden actualizar esta petici\xF3n." });
          }
          const updatedMem = { ...mem, ...patch };
          inMemoryPrayerRequests.set(prayerId, updatedMem);
          const supSet2 = inMemoryPrayerSupporters.get(prayerId) || /* @__PURE__ */ new Set();
          return res.json({
            success: true,
            prayer: serializePrayerRow(updatedMem, supSet2, userId, isStaff),
            migrationPending
          });
        }
        throw fetchErr;
      }
      if (!existingRow) {
        return res.status(404).json({ error: "Petici\xF3n no encontrada." });
      }
      if (existingRow.user_id !== userId && !isStaff) {
        return res.status(403).json({ error: "Solo el autor o un docente pueden actualizar esta petici\xF3n." });
      }
      const { data: updatedRow, error: updErr } = await dbClient.from("prayer_requests").update(patch).eq("id", prayerId).select().single();
      if (updErr) throw updErr;
      const { data: supRows } = await dbClient.from("prayer_supporters").select("user_id").eq("prayer_id", prayerId);
      const supSet = new Set((supRows || []).map((s) => String(s.user_id)));
      return res.json({
        success: true,
        prayer: serializePrayerRow(updatedRow, supSet, userId, isStaff),
        migrationPending
      });
    } catch (error) {
      console.error("Error actualizando testimonio de oraci\xF3n:", error);
      return res.status(500).json({ error: "No se pudo actualizar el estado de la petici\xF3n." });
    }
  });
  app.delete("/api/prayer-wall/:id", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petici\xF3n inv\xE1lido." });
      }
      const userId = req.authUser.id;
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { data: existingRow, error: fetchErr } = await dbClient.from("prayer_requests").select("id, user_id").eq("id", prayerId).maybeSingle();
      if (fetchErr) {
        if (isMissingRelationOrSchemaErr(fetchErr, "prayer_requests")) {
          migrationPending = true;
          const mem = inMemoryPrayerRequests.get(prayerId);
          if (mem && mem.user_id !== userId && !isStaff) {
            return res.status(403).json({ error: "No tienes permiso para eliminar esta petici\xF3n." });
          }
          inMemoryPrayerRequests.delete(prayerId);
          inMemoryPrayerSupporters.delete(prayerId);
          return res.json({ success: true, migrationPending });
        }
        throw fetchErr;
      }
      if (!existingRow) {
        return res.status(404).json({ error: "Petici\xF3n no encontrada." });
      }
      if (existingRow.user_id !== userId && !isStaff) {
        return res.status(403).json({ error: "No tienes permiso para eliminar esta petici\xF3n." });
      }
      const { error: delErr } = await dbClient.from("prayer_requests").delete().eq("id", prayerId);
      if (delErr) throw delErr;
      return res.json({ success: true, migrationPending: false });
    } catch (error) {
      console.error("Error eliminando petici\xF3n de oraci\xF3n:", error);
      return res.status(500).json({ error: "No se pudo eliminar la petici\xF3n." });
    }
  });
  app.get("/api/reading-plan/progress", requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const planId = typeof req.query.planId === "string" ? req.query.planId.trim().slice(0, 80) : "";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let completed = [];
      const cohortLearnersByPlan = {};
      let ownQuery = dbClient.from("bible_reading_progress").select("*").eq("user_id", userId).order("completed_at", { ascending: false });
      if (planId) ownQuery = ownQuery.eq("plan_id", planId);
      const { data: ownData, error: ownErr } = await ownQuery;
      if (ownErr) {
        if (isMissingRelationOrSchemaErr(ownErr, "bible_reading_progress")) {
          migrationPending = true;
          completed = Array.from(getUserReadingMap(userId).values()).filter(
            (r) => !planId || r.plan_id === planId
          );
          for (const [uId, uMap] of inMemoryReadingProgress.entries()) {
            for (const row of uMap.values()) {
              if (!cohortLearnersByPlan[row.plan_id]) cohortLearnersByPlan[row.plan_id] = /* @__PURE__ */ new Set();
              cohortLearnersByPlan[row.plan_id].add(uId);
            }
          }
        } else {
          throw ownErr;
        }
      } else {
        completed = ownData || [];
        if (hasSupabaseAdminConfig2()) {
          let statsQuery = getSupabaseAdmin2().from("bible_reading_progress").select("plan_id, user_id").limit(2e3);
          if (planId) statsQuery = statsQuery.eq("plan_id", planId);
          const { data: statsRows } = await statsQuery;
          for (const row of statsRows || []) {
            if (!cohortLearnersByPlan[row.plan_id]) cohortLearnersByPlan[row.plan_id] = /* @__PURE__ */ new Set();
            cohortLearnersByPlan[row.plan_id].add(String(row.user_id));
          }
        }
      }
      const cohortStatsByPlan = {};
      for (const [pId, set] of Object.entries(cohortLearnersByPlan)) {
        cohortStatsByPlan[pId] = { learnersCount: set.size };
      }
      return res.json({ completed, cohortStatsByPlan, migrationPending });
    } catch (error) {
      console.error("Error cargando progreso del plan de lectura:", error);
      return res.status(500).json({ error: "No se pudo cargar tu progreso de lectura b\xEDblica." });
    }
  });
  app.post("/api/reading-plan/progress", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const body = req.body || {};
      const planId = typeof body.plan_id === "string" ? body.plan_id.trim().slice(0, 80) : "";
      const moduleName = typeof body.module_name === "string" ? body.module_name.trim().slice(0, 120) : "";
      const bookId = typeof body.book_id === "string" ? body.book_id.trim().slice(0, 32) : "";
      const chapterId = typeof body.chapter_id === "string" ? body.chapter_id.trim().slice(0, 64) : "";
      const chapterRef = typeof body.chapter_ref === "string" ? body.chapter_ref.trim().slice(0, 80) : chapterId;
      if (!planId || !moduleName || !bookId || !chapterId) {
        return res.status(400).json({ error: "Datos del cap\xEDtulo del plan de lectura incompletos." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const rowPayload = {
        user_id: userId,
        plan_id: planId,
        module_name: moduleName,
        book_id: bookId,
        chapter_id: chapterId,
        chapter_ref: chapterRef,
        completed_at: nowIso
      };
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let saved = rowPayload;
      const { data, error } = await dbClient.from("bible_reading_progress").upsert(rowPayload, { onConflict: "user_id,plan_id,chapter_id" }).select().maybeSingle();
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_reading_progress")) {
          migrationPending = true;
          saved = { id: crypto3.randomUUID(), ...rowPayload };
          getUserReadingMap(userId).set(`${planId}:${chapterId}`, saved);
        } else {
          throw error;
        }
      } else if (data) {
        saved = data;
      }
      return res.json({ success: true, item: saved, migrationPending });
    } catch (error) {
      console.error("Error registrando cap\xEDtulo le\xEDdo:", error);
      return res.status(500).json({ error: "No se pudo registrar el avance del plan de lectura." });
    }
  });
  app.delete("/api/reading-plan/progress", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const planId = String(req.query.planId || req.body?.plan_id || "").trim().slice(0, 80);
      const chapterId = String(req.query.chapterId || req.body?.chapter_id || "").trim().slice(0, 64);
      if (!planId || !chapterId) {
        return res.status(400).json({ error: "Se requieren planId y chapterId." });
      }
      getUserReadingMap(userId).delete(`${planId}:${chapterId}`);
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("bible_reading_progress").delete().eq("user_id", userId).eq("plan_id", planId).eq("chapter_id", chapterId);
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_reading_progress")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }
      return res.json({ success: true, migrationPending });
    } catch (error) {
      console.error("Error desmarcando cap\xEDtulo del plan de lectura:", error);
      return res.status(500).json({ error: "No se pudo actualizar tu avance de lectura." });
    }
  });
}

// server/routes/academicSchedulesRoutes.ts
import crypto4 from "crypto";
var VALID_AGREEMENT_TYPES = /* @__PURE__ */ new Set(["scholarship", "family_discount", "fixed_fee", "payment_agreement"]);
var VALID_AGREEMENT_SCOPES = /* @__PURE__ */ new Set(["monthly", "enrollment", "both"]);
function registerAcademicSchedulesRoutes(app, deps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireStaff: requireStaff2,
    extractMissingColumnName: extractMissingColumnName2,
    loadInstitutionalSettingsFromDb: loadInstitutionalSettingsFromDb2,
    sanitizeAnnualRotationScheduleServer: sanitizeAnnualRotationScheduleServer2,
    getDefaultRotationScheduleServer: getDefaultRotationScheduleServer2,
    setRotationScheduleOverride,
    setInstitutionalSettingsCache
  } = deps;
  const fallbackFinancialAgreements = [];
  app.get("/api/rotation-schedule", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb2();
      const academicYear = loaded.settings.academic_year || 2026;
      const baseSchedule = loaded.settings.annual_rotation_schedule ? sanitizeAnnualRotationScheduleServer2(loaded.settings.annual_rotation_schedule, academicYear) : getDefaultRotationScheduleServer2(academicYear);
      try {
        const dbClient = getDbClientForRequest(req, deps);
        const { data: profRows } = await dbClient.from("module_professors").select("module_name, professor_name");
        if (Array.isArray(profRows) && profRows.length > 0) {
          const profMap = /* @__PURE__ */ new Map();
          for (const r of profRows) {
            if (r?.module_name && r?.professor_name) {
              profMap.set(String(r.module_name).trim().toLowerCase(), String(r.professor_name).trim());
            }
          }
          baseSchedule.cells = baseSchedule.cells.map((cell) => {
            if (cell.professor_name) return cell;
            const foundProf = profMap.get(String(cell.module_name || "").trim().toLowerCase());
            return foundProf ? { ...cell, professor_name: foundProf } : cell;
          });
        }
      } catch {
      }
      return res.json({
        schedule: baseSchedule,
        academic_year: academicYear,
        migrationPending: loaded.migrationPending
      });
    } catch (error) {
      console.error("Error cargando cronograma de rotaci\xF3n anual:", error);
      return res.status(500).json({ error: "No se pudo cargar el cronograma de rotaci\xF3n anual." });
    }
  });
  app.put("/api/admin/rotation-schedule", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb2();
      const defaultYear = loaded.settings.academic_year || 2026;
      const sanitized = sanitizeAnnualRotationScheduleServer2(
        {
          ...req.body?.schedule || req.body || {},
          updated_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_by_name: req.authUser.full_name || "Equipo SBL"
        },
        defaultYear
      );
      setRotationScheduleOverride(sanitized);
      let migrationPending = false;
      const dbClient = getDbClientForRequest(req, deps);
      const { error } = await dbClient.from("institutional_settings").upsert(
        {
          id: "default",
          annual_rotation_schedule: sanitized,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "id" }
      );
      if (error) {
        const missingCol = extractMissingColumnName2(error);
        if (missingCol === "annual_rotation_schedule" || isMissingRelationOrSchemaErr(error, "institutional_settings")) {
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
        summary: `Cronograma de rotaci\xF3n anual ${sanitized.academic_year || defaultYear} actualizado.`,
        details: {
          academic_year: sanitized.academic_year || defaultYear,
          periods_count: Array.isArray(sanitized.periods) ? sanitized.periods.length : 0,
          cells_count: Array.isArray(sanitized.cells) ? sanitized.cells.length : 0
        }
      });
      return res.json({
        success: true,
        schedule: sanitized,
        migrationPending
      });
    } catch (error) {
      console.error("Error guardando cronograma de rotaci\xF3n anual:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el cronograma de rotaci\xF3n." });
    }
  });
  app.get("/api/my/financial-agreement", apiLimiter, requireAuth2, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const dbClient = getDbClientForRequest(req, deps);
      let agreements = [];
      let migrationPending = false;
      const { data, error } = await dbClient.from("student_financial_agreements").select("*").eq("user_id", userId).eq("is_active", true).order("academic_year", { ascending: false }).order("updated_at", { ascending: false });
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
          migrationPending = true;
          agreements = fallbackFinancialAgreements.filter((a) => a.user_id === userId && a.is_active).sort((a, b) => Number(b.academic_year) - Number(a.academic_year));
        } else {
          throw error;
        }
      } else {
        agreements = data || [];
      }
      return res.json({
        agreement: agreements[0] || null,
        agreements,
        migrationPending
      });
    } catch (error) {
      console.error("Error cargando convenio financiero del alumno:", error);
      return res.status(500).json({ error: "No se pudo cargar tu beneficio o convenio vigente." });
    }
  });
  app.get("/api/admin/financial-agreements", apiLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const dbClient = getDbClientForRequest(req, deps);
      let rows = [];
      let migrationPending = false;
      const { data, error } = await dbClient.from("student_financial_agreements").select("*").order("academic_year", { ascending: false }).order("updated_at", { ascending: false });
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
      const profileMap = /* @__PURE__ */ new Map();
      if (userIds.length > 0) {
        const { data: profilesData } = await dbClient.from("profiles").select("id, full_name, email, year_level, current_group_level").in("id", userIds);
        for (const p of profilesData || []) {
          profileMap.set(String(p.id), p);
        }
      }
      const agreements = rows.map((r) => {
        const p = profileMap.get(String(r.user_id));
        return {
          ...r,
          student_name: p?.full_name || r.student_name || "Estudiante",
          student_email: p?.email || r.student_email || "",
          student_year: p ? Number(p.current_group_level || p.year_level || 1) : r.student_year || null
        };
      });
      return res.json({ agreements, migrationPending });
    } catch (error) {
      console.error("Error listando becas y convenios:", error);
      return res.status(500).json({ error: "No se pudo cargar el listado de becas y convenios." });
    }
  });
  app.post("/api/admin/financial-agreements", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const body = req.body || {};
      const recordId = typeof body.id === "string" && UUID_REGEX.test(body.id.trim()) ? body.id.trim() : null;
      const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
      const agreementType = typeof body.agreement_type === "string" ? body.agreement_type.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const appliesTo = typeof body.applies_to === "string" && VALID_AGREEMENT_SCOPES.has(body.applies_to.trim()) ? body.applies_to.trim() : "both";
      const academicYear = Number(body.academic_year) || 2026;
      if (!UUID_REGEX.test(userId)) {
        return res.status(400).json({ error: "Selecciona un estudiante v\xE1lido." });
      }
      if (!VALID_AGREEMENT_TYPES.has(agreementType)) {
        return res.status(400).json({ error: "Tipo de beneficio o convenio inv\xE1lido." });
      }
      if (title.length < 2) {
        return res.status(400).json({ error: "Ingresa un nombre descriptivo para la beca o convenio." });
      }
      if (!Number.isInteger(academicYear) || academicYear < 2e3 || academicYear > 2100) {
        return res.status(400).json({ error: "A\xF1o acad\xE9mico inv\xE1lido." });
      }
      const rawPct = Number(body.discount_percent ?? 0);
      if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 100) {
        return res.status(400).json({ error: "El porcentaje de descuento debe estar entre 0% y 100%." });
      }
      const discountPercent = Math.round(rawPct * 100) / 100;
      const parseOptFee = (v) => {
        if (v === null || v === void 0 || v === "") return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 2e6) return NaN;
        return Math.round(n);
      };
      const customEnrollmentClp = parseOptFee(body.custom_enrollment_clp);
      const customMonthlyClp = parseOptFee(body.custom_monthly_clp);
      if (Number.isNaN(customEnrollmentClp) || Number.isNaN(customMonthlyClp)) {
        return res.status(400).json({ error: "Los montos especiales en CLP deben estar entre $0 y $2.000.000." });
      }
      const validFrom = typeof body.valid_from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.valid_from.trim()) ? body.valid_from.trim() : null;
      const validUntil = typeof body.valid_until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.valid_until.trim()) ? body.valid_until.trim() : null;
      const payload = {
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
        installments_note: typeof body.installments_note === "string" && body.installments_note.trim() ? body.installments_note.trim().slice(0, 240) : null,
        notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 600) : null,
        is_active: body.is_active !== false,
        created_by: req.authUser.id,
        created_by_name: req.authUser.full_name || "Administraci\xF3n SBL",
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      const dbClient = getDbClientForRequest(req, deps);
      let saved = null;
      let migrationPending = false;
      if (recordId) {
        const { data, error } = await dbClient.from("student_financial_agreements").update(payload).eq("id", recordId).select().single();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
            migrationPending = true;
            const idx = fallbackFinancialAgreements.findIndex((a) => a.id === recordId);
            saved = { id: recordId, created_at: (/* @__PURE__ */ new Date()).toISOString(), ...payload };
            if (idx >= 0) fallbackFinancialAgreements[idx] = saved;
            else fallbackFinancialAgreements.unshift(saved);
          } else {
            throw error;
          }
        } else {
          saved = data;
        }
      } else {
        const { data, error } = await dbClient.from("student_financial_agreements").insert([{ ...payload, created_at: (/* @__PURE__ */ new Date()).toISOString() }]).select().single();
        if (error) {
          if (isMissingRelationOrSchemaErr(error, "student_financial_agreements")) {
            migrationPending = true;
            saved = { id: crypto4.randomUUID(), created_at: (/* @__PURE__ */ new Date()).toISOString(), ...payload };
            fallbackFinancialAgreements.unshift(saved);
          } else {
            throw error;
          }
        } else {
          saved = data;
        }
      }
      const { data: studentProfile } = await dbClient.from("profiles").select("id, full_name, email, year_level, current_group_level").eq("id", userId).maybeSingle();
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
          is_active: payload.is_active
        }
      });
      return res.json({
        success: true,
        agreement: {
          ...saved,
          student_name: resolvedStudentName,
          student_email: studentProfile?.email || "",
          student_year: studentProfile ? Number(studentProfile.current_group_level || studentProfile.year_level || 1) : null
        },
        migrationPending
      });
    } catch (error) {
      console.error("Error guardando beca/convenio:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el beneficio o convenio." });
    }
  });
  app.delete("/api/admin/financial-agreements/:id", strictAdminLimiter, requireAuth2, requireStaff2, async (req, res) => {
    try {
      const id = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(id)) {
        return res.status(400).json({ error: "Identificador de convenio inv\xE1lido." });
      }
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      const { error } = await dbClient.from("student_financial_agreements").delete().eq("id", id);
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
        details: { agreement_id: id }
      });
      return res.json({ success: true, migrationPending });
    } catch (error) {
      console.error("Error eliminando beca/convenio:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el convenio." });
    }
  });
}

// server/routes/auditRoutes.ts
function sanitizeSearchToken(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 100).replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ\s@._-]/g, " ").replace(/\s+/g, " ").trim();
}
function registerAuditRoutes(app, deps) {
  const { apiLimiter, requireAuth: requireAuth2, requireGeneralAdmin: requireGeneralAdmin2 } = deps;
  app.get(
    "/api/admin/audit-logs",
    apiLimiter,
    requireAuth2,
    requireGeneralAdmin2,
    async (req, res) => {
      try {
        const rawCategory = typeof req.query.category === "string" ? req.query.category.trim() : "all";
        const categoryFilter = rawCategory !== "all" && VALID_AUDIT_CATEGORIES.has(rawCategory) ? rawCategory : "all";
        const searchTerm = sanitizeSearchToken(req.query.search);
        const parsedLimit = Number(req.query.limit);
        const limit = Number.isInteger(parsedLimit) ? Math.min(100, Math.max(10, parsedLimit)) : 50;
        const parsedOffset = Number(req.query.offset);
        const offset = Number.isInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
        const dbClient = getDbClientForRequest(req, deps);
        let query = dbClient.from("audit_logs").select("*", { count: "exact" }).order("created_at", { ascending: false });
        if (categoryFilter !== "all") {
          query = query.eq("category", categoryFilter);
        }
        if (searchTerm) {
          const pattern = `%${searchTerm}%`;
          query = query.or(
            `actor_name.ilike.${pattern},actor_email.ilike.${pattern},target_label.ilike.${pattern},summary.ilike.${pattern},action.ilike.${pattern}`
          );
        }
        query = query.range(offset, offset + limit - 1);
        const { data, error, count } = await query;
        if (!error) {
          const rows = Array.isArray(data) ? data : [];
          return res.json({
            logs: rows,
            total: typeof count === "number" ? count : rows.length,
            migrationPending: false,
            memoryFallbackActive: false
          });
        }
        if (!isMissingRelationOrSchemaErr(error, "audit_logs")) {
          throw error;
        }
        const lowerSearch = searchTerm.toLowerCase();
        const filteredMemory = getMemoryAuditLogs().filter((item) => {
          if (categoryFilter !== "all" && item.category !== categoryFilter) {
            return false;
          }
          if (!lowerSearch) return true;
          const haystack = [
            item.actor_name,
            item.actor_email || "",
            item.target_label || "",
            item.summary,
            item.action
          ].join(" ").toLowerCase();
          return haystack.includes(lowerSearch);
        });
        const sliced = filteredMemory.slice(offset, offset + limit);
        return res.json({
          logs: sliced,
          total: filteredMemory.length,
          migrationPending: true,
          memoryFallbackActive: filteredMemory.length > 0
        });
      } catch (error) {
        console.error("Error consultando historial de auditor\xEDa:", error);
        return res.status(500).json({ error: error?.message || "No se pudo cargar el historial de auditor\xEDa." });
      }
    }
  );
}

// server/routes/cmsRoutes.ts
var URL_LIKE_KEYS = /* @__PURE__ */ new Set([
  "href",
  "url",
  "photo",
  "imageUrl",
  "photoUrl",
  "ctaHref"
]);
function sanitizeSafeUrlServer(raw, keyName) {
  const trimmed = raw.replace(/\0/g, "").trim().slice(0, 1e3);
  if (!trimmed) return keyName === "href" || keyName === "ctaHref" ? "#" : "";
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:") && (keyName === "href" || keyName === "ctaHref")) {
    return trimmed;
  }
  return keyName === "href" || keyName === "ctaHref" ? "#" : "";
}
function sanitizeCmsValueServer(input, depth = 0, keyName = "") {
  if (input === null || input === void 0) return null;
  if (typeof input === "boolean") return input;
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : 0;
  }
  if (typeof input === "string") {
    const cleaned = input.replace(/\0/g, "");
    if (URL_LIKE_KEYS.has(keyName)) {
      return sanitizeSafeUrlServer(cleaned, keyName);
    }
    return cleaned.slice(0, 4e3);
  }
  if (depth >= 8) {
    return null;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 80).map((item) => sanitizeCmsValueServer(item, depth + 1, keyName));
  }
  if (typeof input === "object") {
    const out = {};
    const entries = Object.entries(input).slice(0, 80);
    for (const [k, v] of entries) {
      if (typeof k !== "string") continue;
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      const safeKey = k.replace(/\0/g, "").slice(0, 80);
      if (!safeKey) continue;
      out[safeKey] = sanitizeCmsValueServer(v, depth + 1, safeKey);
    }
    return out;
  }
  return null;
}
function registerCmsRoutes(app, deps) {
  const {
    strictAdminLimiter,
    requireAuth: requireAuth2,
    requireAdmin: requireAdmin2,
    extractMissingColumnName: extractMissingColumnName2,
    loadInstitutionalSettingsFromDb: loadInstitutionalSettingsFromDb2,
    setInstitutionalSettingsCache,
    setSiteCmsOverride
  } = deps;
  app.get("/api/cms-config", async (_req, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb2();
      return res.json({
        site_cms_config: loaded.settings.site_cms_config ?? null,
        migrationPending: loaded.migrationPending
      });
    } catch (error) {
      console.error("Error leyendo configuraci\xF3n CMS:", error);
      return res.status(500).json({ error: "No se pudo obtener la configuraci\xF3n editorial." });
    }
  });
  app.put(
    "/api/admin/cms-config",
    strictAdminLimiter,
    requireAuth2,
    requireAdmin2,
    async (req, res) => {
      try {
        const body = req.body || {};
        const rawPayload = body && typeof body === "object" && "site_cms_config" in body ? body.site_cms_config : body;
        if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
          return res.status(400).json({ error: "Formato de configuraci\xF3n CMS inv\xE1lido." });
        }
        const serializedSize = Buffer.byteLength(JSON.stringify(rawPayload), "utf8");
        if (serializedSize > 65e4) {
          return res.status(413).json({
            error: "La configuraci\xF3n editorial supera el tama\xF1o m\xE1ximo permitido (650 KB)."
          });
        }
        const sanitized = sanitizeCmsValueServer(rawPayload, 0);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const actorName = req.authUser?.full_name || req.authUser?.email || "Administrador";
        sanitized.updated_at = nowIso;
        sanitized.updated_by_name = actorName;
        const currentLoaded = await loadInstitutionalSettingsFromDb2(true);
        const dbClient = getDbClientForRequest(req, deps);
        let persistedInDb = false;
        let migrationPending = false;
        try {
          const { error } = await dbClient.from("institutional_settings").upsert(
            {
              id: "default",
              site_cms_config: sanitized,
              updated_by: req.authUser.id,
              updated_at: nowIso
            },
            { onConflict: "id" }
          );
          if (!error) {
            persistedInDb = true;
            setSiteCmsOverride(void 0);
          } else {
            const code = String(error.code || "");
            const msg = String(error.message || "").toLowerCase();
            const missingCol = extractMissingColumnName2(error);
            if (missingCol === "site_cms_config" || code === "42P01" || code === "PGRST204" || code === "PGRST205" || code === "42703" || msg.includes("site_cms_config") || msg.includes("institutional_settings") || msg.includes("column")) {
              migrationPending = true;
              setSiteCmsOverride(sanitized);
            } else {
              throw error;
            }
          }
        } catch (dbErr) {
          const code = String(dbErr?.code || "");
          const msg = String(dbErr?.message || "").toLowerCase();
          if (code === "42P01" || code === "PGRST204" || code === "PGRST205" || code === "42703" || msg.includes("column") || msg.includes("institutional_settings")) {
            migrationPending = true;
            setSiteCmsOverride(sanitized);
          } else {
            throw dbErr;
          }
        }
        const nextSettings = {
          ...currentLoaded.settings,
          site_cms_config: sanitized,
          updated_at: nowIso
        };
        setInstitutionalSettingsCache({
          settings: nextSettings,
          migrationPending,
          expiresAt: Date.now() + 60 * 1e3
        });
        await recordSensitiveAuditEvent(deps, req, {
          category: "settings",
          action: "cms_config_updated",
          entity_type: "institutional_settings",
          entity_id: "default",
          target_label: "Autoadministraci\xF3n Web y Portal",
          summary: `Configuraci\xF3n autoadministrable (textos, secciones y bloques) actualizada por ${actorName}.`,
          details: {
            persisted_in_db: persistedInDb,
            migration_pending: migrationPending,
            custom_blocks_count: Array.isArray(sanitized?.portal?.customBlocks) ? sanitized.portal.customBlocks.length : 0,
            documents_count: Array.isArray(sanitized?.portal?.documents) ? sanitized.portal.documents.length : 0,
            tools_count: Array.isArray(sanitized?.portal?.tools) ? sanitized.portal.tools.length : 0
          }
        });
        return res.json({
          success: true,
          site_cms_config: sanitized,
          settings: nextSettings,
          persistedInDb,
          migrationPending
        });
      } catch (error) {
        console.error("Error guardando configuraci\xF3n CMS:", error);
        return res.status(500).json({
          error: error?.message || "No se pudo guardar la configuraci\xF3n autoadministrable."
        });
      }
    }
  );
  app.post(
    "/api/admin/cms-config/reset",
    strictAdminLimiter,
    requireAuth2,
    requireAdmin2,
    async (req, res) => {
      try {
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const actorName = req.authUser?.full_name || req.authUser?.email || "Administrador";
        const currentLoaded = await loadInstitutionalSettingsFromDb2(true);
        const dbClient = getDbClientForRequest(req, deps);
        let persistedInDb = false;
        let migrationPending = false;
        try {
          const { error } = await dbClient.from("institutional_settings").upsert(
            {
              id: "default",
              site_cms_config: null,
              updated_by: req.authUser.id,
              updated_at: nowIso
            },
            { onConflict: "id" }
          );
          if (!error) {
            persistedInDb = true;
            setSiteCmsOverride(void 0);
          } else {
            const code = String(error.code || "");
            const msg = String(error.message || "").toLowerCase();
            if (extractMissingColumnName2(error) === "site_cms_config" || code === "42P01" || code === "PGRST204" || code === "PGRST205" || code === "42703" || msg.includes("column")) {
              migrationPending = true;
              setSiteCmsOverride(null);
            } else {
              throw error;
            }
          }
        } catch (dbErr) {
          const code = String(dbErr?.code || "");
          const msg = String(dbErr?.message || "").toLowerCase();
          if (code === "42P01" || code === "PGRST204" || code === "42703" || msg.includes("column")) {
            migrationPending = true;
            setSiteCmsOverride(null);
          } else {
            throw dbErr;
          }
        }
        const nextSettings = {
          ...currentLoaded.settings,
          site_cms_config: null,
          updated_at: nowIso
        };
        setInstitutionalSettingsCache({
          settings: nextSettings,
          migrationPending,
          expiresAt: Date.now() + 60 * 1e3
        });
        await recordSensitiveAuditEvent(deps, req, {
          category: "settings",
          action: "cms_config_reset",
          entity_type: "institutional_settings",
          entity_id: "default",
          target_label: "Restauraci\xF3n CMS",
          summary: `Textos y configuraci\xF3n autoadministrable restaurados a valores originales por ${actorName}.`,
          details: { persisted_in_db: persistedInDb }
        });
        return res.json({
          success: true,
          site_cms_config: null,
          settings: nextSettings,
          persistedInDb,
          migrationPending
        });
      } catch (error) {
        console.error("Error restaurando configuraci\xF3n CMS:", error);
        return res.status(500).json({
          error: error?.message || "No se pudo restaurar la configuraci\xF3n original."
        });
      }
    }
  );
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var ALLOWED_UPLOAD_MIME_TYPES = /* @__PURE__ */ new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/epub+zip",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "video/mp4",
  "application/zip",
  "application/x-zip-compressed"
]);
var BLOCKED_EXTENSIONS = /* @__PURE__ */ new Set([
  ".html",
  ".htm",
  ".svg",
  ".js",
  ".mjs",
  ".cjs",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".php",
  ".py"
]);
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    // 25 MB máximo por archivo
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      const err = new Error("Tipo de archivo no permitido por pol\xEDtica de seguridad.");
      err.status = 400;
      return cb(err);
    }
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.mimetype)) {
      const err = new Error("Formato de archivo no permitido. Usa PDF, Office, EPUB, texto, imagen rasterizada, audio/video MP4 o ZIP.");
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  }
});
var DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;
function isEnvGeneralAdminEmail(email) {
  const clean = (email || "").trim().toLowerCase();
  if (!clean) return false;
  const rawList = process.env.GENERAL_ADMIN_EMAILS || "";
  if (!rawList.trim()) return false;
  return rawList.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(clean);
}
function normalizeStudentType(value) {
  if (value === "auditor") return "auditor";
  if (value === "graduate") return "graduate";
  return "regular";
}
function getSupabaseUrl() {
  let raw = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  raw = raw.replace(/^['"]|['"]$/g, "").replace(/^(?:SUPABASE_URL|VITE_SUPABASE_URL)\s*=\s*/i, "").trim();
  raw = raw.replace(/^['"]|['"]$/g, "").trim();
  if (raw && !/^https?:\/\//i.test(raw) && /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(raw)) {
    raw = `https://${raw}`;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return (parsed.origin + parsed.pathname).replace(/\/+$/, "");
    }
  } catch {
    return "";
  }
  return "";
}
function hasSupabaseAdminConfig() {
  return Boolean(getSupabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}
function getSupabaseAdmin() {
  const url = getSupabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Faltan las variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  }
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}
function getSupabaseAuthClient(userToken) {
  const url = getSupabaseUrl();
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error("Faltan las variables SUPABASE_URL y VITE_SUPABASE_ANON_KEY.");
  }
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${userToken}`
      }
    }
  });
}
function getSupabaseAnonServerClient() {
  const url = getSupabaseUrl();
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error("Faltan las variables SUPABASE_URL y VITE_SUPABASE_ANON_KEY.");
  }
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}
function getDriveClient(scopes) {
  const keyString = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!keyString) {
    throw new Error("Configuraci\xF3n de Google Drive faltante.");
  }
  const credentials = JSON.parse(keyString);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes
  });
  return google.drive({ version: "v3", auth });
}
async function isDriveItemWithinRoot(drive, targetId, rootFolderId) {
  if (!DRIVE_ID_REGEX.test(targetId) || !DRIVE_ID_REGEX.test(rootFolderId)) {
    return false;
  }
  if (targetId === rootFolderId) {
    return true;
  }
  let currentId = targetId;
  const visited = /* @__PURE__ */ new Set();
  for (let depth = 0; depth < 12 && currentId; depth++) {
    if (visited.has(currentId)) return false;
    visited.add(currentId);
    const meta = await drive.files.get({
      fileId: currentId,
      fields: "id, parents, trashed",
      supportsAllDrives: true
    });
    if (meta.data.trashed) return false;
    const parents = meta.data.parents || [];
    if (parents.includes(rootFolderId)) {
      return true;
    }
    currentId = parents[0];
  }
  return false;
}
async function verifyBearerToken(token) {
  if (!token) {
    return { authUser: null, error: "No autenticado. Inicia sesi\xF3n nuevamente.", status: 401 };
  }
  const useAdmin = hasSupabaseAdminConfig();
  if (!useAdmin && (!getSupabaseUrl() || !process.env.VITE_SUPABASE_ANON_KEY?.trim())) {
    return {
      authUser: null,
      error: "Falta configurar SUPABASE_URL y las llaves de Supabase en el servidor.",
      status: 503
    };
  }
  const authClient = useAdmin ? getSupabaseAdmin() : getSupabaseAuthClient(token);
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) {
    return { authUser: null, error: "Sesi\xF3n inv\xE1lida o expirada.", status: 401 };
  }
  let profileRes = await authClient.from("profiles").select("id, role, is_general_admin, full_name, year_level, current_group_level").eq("id", userData.user.id).maybeSingle();
  if (profileRes.error && extractMissingColumnName(profileRes.error)) {
    profileRes = await authClient.from("profiles").select("id, role, full_name, year_level, current_group_level").eq("id", userData.user.id).maybeSingle();
    if (profileRes.error && extractMissingColumnName(profileRes.error)) {
      profileRes = await authClient.from("profiles").select("id, role, full_name, year_level").eq("id", userData.user.id).maybeSingle();
    }
  }
  const profile = profileRes.data;
  if (profileRes.error || !profile) {
    return { authUser: null, error: "Perfil de usuario no autorizado.", status: 403 };
  }
  const normalizedRole = String(profile.role || "").toLowerCase();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    return { authUser: null, error: "Rol de usuario inv\xE1lido.", status: 403 };
  }
  const isGeneralAdmin = normalizedRole === "admin" && (Boolean(profile.is_general_admin) || userData.user.app_metadata?.is_general_admin === true || isEnvGeneralAdminEmail(userData.user.email));
  const rawYear = Number(profile.current_group_level || profile.year_level || 1);
  const studentYear = Math.min(6, Math.max(1, Number.isFinite(rawYear) ? rawYear : 1));
  return {
    authUser: {
      id: profile.id,
      email: userData.user.email || "",
      role: normalizedRole,
      is_general_admin: isGeneralAdmin,
      full_name: profile.full_name || "",
      student_year: studentYear
    }
  };
}
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const result = await verifyBearerToken(token);
    if (!result.authUser) {
      return res.status(result.status || 401).json({ error: result.error || "No autenticado." });
    }
    req.authUser = result.authUser;
    next();
  } catch (err) {
    console.error("Error verificando sesi\xF3n:", err);
    return res.status(500).json({ error: "No se pudo verificar la autenticaci\xF3n." });
  }
}
function requireStaff(req, res, next) {
  if (!req.authUser || req.authUser.role !== "teacher" && req.authUser.role !== "admin") {
    return res.status(403).json({ error: "Acceso restringido a docentes y administradores." });
  }
  next();
}
function requireAdmin(req, res, next) {
  if (!req.authUser || req.authUser.role !== "admin") {
    return res.status(403).json({ error: "Acceso restringido exclusivamente a administradores." });
  }
  next();
}
function requireGeneralAdmin(req, res, next) {
  if (!req.authUser || req.authUser.role !== "admin" || !req.authUser.is_general_admin) {
    return res.status(403).json({ error: "Acceso restringido exclusivamente al Administrador General." });
  }
  next();
}
var SERVER_ACADEMIC_YEAR = Number(process.env.VITE_ACADEMIC_YEAR) || 2026;
var SERVER_DEFAULT_BILLING_END_MONTH = SERVER_ACADEMIC_YEAR === 2026 ? 11 : 12;
var BILLING_MONTH_LABELS_BY_END_MONTH = {
  3: "Marzo (1 cuota)",
  4: "Marzo a Abril (2 cuotas)",
  5: "Marzo a Mayo (3 cuotas)",
  6: "Marzo a Junio (4 cuotas)",
  7: "Marzo a Julio (5 cuotas)",
  8: "Marzo a Agosto (6 cuotas)",
  9: "Marzo a Septiembre (7 cuotas)",
  10: "Marzo a Octubre (8 cuotas)",
  11: "Marzo a Noviembre (9 cuotas)",
  12: "Marzo a Diciembre (10 cuotas)"
};
function formatBillingMonthsLabelServer(endMonth) {
  return BILLING_MONTH_LABELS_BY_END_MONTH[endMonth] || "Marzo a Diciembre (10 cuotas)";
}
function sanitizeBillingEndMonth(val, fallback) {
  const num = Number(val);
  return Number.isInteger(num) && num >= 3 && num <= 12 ? num : fallback;
}
function inferBillingEndMonthFromLabel(label, academicYear) {
  const raw = typeof label === "string" ? label.trim().toLowerCase() : "";
  if (!raw) return academicYear === 2026 ? 11 : 12;
  if (academicYear === 2026 && raw === "marzo a diciembre (10 cuotas)") {
    return 11;
  }
  const monthMatches = [
    ["diciembre", 12],
    ["noviembre", 11],
    ["octubre", 10],
    ["septiembre", 9],
    ["agosto", 8],
    ["julio", 7],
    ["junio", 6],
    ["mayo", 5],
    ["abril", 4],
    ["marzo", 3]
  ];
  for (const [name, num] of monthMatches) {
    if (raw.includes(name)) return num;
  }
  return academicYear === 2026 ? 11 : 12;
}
function sanitizeBillingEndMonthByYear(raw, academicYear, activeEndMonth) {
  const result = {
    "2026": 11
  };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      const y = Number(k);
      const m = Number(v);
      if (Number.isInteger(y) && y >= 2e3 && y <= 2100 && Number.isInteger(m) && m >= 3 && m <= 12) {
        result[String(y)] = m;
      }
    }
  }
  result[String(academicYear)] = activeEndMonth;
  return result;
}
var DEFAULT_INSTITUTIONAL_SETTINGS = {
  id: "default",
  academic_year: SERVER_ACADEMIC_YEAR,
  module_hours_default: 12,
  enrollment_fee_clp: 1e4,
  monthly_fee_clp: 8e3,
  billing_months_label: formatBillingMonthsLabelServer(SERVER_DEFAULT_BILLING_END_MONTH),
  billing_end_month: SERVER_DEFAULT_BILLING_END_MONTH,
  billing_end_month_by_year: { "2026": 11 },
  bank_name: "Banco Estado",
  account_type: "Cuenta Corriente",
  account_holder: "IGLESIA METODISTA PENTECOSTAL CAMINO AL CIELO",
  account_rut: "65.007.903-5",
  account_number: "62900106128",
  treasury_email: "seminariobiblicop@gmail.com",
  treasury_whatsapp: "+569 7176 5198",
  maintenance_mode: false,
  maintenance_message: "Estamos realizando mejoras en nuestra plataforma para seguir sirvi\xE9ndote con excelencia acad\xE9mica y espiritual.",
  maintenance_verse: "\xABTodo lo que hag\xE1is, hacedlo de coraz\xF3n, como para el Se\xF1or\xBB \u2014 Colosenses 3:23",
  annual_rotation_schedule: null,
  site_cms_config: null
};
var SERVER_MODULES_BY_YEAR = {
  1: ["Teolog\xEDa Sistem\xE1tica", "Hermen\xE9utica", "Pentateuco", "Homil\xE9tica"],
  2: ["Liderazgo Espiritual", "Libros Hist\xF3ricos", "Evangelios Sin\xF3pticos", "\xC9tica Cristiana"],
  3: ["Teolog\xEDa Juanina", "Hechos", "Libros Po\xE9ticos", "Romanos y G\xE1latas"],
  4: ["1\xB0 y 2\xB0 Corintios", "Libros Prof\xE9ticos", "Ep\xEDstolas Paulinas I", "Religiones Comparadas"],
  5: ["Ep\xEDstolas Paulinas II", "Din\xE1micas de Grupos Peque\xF1os", "Apocalipsis y Daniel", "Ep\xEDstolas Universales"],
  6: ["Homil\xE9tica II", "Historia de la Iglesia", "Hermen\xE9utica II", "Apolog\xE9tica"]
};
function getDefaultRotationScheduleServer(academicYear) {
  const y = Number.isInteger(academicYear) && academicYear >= 2e3 && academicYear <= 2100 ? academicYear : 2026;
  const nowMonth = (/* @__PURE__ */ new Date()).getMonth() + 1;
  const activePeriod = nowMonth >= 10 ? 4 : nowMonth >= 8 ? 3 : nowMonth >= 6 ? 2 : 1;
  const periods = [
    {
      period_index: 1,
      label: "Ciclo 1",
      start_date: `${y}-03-01`,
      end_date: `${y}-05-15`,
      status: activePeriod > 1 ? "completed" : activePeriod === 1 ? "active" : "upcoming"
    },
    {
      period_index: 2,
      label: "Ciclo 2",
      start_date: `${y}-05-18`,
      end_date: `${y}-07-25`,
      status: activePeriod > 2 ? "completed" : activePeriod === 2 ? "active" : "upcoming"
    },
    {
      period_index: 3,
      label: "Ciclo 3",
      start_date: `${y}-08-03`,
      end_date: `${y}-10-10`,
      status: activePeriod > 3 ? "completed" : activePeriod === 3 ? "active" : "upcoming"
    },
    {
      period_index: 4,
      label: "Ciclo 4",
      start_date: `${y}-10-12`,
      end_date: `${y}-11-30`,
      status: activePeriod > 4 ? "completed" : activePeriod === 4 ? "active" : "upcoming"
    }
  ];
  const cells = [];
  for (let yearLevel = 1; yearLevel <= 6; yearLevel++) {
    const mods = SERVER_MODULES_BY_YEAR[yearLevel] || [];
    for (let p = 1; p <= 4; p++) {
      cells.push({
        year_level: yearLevel,
        period_index: p,
        module_name: mods[p - 1] || `M\xF3dulo ${p}`,
        professor_name: null,
        notes: null
      });
    }
  }
  return {
    academic_year: y,
    periods,
    cells,
    general_notes: null
  };
}
function sanitizeAnnualRotationScheduleServer(raw, academicYear) {
  const base = getDefaultRotationScheduleServer(academicYear);
  if (!raw || typeof raw !== "object") return base;
  const resolvedYear = Number.isInteger(Number(raw.academic_year)) && Number(raw.academic_year) >= 2e3 && Number(raw.academic_year) <= 2100 ? Number(raw.academic_year) : academicYear;
  const validStatuses = /* @__PURE__ */ new Set(["completed", "active", "upcoming"]);
  const periodsMap = /* @__PURE__ */ new Map();
  if (Array.isArray(raw.periods)) {
    for (const p of raw.periods) {
      const idx = Number(p?.period_index);
      if (Number.isInteger(idx) && idx >= 1 && idx <= 4) {
        periodsMap.set(idx, p);
      }
    }
  }
  const periods = base.periods.map((defP) => {
    const inc = periodsMap.get(defP.period_index);
    if (!inc) return defP;
    return {
      period_index: defP.period_index,
      label: typeof inc.label === "string" && inc.label.trim() ? inc.label.trim().slice(0, 40) : defP.label,
      start_date: typeof inc.start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inc.start_date.trim()) ? inc.start_date.trim() : defP.start_date,
      end_date: typeof inc.end_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inc.end_date.trim()) ? inc.end_date.trim() : defP.end_date,
      status: typeof inc.status === "string" && validStatuses.has(inc.status) ? inc.status : defP.status
    };
  });
  const cellMap = /* @__PURE__ */ new Map();
  if (Array.isArray(raw.cells)) {
    for (const c of raw.cells) {
      const yl = Number(c?.year_level);
      const pi = Number(c?.period_index);
      if (Number.isInteger(yl) && yl >= 1 && yl <= 6 && Number.isInteger(pi) && pi >= 1 && pi <= 4) {
        cellMap.set(`${yl}:${pi}`, c);
      }
    }
  }
  const cells = base.cells.map((defC) => {
    const inc = cellMap.get(`${defC.year_level}:${defC.period_index}`);
    if (!inc) return defC;
    return {
      year_level: defC.year_level,
      period_index: defC.period_index,
      module_name: typeof inc.module_name === "string" && inc.module_name.trim() ? inc.module_name.trim().slice(0, 120) : defC.module_name,
      professor_name: typeof inc.professor_name === "string" && inc.professor_name.trim() ? inc.professor_name.trim().slice(0, 120) : null,
      notes: typeof inc.notes === "string" && inc.notes.trim() ? inc.notes.trim().slice(0, 220) : null
    };
  });
  return {
    academic_year: resolvedYear,
    periods,
    cells,
    general_notes: typeof raw.general_notes === "string" && raw.general_notes.trim() ? raw.general_notes.trim().slice(0, 500) : null,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : (/* @__PURE__ */ new Date()).toISOString(),
    updated_by_name: typeof raw.updated_by_name === "string" ? raw.updated_by_name.slice(0, 120) : null
  };
}
var serverRotationScheduleOverride = null;
var serverSiteCmsOverride = void 0;
var serverMaintenanceOverride = null;
var serverBillingEndMonthOverride = null;
var institutionalSettingsCache = null;
async function loadInstitutionalSettingsFromDb(force = false) {
  if (!force && institutionalSettingsCache && Date.now() < institutionalSettingsCache.expiresAt) {
    return {
      settings: institutionalSettingsCache.settings,
      migrationPending: institutionalSettingsCache.migrationPending
    };
  }
  let settings = { ...DEFAULT_INSTITUTIONAL_SETTINGS };
  let migrationPending = false;
  try {
    if (getSupabaseUrl() && (hasSupabaseAdminConfig() || process.env.VITE_SUPABASE_ANON_KEY?.trim())) {
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const { data, error } = await client.from("institutional_settings").select("*").eq("id", "default").maybeSingle();
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("institutional_settings") || msg.includes("does not exist")) {
          migrationPending = true;
        }
      } else if (data) {
        const academicYear = Number(data.academic_year) || DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;
        const hasBillingEndMonthCol = Object.prototype.hasOwnProperty.call(data, "billing_end_month") && data.billing_end_month !== null;
        const rawEndMonth = Number(data.billing_end_month);
        const billingEndMonth = hasBillingEndMonthCol && Number.isInteger(rawEndMonth) && rawEndMonth >= 3 && rawEndMonth <= 12 ? rawEndMonth : serverBillingEndMonthOverride?.billing_end_month ?? inferBillingEndMonthFromLabel(data.billing_months_label, academicYear);
        const rawLabel = typeof data.billing_months_label === "string" && data.billing_months_label.trim() ? data.billing_months_label.trim() : "";
        const resolvedLabel = !hasBillingEndMonthCol && academicYear === 2026 && rawLabel === "Marzo a Diciembre (10 cuotas)" && !serverBillingEndMonthOverride ? formatBillingMonthsLabelServer(billingEndMonth) : rawLabel || serverBillingEndMonthOverride?.billing_months_label || formatBillingMonthsLabelServer(billingEndMonth);
        const billingEndMonthByYear = sanitizeBillingEndMonthByYear(
          data.billing_end_month_by_year ?? serverBillingEndMonthOverride?.billing_end_month_by_year,
          academicYear,
          billingEndMonth
        );
        settings = {
          ...DEFAULT_INSTITUTIONAL_SETTINGS,
          ...data,
          academic_year: academicYear,
          module_hours_default: Number(data.module_hours_default) || DEFAULT_INSTITUTIONAL_SETTINGS.module_hours_default,
          enrollment_fee_clp: Number.isFinite(Number(data.enrollment_fee_clp)) ? Number(data.enrollment_fee_clp) : DEFAULT_INSTITUTIONAL_SETTINGS.enrollment_fee_clp,
          monthly_fee_clp: Number.isFinite(Number(data.monthly_fee_clp)) ? Number(data.monthly_fee_clp) : DEFAULT_INSTITUTIONAL_SETTINGS.monthly_fee_clp,
          billing_end_month: billingEndMonth,
          billing_end_month_by_year: billingEndMonthByYear,
          billing_months_label: resolvedLabel,
          maintenance_mode: typeof data.maintenance_mode === "boolean" ? data.maintenance_mode : Boolean(serverMaintenanceOverride?.maintenance_mode),
          maintenance_message: typeof data.maintenance_message === "string" && data.maintenance_message.trim() ? data.maintenance_message : serverMaintenanceOverride?.maintenance_message || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_message,
          maintenance_verse: typeof data.maintenance_verse === "string" && data.maintenance_verse.trim() ? data.maintenance_verse : serverMaintenanceOverride?.maintenance_verse || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_verse,
          annual_rotation_schedule: data.annual_rotation_schedule && typeof data.annual_rotation_schedule === "object" ? sanitizeAnnualRotationScheduleServer(data.annual_rotation_schedule, academicYear) : serverRotationScheduleOverride ? sanitizeAnnualRotationScheduleServer(serverRotationScheduleOverride, academicYear) : null,
          site_cms_config: serverSiteCmsOverride !== void 0 ? serverSiteCmsOverride : Object.prototype.hasOwnProperty.call(data, "site_cms_config") ? data.site_cms_config ?? null : null
        };
      }
    }
  } catch (err) {
    console.warn("[Settings] Error leyendo institutional_settings:", err?.message || err);
  }
  if (serverRotationScheduleOverride && !settings.annual_rotation_schedule) {
    settings.annual_rotation_schedule = sanitizeAnnualRotationScheduleServer(
      serverRotationScheduleOverride,
      settings.academic_year
    );
  }
  if (serverSiteCmsOverride !== void 0) {
    settings.site_cms_config = serverSiteCmsOverride;
  }
  if (serverBillingEndMonthOverride) {
    const hasColInDb = Object.prototype.hasOwnProperty.call(settings, "updated_at") && typeof settings.billing_end_month === "number";
    if (!hasColInDb) {
      settings.billing_end_month = serverBillingEndMonthOverride.billing_end_month;
      settings.billing_end_month_by_year = serverBillingEndMonthOverride.billing_end_month_by_year;
      settings.billing_months_label = serverBillingEndMonthOverride.billing_months_label;
    }
  }
  if (serverMaintenanceOverride && typeof settings.maintenance_mode !== "boolean") {
    settings.maintenance_mode = serverMaintenanceOverride.maintenance_mode;
    settings.maintenance_message = serverMaintenanceOverride.maintenance_message;
    settings.maintenance_verse = serverMaintenanceOverride.maintenance_verse;
  } else if (serverMaintenanceOverride) {
    const hasMaintenanceColumn = Object.prototype.hasOwnProperty.call(settings, "updated_at") && typeof settings.maintenance_mode === "boolean";
    if (!hasMaintenanceColumn) {
      settings.maintenance_mode = serverMaintenanceOverride.maintenance_mode;
      settings.maintenance_message = serverMaintenanceOverride.maintenance_message;
      settings.maintenance_verse = serverMaintenanceOverride.maintenance_verse;
    }
  }
  institutionalSettingsCache = {
    settings,
    migrationPending,
    expiresAt: Date.now() + 60 * 1e3
  };
  return { settings, migrationPending };
}
function extractMissingColumnName(error) {
  const msg = String(error?.message || error?.details || "");
  const pgrstMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = msg.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+(?:of relation\s+"?[a-zA-Z0-9_]+"?\s+)?does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}
var OPTIONAL_PROFILE_COLUMNS = [
  "updated_at",
  "is_general_admin",
  "student_type",
  "admission_year",
  "admission_date",
  "billing_start_date",
  "billing_end_date",
  "current_group_level",
  "curriculum_round",
  "academic_status",
  "curriculum_plan_version",
  "academic_notes",
  "unlocked_years",
  "unlocked_modules",
  "city",
  "church_name",
  "pastor_reference",
  "emergency_contact"
];
var MODULE_ID_SAFE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,78}$/;
function sanitizeUnlockedYears(raw) {
  if (!Array.isArray(raw)) return [];
  const clean = /* @__PURE__ */ new Set();
  for (const val of raw) {
    const n = Number(val);
    if (Number.isInteger(n) && n >= 1 && n <= 6) clean.add(n);
  }
  return Array.from(clean).sort((a, b) => a - b);
}
function sanitizeUnlockedModules(raw) {
  if (!Array.isArray(raw)) return [];
  const clean = /* @__PURE__ */ new Set();
  for (const val of raw) {
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (MODULE_ID_SAFE_REGEX.test(trimmed)) clean.add(trimmed);
    }
  }
  return Array.from(clean);
}
async function mutateProfileWithFallback(supabaseAdmin, mode, payload, userId) {
  const candidate = { ...payload };
  const strippedColumns = [];
  for (let attempt = 0; attempt < 15; attempt++) {
    const query = mode === "insert" ? supabaseAdmin.from("profiles").insert([candidate]) : supabaseAdmin.from("profiles").update(candidate).eq("id", userId);
    const { error } = await query;
    if (!error) {
      return { error: null, strippedColumns };
    }
    const code = String(error.code || "");
    const msg = String(error.message || "");
    const isMissingCol = code === "PGRST204" || code === "42703" || msg.toLowerCase().includes("column") || msg.toLowerCase().includes("schema cache");
    if (!isMissingCol) {
      return { error, strippedColumns };
    }
    const offending = extractMissingColumnName(error);
    if (offending && offending in candidate) {
      delete candidate[offending];
      strippedColumns.push(offending);
      continue;
    }
    let removedAny = false;
    for (const col of OPTIONAL_PROFILE_COLUMNS) {
      if (col in candidate) {
        delete candidate[col];
        strippedColumns.push(col);
        removedAny = true;
      }
    }
    if (!removedAny) {
      return { error, strippedColumns };
    }
  }
  return { error: new Error("No se pudo guardar el perfil por incompatibilidad de columnas."), strippedColumns };
}
async function createExpressApp(options = {}) {
  const { mountStaticAndVite = true } = options;
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
        imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
        connectSrc: [
          "'self'",
          "https://*.supabase.co",
          "wss://*.supabase.co",
          "https://api.emailjs.com",
          "https://www.googleapis.com",
          "https://scripture.api.bible",
          "ws:",
          "wss:"
        ],
        frameSrc: [
          "'self'",
          "https://www.youtube.com",
          "https://www.youtube-nocookie.com",
          "https://drive.google.com",
          "https://docs.google.com"
        ],
        frameAncestors: [
          "'self'",
          "https://aistudio.google.com",
          "https://*.google.com",
          "https://*.googleusercontent.com",
          "https://*.run.app"
        ],
        mediaSrc: ["'self'", "blob:", "data:", "https:"],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: null
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    frameguard: false
  }));
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originUrl = new URL(origin);
        const forwardedHost = req.headers["x-forwarded-host"]?.split(",")[0]?.trim();
        const hostHeader = forwardedHost || req.headers.host || "";
        const expectedHostname = hostHeader.split(":")[0];
        if (expectedHostname && originUrl.hostname !== expectedHostname) {
          return res.status(403).json({ error: "Origen no autorizado para consumir la API." });
        }
      } catch {
        return res.status(403).json({ error: "Cabecera Origin inv\xE1lida." });
      }
    }
    next();
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1e3,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Demasiadas solicitudes. Espera unos segundos antes de reintentar." }
  });
  const strictAdminLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "L\xEDmite de operaciones administrativas alcanzado temporalmente." }
  });
  const youtubeRefreshLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has sincronizado YouTube demasiadas veces seguidas. Intenta en unos minutos." }
  });
  const admissionsLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has enviado demasiadas postulaciones seguidas. Intenta nuevamente en unos minutos." }
  });
  const bibleLimiter = rateLimit({
    windowMs: 60 * 1e3,
    max: 45,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Has consultado demasiados pasajes b\xEDblicos seguidos. Espera unos segundos." }
  });
  const bibleSearchLimiter = rateLimit({
    windowMs: 60 * 1e3,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "L\xEDmite temporal de b\xFAsquedas b\xEDblicas alcanzado. Reintenta en un minuto." }
  });
  app.use("/api", apiLimiter);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", async (req, res, next) => {
    try {
      const exemptPaths = /* @__PURE__ */ new Set([
        "/institutional-settings",
        "/health",
        "/auth/me",
        "/general-admin/maintenance",
        "/general-admin/claim",
        "/admin/general-admin-ids"
      ]);
      if (exemptPaths.has(req.path) || req.path.startsWith("/general-admin/")) {
        return next();
      }
      const { settings } = await loadInstitutionalSettingsFromDb();
      if (!settings.maintenance_mode) {
        return next();
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (token) {
        const verified = await verifyBearerToken(token);
        if (verified.authUser?.is_general_admin) {
          return next();
        }
      }
      return res.status(503).json({
        error: "La plataforma est\xE1 temporalmente en mantenci\xF3n.",
        maintenance: true
      });
    } catch {
      return next();
    }
  });
  const routeDeps = {
    getSupabaseUrl,
    hasSupabaseAdminConfig,
    getSupabaseAdmin,
    getSupabaseAuthClient,
    getSupabaseAnonServerClient,
    requireAuth,
    requireStaff,
    requireAdmin,
    requireGeneralAdmin,
    apiLimiter,
    strictAdminLimiter,
    bibleLimiter,
    bibleSearchLimiter,
    extractMissingColumnName,
    isEnvGeneralAdminEmail,
    mutateProfileWithFallback,
    defaultInstitutionalSettings: DEFAULT_INSTITUTIONAL_SETTINGS,
    loadInstitutionalSettingsFromDb,
    setMaintenanceOverride: (next) => {
      serverMaintenanceOverride = next;
    },
    setInstitutionalSettingsCache: (nextCache) => {
      institutionalSettingsCache = nextCache;
    },
    getMemoryFallbackLabels: () => {
      const list = [];
      if (serverMaintenanceOverride !== null) list.push("Modo mantenci\xF3n temporal en memoria");
      if (serverBillingEndMonthOverride !== null) list.push("Mes de cierre financiero temporal en memoria");
      if (serverRotationScheduleOverride !== null) list.push("Rotaci\xF3n anual temporal en memoria");
      if (serverSiteCmsOverride !== void 0) list.push("Autoadministraci\xF3n CMS temporal en memoria");
      if (hasMemoryAuditFallback()) list.push("Historial de auditor\xEDa temporal en memoria");
      return list;
    },
    sanitizeAnnualRotationScheduleServer,
    getDefaultRotationScheduleServer,
    setRotationScheduleOverride: (schedule) => {
      serverRotationScheduleOverride = schedule;
    },
    setSiteCmsOverride: (config) => {
      serverSiteCmsOverride = config;
    }
  };
  registerStaffMutationsRoutes(app, routeDeps);
  registerBibleRoutes(app, routeDeps);
  registerGeneralAdminRoutes(app, routeDeps);
  const { dispatchWebPushNotifications } = registerCalendarAndPushRoutes(app, routeDeps);
  registerRetentionAndPrayerRoutes(app, routeDeps);
  registerAcademicSchedulesRoutes(app, routeDeps);
  registerAuditRoutes(app, routeDeps);
  registerCmsRoutes(app, routeDeps);
  app.get("/api/health", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    const runtime = process.env.VERCEL || process.env.VERCEL_ENV ? "vercel" : "node";
    const hasAdmin = hasSupabaseAdminConfig();
    const hasAnon = Boolean(getSupabaseUrl() && process.env.VITE_SUPABASE_ANON_KEY?.trim());
    if (!hasAdmin && !hasAnon) {
      return res.status(200).json({ ok: true, status: "ok", db: "unconfigured", runtime, timestamp });
    }
    try {
      const db = hasAdmin ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const { error } = await db.from("institutional_settings").select("id").limit(1);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error?.code || "");
        const schemaOnlyErr = code === "42P01" || code === "PGRST205" || msg.includes("does not exist") || msg.includes("schema cache");
        if (!schemaOnlyErr) {
          return res.status(503).json({ ok: false, status: "degraded", db: "error", runtime, timestamp });
        }
      }
      return res.status(200).json({ ok: true, status: "ok", db: "connected", runtime, timestamp });
    } catch {
      return res.status(503).json({ ok: false, status: "degraded", db: "error", runtime, timestamp });
    }
  });
  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({
      id: req.authUser.id,
      email: req.authUser.email,
      role: req.authUser.role,
      full_name: req.authUser.full_name,
      is_general_admin: Boolean(req.authUser.is_general_admin)
    });
  });
  app.get("/api/profile/me", requireAuth, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: profile, error } = await client.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (error || !profile) {
        return res.status(404).json({ error: "No se encontr\xF3 tu perfil de usuario." });
      }
      let meta = {};
      if (hasSupabaseAdminConfig()) {
        try {
          const { data: authData } = await getSupabaseAdmin().auth.admin.getUserById(userId);
          meta = authData?.user?.user_metadata || {};
        } catch {
        }
      }
      res.json({
        profile: {
          ...profile,
          city: profile.city ?? meta.city ?? "",
          church_name: profile.church_name ?? meta.church_name ?? "",
          pastor_reference: profile.pastor_reference ?? meta.pastor_reference ?? "",
          emergency_contact: profile.emergency_contact ?? meta.emergency_contact ?? ""
        }
      });
    } catch (error) {
      console.error("Error cargando perfil propio:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar tu perfil." });
    }
  });
  app.patch("/api/profile/me", requireAuth, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const body = req.body || {};
      const cleanText = (val, maxLen) => {
        if (val === null || val === void 0) return null;
        if (typeof val !== "string") return null;
        const trimmed = val.trim().slice(0, maxLen);
        return trimmed.length > 0 ? trimmed : null;
      };
      const phone = cleanText(body.phone, 40);
      const city = cleanText(body.city, 80);
      const churchName = cleanText(body.church_name, 140);
      const pastorReference = cleanText(body.pastor_reference, 140);
      const emergencyContact = cleanText(body.emergency_contact, 140);
      if (phone && !/^[+0-9()\s.-]{6,40}$/.test(phone)) {
        return res.status(400).json({ error: "Ingresa un tel\xE9fono o WhatsApp v\xE1lido (solo d\xEDgitos, espacios, +, -, par\xE9ntesis)." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (hasSupabaseAdminConfig()) {
        const supabaseAdmin = getSupabaseAdmin();
        const updates = {
          phone,
          city,
          church_name: churchName,
          pastor_reference: pastorReference,
          emergency_contact: emergencyContact,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        const { error: profileErr } = await mutateProfileWithFallback(supabaseAdmin, "update", updates, userId);
        if (profileErr) throw profileErr;
        try {
          const { data: existingAuth } = await supabaseAdmin.auth.admin.getUserById(userId);
          const currentMeta = existingAuth?.user?.user_metadata || {};
          await supabaseAdmin.auth.admin.updateUserById(userId, {
            user_metadata: {
              ...currentMeta,
              phone: phone || "",
              city: city || "",
              church_name: churchName || "",
              pastor_reference: pastorReference || "",
              emergency_contact: emergencyContact || ""
            }
          });
        } catch {
        }
        const { data: updatedProfile2 } = await supabaseAdmin.from("profiles").select("*").eq("id", userId).maybeSingle();
        return res.json({
          success: true,
          profile: {
            ...updatedProfile2 || {},
            phone: phone ?? updatedProfile2?.phone ?? "",
            city: city ?? updatedProfile2?.city ?? "",
            church_name: churchName ?? updatedProfile2?.church_name ?? "",
            pastor_reference: pastorReference ?? updatedProfile2?.pastor_reference ?? "",
            emergency_contact: emergencyContact ?? updatedProfile2?.emergency_contact ?? ""
          }
        });
      }
      const userClient = getSupabaseAuthClient(token);
      const { error: rlsErr } = await userClient.from("profiles").update({ phone, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", userId);
      if (rlsErr) throw rlsErr;
      const { data: updatedProfile } = await userClient.from("profiles").select("*").eq("id", userId).maybeSingle();
      return res.json({
        success: true,
        profile: {
          ...updatedProfile || {},
          phone: phone ?? "",
          city: city ?? "",
          church_name: churchName ?? "",
          pastor_reference: pastorReference ?? "",
          emergency_contact: emergencyContact ?? ""
        }
      });
    } catch (error) {
      console.error("Error actualizando perfil propio:", error);
      res.status(500).json({ error: error?.message || "No se pudieron guardar tus datos personales." });
    }
  });
  app.post("/api/admin/create-user", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    let createdAuthUserId = null;
    try {
      const {
        email,
        password,
        full_name,
        role,
        is_general_admin,
        rut,
        phone,
        year_level,
        current_module_index,
        admission_year,
        admission_date,
        billing_start_date,
        billing_end_date,
        current_group_level,
        curriculum_round,
        academic_status,
        student_type,
        curriculum_plan_version,
        academic_notes,
        unlocked_years,
        unlocked_modules,
        city,
        church_name,
        pastor_reference,
        emergency_contact
      } = req.body || {};
      const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedName = typeof full_name === "string" ? full_name.trim() : "";
      const normalizedRole = typeof role === "string" ? role.trim().toLowerCase() : "student";
      const wantGeneralAdmin = Boolean(is_general_admin) && normalizedRole === "admin";
      if (!normalizedEmail || !normalizedEmail.includes("@")) {
        return res.status(400).json({ error: "Correo electr\xF3nico inv\xE1lido." });
      }
      if (!normalizedName || normalizedName.length < 2) {
        return res.status(400).json({ error: "El nombre completo es obligatorio." });
      }
      if (typeof password !== "string" || password.length < 6) {
        return res.status(400).json({ error: "La contrase\xF1a debe tener al menos 6 caracteres." });
      }
      if (!ALLOWED_ROLES.has(normalizedRole)) {
        return res.status(400).json({ error: "Rol especificado no v\xE1lido." });
      }
      if (normalizedRole === "admin" && req.authUser?.role !== "admin") {
        return res.status(403).json({ error: "Solo un administrador puede crear cuentas con rol administrador." });
      }
      if (wantGeneralAdmin && !req.authUser?.is_general_admin) {
        return res.status(403).json({ error: "Solo el Administrador General puede otorgar permisos de Administrador General." });
      }
      if (billing_start_date && billing_end_date && billing_end_date < billing_start_date) {
        return res.status(400).json({ error: "La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para crear usuarios."
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: normalizedName },
        app_metadata: wantGeneralAdmin ? { is_general_admin: true } : {}
      });
      if (authError || !authData?.user) {
        return res.status(400).json({ error: authError?.message || "No se pudo crear el usuario en autenticaci\xF3n." });
      }
      createdAuthUserId = authData.user.id;
      const profileData = {
        id: authData.user.id,
        full_name: normalizedName,
        role: normalizedRole,
        is_general_admin: wantGeneralAdmin,
        email: normalizedEmail,
        rut: rut ? String(rut).trim() : null,
        phone: phone ? String(phone).trim() : null,
        year_level: Number(year_level) || Number(current_group_level) || 1,
        current_module_index: Number(current_module_index) || 0,
        student_type: normalizeStudentType(student_type)
      };
      if (admission_year !== void 0) profileData.admission_year = admission_year;
      if (admission_date !== void 0) profileData.admission_date = admission_date || null;
      if (billing_start_date !== void 0) profileData.billing_start_date = billing_start_date || null;
      if (billing_end_date !== void 0) profileData.billing_end_date = billing_end_date || null;
      if (current_group_level !== void 0) profileData.current_group_level = current_group_level;
      if (curriculum_round !== void 0) profileData.curriculum_round = curriculum_round;
      if (academic_status !== void 0) profileData.academic_status = academic_status;
      if (curriculum_plan_version !== void 0) profileData.curriculum_plan_version = curriculum_plan_version;
      if (academic_notes !== void 0) profileData.academic_notes = academic_notes || null;
      if (unlocked_years !== void 0) profileData.unlocked_years = sanitizeUnlockedYears(unlocked_years);
      if (unlocked_modules !== void 0) profileData.unlocked_modules = sanitizeUnlockedModules(unlocked_modules);
      if (city !== void 0) profileData.city = typeof city === "string" && city.trim() ? city.trim().slice(0, 120) : null;
      if (church_name !== void 0) profileData.church_name = typeof church_name === "string" && church_name.trim() ? church_name.trim().slice(0, 160) : null;
      if (pastor_reference !== void 0) profileData.pastor_reference = typeof pastor_reference === "string" && pastor_reference.trim() ? pastor_reference.trim().slice(0, 160) : null;
      if (emergency_contact !== void 0) profileData.emergency_contact = typeof emergency_contact === "string" && emergency_contact.trim() ? emergency_contact.trim().slice(0, 160) : null;
      const { error: profileError, strippedColumns } = await mutateProfileWithFallback(
        supabaseAdmin,
        "insert",
        profileData
      );
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId).catch(() => {
        });
        throw profileError;
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "user_created",
        entity_type: "profile",
        entity_id: authData.user.id,
        target_user_id: authData.user.id,
        target_label: normalizedName,
        summary: `Cuenta creada para "${normalizedName}" (${normalizedEmail}) con rol ${normalizedRole}${wantGeneralAdmin ? " + Admin General" : ""}.`,
        details: {
          email: normalizedEmail,
          role: normalizedRole,
          is_general_admin: wantGeneralAdmin,
          year_level: profileData.year_level,
          student_type: profileData.student_type
        }
      });
      res.json({
        success: true,
        user: { id: authData.user.id, email: authData.user.email },
        schemaWarning: strippedColumns.length > 0 ? "Algunos campos avanzados requieren ejecutar las migraciones pendientes en Supabase." : void 0
      });
    } catch (error) {
      console.error("Error creando usuario:", error);
      res.status(500).json({ error: error?.message || "Error interno al crear usuario." });
    }
  });
  app.put("/api/admin/update-user/:userId", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const userId = String(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId || "");
      if (!UUID_REGEX.test(userId)) {
        return res.status(400).json({ error: "Identificador de usuario inv\xE1lido." });
      }
      const {
        email,
        password,
        full_name,
        role,
        is_general_admin,
        rut,
        phone,
        year_level,
        current_module_index,
        admission_year,
        admission_date,
        billing_start_date,
        billing_end_date,
        current_group_level,
        curriculum_round,
        academic_status,
        student_type,
        curriculum_plan_version,
        academic_notes,
        unlocked_years,
        unlocked_modules,
        city,
        church_name,
        pastor_reference,
        emergency_contact
      } = req.body || {};
      const rawEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const normalizedName = typeof full_name === "string" ? full_name.trim() : "";
      const normalizedRole = typeof role === "string" ? role.trim().toLowerCase() : "student";
      if (rawEmail && !rawEmail.includes("@")) {
        return res.status(400).json({ error: "El formato del correo electr\xF3nico es inv\xE1lido." });
      }
      if (!normalizedName || normalizedName.length < 2) {
        return res.status(400).json({ error: "El nombre completo es obligatorio." });
      }
      if (password && (typeof password !== "string" || password.length < 6)) {
        return res.status(400).json({ error: "La nueva contrase\xF1a debe tener al menos 6 caracteres." });
      }
      if (!ALLOWED_ROLES.has(normalizedRole)) {
        return res.status(400).json({ error: "Rol especificado no v\xE1lido." });
      }
      if (billing_start_date && billing_end_date && billing_end_date < billing_start_date) {
        return res.status(400).json({ error: "La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para actualizar credenciales de usuario."
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      let targetQuery = await supabaseAdmin.from("profiles").select("role, email, is_general_admin").eq("id", userId).maybeSingle();
      if (targetQuery.error && extractMissingColumnName(targetQuery.error)) {
        targetQuery = await supabaseAdmin.from("profiles").select("role, email").eq("id", userId).maybeSingle();
      }
      const targetProfile = targetQuery.data;
      if (!targetProfile) {
        return res.status(404).json({ error: "Usuario no encontrado." });
      }
      if (req.authUser?.role !== "admin" && (String(targetProfile.role).toLowerCase() === "admin" || normalizedRole === "admin")) {
        return res.status(403).json({ error: "Solo un administrador puede gestionar cuentas con rol administrador." });
      }
      const { data: existingAuthLookup } = await supabaseAdmin.auth.admin.getUserById(userId).catch(() => ({ data: null }));
      const targetCurrentlyGeneralAdmin = Boolean(targetProfile.is_general_admin) || existingAuthLookup?.user?.app_metadata?.is_general_admin === true || isEnvGeneralAdminEmail(targetProfile.email || existingAuthLookup?.user?.email);
      const requestedGeneralAdmin = typeof is_general_admin === "boolean" ? is_general_admin && normalizedRole === "admin" : targetCurrentlyGeneralAdmin && normalizedRole === "admin";
      if ((targetCurrentlyGeneralAdmin || requestedGeneralAdmin !== targetCurrentlyGeneralAdmin) && !req.authUser?.is_general_admin) {
        return res.status(403).json({
          error: "Solo un Administrador General puede modificar cuentas o permisos de Administrador General."
        });
      }
      const effectiveEmail = rawEmail || (typeof targetProfile.email === "string" ? targetProfile.email.trim().toLowerCase() : "");
      try {
        const existingAuthData = existingAuthLookup;
        if (existingAuthData?.user) {
          const authUpdates = {
            user_metadata: { full_name: normalizedName }
          };
          const currentAuthEmail = (existingAuthData.user.email || "").trim().toLowerCase();
          if (effectiveEmail && effectiveEmail.includes("@") && effectiveEmail !== currentAuthEmail) {
            authUpdates.email = effectiveEmail;
            authUpdates.email_confirm = true;
          }
          if (password) {
            authUpdates.password = password;
          }
          if (req.authUser?.is_general_admin && typeof is_general_admin === "boolean") {
            authUpdates.app_metadata = {
              ...existingAuthData.user.app_metadata || {},
              is_general_admin: requestedGeneralAdmin
            };
          }
          const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, authUpdates);
          if (authError) {
            return res.status(400).json({ error: authError.message || "Error actualizando credenciales de acceso." });
          }
        } else if (password) {
          return res.status(400).json({ error: "No se encontr\xF3 cuenta de autenticaci\xF3n vinculada para cambiar contrase\xF1a." });
        }
      } catch (authLookupErr) {
        if (password || rawEmail && rawEmail !== (targetProfile.email || "").trim().toLowerCase()) {
          return res.status(400).json({ error: authLookupErr?.message || "No se pudieron actualizar las credenciales en Auth." });
        }
      }
      const profileUpdates = {
        full_name: normalizedName,
        role: normalizedRole,
        rut: rut ? String(rut).trim() : null,
        phone: phone ? String(phone).trim() : null,
        year_level: Number(year_level) || Number(current_group_level) || 1,
        current_module_index: Number(current_module_index) || 0,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (req.authUser?.is_general_admin && typeof is_general_admin === "boolean") {
        profileUpdates.is_general_admin = requestedGeneralAdmin;
      } else if (normalizedRole !== "admin") {
        profileUpdates.is_general_admin = false;
      }
      if (effectiveEmail) {
        profileUpdates.email = effectiveEmail;
      }
      if (admission_year !== void 0) profileUpdates.admission_year = admission_year;
      if (admission_date !== void 0) profileUpdates.admission_date = admission_date || null;
      if (billing_start_date !== void 0) profileUpdates.billing_start_date = billing_start_date || null;
      if (billing_end_date !== void 0) profileUpdates.billing_end_date = billing_end_date || null;
      if (current_group_level !== void 0) profileUpdates.current_group_level = current_group_level;
      if (curriculum_round !== void 0) profileUpdates.curriculum_round = curriculum_round;
      if (academic_status !== void 0) profileUpdates.academic_status = academic_status;
      if (student_type !== void 0) profileUpdates.student_type = normalizeStudentType(student_type);
      if (curriculum_plan_version !== void 0) profileUpdates.curriculum_plan_version = curriculum_plan_version;
      if (academic_notes !== void 0) profileUpdates.academic_notes = academic_notes || null;
      if (unlocked_years !== void 0) profileUpdates.unlocked_years = sanitizeUnlockedYears(unlocked_years);
      if (unlocked_modules !== void 0) profileUpdates.unlocked_modules = sanitizeUnlockedModules(unlocked_modules);
      if (city !== void 0) profileUpdates.city = typeof city === "string" && city.trim() ? city.trim().slice(0, 120) : null;
      if (church_name !== void 0) profileUpdates.church_name = typeof church_name === "string" && church_name.trim() ? church_name.trim().slice(0, 160) : null;
      if (pastor_reference !== void 0) profileUpdates.pastor_reference = typeof pastor_reference === "string" && pastor_reference.trim() ? pastor_reference.trim().slice(0, 160) : null;
      if (emergency_contact !== void 0) profileUpdates.emergency_contact = typeof emergency_contact === "string" && emergency_contact.trim() ? emergency_contact.trim().slice(0, 160) : null;
      const { error: profileError, strippedColumns } = await mutateProfileWithFallback(
        supabaseAdmin,
        "update",
        profileUpdates,
        userId
      );
      if (profileError) throw profileError;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "user_updated",
        entity_type: "profile",
        entity_id: userId,
        target_user_id: userId,
        target_label: normalizedName,
        summary: `Perfil de "${normalizedName}" actualizado (rol: ${normalizedRole}${academic_status ? `, estado: ${academic_status}` : ""}${password ? ", contrase\xF1a restablecida" : ""}).`,
        details: {
          previous_role: targetProfile.role,
          new_role: normalizedRole,
          year_level: profileUpdates.year_level,
          current_group_level: current_group_level ?? null,
          academic_status: academic_status ?? null,
          student_type: student_type ?? null,
          password_reset: Boolean(password),
          is_general_admin: requestedGeneralAdmin
        }
      });
      res.json({
        success: true,
        schemaWarning: strippedColumns.length > 0 ? "Algunos campos avanzados requieren ejecutar las migraciones pendientes en Supabase." : void 0
      });
    } catch (error) {
      console.error("Error actualizando usuario:", error);
      res.status(500).json({ error: error?.message || "Error interno al actualizar usuario." });
    }
  });
  app.post("/api/admin/bulk-promote", strictAdminLimiter, requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets del servidor para ejecutar la promoci\xF3n masiva."
        });
      }
      const sourceYear = Number(req.body?.sourceYear);
      const mode = req.body?.mode === "graduate" ? "graduate" : req.body?.mode === "advance_year" ? "advance_year" : null;
      const rawIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
      if (!Number.isInteger(sourceYear) || sourceYear < 1 || sourceYear > 6) {
        return res.status(400).json({ error: "A\xF1o de origen inv\xE1lido (debe ser entre 1\xB0 y 6\xB0 A\xF1o)." });
      }
      if (!mode) {
        return res.status(400).json({ error: "Modo de promoci\xF3n inv\xE1lido." });
      }
      if (mode === "advance_year" && sourceYear >= 6) {
        return res.status(400).json({ error: "Los alumnos de 6\xB0 A\xF1o deben promoverse en modalidad Graduado." });
      }
      const uniqueIds = Array.from(
        new Set(
          rawIds.filter((id) => typeof id === "string" && UUID_REGEX.test(id.trim())).map((id) => id.trim())
        )
      );
      if (uniqueIds.length === 0 || uniqueIds.length > 500) {
        return res.status(400).json({ error: "Selecciona entre 1 y 500 alumnos v\xE1lidos para promover." });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data: profilesData, error: fetchError } = await supabaseAdmin.from("profiles").select("id, role, year_level, current_group_level, student_type, academic_status, billing_end_date").in("id", uniqueIds);
      if (fetchError) {
        throw fetchError;
      }
      const targetRows = profilesData || [];
      const targetYear = mode === "graduate" ? 6 : Math.min(6, sourceYear + 1);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const todayDate = nowIso.split("T")[0];
      let updatedCount = 0;
      const skippedIds = [];
      for (const row of targetRows) {
        if (String(row.role || "").toLowerCase() !== "student") {
          skippedIds.push(row.id);
          continue;
        }
        const rowLevel = Math.min(6, Math.max(1, Number(row.current_group_level || row.year_level || 1)));
        if (rowLevel !== sourceYear) {
          skippedIds.push(row.id);
          continue;
        }
        const updates = mode === "graduate" ? {
          student_type: "graduate",
          academic_status: "graduated",
          year_level: 6,
          current_group_level: 6,
          billing_end_date: row.billing_end_date || todayDate,
          updated_at: nowIso
        } : {
          year_level: targetYear,
          current_group_level: targetYear,
          updated_at: nowIso
        };
        const { error: updateErr } = await mutateProfileWithFallback(
          supabaseAdmin,
          "update",
          updates,
          row.id
        );
        if (updateErr) {
          skippedIds.push(row.id);
        } else {
          updatedCount += 1;
        }
      }
      if (updatedCount === 0) {
        return res.status(400).json({
          error: "Ninguno de los alumnos seleccionados cumpl\xEDa los requisitos vigentes para este grupo de origen."
        });
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "users",
        action: "students_bulk_promoted",
        entity_type: "profiles_batch",
        target_label: `${updatedCount} alumno(s) de ${sourceYear}\xB0 A\xF1o`,
        summary: mode === "graduate" ? `Promoci\xF3n masiva a Graduados ejecutada para ${updatedCount} alumno(s) desde ${sourceYear}\xB0 A\xF1o.` : `Promoci\xF3n masiva de ${sourceYear}\xB0 A\xF1o a ${targetYear}\xB0 A\xF1o ejecutada para ${updatedCount} alumno(s).`,
        details: {
          mode,
          source_year: sourceYear,
          target_year: targetYear,
          updated_count: updatedCount,
          skipped_count: skippedIds.length
        }
      });
      res.json({
        success: true,
        updatedCount,
        skippedCount: skippedIds.length,
        targetYear,
        mode
      });
    } catch (error) {
      console.error("Error en promoci\xF3n masiva:", error);
      res.status(500).json({ error: error?.message || "Error interno al procesar la promoci\xF3n masiva." });
    }
  });
  app.post("/api/staff/grades", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [req.body];
      if (!rawItems.length || rawItems.length > 200) {
        return res.status(400).json({ error: "Cantidad de calificaciones inv\xE1lida." });
      }
      const savedRows = [];
      for (const item of rawItems) {
        const targetUserId = String(item?.user_id || "");
        const subject = typeof item?.subject === "string" ? item.subject.trim() : "";
        const numericGrade = Number(item?.grade);
        const dateStr = typeof item?.date === "string" ? item.date.trim() : (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        const existingId = item?.existing_id ? String(item.existing_id) : null;
        if (!UUID_REGEX.test(targetUserId) || !subject || isNaN(numericGrade) || numericGrade < 1 || numericGrade > 7) {
          return res.status(400).json({ error: "Datos de calificaci\xF3n inv\xE1lidos (usuario, asignatura o rango 1.0 - 7.0)." });
        }
        const fullPayload = {
          user_id: targetUserId,
          subject,
          grade: parseFloat(numericGrade.toFixed(1)),
          date: dateStr
        };
        if (item?.academic_year !== void 0) fullPayload.academic_year = Number(item.academic_year) || (/* @__PURE__ */ new Date()).getFullYear();
        if (item?.level !== void 0) fullPayload.level = Number(item.level) || 1;
        if (item?.subject_name) fullPayload.subject_name = String(item.subject_name).trim();
        const minimalPayload = {
          user_id: targetUserId,
          subject,
          grade: parseFloat(numericGrade.toFixed(1)),
          date: dateStr
        };
        const runGradeMutation = async (payload) => {
          if (existingId) {
            const updateBody = { ...payload };
            delete updateBody.user_id;
            return supabaseAdmin.from("grades").update(updateBody).eq("id", existingId).select();
          }
          return supabaseAdmin.from("grades").insert([payload]).select();
        };
        let { data, error } = await runGradeMutation(fullPayload);
        if (error) {
          const code = String(error.code || "");
          const msg = String(error.message || "").toLowerCase();
          if (code === "PGRST204" || code === "42703" || msg.includes("column") || msg.includes("academic_year") || msg.includes("level") || msg.includes("subject_name")) {
            const retryRes = await runGradeMutation(minimalPayload);
            data = retryRes.data;
            error = retryRes.error;
          }
        }
        if (error) throw error;
        if (Array.isArray(data) && data[0]) {
          savedRows.push(data[0]);
        }
      }
      const uniqueTargetIds = Array.from(
        new Set(rawItems.map((i) => String(i?.user_id || "")).filter(Boolean))
      );
      const firstItem = rawItems[0] || {};
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "grades",
        action: "grade_saved",
        entity_type: "grade",
        entity_id: savedRows[0]?.id ? String(savedRows[0].id) : null,
        target_user_id: uniqueTargetIds.length === 1 ? uniqueTargetIds[0] : null,
        summary: rawItems.length === 1 ? `Calificaci\xF3n ${firstItem.existing_id ? "modificada" : "registrada"} en "${firstItem.subject}": ${Number(firstItem.grade).toFixed(1)}.` : `${savedRows.length} calificaciones guardadas en lote (ej. "${firstItem.subject || "M\xF3dulo"}").`,
        details: {
          count: savedRows.length,
          subject: firstItem.subject || null,
          grade: rawItems.length === 1 ? Number(firstItem.grade) : void 0,
          academic_year: firstItem.academic_year ?? null
        }
      });
      res.json({ success: true, data: savedRows });
    } catch (error) {
      console.error("Error guardando calificaciones en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo guardar la calificaci\xF3n." });
    }
  });
  app.delete("/api/staff/grades/:gradeId", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const gradeId = String(Array.isArray(req.params.gradeId) ? req.params.gradeId[0] : req.params.gradeId || "").trim();
      if (!gradeId) {
        return res.status(400).json({ error: "Identificador de nota inv\xE1lido." });
      }
      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const { error } = await supabaseAdmin.from("grades").delete().eq("id", gradeId);
      if (error) throw error;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "grades",
        action: "grade_deleted",
        entity_type: "grade",
        entity_id: gradeId,
        summary: `Calificaci\xF3n #${gradeId} eliminada del registro acad\xE9mico.`,
        details: { grade_id: gradeId }
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Error eliminando nota en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo eliminar la calificaci\xF3n." });
    }
  });
  app.post("/api/staff/payments", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const { user_id, item_name, amount, category, academic_year, payment_kind, installment_month, status } = req.body || {};
      const targetUserId = String(user_id || "");
      const cleanItem = typeof item_name === "string" ? item_name.trim() : "";
      const cleanStatus = String(status || "");
      if (!UUID_REGEX.test(targetUserId) || !cleanItem || !["paid", "late", "pending"].includes(cleanStatus)) {
        return res.status(400).json({ error: "Datos de pago inv\xE1lidos." });
      }
      const supabaseAdmin = getDbClientForRequest(req, routeDeps);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      const defaultAmount = String(category || "").toLowerCase().includes("matr\xEDcula") ? instSettings.enrollment_fee_clp : instSettings.monthly_fee_clp;
      const fullPayload = {
        user_id: targetUserId,
        item_name: cleanItem,
        amount: Number(amount) || defaultAmount,
        category: category || "Mensualidad",
        academic_year: academic_year ?? null,
        payment_kind: payment_kind ?? null,
        installment_month: installment_month ?? null,
        status: cleanStatus,
        updated_at: nowIso
      };
      const legacyPayload = {
        user_id: targetUserId,
        item_name: cleanItem,
        amount: Number(amount) || defaultAmount,
        category: category || "Mensualidad",
        status: cleanStatus,
        updated_at: nowIso
      };
      const minimalPayload = {
        user_id: targetUserId,
        item_name: cleanItem,
        status: cleanStatus,
        updated_at: nowIso
      };
      const savePaymentPayload = async (payload) => {
        const resUpsert = await supabaseAdmin.from("payments").upsert(payload, { onConflict: "user_id,item_name" }).select();
        if (resUpsert.error && String(resUpsert.error.message || "").toLowerCase().includes("unique")) {
          const { data: existing } = await supabaseAdmin.from("payments").select("id").eq("user_id", targetUserId).eq("item_name", cleanItem).maybeSingle();
          if (existing?.id) {
            return supabaseAdmin.from("payments").update(payload).eq("id", existing.id).select();
          }
          return supabaseAdmin.from("payments").insert([payload]).select();
        }
        return resUpsert;
      };
      let result = await savePaymentPayload(fullPayload);
      if (result.error && (String(result.error.message || "").toLowerCase().includes("column") || String(result.error.code || "") === "PGRST204")) {
        result = await savePaymentPayload(legacyPayload);
        if (result.error && (String(result.error.message || "").toLowerCase().includes("column") || String(result.error.code || "") === "PGRST204")) {
          result = await savePaymentPayload(minimalPayload);
        }
      }
      if (result.error) throw result.error;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "payments",
        action: "student_payment_updated",
        entity_type: "payment",
        entity_id: result.data?.[0]?.id ? String(result.data[0].id) : null,
        target_user_id: targetUserId,
        summary: `Pago "${cleanItem}" actualizado a estado "${cleanStatus}" ($${(Number(amount) || defaultAmount).toLocaleString("es-CL")} CLP).`,
        details: {
          item_name: cleanItem,
          status: cleanStatus,
          amount_clp: Number(amount) || defaultAmount,
          category: category || "Mensualidad",
          academic_year: academic_year ?? null
        }
      });
      res.json({ success: true, data: result.data?.[0] || null });
    } catch (error) {
      console.error("Error actualizando pago en staff API:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar el pago." });
    }
  });
  const isValidAdmissionSignature = (sig) => {
    if (typeof sig !== "string") return false;
    const trimmed = sig.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("data:image/png;base64,")) {
      const b64 = trimmed.slice("data:image/png;base64,".length);
      return b64.length >= 40 && b64.length <= 22e4 && /^[A-Za-z0-9+/=]+$/.test(b64);
    }
    if (trimmed.startsWith("TYPED:")) {
      const text = trimmed.slice(6).trim();
      return text.length >= 3 && text.length <= 120;
    }
    return false;
  };
  app.post("/api/admissions/apply", admissionsLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 140) : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 160) : "";
      const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
      const rut = typeof body.rut === "string" ? body.rut.trim().slice(0, 30) : "";
      const city = typeof body.city === "string" ? body.city.trim().slice(0, 80) : "";
      const churchName = typeof body.church_name === "string" ? body.church_name.trim().slice(0, 140) : "";
      const pastorReference = typeof body.pastor_reference === "string" ? body.pastor_reference.trim().slice(0, 140) : "";
      const studentType = body.student_type === "auditor" ? "auditor" : "regular";
      const desiredYearLevel = Math.min(Math.max(parseInt(String(body.desired_year_level || "1"), 10) || 1, 1), 6);
      const motivation = typeof body.motivation === "string" ? body.motivation.trim().slice(0, 1200) : "";
      const termsAccepted = body.terms_accepted === true;
      const signatureData = typeof body.signature_data === "string" ? body.signature_data.trim() : "";
      if (fullName.length < 3) {
        return res.status(400).json({ error: "Ingresa tu nombre completo (m\xEDnimo 3 caracteres)." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Ingresa un correo electr\xF3nico v\xE1lido." });
      }
      if (phone.length < 6) {
        return res.status(400).json({ error: "Ingresa un tel\xE9fono o WhatsApp de contacto." });
      }
      if (motivation.length < 10) {
        return res.status(400).json({ error: "Cu\xE9ntanos brevemente tu motivaci\xF3n o llamado para estudiar." });
      }
      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      if (!termsAccepted) {
        return res.status(400).json({
          error: `Debes aceptar las cl\xE1usulas acad\xE9micas y arancelarias ($${instSettings.enrollment_fee_clp.toLocaleString("es-CL")} matr\xEDcula / $${instSettings.monthly_fee_clp.toLocaleString("es-CL")} mensualidad).`
        });
      }
      if (!isValidAdmissionSignature(signatureData)) {
        return res.status(400).json({ error: "Debes registrar tu firma electr\xF3nica v\xE1lida para enviar la postulaci\xF3n." });
      }
      if (!getSupabaseUrl() || !hasSupabaseAdminConfig() && !process.env.VITE_SUPABASE_ANON_KEY?.trim()) {
        return res.status(503).json({
          error: "El sistema de postulaci\xF3n en l\xEDnea a\xFAn no tiene configurada la conexi\xF3n a base de datos."
        });
      }
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAnonServerClient();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const trackingCode = `SBL-${instSettings.academic_year || (/* @__PURE__ */ new Date()).getFullYear()}-${crypto5.randomBytes(3).toString("hex").toUpperCase()}`;
      const fullPayload = {
        tracking_code: trackingCode,
        full_name: fullName,
        email,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        signature_data: signatureData,
        signed_at: nowIso,
        terms_accepted: true,
        terms_accepted_at: nowIso,
        enrollment_fee_clp: studentType === "auditor" ? 0 : instSettings.enrollment_fee_clp,
        monthly_fee_clp: studentType === "auditor" ? 0 : instSettings.monthly_fee_clp,
        academic_approved: false,
        enrollment_paid: false,
        status: "pending"
      };
      const legacyPayload = {
        full_name: fullName,
        email,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        status: "pending"
      };
      let schemaWarning;
      let { error } = await client.from("admissions_applications").insert([fullPayload]);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (msg.includes("admissions_applications") && msg.includes("does not exist")) {
          return res.status(503).json({
            error: "Falta ejecutar la migraci\xF3n de postulaciones en Supabase. Cont\xE1ctanos por WhatsApp o correo mientras se activa."
          });
        }
        if (code === "PGRST204" || code === "42703" || msg.includes("column")) {
          const retry = await client.from("admissions_applications").insert([legacyPayload]);
          if (retry.error) throw retry.error;
          schemaWarning = "Tu postulaci\xF3n fue registrada, pero falta aplicar el script SQL de Admisi\xF3n V2 para guardar la firma y seguimiento autom\xE1tico.";
        } else {
          throw error;
        }
      }
      res.status(201).json({
        success: true,
        tracking_code: schemaWarning ? null : trackingCode,
        schemaWarning,
        message: "Tu postulaci\xF3n fue recibida correctamente. Secretar\xEDa Acad\xE9mica revisar\xE1 tus antecedentes."
      });
    } catch (error) {
      console.error("Error recibiendo postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo registrar la postulaci\xF3n." });
    }
  });
  const ADMISSION_CORRECTION_MARKER = "[CORRECCION_SOLICITADA]";
  const ADMISSION_RESUBMITTED_MARKER = "[CORRECCION_ENVIADA]";
  function normalizeAdmissionRecord(row) {
    if (!row) return row;
    const rawNotes = typeof row.admin_notes === "string" ? row.admin_notes : "";
    let normalizedStatus = row.status;
    let cleanNotes = rawNotes;
    let correctionSubmittedAt = row.correction_submitted_at || null;
    if (rawNotes.startsWith(ADMISSION_CORRECTION_MARKER)) {
      normalizedStatus = "needs_correction";
      cleanNotes = rawNotes.slice(ADMISSION_CORRECTION_MARKER.length).trim();
    } else if (rawNotes.startsWith(ADMISSION_RESUBMITTED_MARKER)) {
      const rest = rawNotes.slice(ADMISSION_RESUBMITTED_MARKER.length).trim();
      const dateMatch = rest.match(/^\[([^\]]+)\]\s*(.*)$/s);
      if (dateMatch) {
        if (!correctionSubmittedAt) correctionSubmittedAt = dateMatch[1];
        cleanNotes = dateMatch[2].trim();
      } else {
        cleanNotes = rest;
      }
    }
    return {
      ...row,
      status: normalizedStatus,
      admin_notes: cleanNotes || null,
      correction_submitted_at: correctionSubmittedAt
    };
  }
  app.post("/api/admissions/lookup", admissionsLimiter, async (req, res) => {
    try {
      const trackingCode = typeof req.body?.tracking_code === "string" ? req.body.tracking_code.trim().toUpperCase().slice(0, 32) : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 160) : "";
      if (!/^SBL-\d{4}-[A-F0-9]{6}$/.test(trackingCode)) {
        return res.status(400).json({ error: "Formato de c\xF3digo de postulaci\xF3n inv\xE1lido (ejemplo: SBL-2026-A1B2C3)." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Ingresa el correo electr\xF3nico con el que postulaste." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "La consulta p\xFAblica en l\xEDnea requiere configurar SUPABASE_SERVICE_ROLE_KEY en el servidor."
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const extendedSelect = "id, tracking_code, full_name, email, phone, rut, city, church_name, pastor_reference, student_type, desired_year_level, motivation, status, admin_notes, correction_requested_at, correction_submitted_at, academic_approved, academic_approved_at, enrollment_paid, enrollment_paid_at, enrollment_payment_ref, enrollment_fee_clp, monthly_fee_clp, terms_accepted, terms_accepted_at, signature_data, signed_at, created_user_id, created_at";
      const baseSelect = "id, tracking_code, full_name, email, phone, rut, city, church_name, pastor_reference, student_type, desired_year_level, motivation, status, admin_notes, academic_approved, academic_approved_at, enrollment_paid, enrollment_paid_at, enrollment_payment_ref, enrollment_fee_clp, monthly_fee_clp, terms_accepted, terms_accepted_at, signature_data, signed_at, created_user_id, created_at";
      let { data: appRow, error } = await supabaseAdmin.from("admissions_applications").select(extendedSelect).eq("tracking_code", trackingCode).maybeSingle();
      if (error && extractMissingColumnName(error)) {
        const retry = await supabaseAdmin.from("admissions_applications").select(baseSelect).eq("tracking_code", trackingCode).maybeSingle();
        appRow = retry.data;
        error = retry.error;
      }
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (msg.includes("tracking_code") || msg.includes("column")) {
          return res.status(503).json({
            error: "Falta ejecutar la actualizaci\xF3n SQL de Admisi\xF3n V2 en Supabase."
          });
        }
        throw error;
      }
      if (!appRow || String(appRow.email || "").trim().toLowerCase() !== email) {
        return res.status(404).json({
          error: "No encontramos una postulaci\xF3n que coincida con ese c\xF3digo y correo electr\xF3nico."
        });
      }
      res.json({
        success: true,
        application: normalizeAdmissionRecord(appRow)
      });
    } catch (error) {
      console.error("Error consultando postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo consultar el estado de la postulaci\xF3n." });
    }
  });
  app.post("/api/admissions/correct", admissionsLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const trackingCode = typeof body.tracking_code === "string" ? body.tracking_code.trim().toUpperCase().slice(0, 32) : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 160) : "";
      if (!/^SBL-\d{4}-[A-F0-9]{6}$/.test(trackingCode)) {
        return res.status(400).json({ error: "C\xF3digo de postulaci\xF3n inv\xE1lido." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Correo electr\xF3nico inv\xE1lido." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "La correcci\xF3n en l\xEDnea requiere configurar SUPABASE_SERVICE_ROLE_KEY en el servidor."
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data: currentRaw, error: fetchErr } = await supabaseAdmin.from("admissions_applications").select("*").eq("tracking_code", trackingCode).maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!currentRaw || String(currentRaw.email || "").trim().toLowerCase() !== email) {
        return res.status(404).json({ error: "No encontramos una postulaci\xF3n que coincida con ese c\xF3digo y correo." });
      }
      const currentNormalized = normalizeAdmissionRecord(currentRaw);
      if (currentNormalized.status !== "needs_correction") {
        return res.status(400).json({
          error: "Esta postulaci\xF3n no se encuentra actualmente en estado Pendiente de correcci\xF3n."
        });
      }
      if (currentRaw.created_user_id) {
        return res.status(400).json({ error: "Esta postulaci\xF3n ya fue matriculada y tiene usuario activo." });
      }
      const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 140) : "";
      const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
      const rut = typeof body.rut === "string" ? body.rut.trim().slice(0, 30) : "";
      const city = typeof body.city === "string" ? body.city.trim().slice(0, 80) : "";
      const churchName = typeof body.church_name === "string" ? body.church_name.trim().slice(0, 140) : "";
      const pastorReference = typeof body.pastor_reference === "string" ? body.pastor_reference.trim().slice(0, 140) : "";
      const studentType = body.student_type === "auditor" ? "auditor" : "regular";
      const desiredYearLevel = Math.min(Math.max(parseInt(String(body.desired_year_level || currentRaw.desired_year_level || "1"), 10) || 1, 1), 6);
      const motivation = typeof body.motivation === "string" ? body.motivation.trim().slice(0, 1200) : "";
      if (fullName.length < 3) {
        return res.status(400).json({ error: "Ingresa tu nombre completo (m\xEDnimo 3 caracteres)." });
      }
      if (phone.length < 6) {
        return res.status(400).json({ error: "Ingresa un tel\xE9fono o WhatsApp v\xE1lido." });
      }
      if (motivation.length < 10) {
        return res.status(400).json({ error: "Ingresa tu motivaci\xF3n o llamado para estudiar (m\xEDnimo 10 caracteres)." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
      const previousCleanNote = currentNormalized.admin_notes ? `Observaci\xF3n previa: ${currentNormalized.admin_notes}` : "";
      const updateWithTimestamps = {
        full_name: fullName,
        phone,
        rut: rut || null,
        city: city || null,
        church_name: churchName || null,
        pastor_reference: pastorReference || null,
        student_type: studentType,
        desired_year_level: desiredYearLevel,
        motivation,
        enrollment_fee_clp: studentType === "auditor" ? 0 : instSettings.enrollment_fee_clp,
        monthly_fee_clp: studentType === "auditor" ? 0 : instSettings.monthly_fee_clp,
        status: "pending",
        correction_submitted_at: nowIso,
        admin_notes: previousCleanNote || null,
        updated_at: nowIso
      };
      let { data: updated, error: updateErr } = await supabaseAdmin.from("admissions_applications").update(updateWithTimestamps).eq("id", currentRaw.id).select().maybeSingle();
      if (updateErr && extractMissingColumnName(updateErr)) {
        const fallbackUpdate = { ...updateWithTimestamps };
        delete fallbackUpdate.correction_submitted_at;
        fallbackUpdate.admin_notes = `${ADMISSION_RESUBMITTED_MARKER} [${nowIso}] ${previousCleanNote}`.trim();
        const retry = await supabaseAdmin.from("admissions_applications").update(fallbackUpdate).eq("id", currentRaw.id).select().maybeSingle();
        updated = retry.data;
        updateErr = retry.error;
      }
      if (updateErr) throw updateErr;
      res.json({
        success: true,
        application: normalizeAdmissionRecord(updated),
        message: "Tus datos corregidos fueron enviados. Administraci\xF3n revisar\xE1 nuevamente tu postulaci\xF3n."
      });
    } catch (error) {
      console.error("Error enviando correcci\xF3n de postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo guardar la correcci\xF3n de la postulaci\xF3n." });
    }
  });
  app.get("/api/admin/admissions", requireAuth, requireStaff, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data, error } = await client.from("admissions_applications").select("*").order("created_at", { ascending: false }).limit(250);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (msg.includes("admissions_applications") || msg.includes("does not exist")) {
          return res.status(200).json({ applications: [], migrationPending: true });
        }
        throw error;
      }
      res.json({ applications: (data || []).map((row) => normalizeAdmissionRecord(row)), migrationPending: false });
    } catch (error) {
      console.error("Error listando postulantes:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar la bandeja de postulantes." });
    }
  });
  app.patch("/api/admin/admissions/:applicationId/stage", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulaci\xF3n inv\xE1lido." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: currentRaw, error: fetchErr } = await client.from("admissions_applications").select("*").eq("id", applicationId).maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!currentRaw) {
        return res.status(404).json({ error: "Postulaci\xF3n no encontrada." });
      }
      const current = normalizeAdmissionRecord(currentRaw);
      const body = req.body || {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextAcademicApproved = typeof body.academic_approved === "boolean" ? body.academic_approved : Boolean(current.academic_approved);
      const nextEnrollmentPaid = typeof body.enrollment_paid === "boolean" ? body.enrollment_paid : Boolean(current.enrollment_paid);
      const paymentRef = typeof body.enrollment_payment_ref === "string" ? body.enrollment_payment_ref.trim().slice(0, 120) : current.enrollment_payment_ref || null;
      const adminNotes = typeof body.admin_notes === "string" ? body.admin_notes.trim().slice(0, 1e3) : current.admin_notes || null;
      let nextStatus;
      if (body.status === "rejected") {
        nextStatus = "rejected";
      } else if (body.status === "needs_correction") {
        if (!adminNotes || adminNotes.length < 5) {
          return res.status(400).json({
            error: "Indica claramente al postulante qu\xE9 dato falta o necesita correcci\xF3n."
          });
        }
        nextStatus = "needs_correction";
      } else if (nextAcademicApproved && nextEnrollmentPaid) {
        nextStatus = "approved";
      } else if (nextAcademicApproved || nextEnrollmentPaid || body.status === "in_review") {
        nextStatus = "in_review";
      } else {
        nextStatus = "pending";
      }
      const finalAcademicApproved = nextStatus === "rejected" || nextStatus === "needs_correction" ? false : nextAcademicApproved;
      const updatePayload = {
        academic_approved: finalAcademicApproved,
        academic_approved_at: finalAcademicApproved ? current.academic_approved_at || nowIso : null,
        academic_approved_by: finalAcademicApproved ? current.academic_approved_by || req.authUser?.id || null : null,
        enrollment_paid: nextEnrollmentPaid,
        enrollment_paid_at: nextEnrollmentPaid ? current.enrollment_paid_at || nowIso : null,
        enrollment_payment_ref: paymentRef || null,
        admin_notes: adminNotes,
        status: nextStatus,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      if (nextStatus === "needs_correction") {
        updatePayload.correction_requested_at = nowIso;
      }
      let { data, error } = await client.from("admissions_applications").update(updatePayload).eq("id", applicationId).select().maybeSingle();
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (extractMissingColumnName(error) || code === "23514" || msg.includes("status_check")) {
          const fallbackPayload = { ...updatePayload };
          delete fallbackPayload.correction_requested_at;
          if (nextStatus === "needs_correction") {
            fallbackPayload.status = "pending";
            fallbackPayload.admin_notes = `${ADMISSION_CORRECTION_MARKER} ${adminNotes || ""}`.trim();
          }
          const retry = await client.from("admissions_applications").update(fallbackPayload).eq("id", applicationId).select().maybeSingle();
          data = retry.data;
          error = retry.error;
        }
      }
      if (error) throw error;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_stage_updated",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_label: current.full_name || current.email || applicationId,
        summary: `Etapa de postulaci\xF3n de ${current.full_name || applicationId} actualizada a "${nextStatus}" (Acad: ${finalAcademicApproved ? "S\xED" : "No"}, Matr\xEDcula: ${nextEnrollmentPaid ? "Pagada" : "Pendiente"}).`,
        details: {
          previous_status: current.status,
          next_status: nextStatus,
          academic_approved: finalAcademicApproved,
          enrollment_paid: nextEnrollmentPaid,
          tracking_code: current.tracking_code || null
        }
      });
      res.json({ success: true, application: normalizeAdmissionRecord(data) });
    } catch (error) {
      console.error("Error actualizando etapa de postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar la etapa de postulaci\xF3n." });
    }
  });
  app.patch("/api/admin/admissions/:applicationId/status", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulaci\xF3n inv\xE1lido." });
      }
      const { status, admin_notes } = req.body || {};
      if (!["pending", "in_review", "needs_correction", "approved", "rejected"].includes(String(status || ""))) {
        return res.status(400).json({ error: "Estado de postulaci\xF3n no v\xE1lido." });
      }
      const cleanNotes = typeof admin_notes === "string" ? admin_notes.trim().slice(0, 1e3) : null;
      if (status === "needs_correction" && (!cleanNotes || cleanNotes.length < 5)) {
        return res.status(400).json({
          error: "Indica claramente qu\xE9 informaci\xF3n falta o debe corregir el postulante."
        });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updateFields = {
        status,
        admin_notes: cleanNotes,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      if (status === "rejected" || status === "needs_correction") {
        updateFields.academic_approved = false;
      }
      if (status === "needs_correction") {
        updateFields.correction_requested_at = nowIso;
      }
      let { data, error } = await client.from("admissions_applications").update(updateFields).eq("id", applicationId).select().maybeSingle();
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (extractMissingColumnName(error) || code === "23514" || msg.includes("status_check")) {
          const fallbackFields = { ...updateFields };
          delete fallbackFields.correction_requested_at;
          if (status === "needs_correction") {
            fallbackFields.status = "pending";
            fallbackFields.admin_notes = `${ADMISSION_CORRECTION_MARKER} ${cleanNotes || ""}`.trim();
          }
          const retry = await client.from("admissions_applications").update(fallbackFields).eq("id", applicationId).select().maybeSingle();
          data = retry.data;
          error = retry.error;
        }
      }
      if (error) throw error;
      if (!data) {
        return res.status(404).json({ error: "Postulaci\xF3n no encontrada." });
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_status_updated",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_label: data.full_name || data.email || applicationId,
        summary: `Estado de postulaci\xF3n de ${data.full_name || applicationId} cambiado a "${status}".`,
        details: { status, admin_notes: cleanNotes }
      });
      res.json({ success: true, application: normalizeAdmissionRecord(data) });
    } catch (error) {
      console.error("Error actualizando postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo actualizar la postulaci\xF3n." });
    }
  });
  app.post("/api/admin/admissions/:applicationId/approve", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    let createdAuthUserId = null;
    try {
      const applicationId = String(Array.isArray(req.params.applicationId) ? req.params.applicationId[0] : req.params.applicationId || "");
      if (!UUID_REGEX.test(applicationId)) {
        return res.status(400).json({ error: "Identificador de postulaci\xF3n inv\xE1lido." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({
          error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets para crear cuentas autom\xE1ticamente."
        });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data: appRowRaw, error: fetchErr } = await supabaseAdmin.from("admissions_applications").select("*").eq("id", applicationId).maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!appRowRaw) {
        return res.status(404).json({ error: "Postulaci\xF3n no encontrada." });
      }
      const appRow = normalizeAdmissionRecord(appRowRaw);
      if (appRow.created_user_id) {
        return res.status(400).json({ error: "Esta postulaci\xF3n ya tiene una cuenta vinculada en el portal." });
      }
      const body = req.body || {};
      const finalAcademicApproved = typeof body.academic_approved === "boolean" ? body.academic_approved : Boolean(appRow.academic_approved);
      const finalEnrollmentPaid = typeof body.enrollment_paid === "boolean" ? body.enrollment_paid : Boolean(appRow.enrollment_paid);
      if (!finalAcademicApproved || !finalEnrollmentPaid) {
        return res.status(400).json({
          error: "La aprobaci\xF3n requiere completar ambas etapas: revisi\xF3n administrativa aprobada y pago de matr\xEDcula confirmado."
        });
      }
      const manualPassword = typeof body.password === "string" ? body.password.trim() : "";
      if (manualPassword && manualPassword.length < 6) {
        return res.status(400).json({ error: "La contrase\xF1a inicial debe tener al menos 6 caracteres." });
      }
      const generatedPassword = manualPassword || `Sbl.${crypto5.randomBytes(5).toString("hex")}`;
      const chosenYear = Math.min(Math.max(parseInt(String(body.year_level || appRow.desired_year_level || 1), 10) || 1, 1), 6);
      const chosenType = body.student_type === "auditor" || body.student_type === void 0 && appRow.student_type === "auditor" ? "auditor" : "regular";
      const admissionYear = parseInt(String(body.admission_year || (/* @__PURE__ */ new Date()).getFullYear()), 10) || (/* @__PURE__ */ new Date()).getFullYear();
      const todayIso = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const billingStart = typeof body.billing_start_date === "string" && body.billing_start_date.trim() ? body.billing_start_date.trim() : chosenType === "regular" ? todayIso : null;
      const adminNotes = typeof body.admin_notes === "string" ? body.admin_notes.trim().slice(0, 1e3) : appRow.admin_notes;
      const normalizedEmail = String(appRow.email || "").trim().toLowerCase();
      const normalizedName = String(appRow.full_name || "").trim();
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: {
          full_name: normalizedName,
          phone: appRow.phone || "",
          city: appRow.city || "",
          church_name: appRow.church_name || "",
          pastor_reference: appRow.pastor_reference || ""
        }
      });
      if (authError || !authData?.user) {
        return res.status(400).json({ error: authError?.message || "No se pudo crear la cuenta en Supabase Auth." });
      }
      createdAuthUserId = authData.user.id;
      const noteParts = [
        appRow.church_name ? `Iglesia: ${appRow.church_name}` : "",
        appRow.pastor_reference ? `Ref. Pastoral: ${appRow.pastor_reference}` : "",
        appRow.city ? `Ciudad: ${appRow.city}` : "",
        appRow.tracking_code ? `Postulaci\xF3n: ${appRow.tracking_code}` : "",
        adminNotes || ""
      ].filter(Boolean);
      const profileData = {
        id: createdAuthUserId,
        full_name: normalizedName,
        role: "student",
        email: normalizedEmail,
        rut: appRow.rut || null,
        phone: appRow.phone || null,
        city: appRow.city || null,
        church_name: appRow.church_name || null,
        pastor_reference: appRow.pastor_reference || null,
        year_level: chosenYear,
        current_group_level: chosenYear,
        current_module_index: 0,
        student_type: chosenType,
        admission_year: admissionYear,
        admission_date: todayIso,
        billing_start_date: billingStart,
        curriculum_round: 1,
        academic_status: "active",
        curriculum_plan_version: "PLAN_6_YEARS",
        academic_notes: noteParts.join(" \xB7 ") || null
      };
      const { error: profileError } = await mutateProfileWithFallback(supabaseAdmin, "insert", profileData);
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId).catch(() => {
        });
        throw profileError;
      }
      if (chosenType === "regular" && finalEnrollmentPaid) {
        const { settings: instSettings } = await loadInstitutionalSettingsFromDb();
        const feeAmount = Number(appRow.enrollment_fee_clp) || instSettings.enrollment_fee_clp;
        const matriculaItem = `Matr\xEDcula ${admissionYear}`;
        const paymentPayloads = [
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            amount: feeAmount,
            category: "Matr\xEDcula",
            academic_year: admissionYear,
            payment_kind: "enrollment",
            status: "paid",
            updated_at: nowIso
          },
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            amount: feeAmount,
            category: "Matr\xEDcula",
            status: "paid",
            updated_at: nowIso
          },
          {
            user_id: createdAuthUserId,
            item_name: matriculaItem,
            status: "paid",
            updated_at: nowIso
          }
        ];
        for (const payload of paymentPayloads) {
          const { error: payErr } = await supabaseAdmin.from("payments").insert([payload]);
          if (!payErr) break;
          const msg = String(payErr.message || "").toLowerCase();
          if (!msg.includes("column")) break;
        }
      }
      const appUpdateFull = {
        status: "approved",
        academic_approved: true,
        academic_approved_at: appRow.academic_approved_at || nowIso,
        academic_approved_by: appRow.academic_approved_by || req.authUser?.id || null,
        enrollment_paid: true,
        enrollment_paid_at: appRow.enrollment_paid_at || nowIso,
        admin_notes: adminNotes || null,
        created_user_id: createdAuthUserId,
        reviewed_by: req.authUser?.id || null,
        reviewed_at: nowIso,
        updated_at: nowIso
      };
      let { data: updatedApp, error: updateAppErr } = await supabaseAdmin.from("admissions_applications").update(appUpdateFull).eq("id", applicationId).select().maybeSingle();
      if (updateAppErr && String(updateAppErr.message || "").toLowerCase().includes("column")) {
        const fallbackUpdate = await supabaseAdmin.from("admissions_applications").update({
          status: "approved",
          admin_notes: adminNotes || null,
          created_user_id: createdAuthUserId,
          reviewed_by: req.authUser?.id || null,
          reviewed_at: nowIso,
          updated_at: nowIso
        }).eq("id", applicationId).select().maybeSingle();
        updatedApp = fallbackUpdate.data;
        updateAppErr = fallbackUpdate.error;
      }
      if (updateAppErr) throw updateAppErr;
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "admissions",
        action: "admission_approved",
        entity_type: "admission_application",
        entity_id: applicationId,
        target_user_id: createdAuthUserId,
        target_label: normalizedName,
        summary: `Postulaci\xF3n de "${normalizedName}" (${normalizedEmail}) aprobada y cuenta de alumno creada en ${chosenYear}\xB0 A\xF1o (${chosenType}).`,
        details: {
          tracking_code: appRow.tracking_code || null,
          year_level: chosenYear,
          student_type: chosenType,
          admission_year: admissionYear,
          enrollment_paid: finalEnrollmentPaid
        }
      });
      res.json({
        success: true,
        application: normalizeAdmissionRecord(updatedApp),
        credentials: {
          userId: createdAuthUserId,
          email: normalizedEmail,
          tempPassword: generatedPassword
        }
      });
    } catch (error) {
      console.error("Error aprobando postulaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "Error interno al aprobar postulante." });
    }
  });
  const OFFICIAL_CURRICULUM_CATALOG = [
    { code: "Y1-M1", name: "Teolog\xEDa Sistem\xE1tica", nominal_year: 1, module_order: 1 },
    { code: "Y1-M2", name: "Hermen\xE9utica", nominal_year: 1, module_order: 2 },
    { code: "Y1-M3", name: "Pentateuco", nominal_year: 1, module_order: 3 },
    { code: "Y1-M4", name: "Homil\xE9tica", nominal_year: 1, module_order: 4 },
    { code: "Y2-M1", name: "Liderazgo Espiritual", nominal_year: 2, module_order: 1 },
    { code: "Y2-M2", name: "Libros Hist\xF3ricos", nominal_year: 2, module_order: 2 },
    { code: "Y2-M3", name: "Evangelios Sin\xF3pticos", nominal_year: 2, module_order: 3 },
    { code: "Y2-M4", name: "\xC9tica Cristiana", nominal_year: 2, module_order: 4 },
    { code: "Y3-M1", name: "Teolog\xEDa Juanina", nominal_year: 3, module_order: 1 },
    { code: "Y3-M2", name: "Hechos", nominal_year: 3, module_order: 2 },
    { code: "Y3-M3", name: "Libros Po\xE9ticos", nominal_year: 3, module_order: 3 },
    { code: "Y3-M4", name: "Romanos y G\xE1latas", nominal_year: 3, module_order: 4 },
    { code: "Y4-M1", name: "1\xB0 y 2\xB0 Corintios", nominal_year: 4, module_order: 1 },
    { code: "Y4-M2", name: "Libros Prof\xE9ticos", nominal_year: 4, module_order: 2 },
    { code: "Y4-M3", name: "Ep\xEDstolas Paulinas I", nominal_year: 4, module_order: 3 },
    { code: "Y4-M4", name: "Religiones Comparadas", nominal_year: 4, module_order: 4 },
    { code: "Y5-M1", name: "Ep\xEDstolas Paulinas II", nominal_year: 5, module_order: 1 },
    { code: "Y5-M2", name: "Din\xE1micas de Grupos Peque\xF1os", nominal_year: 5, module_order: 2 },
    { code: "Y5-M3", name: "Apocalipsis y Daniel", nominal_year: 5, module_order: 3 },
    { code: "Y5-M4", name: "Ep\xEDstolas Universales", nominal_year: 5, module_order: 4 },
    { code: "Y6-M1", name: "Homil\xE9tica II", nominal_year: 6, module_order: 1 },
    { code: "Y6-M2", name: "Historia de la Iglesia", nominal_year: 6, module_order: 2 },
    { code: "Y6-M3", name: "Hermen\xE9utica II", nominal_year: 6, module_order: 3 },
    { code: "Y6-M4", name: "Apolog\xE9tica", nominal_year: 6, module_order: 4 }
  ];
  const VALIDATION_NOTE_PREFIX = "[CONVALIDACI\xD3N]";
  function parseValidationSummaryFromNotes(rawNotes) {
    const clean = typeof rawNotes === "string" ? rawNotes.trim() : "";
    const parts = clean.startsWith(VALIDATION_NOTE_PREFIX) ? clean.slice(VALIDATION_NOTE_PREFIX.length).split("\xB7").map((s) => s.trim()) : [];
    let sourceInstitution = "Instituci\xF3n externa acreditada";
    let sourceSubject = "Asignatura equivalente";
    let documentRef = null;
    let extraNote = clean || null;
    for (const part of parts) {
      if (part.startsWith("Instituci\xF3n:")) sourceInstitution = part.slice("Instituci\xF3n:".length).trim();
      else if (part.startsWith("Ramo origen:")) sourceSubject = part.slice("Ramo origen:".length).trim();
      else if (part.startsWith("Respaldo:")) documentRef = part.slice("Respaldo:".length).trim() || null;
      else if (part.startsWith("Obs:")) extraNote = part.slice("Obs:".length).trim() || null;
    }
    return { sourceInstitution, sourceSubject, documentRef, extraNote };
  }
  async function ensureCurriculumModulesSeeded(client) {
    const mapByCode = {};
    const { data: existing, error } = await client.from("curriculum_modules").select("id, code, name, nominal_year").order("nominal_year", { ascending: true });
    if (error) {
      throw error;
    }
    for (const row of existing || []) {
      mapByCode[row.code] = row;
    }
    const missing = OFFICIAL_CURRICULUM_CATALOG.filter((m) => !mapByCode[m.code]);
    if (missing.length > 0) {
      const { data: inserted, error: insErr } = await client.from("curriculum_modules").upsert(
        missing.map((m) => ({
          code: m.code,
          name: m.name,
          nominal_year: m.nominal_year,
          module_order: m.module_order,
          active: true
        })),
        { onConflict: "code" }
      ).select("id, code, name, nominal_year");
      if (!insErr && inserted) {
        for (const row of inserted) {
          mapByCode[row.code] = row;
        }
      }
    }
    return mapByCode;
  }
  app.get("/api/my/validations", requireAuth, async (req, res) => {
    try {
      const userId = req.authUser.id;
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: cvRows, error: cvErr } = await client.from("course_validations").select("*").eq("user_id", userId).order("nominal_year", { ascending: true });
      if (!cvErr && Array.isArray(cvRows)) {
        return res.json({ validations: cvRows });
      }
      const { data: progressRows, error: progErr } = await client.from("student_module_progress").select("*, module:curriculum_modules(code, name, nominal_year)").eq("user_id", userId).eq("status", "validated");
      if (progErr) {
        return res.json({ validations: [] });
      }
      const mapped = (progressRows || []).map((row) => {
        const parsed = parseValidationSummaryFromNotes(row.notes);
        return {
          id: row.id || `${row.user_id}-${row.module_id}`,
          user_id: row.user_id,
          module_code: row.module?.code || "",
          module_name: row.module?.name || "",
          nominal_year: Number(row.module?.nominal_year || 1),
          source_institution: parsed.sourceInstitution,
          source_subject: parsed.sourceSubject,
          document_ref: parsed.documentRef,
          grade: row.grade !== null && row.grade !== void 0 ? Number(row.grade) : null,
          academic_cycle: row.academic_cycle || null,
          validated_at: row.completed_at || (row.updated_at ? String(row.updated_at).split("T")[0] : (/* @__PURE__ */ new Date()).toISOString().split("T")[0]),
          notes: parsed.extraNote
        };
      });
      res.json({ validations: mapped });
    } catch (error) {
      console.error("Error obteniendo convalidaciones propias:", error);
      res.status(500).json({ error: error?.message || "No se pudieron cargar tus convalidaciones." });
    }
  });
  app.get("/api/admin/validations", requireAuth, requireStaff, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const studentIdFilter = typeof req.query.studentId === "string" && UUID_REGEX.test(req.query.studentId.trim()) ? req.query.studentId.trim() : null;
      let cvQuery = client.from("course_validations").select("*").order("validated_at", { ascending: false });
      if (studentIdFilter) {
        cvQuery = cvQuery.eq("user_id", studentIdFilter);
      }
      const { data: cvRows, error: cvErr } = await cvQuery;
      let progressQuery = client.from("student_module_progress").select("*, module:curriculum_modules(code, name, nominal_year)").eq("status", "validated").order("updated_at", { ascending: false });
      if (studentIdFilter) {
        progressQuery = progressQuery.eq("user_id", studentIdFilter);
      }
      const { data: progRows, error: progErr } = await progressQuery;
      const combinedMap = /* @__PURE__ */ new Map();
      if (!progErr && Array.isArray(progRows)) {
        for (const row of progRows) {
          const code = row.module?.code || "";
          if (!code) continue;
          const parsed = parseValidationSummaryFromNotes(row.notes);
          combinedMap.set(`${row.user_id}::${code}`, {
            id: row.id || `${row.user_id}-${code}`,
            user_id: row.user_id,
            module_code: code,
            module_name: row.module?.name || "",
            nominal_year: Number(row.module?.nominal_year || 1),
            source_institution: parsed.sourceInstitution,
            source_subject: parsed.sourceSubject,
            document_ref: parsed.documentRef,
            grade: row.grade !== null && row.grade !== void 0 ? Number(row.grade) : null,
            academic_cycle: row.academic_cycle || null,
            validated_at: row.completed_at || (row.updated_at ? String(row.updated_at).split("T")[0] : (/* @__PURE__ */ new Date()).toISOString().split("T")[0]),
            notes: parsed.extraNote,
            created_at: row.created_at
          });
        }
      }
      if (!cvErr && Array.isArray(cvRows)) {
        for (const row of cvRows) {
          combinedMap.set(`${row.user_id}::${row.module_code}`, row);
        }
      }
      const userIds = Array.from(new Set(Array.from(combinedMap.values()).map((r) => r.user_id)));
      let profilesById = {};
      if (userIds.length > 0) {
        const { data: profs } = await client.from("profiles").select("id, full_name, email").in("id", userIds);
        for (const p of profs || []) {
          profilesById[p.id] = { full_name: p.full_name, email: p.email };
        }
      }
      const validations = Array.from(combinedMap.values()).map((item) => ({
        ...item,
        student_name: profilesById[item.user_id]?.full_name || "Estudiante",
        student_email: profilesById[item.user_id]?.email || ""
      }));
      res.json({
        validations,
        dedicatedTablePending: Boolean(cvErr),
        trajectoryTablePending: Boolean(progErr)
      });
    } catch (error) {
      console.error("Error listando convalidaciones:", error);
      res.status(500).json({ error: error?.message || "No se pudo cargar el registro de convalidaciones." });
    }
  });
  app.post("/api/admin/validations", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const body = req.body || {};
      const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
      const rawModuleCodes = Array.isArray(body.module_codes) ? body.module_codes.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean) : typeof body.module_code === "string" && body.module_code.trim() ? [body.module_code.trim().toUpperCase()] : [];
      const sourceInstitution = typeof body.source_institution === "string" ? body.source_institution.trim().slice(0, 160) : "";
      const sourceSubject = typeof body.source_subject === "string" ? body.source_subject.trim().slice(0, 160) : "";
      const documentRef = typeof body.document_ref === "string" ? body.document_ref.trim().slice(0, 140) : null;
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : null;
      const validatedAt = typeof body.validated_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.validated_at.trim()) ? body.validated_at.trim() : (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
      const academicCycle = parseInt(String(body.academic_cycle || validatedAt.slice(0, 4)), 10) || (/* @__PURE__ */ new Date()).getFullYear();
      let parsedGrade = null;
      if (body.grade !== void 0 && body.grade !== null && String(body.grade).trim() !== "") {
        const g = Number(body.grade);
        if (!Number.isFinite(g) || g < 4 || g > 7) {
          return res.status(400).json({
            error: "Si registras una nota homologada, debe estar entre 4.0 y 7.0 (o d\xE9jala vac\xEDa para convalidar sin nota num\xE9rica)."
          });
        }
        parsedGrade = Math.round(g * 10) / 10;
      }
      if (!UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Selecciona un estudiante v\xE1lido." });
      }
      if (rawModuleCodes.length === 0 || rawModuleCodes.length > 24) {
        return res.status(400).json({ error: "Selecciona al menos un ramo del plan de estudios para convalidar." });
      }
      if (sourceInstitution.length < 2) {
        return res.status(400).json({ error: "Indica la instituci\xF3n o seminario de origen." });
      }
      if (sourceSubject.length < 2) {
        return res.status(400).json({ error: "Indica la asignatura equivalente aprobada en origen." });
      }
      const selectedModules = rawModuleCodes.map((code) => OFFICIAL_CURRICULUM_CATALOG.find((m) => m.code === code)).filter((m) => Boolean(m));
      if (selectedModules.length !== rawModuleCodes.length) {
        return res.status(400).json({ error: "Uno o m\xE1s c\xF3digos de m\xF3dulo no pertenecen al plan oficial." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: studentProfile, error: stuErr } = await client.from("profiles").select("id, full_name, email, role").eq("id", studentId).maybeSingle();
      if (stuErr || !studentProfile) {
        return res.status(404).json({ error: "Estudiante no encontrado." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const formattedNote = [
        `${VALIDATION_NOTE_PREFIX} Instituci\xF3n: ${sourceInstitution}`,
        `Ramo origen: ${sourceSubject}`,
        documentRef ? `Respaldo: ${documentRef}` : null,
        notes ? `Obs: ${notes}` : null
      ].filter(Boolean).join(" \xB7 ");
      let modulesByCode = {};
      try {
        modulesByCode = await ensureCurriculumModulesSeeded(client);
      } catch {
      }
      let syncedProgressCount = 0;
      for (const mod of selectedModules) {
        const dbMod = modulesByCode[mod.code];
        if (!dbMod?.id) continue;
        const { error: progErr } = await client.from("student_module_progress").upsert(
          {
            user_id: studentId,
            module_id: dbMod.id,
            status: "validated",
            grade: parsedGrade,
            academic_cycle: academicCycle,
            completed_at: validatedAt,
            teacher_id: req.authUser?.id || null,
            notes: formattedNote,
            updated_at: nowIso
          },
          { onConflict: "user_id,module_id" }
        );
        if (!progErr) syncedProgressCount++;
      }
      let dedicatedSaved = false;
      const cvPayloads = selectedModules.map((mod) => ({
        user_id: studentId,
        module_code: mod.code,
        module_name: mod.name,
        nominal_year: mod.nominal_year,
        source_institution: sourceInstitution,
        source_subject: sourceSubject,
        document_ref: documentRef || null,
        grade: parsedGrade,
        academic_cycle: academicCycle,
        validated_at: validatedAt,
        notes: notes || null,
        validated_by: req.authUser?.id || null,
        validated_by_name: req.authUser?.full_name || "Administraci\xF3n",
        updated_at: nowIso
      }));
      const { data: cvInserted, error: cvErr } = await client.from("course_validations").upsert(cvPayloads, { onConflict: "user_id,module_code" }).select();
      if (!cvErr && cvInserted) {
        dedicatedSaved = true;
      }
      if (!dedicatedSaved && syncedProgressCount === 0) {
        return res.status(503).json({
          error: "Falta ejecutar la migraci\xF3n acad\xE9mica en Supabase (tablas student_module_progress / course_validations)."
        });
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "validations",
        action: "course_validation_created",
        entity_type: "course_validation",
        target_user_id: studentId,
        target_label: studentProfile.full_name || studentProfile.email || studentId,
        summary: `Convalidaci\xF3n de ${selectedModules.length} ramo(s) (${selectedModules.map((m) => m.code).join(", ")}) desde "${sourceInstitution}" para ${studentProfile.full_name || "Estudiante"}.`,
        details: {
          module_codes: selectedModules.map((m) => m.code),
          source_institution: sourceInstitution,
          source_subject: sourceSubject,
          grade: parsedGrade,
          academic_cycle: academicCycle
        }
      });
      res.status(201).json({
        success: true,
        count: selectedModules.length,
        validations: cvInserted || selectedModules.map((mod) => ({
          id: `${studentId}-${mod.code}`,
          user_id: studentId,
          student_name: studentProfile.full_name,
          student_email: studentProfile.email,
          module_code: mod.code,
          module_name: mod.name,
          nominal_year: mod.nominal_year,
          source_institution: sourceInstitution,
          source_subject: sourceSubject,
          document_ref: documentRef,
          grade: parsedGrade,
          academic_cycle: academicCycle,
          validated_at: validatedAt,
          notes
        }))
      });
    } catch (error) {
      console.error("Error registrando convalidaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo registrar la convalidaci\xF3n de ramos." });
    }
  });
  app.delete("/api/admin/validations/:studentId/:moduleCode", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const studentId = String(Array.isArray(req.params.studentId) ? req.params.studentId[0] : req.params.studentId || "").trim();
      const moduleCode = String(Array.isArray(req.params.moduleCode) ? req.params.moduleCode[0] : req.params.moduleCode || "").trim().toUpperCase();
      if (!UUID_REGEX.test(studentId) || !/^Y[1-6]-M[1-4]$/.test(moduleCode)) {
        return res.status(400).json({ error: "Par\xE1metros de convalidaci\xF3n inv\xE1lidos." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const client = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      await client.from("course_validations").delete().eq("user_id", studentId).eq("module_code", moduleCode);
      const { data: modRow } = await client.from("curriculum_modules").select("id").eq("code", moduleCode).maybeSingle();
      if (modRow?.id) {
        await client.from("student_module_progress").delete().eq("user_id", studentId).eq("module_id", modRow.id).eq("status", "validated");
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "validations",
        action: "course_validation_revoked",
        entity_type: "course_validation",
        entity_id: `${studentId}-${moduleCode}`,
        target_user_id: studentId,
        summary: `Convalidaci\xF3n del ramo ${moduleCode} revocada.`,
        details: { student_id: studentId, module_code: moduleCode }
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Error revocando convalidaci\xF3n:", error);
      res.status(500).json({ error: error?.message || "No se pudo revertir la convalidaci\xF3n." });
    }
  });
  app.get("/api/config/drive", requireAuth, (_req, res) => {
    res.json({
      libraryFolderId: process.env.GOOGLE_DRIVE_FOLDER_ID || ""
    });
  });
  app.get("/api/admin/drive-cleanup", (_req, res) => {
    res.status(405).json({ error: "M\xE9todo no permitido. Utiliza POST autenticado." });
  });
  app.post("/api/admin/drive-cleanup", strictAdminLimiter, requireAuth, requireGeneralAdmin, async (req, res) => {
    try {
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);
      const about = await drive.about.get({ fields: "storageQuota, user" });
      await drive.files.emptyTrash();
      const files = await drive.files.list({
        q: "'me' in owners and 'root' in parents and trashed = false",
        fields: "files(id, name, size)",
        pageSize: 100
      });
      let totalOrphanedSize = 0;
      let deletedCount = 0;
      if (files.data.files) {
        for (const f of files.data.files) {
          totalOrphanedSize += parseInt(f.size || "0", 10);
          try {
            await drive.files.delete({ fileId: f.id });
            deletedCount++;
          } catch (delErr) {
            console.error("Error eliminando archivo hu\xE9rfano:", delErr);
          }
        }
      }
      if (hasSupabaseAdminConfig() && req.authUser?.id) {
        try {
          await getSupabaseAdmin().from("user_activity").insert([{
            user_id: req.authUser.id,
            user_name: req.authUser.full_name || req.authUser.email || "Administrador General",
            activity_type: "report",
            details: `Limpieza de Google Drive ejecutada (${deletedCount} hu\xE9rfanos eliminados, ${(totalOrphanedSize / 1024 / 1024).toFixed(2)} MB liberados).`,
            created_at: (/* @__PURE__ */ new Date()).toISOString()
          }]);
        } catch {
        }
      }
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "system",
        action: "drive_cleanup_executed",
        entity_type: "google_drive",
        summary: `Limpieza de Google Drive ejecutada (${deletedCount} hu\xE9rfano(s) eliminado(s), ${(totalOrphanedSize / 1024 / 1024).toFixed(2)} MB liberados).`,
        details: {
          orphaned_found: files.data.files?.length || 0,
          orphaned_deleted: deletedCount,
          freed_mb: (totalOrphanedSize / 1024 / 1024).toFixed(2)
        }
      });
      res.json({
        success: true,
        quota: about.data.storageQuota,
        orphanedFilesFound: files.data.files?.length || 0,
        orphanedFilesDeleted: deletedCount,
        orphanedSizeFreedMB: (totalOrphanedSize / 1024 / 1024).toFixed(2)
      });
    } catch (error) {
      console.error("Error en drive-cleanup:", error);
      res.status(500).json({ error: "Error al limpiar almacenamiento de Drive." });
    }
  });
  app.get("/api/library", requireAuth, async (req, res) => {
    try {
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
      const requestedFolderId = typeof req.query.folderId === "string" ? req.query.folderId.trim() : "";
      const targetFolderId = requestedFolderId || rootFolderId || "";
      if (!rootFolderId || !process.env.GOOGLE_SERVICE_ACCOUNT_KEY) {
        return res.status(500).json({
          error: "Configuraci\xF3n de Google Drive faltante."
        });
      }
      if (!DRIVE_ID_REGEX.test(targetFolderId)) {
        return res.status(400).json({ error: "Identificador de carpeta inv\xE1lido." });
      }
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive.readonly"]);
      const insideRoot = await isDriveItemWithinRoot(drive, targetFolderId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Carpeta fuera del repositorio autorizado." });
      }
      const response = await drive.files.list({
        q: `'${targetFolderId}' in parents and trashed = false`,
        fields: "files(id, name, mimeType, size, webViewLink, iconLink, thumbnailLink)",
        orderBy: "folder,name",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      });
      res.json({
        files: response.data.files || [],
        currentFolderId: targetFolderId
      });
    } catch (error) {
      console.error("Error en Google Drive List:", error);
      res.status(500).json({ error: "Error al conectar con Google Drive." });
    }
  });
  app.post("/api/library/folder", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const { name, parentId } = req.body || {};
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      const targetParentId = typeof parentId === "string" && parentId.trim() ? parentId.trim() : rootFolderId;
      const folderName = typeof name === "string" ? name.trim().slice(0, 120) : "";
      if (!folderName) {
        return res.status(400).json({ error: "El nombre de la carpeta es obligatorio." });
      }
      if (!rootFolderId || !DRIVE_ID_REGEX.test(targetParentId)) {
        return res.status(400).json({ error: "Carpeta padre inv\xE1lida o no configurada." });
      }
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);
      const insideRoot = await isDriveItemWithinRoot(drive, targetParentId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Ubicaci\xF3n fuera de la Biblioteca del Seminario." });
      }
      const folder = await drive.files.create({
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: [targetParentId]
        },
        fields: "id, name",
        supportsAllDrives: true
      });
      try {
        await drive.permissions.create({
          fileId: folder.data.id,
          requestBody: {
            role: "reader",
            type: "anyone"
          },
          supportsAllDrives: true
        });
      } catch (permError) {
        console.warn("No se pudo hacer la carpeta p\xFAblica:", permError);
      }
      res.json(folder.data);
    } catch (error) {
      console.error("Error creando carpeta:", error);
      res.status(500).json({ error: "Error al crear carpeta." });
    }
  });
  app.post("/api/library/upload", strictAdminLimiter, requireAuth, requireStaff, upload.single("file"), async (req, res) => {
    try {
      const { parentId } = req.body || {};
      const file = req.file;
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      const targetParentId = typeof parentId === "string" && parentId.trim() ? parentId.trim() : rootFolderId;
      if (!file) {
        return res.status(400).json({ error: "Archivo faltante." });
      }
      if (!rootFolderId || !DRIVE_ID_REGEX.test(targetParentId)) {
        return res.status(400).json({ error: "Carpeta destino inv\xE1lida." });
      }
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);
      const insideRoot = await isDriveItemWithinRoot(drive, targetParentId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Destino fuera de la Biblioteca del Seminario." });
      }
      const safeFileName = path.basename(file.originalname || "documento").slice(0, 180);
      const response = await drive.files.create({
        requestBody: {
          name: safeFileName,
          parents: [targetParentId]
        },
        media: {
          mimeType: file.mimetype,
          body: Readable.from(file.buffer)
        },
        fields: "id, name, webViewLink",
        supportsAllDrives: true
      });
      try {
        await drive.permissions.create({
          fileId: response.data.id,
          requestBody: {
            role: "reader",
            type: "anyone"
          },
          supportsAllDrives: true
        });
      } catch (permError) {
        console.warn("No se pudo hacer el archivo p\xFAblico:", permError);
      }
      res.json(response.data);
    } catch (error) {
      console.error("Error subiendo archivo:", error);
      res.status(500).json({ error: "Error al subir archivo." });
    }
  });
  app.delete("/api/library/file/:fileId", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const fileId = String(Array.isArray(req.params.fileId) ? req.params.fileId[0] : req.params.fileId || "");
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      if (!DRIVE_ID_REGEX.test(fileId)) {
        return res.status(400).json({ error: "Identificador de archivo inv\xE1lido." });
      }
      if (fileId === rootFolderId) {
        return res.status(403).json({ error: "No se puede eliminar la carpeta ra\xEDz de la Biblioteca." });
      }
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive"]);
      const insideRoot = await isDriveItemWithinRoot(drive, fileId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "El recurso no pertenece a la Biblioteca autorizada." });
      }
      await drive.files.delete({
        fileId,
        supportsAllDrives: true
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Error eliminando archivo:", error);
      res.status(500).json({ error: "Error al eliminar archivo." });
    }
  });
  app.get("/api/library/download/:fileId", requireAuth, async (req, res) => {
    const fileId = String(Array.isArray(req.params.fileId) ? req.params.fileId[0] : req.params.fileId || "");
    try {
      const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
      if (!DRIVE_ID_REGEX.test(fileId)) {
        return res.status(400).json({ error: "Identificador de archivo inv\xE1lido." });
      }
      const drive = getDriveClient(["https://www.googleapis.com/auth/drive.readonly"]);
      const insideRoot = await isDriveItemWithinRoot(drive, fileId, rootFolderId);
      if (!insideRoot) {
        return res.status(403).json({ error: "Archivo fuera de la Biblioteca autorizada." });
      }
      const fileMetadata = await drive.files.get({
        fileId,
        fields: "id, name, mimeType, size",
        supportsAllDrives: true
      });
      const { name, mimeType, size } = fileMetadata.data;
      const isGoogleType = mimeType?.startsWith("application/vnd.google-apps.");
      let finalMimeType = mimeType || "application/octet-stream";
      let finalFileName = path.basename(name || "archivo");
      if (isGoogleType) {
        let exportMimeType = "application/pdf";
        let extension = ".pdf";
        if (mimeType === "application/vnd.google-apps.spreadsheet") {
          exportMimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
          extension = ".xlsx";
        } else if (mimeType === "application/vnd.google-apps.presentation") {
          exportMimeType = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
          extension = ".pptx";
        }
        const exportResponse = await drive.files.export(
          { fileId, mimeType: exportMimeType },
          { responseType: "stream" }
        );
        finalMimeType = exportMimeType;
        if (!finalFileName.toLowerCase().endsWith(extension)) {
          finalFileName += extension;
        }
        const encodedFileName = encodeURIComponent(finalFileName);
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedFileName}`);
        res.setHeader("Content-Type", finalMimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        exportResponse.data.pipe(res);
      } else {
        const response = await drive.files.get(
          { fileId, alt: "media", acknowledgeAbuse: true },
          { responseType: "stream" }
        );
        const encodedFileName = encodeURIComponent(finalFileName);
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedFileName}`);
        res.setHeader("Content-Type", finalMimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (size) {
          res.setHeader("Content-Length", size);
        }
        response.data.pipe(res);
      }
    } catch (error) {
      console.error("[Download] Error:", error.message);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error al procesar la descarga." });
      }
    }
  });
  const youtubeServerCache = /* @__PURE__ */ new Map();
  const inflightYoutubeRequests = /* @__PURE__ */ new Map();
  const YOUTUBE_TTL_MS = 10 * 60 * 1e3;
  function getYouTubeApiKey() {
    return (process.env.YOUTUBE_API_KEY || "").trim();
  }
  function extractPlaylistIdServer(url) {
    if (!url) return null;
    const match = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    return match ? match[1] : null;
  }
  function extractDirectVideoIdServer(url) {
    if (!url) return null;
    if (url.includes("list=")) return null;
    const match = url.match(/(?:youtu\.be\/|v\/|watch\?v=|\/live\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  }
  const YOUTUBE_ALLOWED_HOSTS = /* @__PURE__ */ new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be"
  ]);
  function validateYoutubePlaylistUrl(rawUrl) {
    if (rawUrl === null || rawUrl === void 0) {
      return { valid: true, normalized: "" };
    }
    if (typeof rawUrl !== "string") {
      return { valid: false, normalized: "", error: "El enlace debe ser texto v\xE1lido." };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { valid: true, normalized: "" };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        return { valid: false, normalized: "", error: "Solo se permiten enlaces seguros (https://)." };
      }
      if (!YOUTUBE_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
        return { valid: false, normalized: "", error: "El enlace debe pertenecer a YouTube (youtube.com o youtu.be)." };
      }
      const hasPlaylist = Boolean(extractPlaylistIdServer(trimmed));
      const hasVideo = Boolean(extractDirectVideoIdServer(trimmed));
      if (!hasPlaylist && !hasVideo) {
        return { valid: false, normalized: "", error: "El enlace debe incluir una lista (?list=...) o un video v\xE1lido de YouTube." };
      }
      return { valid: true, normalized: trimmed };
    } catch {
      return { valid: false, normalized: "", error: "Formato de enlace URL inv\xE1lido." };
    }
  }
  const SAFE_ICON_REGEX = /^fa-[a-z0-9-]+$/i;
  function normalizeModuleIcon(raw, fallback = "fa-play-circle") {
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (SAFE_ICON_REGEX.test(trimmed)) return trimmed;
    }
    return fallback;
  }
  function slugifyModulePart(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "clase";
  }
  const SERVER_CLASSES_BY_YEAR = {
    1: [
      { id: "y1-m1", title: "Teolog\xEDa Sistem\xE1tica", description: "Estudio ordenado de las doctrinas b\xEDblicas.", icon: "fa-layer-group", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZqhowjB6GStsshBwhq_r9mO" },
      { id: "y1-m2", title: "Hermen\xE9utica", description: "Principios b\xE1sicos de interpretaci\xF3n b\xEDblica.", icon: "fa-search", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZoMAYaokRqhfOoQ2Uu350n4" },
      { id: "y1-m3", title: "Pentateuco", description: "Estudio de los primeros cinco libros de la Biblia.", icon: "fa-scroll", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZr3j2su5jYUgx-D0amHyvMw" },
      { id: "y1-m4", title: "Homil\xE9tica", description: "Preparaci\xF3n y entrega de mensajes b\xEDblicos.", icon: "fa-microphone", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZpRAzduXRMiLVq2sncg1Ouk" }
    ],
    2: [
      { id: "y2-m1", title: "Liderazgo Espiritual", description: "Principios b\xEDblicos para el liderazgo cristiano.", icon: "fa-users", playlistUrl: "" },
      { id: "y2-m2", title: "Libros Hist\xF3ricos", description: "Historia de Israel y contexto b\xEDblico.", icon: "fa-landmark", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZpKYVc6QXTSJyH_Wy72Z6hk" },
      { id: "y2-m3", title: "Evangelios Sin\xF3pticos", description: "Vida y obra de Jesucristo seg\xFAn Mateo, Marcos y Lucas.", icon: "fa-cross", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZoKFHjf_HD0V_NxqS51-vgW" },
      { id: "y2-m4", title: "\xC9tica Cristiana", description: "La conducta cristiana a la luz de las Escrituras.", icon: "fa-balance-scale-left", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZqbPrxaTwWUv9PlvzxC_g6w" }
    ],
    3: [
      { id: "y3-m1", title: "Teolog\xEDa Juanina", description: "Estudio profundo de los escritos del ap\xF3stol Juan.", icon: "fa-book-bible", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZruyjDUVjsjodoP562s4IWP" },
      { id: "y3-m2", title: "Hechos", description: "Historia de la iglesia primitiva, los viajes misioneros y la expansi\xF3n del evangelio.", icon: "fa-earth-americas", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZojs9wxnDLaNqXjwLjsCCzx" },
      { id: "y3-m3", title: "Libros Po\xE9ticos", description: "An\xE1lisis literario y espiritual de Salmos, Proverbios, Job, Eclesiast\xE9s y Cantares.", icon: "fa-feather-pointed", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZqcFShdUPDp3BImSGxqKwD5" },
      { id: "y3-m4", title: "Romanos y G\xE1latas", description: "Exposici\xF3n doctrinal fundamental sobre la justificaci\xF3n, la fe y la vida cristiana.", icon: "fa-scroll", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZodLZEnIy0zGZvna1RhHjvZ" }
    ],
    4: [
      { id: "y4-m1", title: "1\xB0 y 2\xB0 Corintios", description: "Estudio exeg\xE9tico de las cartas de Pablo a la iglesia en Corinto.", icon: "fa-envelope-open-text", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZrNec9-o32NA_NTCj2Gw63T" },
      { id: "y4-m2", title: "Libros Prof\xE9ticos", description: "An\xE1lisis de los profetas mayores y menores, su contexto hist\xF3rico y mensaje mesi\xE1nico.", icon: "fa-fire-alt", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZq5ynNVsXtiFIEEu-AjqjqC" },
      { id: "y4-m3", title: "Ep\xEDstolas Paulinas I", description: "Primer grupo de cartas del ap\xF3stol Pablo, analizando su estructura y prop\xF3sito teol\xF3gico.", icon: "fa-pen-nib", playlistUrl: "https://www.youtube.com/playlist?list=PLOK3nRoFcMe8" },
      { id: "y4-m4", title: "Religiones Comparadas", description: "Estudio de las principales religiones del mundo y sectas desde una perspectiva b\xEDblica.", icon: "fa-balance-scale", playlistUrl: "" }
    ],
    5: [
      { id: "y5-m1", title: "Ep\xEDstolas Paulinas II", description: "Estudio continuado de las ep\xEDstolas del ap\xF3stol Pablo y su aplicaci\xF3n eclesial.", icon: "fa-envelope-open-text", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZoykWRcE4cp0IWqpzGSXkPP" },
      { id: "y5-m2", title: "Din\xE1micas de Grupos Peque\xF1os", description: "Herramientas pr\xE1cticas para la formaci\xF3n de creyentes y liderazgo efectivo.", icon: "fa-people-arrows", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZoWJDwZDjrFQkXo2o9CrCxl" },
      { id: "y5-m3", title: "Apocalipsis y Daniel", description: "Doctrina de las \xFAltimas cosas, profec\xEDa b\xEDblica y el plan final de Dios.", icon: "fa-hourglass-half", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZrNZV1m5ga66lO8gjC5jgx7" },
      { id: "y5-m4", title: "Ep\xEDstolas Universales", description: "Santiago, Pedro, Juan y Judas: Exhortaciones a la iglesia general.", icon: "fa-globe", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZpg_W3L6NG-6NYehfSd76Zf" }
    ],
    6: [
      { id: "y6-m1", title: "Homil\xE9tica II", description: "Perfeccionamiento en la preparaci\xF3n y entrega de sermones.", icon: "fa-microphone-alt", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZqZ_vJnHZpOhWG1Pe8n6LpC" },
      { id: "y6-m2", title: "Historia de la Iglesia", description: "Estudio del desarrollo de la iglesia cristiana desde los ap\xF3stoles hasta la actualidad.", icon: "fa-monument", playlistUrl: "https://www.youtube.com/playlist?list=PLWDUq3zNJXFg" },
      { id: "y6-m3", title: "Hermen\xE9utica II", description: "Reglas y m\xE9todos avanzados de interpretaci\xF3n b\xEDblica.", icon: "fa-search", playlistUrl: "https://www.youtube.com/playlist?list=PLWg_ID6b5ShA" },
      { id: "y6-m4", title: "Apolog\xE9tica", description: "Defensa racional y b\xEDblica de la fe cristiana ante los desaf\xEDos contempor\xE1neos.", icon: "fa-shield-alt", playlistUrl: "https://www.youtube.com/playlist?list=PLuSCiEP67LZqA_qBxVJ7XeHqtw9pD9ZZE" }
    ]
  };
  let playlistCyclesCache = null;
  const runtimeCycleOverrides = /* @__PURE__ */ new Map();
  const runtimeDeletedCycles = /* @__PURE__ */ new Set();
  async function loadPlaylistCycles() {
    if (playlistCyclesCache && Date.now() < playlistCyclesCache.expiresAt) {
      return {
        rows: playlistCyclesCache.rows,
        migrationPending: playlistCyclesCache.migrationPending
      };
    }
    const cycleMap = /* @__PURE__ */ new Map([
      [2025, { year: 2025, label: "Ciclo 2025", is_visible: true, sort_order: 2025, updated_at: null }],
      [2026, { year: 2026, label: "Ciclo 2026", is_visible: true, sort_order: 2026, updated_at: null }]
    ]);
    try {
      const { settings } = await loadInstitutionalSettingsFromDb();
      if (settings?.academic_year && !cycleMap.has(settings.academic_year)) {
        cycleMap.set(settings.academic_year, {
          year: settings.academic_year,
          label: `Ciclo ${settings.academic_year}`,
          is_visible: true,
          sort_order: settings.academic_year,
          updated_at: null
        });
      }
    } catch {
    }
    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin.from("playlist_cycles").select("year, label, is_visible, sort_order, updated_at").order("year", { ascending: true });
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (error.code === "42P01" || error.code === "PGRST205" || msg.includes("playlist_cycles") || msg.includes("does not exist")) {
          migrationPending = true;
        }
      } else if (Array.isArray(data)) {
        for (const row of data) {
          const y = Number(row?.year);
          if (Number.isInteger(y) && y >= 2020 && y <= 2100) {
            cycleMap.set(y, {
              year: y,
              label: typeof row.label === "string" && row.label.trim() ? row.label.trim() : `Ciclo ${y}`,
              is_visible: row.is_visible !== false,
              sort_order: typeof row.sort_order === "number" ? row.sort_order : y,
              updated_at: row.updated_at || null
            });
          }
        }
      }
    } catch {
      migrationPending = true;
    }
    for (const delYear of runtimeDeletedCycles) {
      cycleMap.delete(delYear);
    }
    for (const [yr, row] of runtimeCycleOverrides.entries()) {
      if (!runtimeDeletedCycles.has(yr)) {
        cycleMap.set(yr, row);
      }
    }
    const rows = Array.from(cycleMap.values()).sort((a, b) => a.year - b.year);
    playlistCyclesCache = {
      rows,
      migrationPending,
      expiresAt: Date.now() + 60 * 1e3
    };
    return { rows, migrationPending };
  }
  let playlistOverridesCache = null;
  const runtimePlaylistOverrides = /* @__PURE__ */ new Map();
  async function loadPlaylistOverrides() {
    if (playlistOverridesCache && Date.now() < playlistOverridesCache.expiresAt) {
      return {
        rows: playlistOverridesCache.rows,
        migrationPending: playlistOverridesCache.migrationPending
      };
    }
    const merged = /* @__PURE__ */ new Map();
    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin.from("module_playlists").select("module_id, year_level, academic_year, title, description, icon, playlist_url, is_released, is_custom, is_deleted, sort_order, updated_at");
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (error.code === "42703" || msg.includes("academic_year") || msg.includes("is_released") || msg.includes("is_custom") || msg.includes("description")) {
          migrationPending = true;
          const fallback = await supabaseAdmin.from("module_playlists").select("module_id, year_level, title, playlist_url, is_released, updated_at");
          if (fallback.error) {
            const legacyFallback = await supabaseAdmin.from("module_playlists").select("module_id, year_level, title, playlist_url, updated_at");
            if (!legacyFallback.error && Array.isArray(legacyFallback.data)) {
              for (const row of legacyFallback.data) {
                if (row?.module_id) {
                  merged.set(row.module_id, {
                    module_id: row.module_id,
                    year_level: Number(row.year_level) || 1,
                    academic_year: null,
                    title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : row.module_id,
                    description: "",
                    icon: "fa-play-circle",
                    playlist_url: typeof row.playlist_url === "string" ? row.playlist_url : "",
                    is_released: true,
                    is_custom: false,
                    is_deleted: false,
                    sort_order: 0,
                    updated_at: row.updated_at || null
                  });
                }
              }
            }
          } else if (Array.isArray(fallback.data)) {
            for (const row of fallback.data) {
              if (row?.module_id) {
                merged.set(row.module_id, {
                  module_id: row.module_id,
                  year_level: Number(row.year_level) || 1,
                  academic_year: null,
                  title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : row.module_id,
                  description: "",
                  icon: "fa-play-circle",
                  playlist_url: typeof row.playlist_url === "string" ? row.playlist_url : "",
                  is_released: row.is_released !== false,
                  is_custom: false,
                  is_deleted: false,
                  sort_order: 0,
                  updated_at: row.updated_at || null
                });
              }
            }
          }
        } else if (error.code === "42P01" || msg.includes("does not exist") || msg.includes("module_playlists")) {
          migrationPending = true;
        }
      } else if (Array.isArray(data)) {
        for (const row of data) {
          if (row?.module_id) {
            const ay = row.academic_year === null || row.academic_year === void 0 ? null : Number(row.academic_year);
            merged.set(row.module_id, {
              module_id: row.module_id,
              year_level: Number(row.year_level) || 1,
              academic_year: ay && Number.isInteger(ay) ? ay : null,
              title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : row.module_id,
              description: typeof row.description === "string" ? row.description : "",
              icon: normalizeModuleIcon(row.icon),
              playlist_url: typeof row.playlist_url === "string" ? row.playlist_url : "",
              is_released: row.is_released !== false,
              is_custom: Boolean(row.is_custom),
              is_deleted: Boolean(row.is_deleted),
              sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
              updated_at: row.updated_at || null
            });
          }
        }
      }
    } catch {
      migrationPending = true;
    }
    for (const [k, v] of runtimePlaylistOverrides.entries()) {
      merged.set(k, v);
    }
    playlistOverridesCache = {
      rows: merged,
      migrationPending,
      expiresAt: Date.now() + 60 * 1e3
    };
    return { rows: merged, migrationPending };
  }
  async function getEffectiveClassesByYear() {
    const [{ rows, migrationPending: modMigPending }, { rows: cycles, migrationPending: cycMigPending }] = await Promise.all([loadPlaylistOverrides(), loadPlaylistCycles()]);
    const byYear = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: []
    };
    const seenIds = /* @__PURE__ */ new Set();
    for (const [yearKey, mods] of Object.entries(SERVER_CLASSES_BY_YEAR)) {
      const defaultYearNum = Number(yearKey);
      mods.forEach((m, idx) => {
        seenIds.add(m.id);
        const override = rows.get(m.id);
        if (override?.is_deleted) return;
        const targetYearLevel = override && Number.isInteger(override.year_level) && override.year_level >= 1 && override.year_level <= 6 ? override.year_level : defaultYearNum;
        if (!byYear[targetYearLevel]) byYear[targetYearLevel] = [];
        byYear[targetYearLevel].push({
          id: m.id,
          year_level: targetYearLevel,
          academic_year: override ? override.academic_year : null,
          title: override && override.title ? override.title : m.title,
          description: override && override.description ? override.description : m.description,
          icon: override && override.icon ? normalizeModuleIcon(override.icon, m.icon) : m.icon,
          playlistUrl: override ? override.playlist_url : m.playlistUrl,
          defaultPlaylistUrl: m.playlistUrl,
          isCustom: false,
          isCustomOverride: Boolean(override),
          isReleased: override ? override.is_released !== false : true,
          sortOrder: override?.sort_order ?? idx + 1,
          updated_at: override?.updated_at || null
        });
      });
    }
    for (const [modId, row] of rows.entries()) {
      if (seenIds.has(modId) || row.is_deleted) continue;
      const yl = Number.isInteger(row.year_level) && row.year_level >= 1 && row.year_level <= 6 ? row.year_level : 1;
      if (!byYear[yl]) byYear[yl] = [];
      byYear[yl].push({
        id: row.module_id,
        year_level: yl,
        academic_year: row.academic_year,
        title: row.title || row.module_id,
        description: row.description || "M\xF3dulo personalizado del seminario.",
        icon: normalizeModuleIcon(row.icon),
        playlistUrl: row.playlist_url || "",
        defaultPlaylistUrl: "",
        isCustom: true,
        isCustomOverride: true,
        isReleased: row.is_released !== false,
        sortOrder: row.sort_order || 50,
        updated_at: row.updated_at || null
      });
    }
    for (const yl of Object.keys(byYear)) {
      byYear[Number(yl)].sort((a, b) => {
        const ayA = a.academic_year ?? 0;
        const ayB = b.academic_year ?? 0;
        if (ayA !== ayB) return ayA - ayB;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.title.localeCompare(b.title, "es");
      });
    }
    return {
      byYear,
      cycles,
      migrationPending: modMigPending || cycMigPending
    };
  }
  async function getUserClassAccessProfile(authUser) {
    const role = String(authUser?.role || "student").toLowerCase();
    const isStaff = role === "teacher" || role === "admin";
    if (isStaff || !authUser?.id) {
      return { isStaff, studentYear: 1, unlockedYears: [], unlockedModules: [] };
    }
    const supabaseAdmin = getSupabaseAdmin();
    try {
      const { data, error } = await supabaseAdmin.from("profiles").select("year_level, current_group_level, unlocked_years, unlocked_modules").eq("id", authUser.id).maybeSingle();
      if (error) {
        const fallback = await supabaseAdmin.from("profiles").select("year_level, current_group_level").eq("id", authUser.id).maybeSingle();
        const yr2 = Number(fallback.data?.current_group_level || fallback.data?.year_level) || 1;
        return { isStaff: false, studentYear: yr2, unlockedYears: [], unlockedModules: [] };
      }
      const yr = Number(data?.current_group_level || data?.year_level) || 1;
      return {
        isStaff: false,
        studentYear: yr,
        unlockedYears: sanitizeUnlockedYears(data?.unlocked_years),
        unlockedModules: sanitizeUnlockedModules(data?.unlocked_modules)
      };
    } catch {
      return { isStaff: false, studentYear: 1, unlockedYears: [], unlockedModules: [] };
    }
  }
  function isModuleCycleVisible(academicYear, cycles) {
    if (cycles.length === 0) return true;
    if (academicYear !== null && academicYear !== void 0) {
      const match = cycles.find((c) => c.year === academicYear);
      return match ? match.is_visible : true;
    }
    const legacyCycles = cycles.filter((c) => c.year <= 2026);
    if (legacyCycles.length === 0) return false;
    return legacyCycles.some((c) => c.is_visible);
  }
  function evaluateModuleAccess(mod, access, cycles = []) {
    if (access.isStaff) {
      return { accessible: true, reason: "staff" };
    }
    if (!isModuleCycleVisible(mod.academic_year, cycles)) {
      return { accessible: false, reason: "cycle_hidden" };
    }
    if (access.unlockedModules.includes(mod.id)) {
      return { accessible: true, reason: "explicit_module" };
    }
    const isOwnYear = mod.year_level === access.studentYear;
    const isUnlockedYear = access.unlockedYears.includes(mod.year_level);
    if (isOwnYear || isUnlockedYear) {
      if (mod.isReleased) {
        return { accessible: true, reason: isOwnYear ? "own_year" : "unlocked_year" };
      }
      return { accessible: false, reason: "not_released" };
    }
    return { accessible: false, reason: "other_year" };
  }
  async function fetchYoutubeVideosForModuleServer(mod) {
    const apiKey = getYouTubeApiKey();
    if (!apiKey) {
      const err = new Error("Configuraci\xF3n de YouTube no disponible.");
      err.code = "KEY_MISSING";
      err.status = 503;
      throw err;
    }
    const playlistId = extractPlaylistIdServer(mod.playlistUrl);
    const directVideoId = extractDirectVideoIdServer(mod.playlistUrl);
    if (!playlistId && !directVideoId) {
      return [];
    }
    let apiUrl = "";
    if (playlistId) {
      apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails,status&maxResults=50&playlistId=${playlistId}&key=${apiKey}`;
    } else {
      apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${directVideoId}&key=${apiKey}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      const res = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        if (res.status === 403 || res.status === 429) {
          const err2 = new Error("Cuota de consultas de YouTube excedida o sin autorizaci\xF3n.");
          err2.code = "QUOTA_EXCEEDED";
          err2.status = 429;
          throw err2;
        }
        const err = new Error(`Error en el servicio de YouTube (${res.status}).`);
        err.code = "API_ERROR";
        err.status = res.status;
        throw err;
      }
      const data = await res.json();
      const items = data.items || [];
      const validVideos = items.filter(
        (item) => item.status?.privacyStatus !== "private" && item.status?.privacyStatus !== "privacyStatusUnspecified" && item.snippet?.title !== "Private video" && item.snippet?.title !== "Deleted video"
      );
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const parsed = validVideos.map((item) => {
        const videoId = playlistId ? item.snippet?.resourceId?.videoId : item.id;
        const pubDateStr = item.contentDetails?.videoPublishedAt || item.snippet?.videoPublishedAt || item.snippet?.publishedAt;
        if (!videoId || !pubDateStr) return null;
        const publishedAt = new Date(pubDateStr);
        const videoAcademicYear = publishedAt.getFullYear();
        return {
          id: `${mod.id}-${videoId}`,
          module_id: mod.id,
          module_title: mod.title,
          year_level: mod.year_level,
          academic_year: videoAcademicYear,
          playlist_id: playlistId || null,
          youtube_video_id: videoId,
          title: item.snippet?.title || "Clase de YouTube",
          description_excerpt: item.snippet?.description ? item.snippet.description.substring(0, 240) : null,
          thumbnail_url: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || null,
          published_at: publishedAt.toISOString(),
          synced_at: now,
          visible: true
        };
      }).filter(Boolean);
      parsed.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
      return parsed;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError") {
        const timeoutErr = new Error("Tiempo de espera agotado al conectar con YouTube.");
        timeoutErr.code = "UNAVAILABLE";
        timeoutErr.status = 504;
        throw timeoutErr;
      }
      throw err;
    }
  }
  function fetchYoutubeCached(cacheKey, fetcher) {
    const cached = youtubeServerCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return Promise.resolve(cached.data);
    }
    const inflight = inflightYoutubeRequests.get(cacheKey);
    if (inflight) {
      return inflight;
    }
    const promise = fetcher().then((data) => {
      youtubeServerCache.set(cacheKey, { data, expiresAt: Date.now() + YOUTUBE_TTL_MS });
      return data;
    }).finally(() => {
      inflightYoutubeRequests.delete(cacheKey);
    });
    inflightYoutubeRequests.set(cacheKey, promise);
    return promise;
  }
  async function persistPlaylistUpsertRows(upsertRows) {
    for (const row of upsertRows) {
      runtimePlaylistOverrides.set(row.module_id, {
        module_id: row.module_id,
        year_level: row.year_level,
        academic_year: row.academic_year,
        title: row.title,
        description: row.description,
        icon: row.icon,
        playlist_url: row.playlist_url,
        is_released: row.is_released,
        is_custom: row.is_custom,
        is_deleted: row.is_deleted,
        sort_order: row.sort_order,
        updated_at: row.updated_at
      });
    }
    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { error } = await supabaseAdmin.from("module_playlists").upsert(upsertRows, { onConflict: "module_id" });
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (error.code === "42703" || msg.includes("academic_year") || msg.includes("is_custom") || msg.includes("description") || msg.includes("is_released")) {
          migrationPending = true;
          const legacyRows = upsertRows.map((r) => ({
            module_id: r.module_id,
            year_level: r.year_level,
            title: r.title,
            playlist_url: r.playlist_url,
            is_released: r.is_released,
            updated_by: r.updated_by,
            updated_at: r.updated_at
          }));
          const fallback = await supabaseAdmin.from("module_playlists").upsert(legacyRows, { onConflict: "module_id" });
          if (fallback.error) {
            const fMsg = String(fallback.error.message || "").toLowerCase();
            if (fallback.error.code === "42703" || fMsg.includes("is_released")) {
              const bareRows = legacyRows.map(({ is_released: _drop, ...rest }) => rest);
              await supabaseAdmin.from("module_playlists").upsert(bareRows, { onConflict: "module_id" });
            } else if (!(fallback.error.code === "42P01" || fMsg.includes("does not exist"))) {
              return { ok: false, migrationPending, error: `No se pudo guardar en Supabase: ${fallback.error.message}` };
            }
          }
        } else if (error.code === "42P01" || msg.includes("does not exist") || msg.includes("module_playlists")) {
          migrationPending = true;
        } else {
          return { ok: false, migrationPending, error: `No se pudo guardar en Supabase: ${error.message}` };
        }
      }
    } catch (dbErr) {
      migrationPending = true;
      console.warn("[Server YouTube] Migraci\xF3n de playlists pendiente:", dbErr?.message);
    }
    playlistOverridesCache = null;
    youtubeServerCache.clear();
    inflightYoutubeRequests.clear();
    return { ok: true, migrationPending };
  }
  async function persistCycleUpsertRows(cycleRows) {
    for (const r of cycleRows) {
      runtimeDeletedCycles.delete(r.year);
      runtimeCycleOverrides.set(r.year, {
        year: r.year,
        label: r.label,
        is_visible: r.is_visible,
        sort_order: r.sort_order,
        updated_at: r.updated_at
      });
    }
    let migrationPending = false;
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { error } = await supabaseAdmin.from("playlist_cycles").upsert(cycleRows, { onConflict: "year" });
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (error.code === "42P01" || error.code === "PGRST205" || msg.includes("playlist_cycles") || msg.includes("does not exist")) {
          migrationPending = true;
        } else {
          return { ok: false, migrationPending, error: `No se pudo guardar el ciclo en Supabase: ${error.message}` };
        }
      }
    } catch {
      migrationPending = true;
    }
    playlistCyclesCache = null;
    youtubeServerCache.clear();
    return { ok: true, migrationPending };
  }
  app.get("/api/youtube/playlists", requireAuth, async (req, res) => {
    try {
      const rawPreviewYear = Number(req.query.previewStudentYear);
      const isAdminStudentPreview = String(req.authUser?.role || "").toLowerCase() === "admin" && Number.isInteger(rawPreviewYear) && rawPreviewYear >= 1 && rawPreviewYear <= 6;
      const [{ byYear, cycles, migrationPending }, baseViewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser)
      ]);
      const viewerAccess = isAdminStudentPreview ? {
        isStaff: false,
        studentYear: rawPreviewYear,
        unlockedYears: [],
        unlockedModules: []
      } : baseViewerAccess;
      const visibleCycles = viewerAccess.isStaff ? cycles : cycles.filter((c) => c.is_visible);
      const modules = Object.entries(byYear).sort(([a], [b]) => Number(a) - Number(b)).flatMap(
        ([yearStr, list]) => list.map((m) => {
          const evalRes = evaluateModuleAccess(m, viewerAccess, cycles);
          return {
            id: m.id,
            year_level: Number(yearStr),
            academic_year: m.academic_year,
            title: m.title,
            description: m.description,
            icon: m.icon,
            playlistUrl: evalRes.accessible ? m.playlistUrl : "",
            defaultPlaylistUrl: viewerAccess.isStaff ? m.defaultPlaylistUrl : "",
            isCustom: m.isCustom,
            isCustomOverride: m.isCustomOverride,
            isReleased: m.isReleased,
            accessible: evalRes.accessible,
            lockReason: evalRes.reason,
            sortOrder: m.sortOrder,
            updated_at: m.updated_at
          };
        })
      );
      return res.json({ modules, cycles: visibleCycles, migrationPending, viewerAccess });
    } catch (error) {
      console.error("[Server YouTube] Error en /api/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "SERVER_ERROR", message: "No se pudieron cargar las listas de reproducci\xF3n." });
    }
  });
  app.post("/api/admin/youtube/playlists", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      if (!rawTitle || rawTitle.length > 140) {
        return res.status(400).json({ error: "El nombre de la clase o m\xF3dulo es obligatorio (m\xE1ximo 140 caracteres)." });
      }
      const yearLevel = Number(req.body?.year_level);
      if (!Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 6) {
        return res.status(400).json({ error: "Debes elegir un nivel curricular entre 1\xB0 y 6\xB0 A\xF1o." });
      }
      let academicYear = null;
      if (req.body?.academic_year !== null && req.body?.academic_year !== void 0 && req.body?.academic_year !== "") {
        const parsedAy = Number(req.body.academic_year);
        if (!Number.isInteger(parsedAy) || parsedAy < 2020 || parsedAy > 2100) {
          return res.status(400).json({ error: "El a\xF1o lectivo debe estar entre 2020 y 2100." });
        }
        academicYear = parsedAy;
      }
      const urlCheck = validateYoutubePlaylistUrl(req.body?.playlist_url ?? "");
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.error || "URL de YouTube inv\xE1lida." });
      }
      const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 300) : "";
      const icon = normalizeModuleIcon(req.body?.icon, "fa-play-circle");
      const isReleased = typeof req.body?.is_released === "boolean" ? req.body.is_released : true;
      const { rows: currentCycles } = await loadPlaylistCycles();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let cycleMigrationPending = false;
      if (academicYear !== null && !currentCycles.some((c) => c.year === academicYear)) {
        const cycSave = await persistCycleUpsertRows([
          {
            year: academicYear,
            label: `Ciclo ${academicYear}`,
            is_visible: true,
            sort_order: academicYear,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso
          }
        ]);
        cycleMigrationPending = cycSave.migrationPending;
      }
      const suffix = crypto5.randomBytes(2).toString("hex");
      const moduleId = `c${academicYear || "base"}-y${yearLevel}-${slugifyModulePart(rawTitle)}-${suffix}`.slice(0, 72);
      const persistRes = await persistPlaylistUpsertRows([
        {
          module_id: moduleId,
          year_level: yearLevel,
          academic_year: academicYear,
          title: rawTitle,
          description: description || `Clase oficial de ${yearLevel}\xB0 A\xF1o.`,
          icon,
          playlist_url: urlCheck.normalized,
          is_released: isReleased,
          is_custom: true,
          is_deleted: false,
          sort_order: 50,
          updated_by: req.authUser?.id || null,
          updated_at: nowIso
        }
      ]);
      if (!persistRes.ok) {
        return res.status(500).json({ error: persistRes.error || "No se pudo crear la playlist." });
      }
      const pending = persistRes.migrationPending || cycleMigrationPending;
      return res.status(201).json({
        success: true,
        module_id: moduleId,
        migrationPending: pending,
        message: pending ? `Clase "${rawTitle}" creada en vivo. Ejecuta el script SQL de Playlists y Ciclos en Supabase para conservarla tras reiniciar.` : `Clase "${rawTitle}" creada correctamente.`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "Error inesperado al crear la lista de reproducci\xF3n." });
    }
  });
  app.put("/api/admin/youtube/playlists", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : req.body?.module_id ? [req.body] : null;
      if (!rawItems || rawItems.length === 0) {
        return res.status(400).json({ error: "Debes enviar al menos un m\xF3dulo para actualizar." });
      }
      const { byYear, cycles } = await getEffectiveClassesByYear();
      const catalogMap = /* @__PURE__ */ new Map();
      for (const mods of Object.values(byYear)) {
        for (const mod of mods) {
          catalogMap.set(mod.id, mod);
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const upsertRows = [];
      const cyclesToEnsure = /* @__PURE__ */ new Set();
      for (const item of rawItems) {
        const modId = typeof item?.module_id === "string" ? item.module_id.trim() : "";
        const meta = catalogMap.get(modId);
        if (!meta) {
          return res.status(400).json({ error: `M\xF3dulo no reconocido: ${modId || "(vac\xEDo)"}` });
        }
        let nextTitle = meta.title;
        if (item?.title !== void 0) {
          const t = typeof item.title === "string" ? item.title.trim() : "";
          if (!t || t.length > 140) {
            return res.status(400).json({ error: "El nombre del m\xF3dulo no puede estar vac\xEDo (m\xE1x. 140 caracteres)." });
          }
          nextTitle = t;
        }
        let nextDescription = meta.description;
        if (item?.description !== void 0) {
          nextDescription = typeof item.description === "string" ? item.description.trim().slice(0, 300) : "";
        }
        let nextYearLevel = meta.year_level;
        if (item?.year_level !== void 0) {
          const yl = Number(item.year_level);
          if (!Number.isInteger(yl) || yl < 1 || yl > 6) {
            return res.status(400).json({ error: `${nextTitle}: Nivel curricular inv\xE1lido (debe ser 1 a 6).` });
          }
          nextYearLevel = yl;
        }
        let nextAcademicYear = meta.academic_year;
        if (item?.academic_year !== void 0) {
          if (item.academic_year === null || item.academic_year === "") {
            nextAcademicYear = null;
          } else {
            const ay = Number(item.academic_year);
            if (!Number.isInteger(ay) || ay < 2020 || ay > 2100) {
              return res.status(400).json({ error: `${nextTitle}: A\xF1o lectivo inv\xE1lido.` });
            }
            nextAcademicYear = ay;
            if (!cycles.some((c) => c.year === ay)) {
              cyclesToEnsure.add(ay);
            }
          }
        }
        let nextIcon = meta.icon;
        if (item?.icon !== void 0) {
          nextIcon = normalizeModuleIcon(item.icon, meta.icon);
        }
        let nextUrl = meta.playlistUrl;
        if (item?.playlist_url !== void 0) {
          const check = validateYoutubePlaylistUrl(item.playlist_url);
          if (!check.valid) {
            return res.status(400).json({ error: `${nextTitle}: ${check.error}` });
          }
          nextUrl = check.normalized;
        }
        const nextReleased = typeof item?.is_released === "boolean" ? item.is_released : meta.isReleased;
        const nextSortOrder = typeof item?.sort_order === "number" && Number.isFinite(item.sort_order) ? Math.round(item.sort_order) : meta.sortOrder;
        upsertRows.push({
          module_id: meta.id,
          year_level: nextYearLevel,
          academic_year: nextAcademicYear,
          title: nextTitle,
          description: nextDescription,
          icon: nextIcon,
          playlist_url: nextUrl,
          is_released: nextReleased,
          is_custom: meta.isCustom,
          is_deleted: false,
          sort_order: nextSortOrder,
          updated_by: req.authUser?.id || null,
          updated_at: nowIso
        });
      }
      let cycleMigPending = false;
      if (cyclesToEnsure.size > 0) {
        const cycRes = await persistCycleUpsertRows(
          Array.from(cyclesToEnsure).map((yr) => ({
            year: yr,
            label: `Ciclo ${yr}`,
            is_visible: true,
            sort_order: yr,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso
          }))
        );
        cycleMigPending = cycRes.migrationPending;
      }
      const persistRes = await persistPlaylistUpsertRows(upsertRows);
      if (!persistRes.ok) {
        return res.status(500).json({ error: persistRes.error });
      }
      const pending = persistRes.migrationPending || cycleMigPending;
      return res.json({
        success: true,
        updated: upsertRows.length,
        migrationPending: pending,
        message: pending ? "Cambios aplicados en vivo. Ejecuta el script SQL de Playlists y Ciclos en Supabase para hacerlos permanentes." : `Se actualizaron ${upsertRows.length} m\xF3dulo(s) correctamente.`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en PUT /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "Error inesperado al guardar las listas de reproducci\xF3n." });
    }
  });
  app.delete("/api/admin/youtube/playlists/:moduleId", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const moduleId = String(Array.isArray(req.params.moduleId) ? req.params.moduleId[0] : req.params.moduleId || "").trim();
      if (!MODULE_ID_SAFE_REGEX.test(moduleId)) {
        return res.status(400).json({ error: "Identificador de m\xF3dulo inv\xE1lido." });
      }
      const { byYear } = await getEffectiveClassesByYear();
      let found = null;
      for (const mods of Object.values(byYear)) {
        const hit = mods.find((m) => m.id === moduleId);
        if (hit) {
          found = hit;
          break;
        }
      }
      if (!found) {
        return res.status(404).json({ error: "M\xF3dulo o clase no encontrado." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let migrationPending = false;
      if (found.isCustom) {
        runtimePlaylistOverrides.delete(moduleId);
        try {
          const supabaseAdmin = getSupabaseAdmin();
          const { error } = await supabaseAdmin.from("module_playlists").delete().eq("module_id", moduleId);
          if (error) {
            const msg = String(error.message || "").toLowerCase();
            if (error.code === "42P01" || msg.includes("does not exist")) migrationPending = true;
          }
        } catch {
          migrationPending = true;
        }
        playlistOverridesCache = null;
        youtubeServerCache.clear();
        inflightYoutubeRequests.clear();
      } else {
        const softRes = await persistPlaylistUpsertRows([
          {
            module_id: found.id,
            year_level: found.year_level,
            academic_year: found.academic_year,
            title: found.title,
            description: found.description,
            icon: found.icon,
            playlist_url: found.playlistUrl,
            is_released: false,
            is_custom: false,
            is_deleted: true,
            sort_order: found.sortOrder,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso
          }
        ]);
        migrationPending = softRes.migrationPending;
      }
      return res.json({
        success: true,
        migrationPending,
        message: `Se elimin\xF3 "${found.title}" del cat\xE1logo de clases.`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en DELETE /api/admin/youtube/playlists:", error?.message || error);
      return res.status(500).json({ error: "No se pudo eliminar el m\xF3dulo." });
    }
  });
  app.post("/api/admin/youtube/cycles", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const year = Number(req.body?.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "El a\xF1o del ciclo debe ser un n\xFAmero entre 2020 y 2100." });
      }
      const rawLabel = typeof req.body?.label === "string" && req.body.label.trim() ? req.body.label.trim().slice(0, 60) : `Ciclo ${year}`;
      const isVisible = typeof req.body?.is_visible === "boolean" ? req.body.is_visible : true;
      const hideOtherCycles = Boolean(req.body?.hide_other_cycles);
      const copyMode = req.body?.copy_mode === "structure_only" || req.body?.copy_mode === "with_urls" ? req.body.copy_mode : "empty";
      const copyFromYearRaw = req.body?.copy_from_year;
      const copyFromYear = copyFromYearRaw === null || copyFromYearRaw === void 0 || copyFromYearRaw === "" ? null : Number(copyFromYearRaw);
      const { byYear, cycles: existingCycles } = await getEffectiveClassesByYear();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const cycleUpserts = [];
      if (hideOtherCycles) {
        for (const c of existingCycles) {
          if (c.year !== year) {
            cycleUpserts.push({
              year: c.year,
              label: c.label,
              is_visible: false,
              sort_order: c.sort_order,
              updated_by: req.authUser?.id || null,
              updated_at: nowIso
            });
          }
        }
      }
      cycleUpserts.push({
        year,
        label: rawLabel,
        is_visible: isVisible,
        sort_order: year,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso
      });
      const cycSave = await persistCycleUpsertRows(cycleUpserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }
      let clonedCount = 0;
      let modMigPending = false;
      if (copyMode !== "empty") {
        const allFlat = Object.values(byYear).flat();
        const sourceMods = allFlat.filter((m) => {
          if (copyFromYear === null) return m.academic_year === null;
          return m.academic_year === copyFromYear || m.academic_year === null && copyFromYear <= 2026;
        });
        const cloneRows = sourceMods.map((m, idx) => {
          const rand = crypto5.randomBytes(2).toString("hex");
          const clonedId = `c${year}-y${m.year_level}-${slugifyModulePart(m.title)}-${rand}`.slice(0, 72);
          return {
            module_id: clonedId,
            year_level: m.year_level,
            academic_year: year,
            title: m.title,
            description: m.description,
            icon: m.icon,
            playlist_url: copyMode === "with_urls" ? m.playlistUrl : "",
            is_released: true,
            is_custom: true,
            is_deleted: false,
            sort_order: idx + 1,
            updated_by: req.authUser?.id || null,
            updated_at: nowIso
          };
        });
        if (cloneRows.length > 0) {
          const cloneSave = await persistPlaylistUpsertRows(cloneRows);
          clonedCount = cloneRows.length;
          modMigPending = cloneSave.migrationPending;
        }
      }
      const pending = cycSave.migrationPending || modMigPending;
      return res.status(201).json({
        success: true,
        year,
        clonedCount,
        migrationPending: pending,
        message: clonedCount > 0 ? `${rawLabel} creado con ${clonedCount} m\xF3dulos copiados.${hideOtherCycles ? " Los dem\xE1s a\xF1os quedaron ocultos." : ""}` : `${rawLabel} creado correctamente. Ya puedes agregar sus clases.${hideOtherCycles ? " Los dem\xE1s a\xF1os quedaron ocultos." : ""}`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/cycles:", error?.message || error);
      return res.status(500).json({ error: "No se pudo crear el ciclo acad\xE9mico." });
    }
  });
  app.put("/api/admin/youtube/cycles/:year", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const year = Number(Array.isArray(req.params.year) ? req.params.year[0] : req.params.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "A\xF1o inv\xE1lido." });
      }
      const { rows: existingCycles } = await loadPlaylistCycles();
      const target = existingCycles.find((c) => c.year === year) || {
        year,
        label: `Ciclo ${year}`,
        is_visible: true,
        sort_order: year,
        updated_at: null
      };
      const hideOtherCycles = Boolean(req.body?.hide_other_cycles);
      const nextVisible = hideOtherCycles ? true : typeof req.body?.is_visible === "boolean" ? req.body.is_visible : target.is_visible;
      const nextLabel = typeof req.body?.label === "string" && req.body.label.trim() ? req.body.label.trim().slice(0, 60) : target.label;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const upserts = [];
      if (hideOtherCycles) {
        for (const c of existingCycles) {
          if (c.year !== year) {
            upserts.push({
              year: c.year,
              label: c.label,
              is_visible: false,
              sort_order: c.sort_order,
              updated_by: req.authUser?.id || null,
              updated_at: nowIso
            });
          }
        }
      }
      upserts.push({
        year,
        label: nextLabel,
        is_visible: nextVisible,
        sort_order: target.sort_order,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso
      });
      const cycSave = await persistCycleUpsertRows(upserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }
      return res.json({
        success: true,
        migrationPending: cycSave.migrationPending,
        message: hideOtherCycles ? `Solo ${nextLabel} qued\xF3 visible para los alumnos (se ocultaron los dem\xE1s a\xF1os).` : `${nextLabel}: ${nextVisible ? "Visible para alumnos" : "Oculto a alumnos"}.`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en PUT /api/admin/youtube/cycles/:year:", error?.message || error);
      return res.status(500).json({ error: "No se pudo actualizar el ciclo." });
    }
  });
  app.post("/api/admin/youtube/cycles/visibility-bulk", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const { rows: existingCycles } = await loadPlaylistCycles();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const showAll = Boolean(req.body?.show_all);
      const onlyYear = req.body?.only_year !== void 0 ? Number(req.body.only_year) : null;
      const upserts = existingCycles.map((c) => ({
        year: c.year,
        label: c.label,
        is_visible: showAll ? true : onlyYear !== null ? c.year === onlyYear : c.is_visible,
        sort_order: c.sort_order,
        updated_by: req.authUser?.id || null,
        updated_at: nowIso
      }));
      const cycSave = await persistCycleUpsertRows(upserts);
      if (!cycSave.ok) {
        return res.status(500).json({ error: cycSave.error });
      }
      return res.json({
        success: true,
        migrationPending: cycSave.migrationPending,
        message: showAll ? "Todos los ciclos quedaron visibles." : onlyYear !== null ? `Solo el Ciclo ${onlyYear} qued\xF3 visible para los alumnos.` : "Visibilidad de ciclos actualizada."
      });
    } catch (error) {
      console.error("[Server YouTube] Error en POST /api/admin/youtube/cycles/visibility-bulk:", error?.message || error);
      return res.status(500).json({ error: "No se pudo actualizar la visibilidad de los ciclos." });
    }
  });
  app.delete("/api/admin/youtube/cycles/:year", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const year = Number(Array.isArray(req.params.year) ? req.params.year[0] : req.params.year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return res.status(400).json({ error: "A\xF1o inv\xE1lido." });
      }
      const { rows: existingCycles } = await loadPlaylistCycles();
      if (existingCycles.length <= 1) {
        return res.status(400).json({ error: "Debe quedar al menos un ciclo registrado en el portal." });
      }
      runtimeDeletedCycles.add(year);
      runtimeCycleOverrides.delete(year);
      playlistCyclesCache = null;
      let migrationPending = false;
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const { error } = await supabaseAdmin.from("playlist_cycles").delete().eq("year", year);
        if (error) {
          const msg = String(error.message || "").toLowerCase();
          if (error.code === "42P01" || error.code === "PGRST205" || msg.includes("does not exist")) {
            migrationPending = true;
          }
        }
      } catch {
        migrationPending = true;
      }
      return res.json({
        success: true,
        migrationPending,
        message: `Ciclo ${year} eliminado de la lista.`
      });
    } catch (error) {
      console.error("[Server YouTube] Error en DELETE /api/admin/youtube/cycles/:year:", error?.message || error);
      return res.status(500).json({ error: "No se pudo eliminar el ciclo." });
    }
  });
  app.get("/api/youtube/latest", requireAuth, async (req, res) => {
    const requestedYear = parseInt(req.query.yearLevel) || 4;
    const academicYear = parseInt(req.query.academicYear) || 2026;
    try {
      const [{ byYear, cycles }, viewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser)
      ]);
      const effectiveYear = viewerAccess.isStaff ? requestedYear : viewerAccess.studentYear;
      const candidateModules = (byYear[effectiveYear] || []).filter((m) => {
        const matchesCycle = m.academic_year === academicYear || m.academic_year === null && academicYear <= 2026;
        return matchesCycle && evaluateModuleAccess(m, viewerAccess, cycles).accessible && Boolean(m.playlistUrl);
      });
      if (candidateModules.length === 0) {
        return res.json({ video: null, message: "A\xFAn no hay clases liberadas para tu nivel." });
      }
      const allVideos = [];
      for (const mod of candidateModules) {
        try {
          const videos = await fetchYoutubeCached(
            `module_${mod.id}`,
            () => fetchYoutubeVideosForModuleServer({
              id: mod.id,
              title: mod.title,
              year_level: mod.year_level,
              playlistUrl: mod.playlistUrl
            })
          );
          allVideos.push(...videos);
        } catch (modErr) {
          if (modErr.code === "QUOTA_EXCEEDED" || modErr.code === "KEY_MISSING") {
            throw modErr;
          }
        }
      }
      if (allVideos.length === 0) {
        return res.json({ video: null, message: "A\xFAn no hay clases sincronizadas para el ciclo vigente." });
      }
      allVideos.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
      const matchAcademicYear = allVideos.find((v) => v.academic_year === academicYear);
      const selectedVideo = matchAcademicYear || allVideos[0];
      return res.json({
        video: selectedVideo,
        message: null
      });
    } catch (error) {
      console.error(`[Server YouTube] Error en /api/youtube/latest:`, error.message);
      const status = error.status || 500;
      return res.status(status).json({
        video: null,
        error: error.code || "SERVER_ERROR",
        message: error.message || "No fue posible cargar la \xFAltima clase desde YouTube."
      });
    }
  });
  app.get("/api/youtube/module-videos", requireAuth, async (req, res) => {
    const moduleId = req.query.moduleId;
    if (!moduleId) {
      return res.status(400).json({ error: "INVALID_PARAM", message: "El par\xE1metro moduleId es requerido." });
    }
    const cacheKey = `module_${moduleId}`;
    try {
      const [{ byYear, cycles }, viewerAccess] = await Promise.all([
        getEffectiveClassesByYear(),
        getUserClassAccessProfile(req.authUser)
      ]);
      let targetMod = null;
      for (const [lvl, mods] of Object.entries(byYear)) {
        const found = mods.find((m) => m.id === moduleId);
        if (found) {
          targetMod = { ...found, year_level: parseInt(lvl) };
          break;
        }
      }
      if (!targetMod) {
        return res.status(404).json({ videos: [], error: "NOT_FOUND", message: "M\xF3dulo no encontrado." });
      }
      const accessCheck = evaluateModuleAccess(targetMod, viewerAccess, cycles);
      if (!accessCheck.accessible) {
        return res.status(403).json({
          videos: [],
          error: "FORBIDDEN",
          message: accessCheck.reason === "cycle_hidden" ? "Este ciclo acad\xE9mico se encuentra oculto temporalmente por administraci\xF3n." : accessCheck.reason === "not_released" ? "Este m\xF3dulo a\xFAn no ha sido liberado por administraci\xF3n." : "Este m\xF3dulo pertenece a otro a\xF1o acad\xE9mico no habilitado en tu perfil."
        });
      }
      if (!targetMod.playlistUrl) {
        return res.json({ videos: [] });
      }
      const videos = await fetchYoutubeCached(cacheKey, () => fetchYoutubeVideosForModuleServer(targetMod));
      return res.json({ videos });
    } catch (error) {
      console.error(`[Server YouTube] Error en /api/youtube/module-videos (${moduleId}):`, error.message);
      const status = error.status || 500;
      return res.status(status).json({
        videos: [],
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener los videos del m\xF3dulo."
      });
    }
  });
  app.post("/api/youtube/refresh", youtubeRefreshLimiter, requireAuth, requireStaff, (_req, res) => {
    playlistOverridesCache = null;
    playlistCyclesCache = null;
    youtubeServerCache.clear();
    inflightYoutubeRequests.clear();
    res.json({
      success: true,
      updated: 1,
      errors: 0,
      skipped: 0,
      synced_at: (/* @__PURE__ */ new Date()).toISOString(),
      message: "Cach\xE9 en memoria del servidor limpiada exitosamente."
    });
  });
  app.get("/api/institutional-settings", async (_req, res) => {
    try {
      const result = await loadInstitutionalSettingsFromDb();
      res.json(result);
    } catch (error) {
      console.error("Error leyendo par\xE1metros institucionales:", error);
      res.json({ settings: DEFAULT_INSTITUTIONAL_SETTINGS, migrationPending: true });
    }
  });
  app.put("/api/admin/institutional-settings", strictAdminLimiter, requireAuth, requireAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const cleanStr = (val, fallback, maxLen) => {
        if (typeof val !== "string") return fallback;
        const trimmed = val.trim().slice(0, maxLen);
        return trimmed.length > 0 ? trimmed : fallback;
      };
      const academicYearRaw = Number(body.academic_year);
      const academicYear = Number.isInteger(academicYearRaw) && academicYearRaw >= 2e3 && academicYearRaw <= 2100 ? academicYearRaw : DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;
      const moduleHoursRaw = Number(body.module_hours_default);
      const moduleHoursDefault = Number.isInteger(moduleHoursRaw) && moduleHoursRaw >= 1 && moduleHoursRaw <= 200 ? moduleHoursRaw : DEFAULT_INSTITUTIONAL_SETTINGS.module_hours_default;
      const enrollmentFeeRaw = Number(body.enrollment_fee_clp);
      const enrollmentFeeClp = Number.isFinite(enrollmentFeeRaw) && enrollmentFeeRaw >= 0 && enrollmentFeeRaw <= 2e6 ? Math.round(enrollmentFeeRaw) : DEFAULT_INSTITUTIONAL_SETTINGS.enrollment_fee_clp;
      const monthlyFeeRaw = Number(body.monthly_fee_clp);
      const monthlyFeeClp = Number.isFinite(monthlyFeeRaw) && monthlyFeeRaw >= 0 && monthlyFeeRaw <= 2e6 ? Math.round(monthlyFeeRaw) : DEFAULT_INSTITUTIONAL_SETTINGS.monthly_fee_clp;
      const treasuryEmail = cleanStr(body.treasury_email, DEFAULT_INSTITUTIONAL_SETTINGS.treasury_email, 140);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(treasuryEmail)) {
        return res.status(400).json({ error: "El correo de tesorer\xEDa no tiene un formato v\xE1lido." });
      }
      const currentLoaded = await loadInstitutionalSettingsFromDb();
      if (body.billing_end_month !== void 0) {
        const parsedEndMonth = Number(body.billing_end_month);
        if (!Number.isInteger(parsedEndMonth) || parsedEndMonth < 3 || parsedEndMonth > 12) {
          return res.status(400).json({ error: "El mes de cierre de cobros debe estar entre Marzo (3) y Diciembre (12)." });
        }
      }
      const billingEndMonth = sanitizeBillingEndMonth(
        body.billing_end_month,
        currentLoaded.settings.billing_end_month ?? (academicYear === 2026 ? 11 : 12)
      );
      const billingEndMonthByYear = sanitizeBillingEndMonthByYear(
        body.billing_end_month_by_year ?? currentLoaded.settings.billing_end_month_by_year,
        academicYear,
        billingEndMonth
      );
      const defaultLabelForEndMonth = formatBillingMonthsLabelServer(billingEndMonth);
      const nextRow = {
        id: "default",
        academic_year: academicYear,
        module_hours_default: moduleHoursDefault,
        enrollment_fee_clp: enrollmentFeeClp,
        monthly_fee_clp: monthlyFeeClp,
        billing_months_label: cleanStr(body.billing_months_label, defaultLabelForEndMonth, 80),
        billing_end_month: billingEndMonth,
        billing_end_month_by_year: billingEndMonthByYear,
        bank_name: cleanStr(body.bank_name, DEFAULT_INSTITUTIONAL_SETTINGS.bank_name, 80),
        account_type: cleanStr(body.account_type, DEFAULT_INSTITUTIONAL_SETTINGS.account_type, 80),
        account_holder: cleanStr(body.account_holder, DEFAULT_INSTITUTIONAL_SETTINGS.account_holder, 140),
        account_rut: cleanStr(body.account_rut, DEFAULT_INSTITUTIONAL_SETTINGS.account_rut, 30),
        account_number: cleanStr(body.account_number, DEFAULT_INSTITUTIONAL_SETTINGS.account_number, 60),
        treasury_email: treasuryEmail,
        treasury_whatsapp: cleanStr(body.treasury_whatsapp, DEFAULT_INSTITUTIONAL_SETTINGS.treasury_whatsapp, 40),
        maintenance_mode: Boolean(currentLoaded.settings.maintenance_mode),
        maintenance_message: currentLoaded.settings.maintenance_message || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_message,
        maintenance_verse: currentLoaded.settings.maintenance_verse || DEFAULT_INSTITUTIONAL_SETTINGS.maintenance_verse,
        annual_rotation_schedule: currentLoaded.settings.annual_rotation_schedule ?? null,
        site_cms_config: currentLoaded.settings.site_cms_config ?? null,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      serverBillingEndMonthOverride = {
        billing_end_month: billingEndMonth,
        billing_end_month_by_year: billingEndMonthByYear,
        billing_months_label: nextRow.billing_months_label
      };
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const upsertPayload = {
        id: nextRow.id,
        academic_year: nextRow.academic_year,
        module_hours_default: nextRow.module_hours_default,
        enrollment_fee_clp: nextRow.enrollment_fee_clp,
        monthly_fee_clp: nextRow.monthly_fee_clp,
        billing_months_label: nextRow.billing_months_label,
        billing_end_month: nextRow.billing_end_month,
        billing_end_month_by_year: nextRow.billing_end_month_by_year,
        bank_name: nextRow.bank_name,
        account_type: nextRow.account_type,
        account_holder: nextRow.account_holder,
        account_rut: nextRow.account_rut,
        account_number: nextRow.account_number,
        treasury_email: nextRow.treasury_email,
        treasury_whatsapp: nextRow.treasury_whatsapp,
        updated_at: nextRow.updated_at,
        updated_by: req.authUser?.id || null
      };
      let workingPayload = { ...upsertPayload };
      let data = null;
      let error = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        const resUpsert = await dbClient.from("institutional_settings").upsert(workingPayload, { onConflict: "id" }).select().single();
        data = resUpsert.data;
        error = resUpsert.error;
        if (!error) break;
        const missingCol = extractMissingColumnName(error);
        if (missingCol && Object.prototype.hasOwnProperty.call(workingPayload, missingCol)) {
          delete workingPayload[missingCol];
          continue;
        }
        break;
      }
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("institutional_settings") || msg.includes("does not exist")) {
          return res.status(409).json({
            error: "Falta ejecutar la migraci\xF3n SQL de Par\xE1metros Institucionales en Supabase.",
            migrationPending: true
          });
        }
        throw error;
      }
      const saved = {
        ...nextRow,
        ...data || {},
        billing_end_month: sanitizeBillingEndMonth(data?.billing_end_month, nextRow.billing_end_month),
        billing_end_month_by_year: sanitizeBillingEndMonthByYear(
          data?.billing_end_month_by_year ?? nextRow.billing_end_month_by_year,
          academicYear,
          sanitizeBillingEndMonth(data?.billing_end_month, nextRow.billing_end_month)
        ),
        maintenance_mode: typeof data?.maintenance_mode === "boolean" ? data.maintenance_mode : nextRow.maintenance_mode,
        maintenance_message: typeof data?.maintenance_message === "string" && data.maintenance_message.trim() ? data.maintenance_message : nextRow.maintenance_message,
        maintenance_verse: typeof data?.maintenance_verse === "string" && data.maintenance_verse.trim() ? data.maintenance_verse : nextRow.maintenance_verse,
        site_cms_config: data && Object.prototype.hasOwnProperty.call(data, "site_cms_config") ? data.site_cms_config ?? null : nextRow.site_cms_config ?? null
      };
      institutionalSettingsCache = {
        settings: saved,
        migrationPending: false,
        expiresAt: Date.now() + 60 * 1e3
      };
      await recordSensitiveAuditEvent(routeDeps, req, {
        category: "settings",
        action: "institutional_settings_updated",
        entity_type: "institutional_settings",
        entity_id: "default",
        target_label: `Ciclo ${saved.academic_year}`,
        summary: `Par\xE1metros institucionales actualizados (Ciclo ${saved.academic_year}, Matr\xEDcula $${saved.enrollment_fee_clp.toLocaleString("es-CL")}, Mensualidad $${saved.monthly_fee_clp.toLocaleString("es-CL")}, Cierre mes ${saved.billing_end_month}).`,
        details: {
          academic_year: saved.academic_year,
          module_hours_default: saved.module_hours_default,
          enrollment_fee_clp: saved.enrollment_fee_clp,
          monthly_fee_clp: saved.monthly_fee_clp,
          billing_end_month: saved.billing_end_month,
          bank_name: saved.bank_name
        }
      });
      return res.json({
        success: true,
        settings: saved,
        migrationPending: false
      });
    } catch (error) {
      console.error("Error guardando par\xE1metros institucionales:", error);
      return res.status(500).json({ error: error?.message || "No se pudieron guardar los par\xE1metros." });
    }
  });
  const VALID_CHAT_CHANNELS = /* @__PURE__ */ new Set([
    "general",
    "prayer",
    "year_1",
    "year_2",
    "year_3",
    "year_4",
    "year_5",
    "year_6"
  ]);
  const CHAT_CHANNEL_LABELS = {
    general: "Muro General",
    prayer: "Oraci\xF3n y Comuni\xF3n",
    year_1: "1\xB0 A\xF1o",
    year_2: "2\xB0 A\xF1o",
    year_3: "3\xB0 A\xF1o",
    year_4: "4\xB0 A\xF1o",
    year_5: "5\xB0 A\xF1o",
    year_6: "6\xB0 A\xF1o"
  };
  const VALID_CHAT_CATEGORIES = /* @__PURE__ */ new Set(["question", "reflection", "prayer", "resource"]);
  const emailDispatchCooldowns = /* @__PURE__ */ new Map();
  async function sendServerEmailJS(params) {
    const cleanEmail = (params.recipientEmail || "").trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { sent: false, reason: "INVALID_RECIPIENT_EMAIL" };
    }
    const serviceId = (process.env.EMAILJS_SERVICE_ID || process.env.VITE_EMAILJS_SERVICE_ID || "").trim();
    const templateId = (process.env.EMAILJS_TEMPLATE_ID || process.env.VITE_EMAILJS_TEMPLATE_ID || "").trim();
    const publicKey = (process.env.EMAILJS_PUBLIC_KEY || process.env.VITE_EMAILJS_PUBLIC_KEY || "").trim();
    const privateKey = (process.env.EMAILJS_PRIVATE_KEY || "").trim();
    if (!serviceId || !templateId || !publicKey) {
      return { sent: false, reason: "EMAILJS_NOT_CONFIGURED" };
    }
    const now = Date.now();
    if (emailDispatchCooldowns.size > 500) {
      for (const [k, exp] of emailDispatchCooldowns.entries()) {
        if (exp <= now) emailDispatchCooldowns.delete(k);
      }
    }
    const dedupeKey = `${params.senderId}:${cleanEmail}:${params.eventType}`;
    const blockedUntil = emailDispatchCooldowns.get(dedupeKey) || 0;
    if (now < blockedUntil) {
      return { sent: false, reason: "COOLDOWN_ACTIVE" };
    }
    emailDispatchCooldowns.set(dedupeKey, now + 3e4);
    try {
      const payload = {
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: {
          to_name: params.recipientName || "Estudiante",
          to_email: cleanEmail,
          from_name: "Seminario B\xEDblico Logos",
          subject: params.subject,
          message: params.message
        }
      };
      if (privateKey) {
        payload.accessToken = privateKey;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6e3);
      const emailRes = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      }).finally(() => clearTimeout(timeoutId));
      if (!emailRes.ok) {
        const errText = await emailRes.text().catch(() => "");
        console.warn("[EmailJS Server] Rechazado:", emailRes.status, errText.slice(0, 140));
        return { sent: false, reason: `HTTP_${emailRes.status}` };
      }
      return { sent: true };
    } catch (err) {
      console.warn("[EmailJS Server] Error de red:", err?.message || err);
      return { sent: false, reason: "NETWORK_ERROR" };
    }
  }
  const chatClients = /* @__PURE__ */ new Set();
  const GLOBAL_BADGE_CHANNEL = "__global_badge__";
  const CHAT_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
  const COMMUNITY_STORAGE_BUCKETS = /* @__PURE__ */ new Set(["community-attachments", "student-attachments"]);
  function sanitizeSafeWebUrl(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 1e3) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }
  function parseCommunityStorageRef(raw, expectedChannelKey) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith("community-storage://")) return null;
    const rest = trimmed.slice("community-storage://".length);
    const slashIdx = rest.indexOf("/");
    if (slashIdx <= 0) return null;
    const bucket = rest.slice(0, slashIdx);
    const rawPath = rest.slice(slashIdx + 1);
    if (!COMMUNITY_STORAGE_BUCKETS.has(bucket)) return null;
    if (!rawPath || rawPath.includes("..") || rawPath.includes("\\")) return null;
    const normalized = path.posix.normalize(rawPath).replace(/^\/+/, "");
    const requiredPrefix = `community/${expectedChannelKey}/`;
    if (!normalized.startsWith(requiredPrefix)) return null;
    return { bucket, storagePath: normalized };
  }
  function getChannelPresence(channelKey) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return [];
    const seen = /* @__PURE__ */ new Map();
    for (const c of chatClients) {
      if (c.channelKey === channelKey && c.ws.readyState === WebSocket.OPEN) {
        seen.set(c.user.id, {
          userId: c.user.id,
          fullName: c.user.full_name || "Miembro",
          role: c.user.role
        });
      }
    }
    return Array.from(seen.values());
  }
  function broadcastToChatChannel(channelKey, payload, excludeWs) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return;
    const encoded = JSON.stringify(payload);
    for (const c of chatClients) {
      if (c.channelKey === channelKey && c.ws.readyState === WebSocket.OPEN && c.ws !== excludeWs) {
        try {
          c.ws.send(encoded);
        } catch {
        }
      }
    }
  }
  function broadcastPresence(channelKey) {
    if (channelKey === GLOBAL_BADGE_CHANNEL) return;
    broadcastToChatChannel(channelKey, {
      type: "presence:update",
      channelKey,
      onlineUsers: getChannelPresence(channelKey)
    });
  }
  function isUserAllowedInChatChannel(authUser, channelKey) {
    if (!VALID_CHAT_CHANNELS.has(channelKey)) return false;
    if (authUser.role === "teacher" || authUser.role === "admin") return true;
    if (channelKey === "general" || channelKey === "prayer") return true;
    if (channelKey.startsWith("year_")) {
      const targetYear = Number(channelKey.replace("year_", ""));
      return Number.isFinite(targetYear) && targetYear === authUser.student_year;
    }
    return false;
  }
  function notifyGlobalUnreadBadges(channelKey, payload) {
    const encoded = JSON.stringify({
      type: "chat:unread:new",
      channelKey,
      messageId: payload.messageId,
      authorId: payload.authorId,
      created_at: payload.created_at
    });
    for (const c of chatClients) {
      if (c.channelKey === GLOBAL_BADGE_CHANNEL && c.ws.readyState === WebSocket.OPEN && c.user.id !== payload.authorId && isUserAllowedInChatChannel(c.user, channelKey)) {
        try {
          c.ws.send(encoded);
        } catch {
        }
      }
    }
  }
  function notifyUserSessionsWs(targetUserId, payload) {
    const encoded = JSON.stringify(payload);
    for (const c of chatClients) {
      if (c.user.id === targetUserId && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(encoded);
        } catch {
        }
      }
    }
  }
  app.get("/api/community/roster", requireAuth, async (req, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal inv\xE1lido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes consultar participantes de tus salas permitidas."
        });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      let profileRes = await dbClient.from("profiles").select("id, full_name, role, year_level, current_group_level").order("full_name", { ascending: true });
      if (profileRes.error && extractMissingColumnName(profileRes.error)) {
        profileRes = await dbClient.from("profiles").select("id, full_name, role, year_level").order("full_name", { ascending: true });
      }
      if (profileRes.error) throw profileRes.error;
      const targetYear = channelKey.startsWith("year_") ? Number(channelKey.replace("year_", "")) : null;
      const members = (profileRes.data || []).filter((p) => p?.id && p?.full_name).filter((p) => {
        if (!targetYear) return true;
        const r = String(p.role || "").toLowerCase();
        if (r === "admin" || r === "teacher") return true;
        const lvl = Number(p.current_group_level || p.year_level || 1);
        return lvl === targetYear;
      }).map((p) => ({
        id: String(p.id),
        full_name: String(p.full_name),
        role: String(p.role || "student"),
        year_level: Number(p.current_group_level || p.year_level || 1)
      }));
      return res.json({ members });
    } catch (error) {
      console.error("Error cargando n\xF3mina de chat:", error);
      return res.status(500).json({ error: "No se pudo cargar la lista de participantes." });
    }
  });
  app.get("/api/community/unread-summary", requireAuth, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1e3).toISOString();
      const { data: rows, error } = await dbClient.from("community_posts").select("id, channel_key, author_id, created_at").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(150);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (code === "42P01" || msg.includes("community_posts") || msg.includes("does not exist")) {
          return res.json({ recentMessages: [], migrationPending: true });
        }
        throw error;
      }
      const recentMessages = (rows || []).filter(
        (r) => isUserAllowedInChatChannel(req.authUser, String(r?.channel_key || ""))
      );
      return res.json({ recentMessages, migrationPending: false });
    } catch (error) {
      console.error("Error cargando resumen de chat:", error);
      return res.status(500).json({ error: "No se pudo verificar mensajes no le\xEDdos." });
    }
  });
  app.post("/api/community/upload", apiLimiter, requireAuth, upload.single("file"), async (req, res) => {
    try {
      const channelKey = typeof req.body?.channel_key === "string" ? req.body.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey) || !isUserAllowedInChatChannel(req.authUser, channelKey)) {
        return res.status(403).json({ error: "No tienes permiso para subir archivos a esta sala." });
      }
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: "Selecciona un archivo v\xE1lido para adjuntar." });
      }
      if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
        return res.status(400).json({ error: "El archivo supera el l\xEDmite de 8 MB para el chat." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({ error: "El almacenamiento de archivos del servidor no est\xE1 configurado." });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const baseName = path.basename(file.originalname || "archivo").slice(0, 140);
      const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, "_") || "archivo";
      const storagePath = `community/${channelKey}/${req.authUser.id}/${Date.now()}_${safeName}`;
      let targetBucket = "community-attachments";
      let uploadRes = await supabaseAdmin.storage.from(targetBucket).upload(storagePath, file.buffer, {
        contentType: file.mimetype || "application/octet-stream",
        upsert: false
      });
      if (uploadRes.error && /bucket/i.test(uploadRes.error.message || "")) {
        const createRes = await supabaseAdmin.storage.createBucket(targetBucket, {
          public: false,
          fileSizeLimit: CHAT_ATTACHMENT_MAX_BYTES
        });
        if (!createRes.error || /already exists/i.test(createRes.error.message || "")) {
          uploadRes = await supabaseAdmin.storage.from(targetBucket).upload(storagePath, file.buffer, {
            contentType: file.mimetype || "application/octet-stream",
            upsert: false
          });
        }
      }
      if (uploadRes.error) {
        targetBucket = "student-attachments";
        uploadRes = await supabaseAdmin.storage.from(targetBucket).upload(storagePath, file.buffer, {
          contentType: file.mimetype || "application/octet-stream",
          upsert: false
        });
      }
      if (uploadRes.error) {
        throw uploadRes.error;
      }
      return res.json({
        success: true,
        attachment_url: `community-storage://${targetBucket}/${storagePath}`,
        attachment_name: baseName,
        attachment_mime: file.mimetype || "application/octet-stream",
        attachment_size: file.size
      });
    } catch (error) {
      console.error("Error subiendo archivo al chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo subir el archivo." });
    }
  });
  app.get("/api/community/attachment", requireAuth, async (req, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "";
      const ref = typeof req.query.ref === "string" ? req.query.ref.trim() : "";
      if (!VALID_CHAT_CHANNELS.has(channelKey) || !isUserAllowedInChatChannel(req.authUser, channelKey)) {
        return res.status(403).json({ error: "No tienes acceso a esta sala." });
      }
      const parsed = parseCommunityStorageRef(ref, channelKey);
      if (!parsed) {
        return res.status(400).json({ error: "Referencia de archivo inv\xE1lida." });
      }
      if (!hasSupabaseAdminConfig()) {
        return res.status(503).json({ error: "No es posible generar enlace temporal." });
      }
      const supabaseAdmin = getSupabaseAdmin();
      const { data, error } = await supabaseAdmin.storage.from(parsed.bucket).createSignedUrl(parsed.storagePath, 180);
      if (error || !data?.signedUrl) {
        throw error || new Error("No se pudo generar el enlace.");
      }
      return res.json({ signedUrl: data.signedUrl });
    } catch (error) {
      console.error("Error firmando adjunto de chat:", error);
      return res.status(500).json({ error: "No se pudo abrir el archivo adjunto." });
    }
  });
  const fallbackPollMetaMap = /* @__PURE__ */ new Map();
  const fallbackPollVotesMap = /* @__PURE__ */ new Map();
  function parsePollMetaFromPostRow(row) {
    if (!row) return null;
    if (row.poll_data && typeof row.poll_data === "object" && Array.isArray(row.poll_data.options)) {
      return row.poll_data;
    }
    const memMeta = row.id ? fallbackPollMetaMap.get(String(row.id)) : null;
    if (memMeta && Array.isArray(memMeta.options)) {
      return memMeta;
    }
    const rawContent = typeof row.content === "string" ? row.content : "";
    const match = rawContent.match(/\[SBL_POLL:(\{[\s\S]*?\})\]/);
    if (match?.[1]) {
      try {
        const parsed = JSON.parse(match[1]);
        if (parsed && Array.isArray(parsed.options)) {
          return parsed;
        }
      } catch {
      }
    }
    return null;
  }
  function stripPollMarker(content) {
    return String(content || "").replace(/\n?\[SBL_POLL:\{[\s\S]*?\}\]/g, "").trim();
  }
  function buildHydratedPollData(basePoll, voteRecords, viewerUserId) {
    if (!basePoll || !Array.isArray(basePoll.options)) return null;
    const optionCount = basePoll.options.length;
    const counts = new Array(optionCount).fill(0);
    const voterSet = /* @__PURE__ */ new Set();
    const viewerVotes = /* @__PURE__ */ new Set();
    for (const v of voteRecords) {
      const idx = Number(v.option_index);
      if (Number.isInteger(idx) && idx >= 0 && idx < optionCount) {
        counts[idx] += 1;
        if (v.user_id) {
          voterSet.add(String(v.user_id));
          if (viewerUserId && String(v.user_id) === viewerUserId) {
            viewerVotes.add(idx);
          }
        }
      }
    }
    const totalVotes = counts.reduce((acc, n) => acc + n, 0);
    return {
      id: String(basePoll.id || ""),
      question: String(basePoll.question || ""),
      options: basePoll.options.map((opt, idx) => ({
        index: idx,
        label: String(opt?.label ?? opt ?? `Opci\xF3n ${idx + 1}`),
        votes: counts[idx],
        voted_by_me: viewerVotes.has(idx)
      })),
      allow_multiple: Boolean(basePoll.allow_multiple),
      is_closed: Boolean(basePoll.is_closed),
      closes_label: basePoll.closes_label ? String(basePoll.closes_label) : null,
      total_votes: totalVotes,
      total_voters: voterSet.size,
      created_by: String(basePoll.created_by || ""),
      created_at: String(basePoll.created_at || (/* @__PURE__ */ new Date()).toISOString())
    };
  }
  async function loadPollVoteRecordsForPosts(dbClient, postIds) {
    const byPost = /* @__PURE__ */ new Map();
    if (postIds.length === 0) return byPost;
    let usedFallbackOnly = false;
    try {
      const { data: voteRows, error: voteErr } = await dbClient.from("community_poll_votes").select("post_id, user_id, option_index").in("post_id", postIds);
      if (voteErr) {
        const msg = String(voteErr.message || "").toLowerCase();
        const code = String(voteErr.code || "");
        if (code === "42P01" || code === "PGRST205" || msg.includes("community_poll_votes") || msg.includes("does not exist")) {
          usedFallbackOnly = true;
        } else {
          console.warn("[Chat Polls] Error consultando votos:", voteErr.message);
        }
      } else {
        for (const r of voteRows || []) {
          const pid = String(r.post_id);
          if (!byPost.has(pid)) byPost.set(pid, []);
          byPost.get(pid).push({
            user_id: String(r.user_id),
            option_index: Number(r.option_index)
          });
        }
      }
    } catch {
      usedFallbackOnly = true;
    }
    if (usedFallbackOnly) {
      for (const pid of postIds) {
        const userMap = fallbackPollVotesMap.get(pid);
        if (userMap) {
          const list = [];
          for (const [uid, optSet] of userMap.entries()) {
            for (const optIdx of optSet.values()) {
              list.push({ user_id: uid, option_index: optIdx });
            }
          }
          byPost.set(pid, list);
        }
      }
    }
    return byPost;
  }
  app.get("/api/community/messages", requireAuth, async (req, res) => {
    try {
      const channelKey = typeof req.query.channel_key === "string" ? req.query.channel_key.trim() : "general";
      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal inv\xE1lido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes acceder al chat de tu a\xF1o asignado, Muro General y Oraci\xF3n."
        });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: postRows, error } = await dbClient.from("community_posts").select("*").eq("channel_key", channelKey).order("created_at", { ascending: false }).limit(120);
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        const code = String(error.code || "");
        if (code === "42P01" || msg.includes("community_posts") || msg.includes("does not exist")) {
          return res.json({ messages: [], commentsByPost: {}, migrationPending: true });
        }
        throw error;
      }
      const chronological = [...postRows || []].reverse();
      const commentsByPost = {};
      if (chronological.length > 0) {
        const ids = chronological.map((p) => p.id);
        const { data: commentRows } = await dbClient.from("community_comments").select("*").in("post_id", ids).order("created_at", { ascending: true });
        (commentRows || []).forEach((c) => {
          if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
          commentsByPost[c.post_id].push(c);
        });
        const pollPostIds = chronological.filter((p) => Boolean(parsePollMetaFromPostRow(p))).map((p) => String(p.id));
        const votesMap = await loadPollVoteRecordsForPosts(dbClient, pollPostIds);
        for (let i = 0; i < chronological.length; i++) {
          const row = chronological[i];
          const basePoll = parsePollMetaFromPostRow(row);
          if (basePoll) {
            const hydrated = buildHydratedPollData(
              basePoll,
              votesMap.get(String(row.id)) || [],
              req.authUser.id
            );
            chronological[i] = {
              ...row,
              content: stripPollMarker(row.content),
              poll_data: hydrated
            };
          }
        }
      }
      return res.json({
        messages: chronological,
        commentsByPost,
        migrationPending: false
      });
    } catch (error) {
      console.error("Error cargando mensajes de comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo cargar el chat del grupo." });
    }
  });
  app.post("/api/community/messages", requireAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const channelKey = typeof body.channel_key === "string" ? body.channel_key.trim() : "general";
      let content = typeof body.content === "string" ? body.content.trim().slice(0, 2e3) : "";
      const category = typeof body.category === "string" && VALID_CHAT_CATEGORIES.has(body.category) ? body.category : channelKey === "prayer" ? "prayer" : "question";
      const moduleName = typeof body.module_name === "string" ? body.module_name.trim().slice(0, 140) : "";
      const replyToId = typeof body.reply_to_id === "string" && UUID_REGEX.test(body.reply_to_id) ? body.reply_to_id : null;
      const replyToAuthor = typeof body.reply_to_author === "string" ? body.reply_to_author.trim().slice(0, 100) : null;
      const replyToPreview = typeof body.reply_to_preview === "string" ? body.reply_to_preview.trim().slice(0, 160) : null;
      const rawMentionIds = Array.isArray(body.mentioned_user_ids) ? body.mentioned_user_ids : [];
      const mentionedUserIds = Array.from(
        new Set(
          rawMentionIds.filter((id) => typeof id === "string" && UUID_REGEX.test(id) && id !== req.authUser.id)
        )
      ).slice(0, 5);
      let initialPollData = null;
      if (body.poll && typeof body.poll === "object") {
        const question = typeof body.poll.question === "string" ? body.poll.question.trim().slice(0, 200) : "";
        const rawOpts = Array.isArray(body.poll.options) ? body.poll.options : [];
        const uniqueOpts = [];
        const seenLower = /* @__PURE__ */ new Set();
        for (const item of rawOpts) {
          if (typeof item !== "string") continue;
          const cleanOpt = item.trim().slice(0, 80);
          if (!cleanOpt) continue;
          const lower = cleanOpt.toLowerCase();
          if (seenLower.has(lower)) continue;
          seenLower.add(lower);
          uniqueOpts.push(cleanOpt);
          if (uniqueOpts.length >= 6) break;
        }
        if (question.length < 3) {
          return res.status(400).json({ error: "La pregunta de la encuesta debe tener al menos 3 caracteres." });
        }
        if (uniqueOpts.length < 2) {
          return res.status(400).json({ error: "Agrega al menos 2 opciones distintas para la encuesta." });
        }
        const closesLabel = typeof body.poll.closes_label === "string" && body.poll.closes_label.trim() ? body.poll.closes_label.trim().slice(0, 60) : null;
        initialPollData = {
          id: crypto5.randomUUID(),
          question,
          options: uniqueOpts.map((label, idx) => ({
            index: idx,
            label,
            votes: 0,
            voted_by_me: false
          })),
          allow_multiple: Boolean(body.poll.allow_multiple),
          is_closed: false,
          closes_label: closesLabel,
          total_votes: 0,
          total_voters: 0,
          created_by: req.authUser.id,
          created_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        if (!content) {
          content = `Encuesta r\xE1pida: ${question}`.slice(0, 2e3);
        }
      }
      const storageRef = parseCommunityStorageRef(body.attachment_url, channelKey);
      const safeWebUrl = storageRef ? null : sanitizeSafeWebUrl(body.attachment_url);
      const validAttachmentUrl = storageRef ? `community-storage://${storageRef.bucket}/${storageRef.storagePath}` : safeWebUrl;
      const attachmentName = validAttachmentUrl && typeof body.attachment_name === "string" ? body.attachment_name.trim().slice(0, 140) : safeWebUrl ? safeWebUrl : null;
      const attachmentMime = validAttachmentUrl && typeof body.attachment_mime === "string" ? body.attachment_mime.trim().slice(0, 100) : safeWebUrl ? "text/uri-list" : null;
      const attachmentSize = validAttachmentUrl && typeof body.attachment_size === "number" && Number.isFinite(body.attachment_size) ? Math.max(0, Math.min(CHAT_ATTACHMENT_MAX_BYTES, Math.round(body.attachment_size))) : null;
      if (!VALID_CHAT_CHANNELS.has(channelKey)) {
        return res.status(400).json({ error: "Canal de chat inv\xE1lido." });
      }
      if (!isUserAllowedInChatChannel(req.authUser, channelKey)) {
        return res.status(403).json({
          error: "Solo puedes escribir en el chat de tu a\xF1o asignado, Muro General y Oraci\xF3n."
        });
      }
      if (!content && !validAttachmentUrl && !initialPollData) {
        return res.status(400).json({ error: "Escribe un mensaje, adjunta un archivo/enlace o crea una encuesta antes de enviar." });
      }
      if (!content && validAttachmentUrl) {
        content = storageRef ? "Comparti\xF3 un archivo" : "Comparti\xF3 un enlace";
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      let repliedAuthorId = null;
      if (replyToId) {
        const { data: parentRow } = await dbClient.from("community_posts").select("author_id").eq("id", replyToId).maybeSingle();
        if (parentRow?.author_id && parentRow.author_id !== req.authUser.id) {
          repliedAuthorId = String(parentRow.author_id);
        }
      }
      const titleSnippet = content.length > 70 ? `${content.slice(0, 67)}...` : content;
      const fullInsert = {
        channel_key: channelKey,
        module_name: moduleName || null,
        category,
        title: titleSnippet,
        content,
        author_id: req.authUser.id,
        author_name: req.authUser.full_name || "Estudiante",
        author_role: req.authUser.role,
        is_pinned: false,
        reply_to_id: replyToId,
        reply_to_author: replyToAuthor,
        reply_to_preview: replyToPreview,
        mentioned_user_ids: mentionedUserIds.length > 0 ? mentionedUserIds : null,
        attachment_url: validAttachmentUrl || null,
        attachment_name: attachmentName || null,
        attachment_mime: attachmentMime || null,
        attachment_size: attachmentSize,
        poll_data: initialPollData
      };
      let { data, error } = await dbClient.from("community_posts").insert([fullInsert]).select().single();
      if (error && extractMissingColumnName(error)) {
        const missingFirst = extractMissingColumnName(error);
        const fallbackWithoutNewCols = { ...fullInsert };
        if (missingFirst === "poll_data") {
          delete fallbackWithoutNewCols.poll_data;
        } else {
          delete fallbackWithoutNewCols.mentioned_user_ids;
          delete fallbackWithoutNewCols.attachment_url;
          delete fallbackWithoutNewCols.attachment_name;
          delete fallbackWithoutNewCols.attachment_mime;
          delete fallbackWithoutNewCols.attachment_size;
          delete fallbackWithoutNewCols.poll_data;
        }
        let fallbackContent = content;
        if (validAttachmentUrl && !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, "attachment_url")) {
          const mediaMeta = JSON.stringify({
            u: validAttachmentUrl,
            n: attachmentName || "Adjunto",
            m: attachmentMime || "application/octet-stream",
            s: attachmentSize || 0
          });
          fallbackContent = `${fallbackContent}
[SBL_MEDIA:${mediaMeta}]`;
        }
        if (initialPollData && !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, "poll_data")) {
          fallbackContent = `${fallbackContent}
[SBL_POLL:${JSON.stringify(initialPollData)}]`;
        }
        fallbackWithoutNewCols.content = fallbackContent.slice(0, 2e3);
        const retry1 = await dbClient.from("community_posts").insert([fallbackWithoutNewCols]).select().single();
        data = retry1.data;
        error = retry1.error;
        if (error && extractMissingColumnName(error)) {
          let legacyContent = content;
          if (validAttachmentUrl) {
            const mediaMeta = JSON.stringify({
              u: validAttachmentUrl,
              n: attachmentName || "Adjunto",
              m: attachmentMime || "application/octet-stream",
              s: attachmentSize || 0
            });
            legacyContent = `${legacyContent}
[SBL_MEDIA:${mediaMeta}]`;
          }
          if (initialPollData) {
            legacyContent = `${legacyContent}
[SBL_POLL:${JSON.stringify(initialPollData)}]`;
          }
          const legacyInsert = {
            channel_key: channelKey,
            module_name: moduleName || null,
            category,
            title: titleSnippet,
            content: legacyContent.slice(0, 2e3),
            author_id: req.authUser.id,
            author_name: req.authUser.full_name || "Estudiante",
            author_role: req.authUser.role,
            is_pinned: false
          };
          const retry2 = await dbClient.from("community_posts").insert([legacyInsert]).select().single();
          data = retry2.data;
          error = retry2.error;
        }
      }
      if (error) throw error;
      if (data?.id && initialPollData) {
        fallbackPollMetaMap.set(String(data.id), initialPollData);
      }
      const senderName = req.authUser.full_name || "Un compa\xF1ero";
      const channelLabel = CHAT_CHANNEL_LABELS[channelKey] || channelKey;
      const cleanDisplayContent = stripPollMarker(content);
      const snippet = cleanDisplayContent.length > 180 ? `${cleanDisplayContent.slice(0, 177)}...` : cleanDisplayContent;
      const outboundMessage = data ? {
        ...data,
        content: stripPollMarker(data.content || cleanDisplayContent),
        mentioned_user_ids: data.mentioned_user_ids ?? (mentionedUserIds.length > 0 ? mentionedUserIds : null),
        attachment_url: data.attachment_url ?? (validAttachmentUrl || null),
        attachment_name: data.attachment_name ?? (attachmentName || null),
        attachment_mime: data.attachment_mime ?? (attachmentMime || null),
        attachment_size: data.attachment_size ?? attachmentSize,
        poll_data: data.poll_data ?? initialPollData
      } : data;
      if (outboundMessage) {
        broadcastToChatChannel(channelKey, {
          type: "chat:message:created",
          channelKey,
          message: outboundMessage
        });
        notifyGlobalUnreadBadges(channelKey, {
          messageId: String(outboundMessage.id || ""),
          authorId: req.authUser.id,
          created_at: String(outboundMessage.created_at || (/* @__PURE__ */ new Date()).toISOString())
        });
      }
      const notifyTargets = /* @__PURE__ */ new Map();
      for (const uid of mentionedUserIds) {
        if (uid !== req.authUser.id) notifyTargets.set(uid, "mention");
      }
      if (repliedAuthorId && repliedAuthorId !== req.authUser.id) {
        notifyTargets.set(repliedAuthorId, "reply");
      }
      const pushPreview = initialPollData?.question ? `Encuesta: ${initialPollData.question}` : snippet || (attachmentName ? `Archivo adjunto: ${attachmentName}` : "Nuevo mensaje en el Chat del Seminario.");
      const pushPromises = [];
      let emailNotifiedCount = 0;
      let mentionedOrRepliedIds = [];
      if (notifyTargets.size > 0 && outboundMessage?.id) {
        const targetIds = Array.from(notifyTargets.keys()).slice(0, 5);
        mentionedOrRepliedIds = targetIds;
        for (const uid of targetIds) {
          const kind = notifyTargets.get(uid);
          notifyUserSessionsWs(uid, {
            type: "chat:mention:notify",
            channelKey,
            channelLabel,
            messageId: outboundMessage.id,
            senderName,
            kind,
            preview: snippet
          });
        }
        try {
          const emailLookupClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : dbClient;
          const { data: targetProfiles } = await emailLookupClient.from("profiles").select("id, full_name, email").in("id", targetIds);
          const emailPromises = (targetProfiles || []).map(async (tp) => {
            if (!tp?.email) return false;
            const kind = notifyTargets.get(tp.id) || "mention";
            const subjectLine = kind === "reply" ? `[SBL Comunidad] ${senderName} respondi\xF3 a tu mensaje en ${channelLabel}` : `[SBL Comunidad] ${senderName} te mencion\xF3 en ${channelLabel}`;
            const bodyText = kind === "reply" ? `Hola ${tp.full_name || ""},

${senderName} respondi\xF3 citando tu mensaje en la sala "${channelLabel}" del Seminario B\xEDblico Logos:

"${snippet}"

Ingresa al Portal de Alumnos en la pesta\xF1a Comunidad para leer la respuesta completa y continuar la conversaci\xF3n.` : `Hola ${tp.full_name || ""},

${senderName} te mencion\xF3 en la sala "${channelLabel}" del Seminario B\xEDblico Logos:

"${snippet}"

Ingresa al Portal de Alumnos en la pesta\xF1a Comunidad para responder.`;
            const resEmail = await sendServerEmailJS({
              senderId: req.authUser.id,
              recipientEmail: tp.email,
              recipientName: tp.full_name || "Estudiante",
              eventType: `chat_${kind}`,
              subject: subjectLine,
              message: bodyText
            });
            return resEmail.sent;
          });
          const settled = await Promise.all(emailPromises);
          emailNotifiedCount = settled.filter(Boolean).length;
        } catch (emailErr) {
          console.warn("[Chat Notify Email] Error no bloqueante:", emailErr);
        }
        pushPromises.push(
          dispatchWebPushNotifications({
            title: `${senderName} en ${channelLabel}`,
            body: pushPreview,
            tab: "community",
            tag: `sbl-chat-mention-${channelKey}`,
            preferenceKey: "chat",
            targetUserIds: targetIds,
            excludeUserId: req.authUser.id
          }).catch(() => {
          })
        );
      }
      if (outboundMessage?.id) {
        const channelYearMatch = channelKey.match(/^year_([1-6])$/);
        const channelTargetYear = channelYearMatch ? Number(channelYearMatch[1]) : null;
        pushPromises.push(
          dispatchWebPushNotifications({
            title: `${senderName} \xB7 ${channelLabel}`,
            body: pushPreview,
            tab: "community",
            tag: `sbl-chat-${channelKey}`,
            preferenceKey: "chat",
            targetYearLevel: channelTargetYear,
            excludeUserId: req.authUser.id,
            excludeUserIds: mentionedOrRepliedIds
          }).catch(() => {
          })
        );
      }
      if (pushPromises.length > 0) {
        await Promise.allSettled(pushPromises);
      }
      return res.status(201).json({
        success: true,
        message: outboundMessage,
        notifiedCount: notifyTargets.size,
        emailNotifiedCount
      });
    } catch (error) {
      console.error("Error enviando mensaje a comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo enviar el mensaje." });
    }
  });
  app.post("/api/notifications/event-email", apiLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const body = req.body || {};
      const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
      const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 2e3) : "";
      const ALLOWED_STAFF_EMAIL_EVENTS = /* @__PURE__ */ new Set([
        "request_status",
        "request_update",
        "grade_published",
        "grade_posted",
        "announcement",
        "reminder"
      ]);
      if (!UUID_REGEX.test(targetUserId)) {
        return res.status(400).json({ error: "Identificador de destinatario inv\xE1lido." });
      }
      if (!ALLOWED_STAFF_EMAIL_EVENTS.has(eventType)) {
        return res.status(400).json({ error: "Tipo de notificaci\xF3n no v\xE1lido." });
      }
      if (!subject || !message) {
        return res.status(400).json({ error: "Asunto y mensaje son obligatorios." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: profile, error: profErr } = await dbClient.from("profiles").select("id, full_name, email").eq("id", targetUserId).maybeSingle();
      if (profErr) throw profErr;
      if (!profile?.email) {
        return res.json({ sent: false, reason: "NO_RECIPIENT_EMAIL" });
      }
      const emailResult = await sendServerEmailJS({
        senderId: req.authUser.id,
        recipientEmail: profile.email,
        recipientName: profile.full_name || "Estudiante",
        eventType,
        subject,
        message
      });
      await dispatchWebPushNotifications({
        title: subject,
        body: message.slice(0, 180),
        tab: eventType.startsWith("grade") ? "my_grades" : eventType.startsWith("request") ? "requests" : "announcements",
        tag: `sbl-${eventType}-${targetUserId}`,
        preferenceKey: eventType === "announcement" || eventType === "reminder" ? "announcements" : "academic",
        targetUserIds: [targetUserId]
      }).catch(() => {
      });
      if (emailResult.sent) {
        return res.json({ sent: true });
      }
      return res.json({
        sent: false,
        reason: emailResult.reason || "SERVER_FALLBACK_NEEDED",
        fallbackRecipient: {
          full_name: profile.full_name || "Estudiante",
          email: profile.email
        }
      });
    } catch (error) {
      console.error("Error en /api/notifications/event-email:", error);
      return res.status(500).json({ error: "No se pudo procesar la notificaci\xF3n por correo." });
    }
  });
  app.post("/api/staff/mass-reminder-email", strictAdminLimiter, requireAuth, requireStaff, async (req, res) => {
    try {
      const body = req.body || {};
      const rawIds = Array.isArray(body.studentIds) ? body.studentIds : [];
      const uniqueIds = Array.from(
        new Set(rawIds.filter((id) => typeof id === "string" && UUID_REGEX.test(id)))
      ).slice(0, 150);
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 160) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 2500) : "";
      const publishAnnouncement = Boolean(body.publishAnnouncement);
      if (uniqueIds.length === 0) {
        return res.status(400).json({ error: "Selecciona al menos un estudiante v\xE1lido." });
      }
      if (!subject || subject.length < 3 || !message || message.length < 8) {
        return res.status(400).json({ error: "Completa un asunto (m\xEDn. 3 caracteres) y un mensaje (m\xEDn. 8 caracteres)." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: targets, error: lookupErr } = await dbClient.from("profiles").select("id, full_name, email, role").in("id", uniqueIds);
      if (lookupErr) throw lookupErr;
      const validRecipients = (targets || []).filter(
        (p) => String(p?.role || "").toLowerCase() === "student" && typeof p?.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())
      );
      let sentCount = 0;
      let skippedWithoutEmail = uniqueIds.length - validRecipients.length;
      const fallbackRecipients = [];
      for (const recipient of validRecipients) {
        const cleanEmail = recipient.email.trim().toLowerCase();
        const emailResult = await sendServerEmailJS({
          senderId: req.authUser.id,
          recipientEmail: cleanEmail,
          recipientName: recipient.full_name || "Estudiante",
          eventType: "mass_reminder",
          subject,
          message
        });
        if (emailResult.sent) {
          sentCount += 1;
        } else {
          fallbackRecipients.push({
            id: recipient.id,
            full_name: recipient.full_name || "Estudiante",
            email: cleanEmail
          });
        }
      }
      if (publishAnnouncement) {
        try {
          await dbClient.from("announcements").insert([
            {
              title: subject,
              content: message,
              type: "reminder",
              author: req.authUser.full_name || "Docente SBL",
              target_type: "all",
              target_id: null
            }
          ]);
        } catch {
        }
      }
      if (body.sendPush !== false) {
        await dispatchWebPushNotifications({
          title: subject,
          body: message.slice(0, 180),
          tab: "announcements",
          tag: "sbl-mass-reminder",
          preferenceKey: "announcements",
          targetUserIds: uniqueIds
        }).catch(() => {
        });
      }
      return res.json({
        success: true,
        sentCount,
        skippedWithoutEmail: Math.max(0, skippedWithoutEmail),
        fallbackRecipients
      });
    } catch (error) {
      console.error("Error en /api/staff/mass-reminder-email:", error);
      return res.status(500).json({ error: error?.message || "No se pudo procesar el recordatorio masivo." });
    }
  });
  app.patch("/api/community/messages/:id/pin", requireAuth, requireStaff, async (req, res) => {
    try {
      const messageId = String(req.params.id || "");
      if (!UUID_REGEX.test(messageId)) {
        return res.status(400).json({ error: "Identificador de mensaje inv\xE1lido." });
      }
      const isPinned = Boolean(req.body?.is_pinned);
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data, error } = await dbClient.from("community_posts").update({ is_pinned: isPinned }).eq("id", messageId).select().single();
      if (error) throw error;
      if (data) {
        broadcastToChatChannel(data.channel_key, {
          type: "chat:message:pinned",
          channelKey: data.channel_key,
          messageId: data.id,
          is_pinned: data.is_pinned
        });
      }
      return res.json({ success: true, message: data });
    } catch (error) {
      console.error("Error fijando mensaje en comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el mensaje fijado." });
    }
  });
  app.delete("/api/community/messages/:id", requireAuth, async (req, res) => {
    try {
      const messageId = String(req.params.id || "");
      if (!UUID_REGEX.test(messageId)) {
        return res.status(400).json({ error: "Identificador de mensaje inv\xE1lido." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: existing, error: fetchErr } = await dbClient.from("community_posts").select("id, author_id, channel_key").eq("id", messageId).maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!existing) {
        return res.status(404).json({ error: "Mensaje no encontrado." });
      }
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      if (!isStaff && existing.author_id !== req.authUser.id) {
        return res.status(403).json({ error: "Solo puedes eliminar tus propios mensajes." });
      }
      const { error: delErr } = await dbClient.from("community_posts").delete().eq("id", messageId);
      if (delErr) throw delErr;
      broadcastToChatChannel(existing.channel_key, {
        type: "chat:message:deleted",
        channelKey: existing.channel_key,
        messageId
      });
      return res.json({ success: true });
    } catch (error) {
      console.error("Error eliminando mensaje de comunidad:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el mensaje." });
    }
  });
  app.post("/api/community/polls/:postId/vote", apiLimiter, requireAuth, async (req, res) => {
    try {
      const postId = String(req.params.postId || "").trim();
      if (!UUID_REGEX.test(postId)) {
        return res.status(400).json({ error: "Identificador de encuesta inv\xE1lido." });
      }
      const optionIndex = Number(req.body?.optionIndex);
      if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= 6) {
        return res.status(400).json({ error: "Opci\xF3n de voto inv\xE1lida." });
      }
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: postRow, error: postErr } = await dbClient.from("community_posts").select("*").eq("id", postId).maybeSingle();
      if (postErr) throw postErr;
      if (!postRow) {
        return res.status(404).json({ error: "Encuesta no encontrada." });
      }
      if (!isUserAllowedInChatChannel(req.authUser, String(postRow.channel_key || ""))) {
        return res.status(403).json({ error: "No tienes acceso a esta sala del chat." });
      }
      const basePoll = parsePollMetaFromPostRow(postRow);
      if (!basePoll) {
        return res.status(400).json({ error: "Este mensaje no contiene una encuesta activa." });
      }
      if (basePoll.is_closed) {
        return res.status(400).json({ error: "Esta encuesta ya fue cerrada." });
      }
      if (optionIndex >= basePoll.options.length) {
        return res.status(400).json({ error: "La opci\xF3n seleccionada no existe." });
      }
      const userId = req.authUser.id;
      let useFallbackStore = false;
      try {
        const { data: existingVotes, error: existingErr } = await dbClient.from("community_poll_votes").select("id, option_index").eq("post_id", postId).eq("user_id", userId);
        if (existingErr) {
          const msg = String(existingErr.message || "").toLowerCase();
          const code = String(existingErr.code || "");
          if (code === "42P01" || code === "PGRST205" || msg.includes("community_poll_votes") || msg.includes("does not exist")) {
            useFallbackStore = true;
          } else {
            throw existingErr;
          }
        } else {
          const currentSet = new Set((existingVotes || []).map((v) => Number(v.option_index)));
          if (basePoll.allow_multiple) {
            if (currentSet.has(optionIndex)) {
              await dbClient.from("community_poll_votes").delete().eq("post_id", postId).eq("user_id", userId).eq("option_index", optionIndex);
            } else {
              await dbClient.from("community_poll_votes").insert([{ post_id: postId, user_id: userId, option_index: optionIndex }]);
            }
          } else {
            const alreadyVotedSame = currentSet.has(optionIndex);
            if (currentSet.size > 0) {
              await dbClient.from("community_poll_votes").delete().eq("post_id", postId).eq("user_id", userId);
            }
            if (!alreadyVotedSame) {
              await dbClient.from("community_poll_votes").insert([{ post_id: postId, user_id: userId, option_index: optionIndex }]);
            }
          }
        }
      } catch (err) {
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("community_poll_votes") || msg.includes("does not exist")) {
          useFallbackStore = true;
        } else {
          throw err;
        }
      }
      if (useFallbackStore) {
        if (!fallbackPollVotesMap.has(postId)) {
          fallbackPollVotesMap.set(postId, /* @__PURE__ */ new Map());
        }
        const postUsers = fallbackPollVotesMap.get(postId);
        const userSet = postUsers.get(userId) || /* @__PURE__ */ new Set();
        if (basePoll.allow_multiple) {
          if (userSet.has(optionIndex)) userSet.delete(optionIndex);
          else userSet.add(optionIndex);
        } else {
          const same = userSet.has(optionIndex);
          userSet.clear();
          if (!same) userSet.add(optionIndex);
        }
        postUsers.set(userId, userSet);
      }
      const votesMap = await loadPollVoteRecordsForPosts(dbClient, [postId]);
      const voteList = votesMap.get(postId) || [];
      const pollForCaller = buildHydratedPollData(basePoll, voteList, userId);
      const pollForBroadcast = buildHydratedPollData(basePoll, voteList, null);
      broadcastToChatChannel(String(postRow.channel_key), {
        type: "chat:poll:updated",
        channelKey: String(postRow.channel_key),
        postId,
        pollData: pollForBroadcast
      });
      return res.json({ success: true, pollData: pollForCaller });
    } catch (error) {
      console.error("Error registrando voto en encuesta de chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo registrar tu voto." });
    }
  });
  app.patch("/api/community/polls/:postId/close", apiLimiter, requireAuth, async (req, res) => {
    try {
      const postId = String(req.params.postId || "").trim();
      if (!UUID_REGEX.test(postId)) {
        return res.status(400).json({ error: "Identificador de encuesta inv\xE1lido." });
      }
      const isClosed = Boolean(req.body?.is_closed);
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const dbClient = hasSupabaseAdminConfig() ? getSupabaseAdmin() : getSupabaseAuthClient(token);
      const { data: postRow, error: postErr } = await dbClient.from("community_posts").select("*").eq("id", postId).maybeSingle();
      if (postErr) throw postErr;
      if (!postRow) {
        return res.status(404).json({ error: "Encuesta no encontrada." });
      }
      const isStaff = req.authUser.role === "teacher" || req.authUser.role === "admin";
      if (!isStaff && String(postRow.author_id) !== req.authUser.id) {
        return res.status(403).json({ error: "Solo el autor de la encuesta o un docente/admin puede cerrarla." });
      }
      const basePoll = parsePollMetaFromPostRow(postRow);
      if (!basePoll) {
        return res.status(400).json({ error: "El mensaje no contiene una encuesta." });
      }
      const nextBasePoll = { ...basePoll, is_closed: isClosed };
      fallbackPollMetaMap.set(postId, nextBasePoll);
      const { error: updErr } = await dbClient.from("community_posts").update({ poll_data: nextBasePoll }).eq("id", postId);
      if (updErr && extractMissingColumnName(updErr)) {
        const cleanTxt = stripPollMarker(postRow.content || "");
        const updatedContent = `${cleanTxt}
[SBL_POLL:${JSON.stringify(nextBasePoll)}]`.slice(0, 2e3);
        await dbClient.from("community_posts").update({ content: updatedContent }).eq("id", postId);
      } else if (updErr) {
        throw updErr;
      }
      const votesMap = await loadPollVoteRecordsForPosts(dbClient, [postId]);
      const voteList = votesMap.get(postId) || [];
      const pollForCaller = buildHydratedPollData(nextBasePoll, voteList, req.authUser.id);
      const pollForBroadcast = buildHydratedPollData(nextBasePoll, voteList, null);
      broadcastToChatChannel(String(postRow.channel_key), {
        type: "chat:poll:updated",
        channelKey: String(postRow.channel_key),
        postId,
        pollData: pollForBroadcast
      });
      return res.json({ success: true, pollData: pollForCaller });
    } catch (error) {
      console.error("Error cerrando encuesta de chat:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el estado de la encuesta." });
    }
  });
  app.use((err, req, res, next) => {
    console.error("Error no manejado en el servidor:", err);
    if (req.path.startsWith("/api/")) {
      if (err?.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "El archivo excede el l\xEDmite m\xE1ximo permitido de 25 MB." });
      }
      const status = typeof err?.status === "number" ? err.status : 500;
      const safeMessage = status >= 400 && status < 500 ? err.message || "Solicitud inv\xE1lida." : "Error interno del servidor.";
      res.status(status).json({ error: safeMessage });
    } else {
      next(err);
    }
  });
  if (mountStaticAndVite && !process.env.VERCEL && !process.env.VERCEL_ENV) {
    if (process.env.NODE_ENV !== "production") {
      if (typeof globalThis.__dirname === "string" && !path.isAbsolute(globalThis.__dirname)) {
        delete globalThis.__dirname;
      }
      const vitePkg = "vite";
      const { createServer: createViteServer } = await import(vitePkg);
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "spa"
      });
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const result = await vite.transformRequest("/@vite/client");
          if (!result?.code) return next();
          const patchedCode = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?\nlet willUnload = false;/,
            `const transport = normalizeModuleRunnerTransport({
  async connect() {},
  async disconnect() {},
  send() {},
});
let willUnload = false;`
          );
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.send(patchedCode);
        } catch (err) {
          next(err);
        }
      });
      app.use(vite.middlewares);
    } else {
      app.use(express.static(path.join(__dirname, "dist")));
      app.use((req, res) => {
        res.sendFile(path.join(__dirname, "dist", "index.html"));
      });
    }
  }
  const attachCommunityWebSockets = (httpServer) => {
    const wss = new WebSocketServer({ noServer: true });
    httpServer.on("upgrade", (request, socket, head) => {
      try {
        const reqUrl = new URL(request.url || "/", "http://localhost");
        if (reqUrl.pathname !== "/ws/community") {
          socket.destroy();
          return;
        }
        const origin = request.headers.origin;
        if (origin) {
          const originUrl = new URL(origin);
          const forwardedHost = request.headers["x-forwarded-host"]?.split(",")[0]?.trim();
          const hostHeader = forwardedHost || request.headers.host || "";
          const expectedHostname = hostHeader.split(":")[0];
          if (expectedHostname && originUrl.hostname !== expectedHostname) {
            socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
            socket.destroy();
            return;
          }
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      } catch {
        socket.destroy();
      }
    });
    wss.on("connection", (ws) => {
      let session = null;
      const authTimeout = setTimeout(() => {
        if (!session && ws.readyState === WebSocket.OPEN) {
          ws.close(4001, "Autenticaci\xF3n requerida.");
        }
      }, 8e3);
      ws.on("message", async (raw) => {
        try {
          const parsed = JSON.parse(String(raw || "{}"));
          if (!parsed || typeof parsed !== "object") return;
          if (parsed.type === "auth") {
            const token = typeof parsed.token === "string" ? parsed.token.trim() : "";
            const rawChannel = typeof parsed.channelKey === "string" ? parsed.channelKey : "general";
            const isGlobalBadgeListener = rawChannel === GLOBAL_BADGE_CHANNEL;
            const requestedChannel = isGlobalBadgeListener ? GLOBAL_BADGE_CHANNEL : VALID_CHAT_CHANNELS.has(rawChannel) ? rawChannel : "general";
            const verified = await verifyBearerToken(token);
            if (!verified.authUser) {
              ws.close(4001, verified.error || "Sesi\xF3n inv\xE1lida.");
              return;
            }
            if (!isGlobalBadgeListener && !isUserAllowedInChatChannel(verified.authUser, requestedChannel)) {
              ws.close(4003, "Solo puedes acceder al chat de tu a\xF1o asignado.");
              return;
            }
            clearTimeout(authTimeout);
            if (session) {
              chatClients.delete(session);
              broadcastPresence(session.channelKey);
            }
            session = {
              ws,
              user: verified.authUser,
              channelKey: requestedChannel
            };
            chatClients.add(session);
            ws.send(
              JSON.stringify({
                type: "auth:ok",
                channelKey: requestedChannel,
                onlineUsers: getChannelPresence(requestedChannel)
              })
            );
            broadcastPresence(requestedChannel);
            return;
          }
          if (!session) {
            ws.close(4001, "No autenticado.");
            return;
          }
          if (parsed.type === "channel:join") {
            const nextChannel = typeof parsed.channelKey === "string" && VALID_CHAT_CHANNELS.has(parsed.channelKey) ? parsed.channelKey : null;
            if (!nextChannel || nextChannel === session.channelKey) return;
            if (!isUserAllowedInChatChannel(session.user, nextChannel)) {
              ws.send(
                JSON.stringify({
                  type: "channel:error",
                  error: "Solo puedes acceder al chat de tu a\xF1o asignado."
                })
              );
              return;
            }
            const prevChannel = session.channelKey;
            session.channelKey = nextChannel;
            broadcastPresence(prevChannel);
            broadcastPresence(nextChannel);
            ws.send(
              JSON.stringify({
                type: "channel:joined",
                channelKey: nextChannel,
                onlineUsers: getChannelPresence(nextChannel)
              })
            );
            return;
          }
          if (parsed.type === "chat:typing") {
            const isTyping = Boolean(parsed.isTyping);
            broadcastToChatChannel(
              session.channelKey,
              {
                type: "chat:typing",
                channelKey: session.channelKey,
                userId: session.user.id,
                fullName: session.user.full_name || "Miembro",
                isTyping
              },
              ws
            );
            return;
          }
          if (parsed.type === "ping") {
            ws.send(JSON.stringify({ type: "pong" }));
          }
        } catch {
        }
      });
      ws.on("close", () => {
        clearTimeout(authTimeout);
        if (session) {
          const prevChannel = session.channelKey;
          chatClients.delete(session);
          broadcastPresence(prevChannel);
        }
      });
    });
  };
  return { app, attachCommunityWebSockets };
}
async function startServer() {
  const PORT = Number(process.env.PORT) || 3e3;
  const { app, attachCommunityWebSockets } = await createExpressApp({ mountStaticAndVite: true });
  const httpServer = http.createServer(app);
  attachCommunityWebSockets(httpServer);
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
  });
}
if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
  startServer();
}

// server/vercelHandler.ts
var appPromise = null;
async function handler(req, res) {
  if (!appPromise) {
    appPromise = createExpressApp({ mountStaticAndVite: false }).catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  const { app } = await appPromise;
  return app(req, res);
}
export {
  handler as default
};
