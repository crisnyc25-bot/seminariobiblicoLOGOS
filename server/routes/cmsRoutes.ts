import type { Express } from "express";
import type {
  AuthenticatedRequest,
  InstitutionalSettingsServer,
  ServerRouteDeps,
} from "../types.ts";
import { getDbClientForRequest } from "../types.ts";
import { recordSensitiveAuditEvent } from "../services/auditLogService.ts";

const URL_LIKE_KEYS = new Set([
  "href",
  "url",
  "photo",
  "imageUrl",
  "photoUrl",
  "ctaHref",
]);

function sanitizeSafeUrlServer(raw: string, keyName: string): string {
  const trimmed = raw.replace(/\0/g, "").trim().slice(0, 1000);
  if (!trimmed) return keyName === "href" || keyName === "ctaHref" ? "#" : "";
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    (lower.startsWith("mailto:") && (keyName === "href" || keyName === "ctaHref"))
  ) {
    return trimmed;
  }
  return keyName === "href" || keyName === "ctaHref" ? "#" : "";
}

export function sanitizeCmsValueServer(
  input: unknown,
  depth = 0,
  keyName = ""
): unknown {
  if (input === null || input === undefined) return null;
  if (typeof input === "boolean") return input;
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : 0;
  }
  if (typeof input === "string") {
    const cleaned = input.replace(/\0/g, "");
    if (URL_LIKE_KEYS.has(keyName)) {
      return sanitizeSafeUrlServer(cleaned, keyName);
    }
    return cleaned.slice(0, 4000);
  }
  if (depth >= 8) {
    return null;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 80).map((item) => sanitizeCmsValueServer(item, depth + 1, keyName));
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(input as Record<string, unknown>).slice(0, 80);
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

