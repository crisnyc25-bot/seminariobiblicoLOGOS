import crypto from "crypto";
import type { Express } from "express";
import * as webpushModule from "web-push";
import type webPushTypes from "web-push";
import type {
  AuthenticatedRequest,
  DispatchWebPushOptions,
  PushPrefsRecord,
  ServerRouteDeps,
} from "../types.ts";
import {
  getDbClientForRequest,
  isMissingRelationOrSchemaErr,
  UUID_REGEX,
} from "../types.ts";

const webpush = ((webpushModule as any).default ?? webpushModule) as typeof webPushTypes;

type CalendarCategoryType = "class" | "exam" | "assignment" | "payment" | "special" | "holiday";

interface CalendarEventRecord {
  id: string;
  title: string;
  description: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  category: CalendarCategoryType;
  target_year_level: number | null;
  module_name: string | null;
  location_or_link: string | null;
  is_urgent: boolean;
  created_by: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
}

interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  device_label: string;
  preferences: PushPrefsRecord;
  is_active: boolean;
  last_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

const VALID_CALENDAR_CATEGORIES = new Set<CalendarCategoryType>([
  "class",
  "exam",
  "assignment",
  "payment",
  "special",
  "holiday",
]);
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function sanitizePushPreferences(raw: any): PushPrefsRecord {
  return {
    calendar: raw?.calendar !== false,
    announcements: raw?.announcements !== false,
    academic: raw?.academic !== false,
    chat: raw?.chat !== false,
  };
}

