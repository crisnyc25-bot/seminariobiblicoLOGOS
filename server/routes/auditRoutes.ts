import type { Express } from "express";
import type { AuthenticatedRequest, ServerRouteDeps } from "../types.ts";
import { getDbClientForRequest, isMissingRelationOrSchemaErr } from "../types.ts";
import {
  getMemoryAuditLogs,
  VALID_AUDIT_CATEGORIES,
  type AuditCategory,
} from "../services/auditLogService.ts";

function sanitizeSearchToken(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ\s@._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function registerAuditRoutes(app: Express, deps: ServerRouteDeps) {
  const { apiLimiter, requireAuth, requireGeneralAdmin } = deps;

  // Historial de auditoría de cambios sensibles (exclusivo Administrador General)
  app.get(
    "/api/admin/audit-logs",
    apiLimiter,
    requireAuth,
    requireGeneralAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const rawCategory = typeof req.query.category === "string" ? req.query.category.trim() : "all";
        const categoryFilter: AuditCategory | "all" =
          rawCategory !== "all" && VALID_AUDIT_CATEGORIES.has(rawCategory as AuditCategory)
            ? (rawCategory as AuditCategory)
            : "all";
        const searchTerm = sanitizeSearchToken(req.query.search);
        const parsedLimit = Number(req.query.limit);
        const limit = Number.isInteger(parsedLimit)
          ? Math.min(100, Math.max(10, parsedLimit))
          : 50;
        const parsedOffset = Number(req.query.offset);
        const offset = Number.isInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;

        const dbClient = getDbClientForRequest(req, deps);
        let query = dbClient
          .from("audit_logs")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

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
            memoryFallbackActive: false,
          });
        }

        if (!isMissingRelationOrSchemaErr(error, "audit_logs")) {
          throw error;
        }

        // Respaldo transparente en memoria mientras el administrador ejecuta la migración SQL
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
            item.action,
          ]
            .join(" ")
            .toLowerCase();
          return haystack.includes(lowerSearch);
        });

        const sliced = filteredMemory.slice(offset, offset + limit);

        return res.json({
          logs: sliced,
          total: filteredMemory.length,
          migrationPending: true,
          memoryFallbackActive: filteredMemory.length > 0,
        });
      } catch (error: any) {
        console.error("Error consultando historial de auditoría:", error);
        return res.status(500).json({ error: error?.message || "No se pudo cargar el historial de auditoría." });
      }
    }
  );
}