export function registerCmsRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    extractMissingColumnName,
    loadInstitutionalSettingsFromDb,
    setInstitutionalSettingsCache,
    setSiteCmsOverride,
  } = deps;

  app.get("/api/cms-config", async (_req, res) => {
    try {
      const loaded = await loadInstitutionalSettingsFromDb();
      return res.json({
        site_cms_config: loaded.settings.site_cms_config ?? null,
        migrationPending: loaded.migrationPending,
      });
    } catch (error: any) {
      console.error("Error leyendo configuración CMS:", error);
      return res.status(500).json({ error: "No se pudo obtener la configuración editorial." });
    }
  });

  app.put(
    "/api/admin/cms-config",
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const rawPayload =
          body && typeof body === "object" && "site_cms_config" in body
            ? body.site_cms_config
            : body;

        if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
          return res.status(400).json({ error: "Formato de configuración CMS inválido." });
        }

        const serializedSize = Buffer.byteLength(JSON.stringify(rawPayload), "utf8");
        if (serializedSize > 650_000) {
          return res.status(413).json({
            error: "La configuración editorial supera el tamaño máximo permitido (650 KB).",
          });
        }

        const sanitized = sanitizeCmsValueServer(rawPayload, 0) as Record<string, any>;
        const nowIso = new Date().toISOString();
        const actorName = req.authUser?.full_name || req.authUser?.email || "Administrador";
        sanitized.updated_at = nowIso;
        sanitized.updated_by_name = actorName;

        const currentLoaded = await loadInstitutionalSettingsFromDb(true);
        const dbClient = getDbClientForRequest(req, deps);
        let persistedInDb = false;
        let migrationPending = false;

        try {
          const { error } = await dbClient
            .from("institutional_settings")
            .upsert(
              {
                id: "default",
                site_cms_config: sanitized,
                updated_by: req.authUser!.id,
                updated_at: nowIso,
              },
              { onConflict: "id" }
            );

          if (!error) {
            persistedInDb = true;
            setSiteCmsOverride(undefined);
          } else {
            const code = String((error as any).code || "");
            const msg = String(error.message || "").toLowerCase();
            const missingCol = extractMissingColumnName(error);
            if (
              missingCol === "site_cms_config" ||
              code === "42P01" ||
              code === "PGRST204" ||
              code === "PGRST205" ||
              code === "42703" ||
              msg.includes("site_cms_config") ||
              msg.includes("institutional_settings") ||
              msg.includes("column")
            ) {
              migrationPending = true;
              setSiteCmsOverride(sanitized);
            } else {
              throw error;
            }
          }
        } catch (dbErr: any) {
          const code = String((dbErr as any)?.code || "");
          const msg = String(dbErr?.message || "").toLowerCase();
          if (
            code === "42P01" ||
            code === "PGRST204" ||
            code === "PGRST205" ||
            code === "42703" ||
            msg.includes("column") ||
            msg.includes("institutional_settings")
          ) {
            migrationPending = true;
            setSiteCmsOverride(sanitized);
          } else {
            throw dbErr;
          }
        }

        const nextSettings: InstitutionalSettingsServer = {
          ...currentLoaded.settings,
          site_cms_config: sanitized,
          updated_at: nowIso,
        };

        setInstitutionalSettingsCache({
          settings: nextSettings,
          migrationPending,
          expiresAt: Date.now() + 60 * 1000,
        });

        await recordSensitiveAuditEvent(deps, req, {
          category: "settings",
          action: "cms_config_updated",
          entity_type: "institutional_settings",
          entity_id: "default",
          target_label: "Autoadministración Web y Portal",
          summary: `Configuración autoadministrable (textos, secciones y bloques) actualizada por ${actorName}.`,
          details: {
            persisted_in_db: persistedInDb,
            migration_pending: migrationPending,
            custom_blocks_count: Array.isArray(sanitized?.portal?.customBlocks)
              ? sanitized.portal.customBlocks.length
              : 0,
            documents_count: Array.isArray(sanitized?.portal?.documents)
              ? sanitized.portal.documents.length
              : 0,
            tools_count: Array.isArray(sanitized?.portal?.tools)
              ? sanitized.portal.tools.length
              : 0,
          },
        });

        return res.json({
          success: true,
          site_cms_config: sanitized,
          settings: nextSettings,
          persistedInDb,
          migrationPending,
        });
      } catch (error: any) {
        console.error("Error guardando configuración CMS:", error);
        return res.status(500).json({
          error: error?.message || "No se pudo guardar la configuración autoadministrable.",
        });
      }
    }
  );

  app.post(
    "/api/admin/cms-config/reset",
    strictAdminLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const nowIso = new Date().toISOString();
        const actorName = req.authUser?.full_name || req.authUser?.email || "Administrador";
        const currentLoaded = await loadInstitutionalSettingsFromDb(true);
        const dbClient = getDbClientForRequest(req, deps);
        let persistedInDb = false;
        let migrationPending = false;

        try {
          const { error } = await dbClient
            .from("institutional_settings")
            .upsert(
              {
                id: "default",
                site_cms_config: null,
                updated_by: req.authUser!.id,
                updated_at: nowIso,
              },
              { onConflict: "id" }
            );
          if (!error) {
            persistedInDb = true;
            setSiteCmsOverride(undefined);
          } else {
            const code = String((error as any).code || "");
            const msg = String(error.message || "").toLowerCase();
            if (
              extractMissingColumnName(error) === "site_cms_config" ||
              code === "42P01" ||
              code === "PGRST204" ||
              code === "PGRST205" ||
              code === "42703" ||
              msg.includes("column")
            ) {
              migrationPending = true;
              setSiteCmsOverride(null);
            } else {
              throw error;
            }
          }
        } catch (dbErr: any) {
          const code = String((dbErr as any)?.code || "");
          const msg = String(dbErr?.message || "").toLowerCase();
          if (code === "42P01" || code === "PGRST204" || code === "42703" || msg.includes("column")) {
            migrationPending = true;
            setSiteCmsOverride(null);
          } else {
            throw dbErr;
          }
        }

        const nextSettings: InstitutionalSettingsServer = {
          ...currentLoaded.settings,
          site_cms_config: null,
          updated_at: nowIso,
        };

        setInstitutionalSettingsCache({
          settings: nextSettings,
          migrationPending,
          expiresAt: Date.now() + 60 * 1000,
        });

        await recordSensitiveAuditEvent(deps, req, {
          category: "settings",
          action: "cms_config_reset",
          entity_type: "institutional_settings",
          entity_id: "default",
          target_label: "Restauración CMS",
          summary: `Textos y configuración autoadministrable restaurados a valores originales por ${actorName}.`,
          details: { persisted_in_db: persistedInDb },
        });

        return res.json({
          success: true,
          site_cms_config: null,
          settings: nextSettings,
          persistedInDb,
          migrationPending,
        });
      } catch (error: any) {
        console.error("Error restaurando configuración CMS:", error);
        return res.status(500).json({
          error: error?.message || "No se pudo restaurar la configuración original.",
        });
      }
    }
  );
}
