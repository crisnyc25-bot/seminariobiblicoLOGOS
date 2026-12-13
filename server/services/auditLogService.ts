import crypto from "crypto";
import type { AuthenticatedRequest, ServerRouteDeps } from "../types.ts";
import { getDbClientForRequest, isMissingRelationOrSchemaErr } from "../types.ts";

export type AuditCategory =
  | "grades"
  | "attendance"
  | "payments"
  | "scholarships"
  | "users"
  | "admissions"
  | "validations"
  | "settings"
  | "system";

export const VALID_AUDIT_CATEGORIES = new Set<AuditCategory>([
  "grades",
  "attendance",
  "payments",
  "scholarships",
  "users",
  "admissions",
  "validations",
  "settings",
  "system",
]);

export interface AuditLogServerRecord {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_role: "student" | "teacher" | "admin" | "system";
  category: AuditCategory;
  action: string;
  entity_type: string;
  entity_id: string | null;
  target_user_id: string | null;
  target_label: string | null;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface RecordSensitiveAuditInput {
  category: AuditCategory;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  target_user_id?: string | null;
  target_label?: string | null;
  summary: string;
  details?: Record<string, unknown>;
}

const MAX_MEMORY_AUDIT_LOGS = 300;
const memoryAuditLogs: AuditLogServerRecord[] = [];
let auditMigrationPending = false;

const SENSITIVE_KEY_REGEX = /(password|secret|token|service_role|api_key|private_key)/i;

function sanitizeDetailValue(val: unknown, depth = 0): unknown {
  if (val === null || val === undefined) return null;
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
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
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

export function sanitizeAuditDetails(details?: Record<string, unknown>): Record<string, unknown> {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return {};
  }
  const sanitized = sanitizeDetailValue(details, 0);
  return sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)
    ? (sanitized as Record<string, unknown>)
    : {};
}

export function hasMemoryAuditFallback(): boolean {
  return auditMigrationPending && memoryAuditLogs.length > 0;
}

export function getMemoryAuditLogs(): AuditLogServerRecord[] {
  return memoryAuditLogs;
}

export async function resolveProfileLabel(
  deps: ServerRouteDeps,
  req: AuthenticatedRequest,
  userId?: string | null
): Promise<string | null> {
  if (!userId) return null;
  try {
    const dbClient = getDbClientForRequest(req, deps);
    const { data } = await dbClient
      .from("profiles")
      .select("full_name, email")
      .eq("id", userId)
      .maybeSingle();
    if (!data) return null;
    const name = String((data as any).full_name || "").trim();
    const email = String((data as any).email || "").trim();
    return name || email || null;
  } catch {
    return null;
  }
}

export async function recordSensitiveAuditEvent(
  deps: ServerRouteDeps,
  req: AuthenticatedRequest,
  input: RecordSensitiveAuditInput
): Promise<void> {
  try {
    const actor = req.authUser;
    const cleanCategory: AuditCategory = VALID_AUDIT_CATEGORIES.has(input.category)
      ? input.category
      : "system";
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
    const nowIso = new Date().toISOString();

    const record: AuditLogServerRecord = {
      id: crypto.randomUUID(),
      actor_id: actor?.id || null,
      actor_name: (actor?.full_name || actor?.email || "Administración SBL").trim().slice(0, 140),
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
      created_at: nowIso,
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
          created_at: record.created_at,
        },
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
    } catch (dbErr: any) {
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
    console.warn("[AuditLog] Error inesperado registrando auditoría:", err);
  }
}