function isValidPushEndpointUrl(endpointRaw: unknown): string | null {
  if (typeof endpointRaw !== "string") return null;
  const trimmed = endpointRaw.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function maskPushEndpoint(endpoint: string): string {
  try {
    const u = new URL(endpoint);
    const tail = u.pathname.slice(-8);
    return `${u.hostname}/…${tail}`;
  } catch {
    return "Dispositivo web";
  }
}

function inferDeviceLabel(uaRaw: unknown, customLabelRaw: unknown): string {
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

export function registerCalendarAndPushRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    hasSupabaseAdminConfig,
    getSupabaseAdmin,
  } = deps;

  const inMemoryCalendarEvents = new Map<string, CalendarEventRecord>();
  const inMemoryDeletedCalendarIds = new Set<string>();
  const inMemoryPushSubscriptions = new Map<string, PushSubscriptionRecord>();
  let cachedVapidKeys: {
    publicKey: string;
    privateKey: string;
    subject: string;
    migrationPending: boolean;
    ephemeralKeys: boolean;
  } | null = null;

  const normalizeVapidSubject = (raw?: string | null): string => {
    const cleaned = String(raw || "").trim().replace(/^['"]|['"]$/g, "").trim();
    if (/^(mailto:|https:\/\/)/i.test(cleaned)) return cleaned;
    return "mailto:contacto@seminariologos.cl";
  };

  const sanitizeVapidKey = (raw?: string | null): string =>
    String(raw || "").trim().replace(/^['"]|['"]$/g, "").trim();

  async function getOrInitVapidConfig(): Promise<{
    publicKey: string;
    privateKey: string;
    subject: string;
    migrationPending: boolean;
    ephemeralKeys: boolean;
  }> {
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
          ephemeralKeys: false,
        };
      } catch (err) {
        console.warn("[WebPush VAPID] Variables VAPID de entorno inválidas, usando respaldo:", err);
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
    if (hasSupabaseAdminConfig()) {
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const { data, error } = await supabaseAdmin
          .from("push_vapid_config")
          .select("public_key, private_key, subject")
          .eq("id", "default")
          .maybeSingle();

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
                ephemeralKeys: false,
              };
              return cachedVapidKeys;
            } catch (err) {
              console.warn("[WebPush VAPID] Clave almacenada en push_vapid_config inválida, regenerando:", err);
            }
          }
        }
      } catch {
        migrationPending = true;
      }
    }

    const generated = webpush.generateVAPIDKeys();
    let persisted = false;
    if (hasSupabaseAdminConfig() && !migrationPending) {
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const { error: upsertErr } = await supabaseAdmin
          .from("push_vapid_config")
          .upsert(
            {
              id: "default",
              public_key: generated.publicKey,
              private_key: generated.privateKey,
              subject: envSubject,
              updated_at: new Date().toISOString(),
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
      ephemeralKeys: !persisted,
    };
    return cachedVapidKeys;
  }

  async function dispatchWebPushNotifications(
    opts: DispatchWebPushOptions
  ): Promise<{ sent: number; failed: number; deactivated: number }> {
    let sent = 0;
    let failed = 0;
    let deactivated = 0;

    try {
      const vapid = await getOrInitVapidConfig();
      const dbSubsMap = new Map<string, PushSubscriptionRecord>();

      if (hasSupabaseAdminConfig()) {
        try {
          const supabaseAdmin = getSupabaseAdmin();
          const { data, error } = await supabaseAdmin
            .from("push_subscriptions")
            .select("*")
            .eq("is_active", true);
          if (!error && Array.isArray(data)) {
            for (const row of data as any[]) {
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
                  created_at: row.created_at || new Date().toISOString(),
                  updated_at: row.updated_at || new Date().toISOString(),
                });
              }
            }
          }
        } catch {
          // continuar con fallback en memoria si tabla aún no existe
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

      const excludedSet = new Set<string>(opts.excludeUserIds || []);
      if (opts.excludeUserId) excludedSet.add(opts.excludeUserId);

      candidates = candidates.filter((sub) => {
        if (excludedSet.has(sub.user_id)) return false;
        if (sub.preferences && sub.preferences[opts.preferenceKey] === false) return false;
        if (opts.targetUserIds && opts.targetUserIds.length > 0) {
          return opts.targetUserIds.includes(sub.user_id);
        }
        return true;
      });

      if (
        candidates.length > 0 &&
        ((opts.targetYearLevel !== undefined && opts.targetYearLevel !== null) ||
          (opts.targetRoles && opts.targetRoles.length > 0))
      ) {
        if (hasSupabaseAdminConfig()) {
          const uniqueUserIds = Array.from(new Set(candidates.map((c) => c.user_id)));
          const { data: profiles } = await getSupabaseAdmin()
            .from("profiles")
            .select("id, role, year_level, current_group_level")
            .in("id", uniqueUserIds);

          const allowedUserIds = new Set<string>();
          for (const p of (profiles || []) as any[]) {
            const pRole = String(p?.role || "student").toLowerCase() as "student" | "teacher" | "admin";
            if (opts.targetRoles && opts.targetRoles.length > 0 && !opts.targetRoles.includes(pRole)) {
              continue;
            }
            if (opts.targetYearLevel !== undefined && opts.targetYearLevel !== null) {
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
        title: String(opts.title || "Seminario Bíblico Logos").slice(0, 120),
        body: String(opts.body || "").slice(0, 240),
        tab: opts.tab || "dashboard",
        url: `/?tab=${encodeURIComponent(opts.tab || "dashboard")}`,
        tag: opts.tag || `sbl-${opts.preferenceKey}`,
      });

      const expiredEndpoints: string[] = [];
      const deliveredEndpoints: string[] = [];

      await Promise.all(
        candidates.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
              },
              payload,
              {
                TTL: 60 * 60 * 12,
                vapidDetails: {
                  subject: vapid.subject,
                  publicKey: vapid.publicKey,
                  privateKey: vapid.privateKey,
                },
              }
            );
            sent += 1;
            deliveredEndpoints.push(sub.endpoint);
          } catch (err: any) {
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

      if (hasSupabaseAdminConfig()) {
        const supabaseAdmin = getSupabaseAdmin();
        if (expiredEndpoints.length > 0) {
          await supabaseAdmin
            .from("push_subscriptions")
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .in("endpoint", expiredEndpoints);
        }
        if (deliveredEndpoints.length > 0) {
          await supabaseAdmin
            .from("push_subscriptions")
            .update({ last_notified_at: new Date().toISOString() })
            .in("endpoint", deliveredEndpoints);
        }
      }
    } catch (err) {
      console.warn("[WebPush Dispatch] Error no bloqueante:", err);
    }

    return { sent, failed, deactivated };
  }

  // --- Endpoints de Calendario Académico ---
  app.get("/api/calendar/events", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const dbClient = getDbClientForRequest(req, deps);
      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      const studentYear = req.authUser!.student_year || 1;

      let migrationPending = false;
      const mergedMap = new Map<string, CalendarEventRecord>();

      try {
        const { data, error } = await dbClient
          .from("calendar_events")
          .select("*")
          .order("event_date", { ascending: true })
          .order("start_time", { ascending: true });

        if (error) {
          if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
            migrationPending = true;
          } else {
            throw error;
          }
        } else if (Array.isArray(data)) {
          for (const row of data as any[]) {
            if (!row?.id || inMemoryDeletedCalendarIds.has(String(row.id))) continue;
            mergedMap.set(String(row.id), {
              id: String(row.id),
              title: String(row.title || ""),
              description: String(row.description || ""),
              event_date: String(row.event_date || "").slice(0, 10),
              start_time: row.start_time ? String(row.start_time) : null,
              end_time: row.end_time ? String(row.end_time) : null,
              category: VALID_CALENDAR_CATEGORIES.has(row.category) ? row.category : "class",
              target_year_level:
                row.target_year_level !== null && row.target_year_level !== undefined
                  ? Number(row.target_year_level)
                  : null,
              module_name: row.module_name ? String(row.module_name) : null,
              location_or_link: row.location_or_link ? String(row.location_or_link) : null,
              is_urgent: Boolean(row.is_urgent),
              created_by: row.created_by ? String(row.created_by) : null,
              author_name: String(row.author_name || "Docente"),
              created_at: String(row.created_at || new Date().toISOString()),
              updated_at: String(row.updated_at || row.created_at || new Date().toISOString()),
            });
          }
        }
      } catch (err: any) {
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

      const events = Array.from(mergedMap.values())
        .filter((ev) => isStaff || ev.target_year_level === null || ev.target_year_level === studentYear)
        .sort((a, b) => {
          if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
          return (a.start_time || "99:99").localeCompare(b.start_time || "99:99");
        });

      return res.json({ events, migrationPending });
    } catch (error: any) {
      console.error("Error obteniendo eventos del calendario:", error);
      return res.status(500).json({ error: error?.message || "No se pudo cargar el calendario." });
    }
  });

  app.post("/api/calendar/events", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
      const eventDate = typeof body.event_date === "string" ? body.event_date.trim().slice(0, 10) : "";
      const startTime =
        typeof body.start_time === "string" && TIME_HHMM_REGEX.test(body.start_time.trim())
          ? body.start_time.trim()
          : null;
      const endTime =
        typeof body.end_time === "string" && TIME_HHMM_REGEX.test(body.end_time.trim())
          ? body.end_time.trim()
          : null;
      const category: CalendarCategoryType = VALID_CALENDAR_CATEGORIES.has(body.category)
        ? body.category
        : "class";
      const rawYear = body.target_year_level;
      let targetYearLevel: number | null = null;
      if (rawYear !== null && rawYear !== undefined && rawYear !== "" && rawYear !== "all") {
        const parsed = Number(rawYear);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
          return res.status(400).json({ error: "El nivel académico debe estar entre 1° y 6° Año." });
        }
        targetYearLevel = parsed;
      }
      const moduleName = typeof body.module_name === "string" && body.module_name.trim()
        ? body.module_name.trim().slice(0, 120)
        : null;
      const locationOrLink = typeof body.location_or_link === "string" && body.location_or_link.trim()
        ? body.location_or_link.trim().slice(0, 200)
        : null;
      const isUrgent = Boolean(body.is_urgent);
      const sendPush = Boolean(body.sendPush);

      if (!title || title.length < 3) {
        return res.status(400).json({ error: "El título del evento debe tener al menos 3 caracteres." });
      }
      if (!DATE_ISO_REGEX.test(eventDate)) {
        return res.status(400).json({ error: "La fecha del evento debe tener formato AAAA-MM-DD." });
      }

      const nowIso = new Date().toISOString();
      const newRecord: CalendarEventRecord = {
        id: crypto.randomUUID(),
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
        created_by: req.authUser!.id,
        author_name: req.authUser!.full_name || "Docente",
        created_at: nowIso,
        updated_at: nowIso,
      };

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let savedEvent: CalendarEventRecord = newRecord;

      const { data, error } = await dbClient
        .from("calendar_events")
        .insert([newRecord])
        .select()
        .single();

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "calendar_events")) {
          migrationPending = true;
          inMemoryCalendarEvents.set(newRecord.id, newRecord);
        } else {
          throw error;
        }
      } else if (data) {
        savedEvent = data as CalendarEventRecord;
      }

      let pushResult = { sent: 0, failed: 0, deactivated: 0 };
      if (sendPush) {
        const yearBadge = targetYearLevel ? `${targetYearLevel}° Año` : "Todos los niveles";
        const formattedDate = eventDate.split("-").reverse().join("/");
        pushResult = await dispatchWebPushNotifications({
          title: `Agenda SBL (${yearBadge}): ${title}`,
          body: `${formattedDate}${startTime ? ` · ${startTime} hrs` : ""}${moduleName ? ` · ${moduleName}` : ""}`,
          tab: "calendar",
          tag: `sbl-calendar-${savedEvent.id}`,
          preferenceKey: "calendar",
          targetYearLevel,
        });
      }

      return res.status(201).json({
        success: true,
        event: savedEvent,
        migrationPending,
        pushResult,
      });
    } catch (error: any) {
      console.error("Error creando evento en calendario:", error);
      return res.status(500).json({ error: error?.message || "No se pudo guardar el evento." });
    }
  });

  app.put("/api/calendar/events/:id", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const eventId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(eventId)) {
        return res.status(400).json({ error: "Identificador de evento inválido." });
      }
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
      const eventDate = typeof body.event_date === "string" ? body.event_date.trim().slice(0, 10) : "";
      const startTime =
        typeof body.start_time === "string" && TIME_HHMM_REGEX.test(body.start_time.trim())
          ? body.start_time.trim()
          : null;
      const endTime =
        typeof body.end_time === "string" && TIME_HHMM_REGEX.test(body.end_time.trim())
          ? body.end_time.trim()
          : null;
      const category: CalendarCategoryType = VALID_CALENDAR_CATEGORIES.has(body.category)
        ? body.category
        : "class";
      const rawYear = body.target_year_level;
      let targetYearLevel: number | null = null;
      if (rawYear !== null && rawYear !== undefined && rawYear !== "" && rawYear !== "all") {
        const parsed = Number(rawYear);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
          return res.status(400).json({ error: "El nivel académico debe estar entre 1° y 6° Año." });
        }
        targetYearLevel = parsed;
      }
      const moduleName = typeof body.module_name === "string" && body.module_name.trim()
        ? body.module_name.trim().slice(0, 120)
        : null;
      const locationOrLink = typeof body.location_or_link === "string" && body.location_or_link.trim()
        ? body.location_or_link.trim().slice(0, 200)
        : null;
      const isUrgent = Boolean(body.is_urgent);
      const sendPush = Boolean(body.sendPush);

      if (!title || title.length < 3 || !DATE_ISO_REGEX.test(eventDate)) {
        return res.status(400).json({ error: "Título válido y fecha AAAA-MM-DD son obligatorios." });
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
        updated_at: new Date().toISOString(),
      };

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let updatedEvent: any = null;

      const { data, error } = await dbClient
        .from("calendar_events")
        .update(patch)
        .eq("id", eventId)
        .select()
        .maybeSingle();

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
        const yearBadge = targetYearLevel ? `${targetYearLevel}° Año` : "Todos los niveles";
        const formattedDate = eventDate.split("-").reverse().join("/");
        pushResult = await dispatchWebPushNotifications({
          title: `Actualización Agenda (${yearBadge}): ${title}`,
          body: `${formattedDate}${startTime ? ` · ${startTime} hrs` : ""}`,
          tab: "calendar",
          tag: `sbl-calendar-${eventId}`,
          preferenceKey: "calendar",
          targetYearLevel,
        });
      }

      return res.json({ success: true, event: updatedEvent, migrationPending, pushResult });
    } catch (error: any) {
      console.error("Error actualizando evento:", error);
      return res.status(500).json({ error: error?.message || "No se pudo actualizar el evento." });
    }
  });

  app.delete("/api/calendar/events/:id", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const eventId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(eventId)) {
        return res.status(400).json({ error: "Identificador de evento inválido." });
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
    } catch (error: any) {
      console.error("Error eliminando evento:", error);
      return res.status(500).json({ error: error?.message || "No se pudo eliminar el evento." });
    }
  });

  // --- Endpoints de Notificaciones Push PWA ---
  app.get("/api/push/public-key", requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, max-age=0");
      const vapid = await getOrInitVapidConfig();
      return res.json({
        publicKey: vapid.publicKey,
        migrationPending: vapid.migrationPending,
        ephemeralKeys: vapid.ephemeralKeys,
      });
    } catch (error: any) {
      console.error("Error obteniendo clave pública VAPID:", error);
      return res.status(500).json({ error: error?.message || "No se pudo inicializar Web Push en el servidor." });
    }
  });

  app.get("/api/push/subscriptions", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const merged = new Map<string, PushSubscriptionRecord>();
      let migrationPending = false;

      if (hasSupabaseAdminConfig()) {
        const { data, error } = await getSupabaseAdmin()
          .from("push_subscriptions")
          .select("*")
          .eq("user_id", userId)
          .eq("is_active", true)
          .order("updated_at", { ascending: false });

        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
            migrationPending = true;
          } else {
            throw error;
          }
        } else if (Array.isArray(data)) {
          for (const row of data as any[]) {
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
              created_at: String(row.created_at || new Date().toISOString()),
              updated_at: String(row.updated_at || new Date().toISOString()),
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
        last_notified_at: sub.last_notified_at,
      }));

      return res.json({ devices, migrationPending });
    } catch (error: any) {
      console.error("Error listando suscripciones push:", error);
      return res.status(500).json({ error: "No se pudieron obtener tus dispositivos suscritos." });
    }
  });

  app.post("/api/push/subscribe", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const sub = body.subscription || body;
      const endpoint = isValidPushEndpointUrl(sub?.endpoint);
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
      const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";

      if (!endpoint || !p256dh || !auth || p256dh.length > 512 || auth.length > 512) {
        return res.status(400).json({ error: "Suscripción Push inválida o incompleta." });
      }

      const prefs = sanitizePushPreferences(body.preferences);
      const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 300) : null;
      const deviceLabel = inferDeviceLabel(ua, body.deviceLabel);
      const nowIso = new Date().toISOString();
      const record: PushSubscriptionRecord = {
        id: crypto.randomUUID(),
        user_id: req.authUser!.id,
        endpoint,
        p256dh,
        auth,
        user_agent: ua,
        device_label: deviceLabel,
        preferences: prefs,
        is_active: true,
        last_notified_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      let migrationPending = false;
      if (hasSupabaseAdminConfig()) {
        const { data, error } = await getSupabaseAdmin()
          .from("push_subscriptions")
          .upsert(
            {
              user_id: record.user_id,
              endpoint: record.endpoint,
              p256dh: record.p256dh,
              auth: record.auth,
              user_agent: record.user_agent,
              device_label: record.device_label,
              preferences: record.preferences,
              is_active: true,
              updated_at: nowIso,
            },
            { onConflict: "endpoint" }
          )
          .select("id")
          .maybeSingle();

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
          last_notified_at: null,
        },
      });
    } catch (error: any) {
      console.error("Error registrando suscripción push:", error);
      return res.status(500).json({ error: error?.message || "No se pudo activar las notificaciones push." });
    }
  });

  app.patch("/api/push/preferences", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const prefs = sanitizePushPreferences(req.body?.preferences);
      let migrationPending = false;

      for (const memSub of inMemoryPushSubscriptions.values()) {
        if (memSub.user_id === userId) {
          memSub.preferences = prefs;
          memSub.updated_at = new Date().toISOString();
        }
      }

      if (hasSupabaseAdminConfig()) {
        const { error } = await getSupabaseAdmin()
          .from("push_subscriptions")
          .update({ preferences: prefs, updated_at: new Date().toISOString() })
          .eq("user_id", userId)
          .eq("is_active", true);

        if (error) {
          if (isMissingRelationOrSchemaErr(error, "push_subscriptions")) {
            migrationPending = true;
          } else {
            throw error;
          }
        }
      }

      return res.json({ success: true, preferences: prefs, migrationPending });
    } catch (error: any) {
      console.error("Error actualizando preferencias push:", error);
      return res.status(500).json({ error: "No se pudieron guardar las preferencias." });
    }
  });

  app.post("/api/push/unsubscribe", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
      const subscriptionId = typeof req.body?.subscriptionId === "string" ? req.body.subscriptionId.trim() : "";

      for (const [ep, memSub] of inMemoryPushSubscriptions.entries()) {
        if (memSub.user_id === userId && ((endpoint && ep === endpoint) || (subscriptionId && memSub.id === subscriptionId) || (!endpoint && !subscriptionId))) {
          inMemoryPushSubscriptions.delete(ep);
        }
      }

      if (hasSupabaseAdminConfig()) {
        let query = getSupabaseAdmin().from("push_subscriptions").delete().eq("user_id", userId);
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
    } catch (error: any) {
      console.error("Error desuscribiendo push:", error);
      return res.status(500).json({ error: "No se pudo desactivar la notificación en este dispositivo." });
    }
  });

  app.post("/api/push/test", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await dispatchWebPushNotifications({
        title: "Seminario Bíblico Logos",
        body: `¡Notificaciones activas para ${req.authUser!.full_name || "tu cuenta"}! Recibirás avisos académicos y eventos del calendario.`,
        tab: "calendar",
        tag: "sbl-push-test",
        preferenceKey: "calendar",
        targetUserIds: [req.authUser!.id],
      });

      if (result.sent === 0) {
        return res.status(400).json({
          error: "No hay dispositivos activos suscritos en este momento para tu cuenta. Activa primero las notificaciones en este dispositivo.",
        });
      }

      return res.json({ success: true, result });
    } catch (error: any) {
      console.error("Error enviando notificación push de prueba:", error);
      return res.status(500).json({ error: "No se pudo enviar la notificación de prueba." });
    }
  });

  app.post("/api/staff/push-broadcast", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 240) : "";
      const tab = typeof body.tab === "string" && /^[a-z_]{2,32}$/.test(body.tab) ? body.tab : "announcements";
      const audience = typeof body.audience === "string" ? body.audience : "all";
      const category = body.category === "calendar" || body.category === "academic" ? body.category : "announcements";
      const targetYearLevel =
        audience === "year" && Number.isInteger(Number(body.targetYearLevel))
          ? Number(body.targetYearLevel)
          : null;

      if (!title || title.length < 3 || !message || message.length < 4) {
        return res.status(400).json({ error: "Ingresa un título (mín. 3 caracteres) y un mensaje (mín. 4 caracteres)." });
      }
      if (audience === "year" && (!targetYearLevel || targetYearLevel < 1 || targetYearLevel > 6)) {
        return res.status(400).json({ error: "Selecciona un nivel válido entre 1° y 6° Año." });
      }

      const targetRoles: Array<"student" | "teacher" | "admin"> | undefined =
        audience === "staff"
          ? ["teacher", "admin"]
          : audience === "students"
            ? ["student"]
            : undefined;

      const result = await dispatchWebPushNotifications({
        title,
        body: message,
        tab,
        tag: `sbl-broadcast-${Date.now()}`,
        preferenceKey: category,
        targetYearLevel,
        targetRoles,
      });

      return res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("Error en /api/staff/push-broadcast:", error);
      return res.status(500).json({ error: error?.message || "No se pudo emitir la notificación push." });
    }
  });

  return { dispatchWebPushNotifications };
}
