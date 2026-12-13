import crypto from "crypto";
import type { Express } from "express";
import type { AuthenticatedRequest, ServerRouteDeps } from "../types.ts";
import {
  getDbClientForRequest,
  isMissingRelationOrSchemaErr,
  UUID_REGEX,
} from "../types.ts";

const VALID_HIGHLIGHT_TONES = new Set(["gold", "cyan", "emerald", "rose"]);
const VALID_PASTORAL_CATEGORIES = new Set(["pastoral", "academic", "financial", "attendance"]);
const VALID_PASTORAL_STATUSES = new Set(["active", "resolved"]);
const VALID_PRAYER_CATEGORIES = new Set(["health", "family", "studies", "ministry", "gratitude", "general"]);
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeBibleNoteInput(raw: any) {
  const verseKey = typeof raw?.verse_key === "string" ? raw.verse_key.trim().slice(0, 80) : "";
  const bookId = typeof raw?.book_id === "string" ? raw.book_id.trim().slice(0, 32) : "";
  const chapterId = typeof raw?.chapter_id === "string" ? raw.chapter_id.trim().slice(0, 64) : "";
  const versionId = typeof raw?.version_id === "string" ? raw.version_id.trim().slice(0, 64) : "";
  const versionLabel = typeof raw?.version_label === "string" ? raw.version_label.trim().slice(0, 80) : "";
  const reference = typeof raw?.reference === "string" ? raw.reference.trim().slice(0, 120) : "";
  const verseNum = typeof raw?.verse_num === "string" ? raw.verse_num.trim().slice(0, 20) : "";
  const verseText = typeof raw?.verse_text === "string" ? raw.verse_text.trim().slice(0, 2500) : "";
  const highlight =
    typeof raw?.highlight === "string" && VALID_HIGHLIGHT_TONES.has(raw.highlight) ? raw.highlight : null;
  const bookmarked = Boolean(raw?.bookmarked);
  const note = typeof raw?.note === "string" ? raw.note.trim().slice(0, 3000) : "";
  const moduleTag =
    typeof raw?.module_tag === "string" && raw.module_tag.trim()
      ? raw.module_tag.trim().slice(0, 120)
      : null;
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
    moduleTag,
  };
}

function serializePrayerRow(row: any, supporterSet: Set<string>, viewerId: string, viewerIsStaff: boolean) {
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
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || row.created_at || new Date().toISOString()),
  };
}

export function registerRetentionAndPrayerRoutes(app: Express, deps: ServerRouteDeps) {
  const {
    apiLimiter,
    strictAdminLimiter,
    requireAuth,
    requireStaff,
    hasSupabaseAdminConfig,
    getSupabaseAdmin,
  } = deps;

  const inMemoryBibleNotes = new Map<string, Map<string, any>>();
  const inMemoryPastoralLogs = new Map<string, any>();
  const inMemoryPrayerRequests = new Map<string, any>();
  const inMemoryPrayerSupporters = new Map<string, Set<string>>();
  const inMemoryReadingProgress = new Map<string, Map<string, any>>();

  function getUserBibleNotesMap(userId: string): Map<string, any> {
    let map = inMemoryBibleNotes.get(userId);
    if (!map) {
      map = new Map<string, any>();
      inMemoryBibleNotes.set(userId, map);
    }
    return map;
  }

  function getUserReadingMap(userId: string): Map<string, any> {
    let map = inMemoryReadingProgress.get(userId);
    if (!map) {
      map = new Map<string, any>();
      inMemoryReadingProgress.set(userId, map);
    }
    return map;
  }

  // --- 1. Cuaderno Exegético en la Nube ---
  app.get("/api/bible-notes", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let notes: any[] = [];

      const { data, error } = await dbClient
        .from("bible_study_notes")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(500);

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
    } catch (error: any) {
      console.error("Error cargando cuaderno exegético:", error);
      return res.status(500).json({ error: "No se pudo cargar tu cuaderno exegético." });
    }
  });

  app.post("/api/bible-notes", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const item = sanitizeBibleNoteInput(req.body || {});
      if (!item.verseKey || !item.chapterId || !item.reference) {
        return res.status(400).json({ error: "Datos del versículo incompletos." });
      }

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      if (!item.highlight && !item.bookmarked && !item.note) {
        getUserBibleNotesMap(userId).delete(item.verseKey);
        const { error: delErr } = await dbClient
          .from("bible_study_notes")
          .delete()
          .eq("user_id", userId)
          .eq("verse_key", item.verseKey);
        if (delErr) {
          if (isMissingRelationOrSchemaErr(delErr, "bible_study_notes")) {
            migrationPending = true;
          } else {
            throw delErr;
          }
        }
        return res.json({ success: true, deleted: true, migrationPending });
      }

      const nowIso = new Date().toISOString();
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
        updated_at: nowIso,
      };

      const { data, error } = await dbClient
        .from("bible_study_notes")
        .upsert(rowPayload, { onConflict: "user_id,verse_key" })
        .select()
        .maybeSingle();

      let savedRecord: any = data;
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
          savedRecord = {
            id: crypto.randomUUID(),
            ...rowPayload,
            created_at: nowIso,
          };
          getUserBibleNotesMap(userId).set(item.verseKey, savedRecord);
        } else {
          throw error;
        }
      }

      return res.json({ success: true, record: savedRecord || rowPayload, migrationPending });
    } catch (error: any) {
      console.error("Error guardando nota exegética:", error);
      return res.status(500).json({ error: "No se pudo guardar en tu cuaderno exegético." });
    }
  });

  app.post("/api/bible-notes/sync", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
      if (rawItems.length === 0) {
        return res.json({ success: true, syncedCount: 0, migrationPending: false });
      }

      const nowIso = new Date().toISOString();
      const payloadRows: any[] = [];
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
          updated_at: nowIso,
        });
      }

      if (payloadRows.length === 0) {
        return res.json({ success: true, syncedCount: 0, migrationPending: false });
      }

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      const { error } = await dbClient
        .from("bible_study_notes")
        .upsert(payloadRows, { onConflict: "user_id,verse_key" });

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
          const memMap = getUserBibleNotesMap(userId);
          for (const row of payloadRows) {
            if (!memMap.has(row.verse_key)) {
              memMap.set(row.verse_key, { id: crypto.randomUUID(), ...row, created_at: nowIso });
            }
          }
        } else {
          throw error;
        }
      }

      return res.json({ success: true, syncedCount: payloadRows.length, migrationPending });
    } catch (error: any) {
      console.error("Error sincronizando cuaderno bíblico:", error);
      return res.status(500).json({ error: "No se pudo sincronizar el cuaderno local." });
    }
  });

  app.delete("/api/bible-notes/:verseKey", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const verseKey = decodeURIComponent(String(req.params.verseKey || "")).trim().slice(0, 80);
      if (!verseKey) {
        return res.status(400).json({ error: "Clave de versículo inválida." });
      }
      getUserBibleNotesMap(userId).delete(verseKey);

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      const { error } = await dbClient
        .from("bible_study_notes")
        .delete()
        .eq("user_id", userId)
        .eq("verse_key", verseKey);

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_study_notes")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }

      return res.json({ success: true, migrationPending });
    } catch (error: any) {
      console.error("Error eliminando nota exegética:", error);
      return res.status(500).json({ error: "No se pudo eliminar la nota exegética." });
    }
  });

  // --- 2. Bitácora de Acompañamiento Pastoral (Solo Docentes y Administración) ---
  app.get("/api/retention-logs", requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const studentId = typeof req.query.studentId === "string" ? req.query.studentId.trim() : "";
      if (studentId && !UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Identificador de estudiante inválido." });
      }

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let logs: any[] = [];

      let query = dbClient
        .from("retention_pastoral_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400);

      if (studentId) {
        query = query.eq("student_id", studentId);
      }

      const { data, error } = await query;
      if (error) {
        if (isMissingRelationOrSchemaErr(error, "retention_pastoral_logs")) {
          migrationPending = true;
          logs = Array.from(inMemoryPastoralLogs.values())
            .filter((row) => !studentId || row.student_id === studentId)
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        } else {
          throw error;
        }
      } else {
        logs = data || [];
      }

      return res.json({ logs, migrationPending });
    } catch (error: any) {
      console.error("Error cargando bitácora pastoral:", error);
      return res.status(500).json({ error: "No se pudo cargar la bitácora de acompañamiento." });
    }
  });

  app.post("/api/retention-logs", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
      const category = typeof body.category === "string" && VALID_PASTORAL_CATEGORIES.has(body.category)
        ? body.category
        : "pastoral";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : "";
      const rawDate = typeof body.follow_up_date === "string" ? body.follow_up_date.trim() : "";
      const followUpDate = rawDate && DATE_ISO_REGEX.test(rawDate) ? rawDate : null;
      const status = body.status === "resolved" ? "resolved" : "active";

      if (!UUID_REGEX.test(studentId)) {
        return res.status(400).json({ error: "Estudiante inválido." });
      }
      if (!note || note.length < 3) {
        return res.status(400).json({ error: "Escribe una nota de seguimiento (mín. 3 caracteres)." });
      }

      const nowIso = new Date().toISOString();
      const record = {
        id: crypto.randomUUID(),
        student_id: studentId,
        author_id: req.authUser!.id,
        author_name: req.authUser!.full_name || "Docente",
        category,
        note,
        follow_up_date: followUpDate,
        status,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let saved = record;

      const { data, error } = await dbClient
        .from("retention_pastoral_logs")
        .insert([record])
        .select()
        .single();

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
    } catch (error: any) {
      console.error("Error guardando bitácora pastoral:", error);
      return res.status(500).json({ error: "No se pudo registrar la nota pastoral." });
    }
  });

  app.patch("/api/retention-logs/:id", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const logId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(logId)) {
        return res.status(400).json({ error: "Identificador de nota inválido." });
      }
      const body = req.body || {};
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };

      if (typeof body.status === "string" && VALID_PASTORAL_STATUSES.has(body.status)) {
        patch.status = body.status;
      }
      if (typeof body.category === "string" && VALID_PASTORAL_CATEGORIES.has(body.category)) {
        patch.category = body.category;
      }
      if (typeof body.note === "string" && body.note.trim().length >= 3) {
        patch.note = body.note.trim().slice(0, 2000);
      }
      if (body.follow_up_date === null || body.follow_up_date === "") {
        patch.follow_up_date = null;
      } else if (typeof body.follow_up_date === "string" && DATE_ISO_REGEX.test(body.follow_up_date.trim())) {
        patch.follow_up_date = body.follow_up_date.trim();
      }

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let updated: any = null;

      const { data, error } = await dbClient
        .from("retention_pastoral_logs")
        .update(patch)
        .eq("id", logId)
        .select()
        .maybeSingle();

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
        return res.status(404).json({ error: "Registro de bitácora no encontrado." });
      }

      return res.json({ success: true, log: updated, migrationPending });
    } catch (error: any) {
      console.error("Error actualizando bitácora pastoral:", error);
      return res.status(500).json({ error: "No se pudo actualizar el seguimiento." });
    }
  });

  app.delete("/api/retention-logs/:id", strictAdminLimiter, requireAuth, requireStaff, async (req: AuthenticatedRequest, res) => {
    try {
      const logId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(logId)) {
        return res.status(400).json({ error: "Identificador de nota inválido." });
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
    } catch (error: any) {
      console.error("Error eliminando bitácora pastoral:", error);
      return res.status(500).json({ error: "No se pudo eliminar la nota pastoral." });
    }
  });

  // --- 3. Muro Vivo de Oración ---
  app.get("/api/prayer-wall", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let rows: any[] = [];
      const supportersByPrayer = new Map<string, Set<string>>();

      const { data, error } = await dbClient
        .from("prayer_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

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
          const { data: supRows, error: supErr } = await dbClient
            .from("prayer_supporters")
            .select("prayer_id, user_id")
            .in("prayer_id", ids);
          if (!supErr && Array.isArray(supRows)) {
            for (const s of supRows) {
              const pId = String(s.prayer_id);
              const set = supportersByPrayer.get(pId) || new Set<string>();
              set.add(String(s.user_id));
              supportersByPrayer.set(pId, set);
            }
          }
        }
      }

      const prayers = rows.map((row) =>
        serializePrayerRow(row, supportersByPrayer.get(String(row.id)) || new Set<string>(), userId, isStaff)
      );

      return res.json({ prayers, migrationPending });
    } catch (error: any) {
      console.error("Error cargando Muro de Oración:", error);
      return res.status(500).json({ error: "No se pudo cargar el Muro Vivo de Oración." });
    }
  });

  app.post("/api/prayer-wall", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      const body = req.body || {};
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const content = typeof body.content === "string" ? body.content.trim().slice(0, 1800) : "";
      const category = typeof body.category === "string" && VALID_PRAYER_CATEGORIES.has(body.category)
        ? body.category
        : "general";
      const isAnonymous = Boolean(body.is_anonymous);

      if (!title || title.length < 3 || !content || content.length < 5) {
        return res.status(400).json({ error: "Ingresa un título y describe tu petición o motivo de gratitud." });
      }

      const nowIso = new Date().toISOString();
      const newRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        author_name: req.authUser!.full_name || "Estudiante",
        is_anonymous: isAnonymous,
        category,
        title,
        content,
        is_answered: false,
        answered_testimony: null,
        answered_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let savedRow = newRow;

      const { data, error } = await dbClient
        .from("prayer_requests")
        .insert([newRow])
        .select()
        .single();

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
        prayer: serializePrayerRow(savedRow, new Set<string>(), userId, isStaff),
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error publicando petición de oración:", error);
      return res.status(500).json({ error: "No se pudo publicar tu petición en el Muro." });
    }
  });

  app.post("/api/prayer-wall/:id/pray", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petición inválido." });
      }
      const userId = req.authUser!.id;
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let iAmPraying = false;
      let prayCount = 0;

      const { data: existingSup, error: checkErr } = await dbClient
        .from("prayer_supporters")
        .select("prayer_id")
        .eq("prayer_id", prayerId)
        .eq("user_id", userId)
        .maybeSingle();

      if (checkErr) {
        if (isMissingRelationOrSchemaErr(checkErr, "prayer_supporters")) {
          migrationPending = true;
          const memSet = inMemoryPrayerSupporters.get(prayerId) || new Set<string>();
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
          await dbClient
            .from("prayer_supporters")
            .delete()
            .eq("prayer_id", prayerId)
            .eq("user_id", userId);
          iAmPraying = false;
        } else {
          await dbClient
            .from("prayer_supporters")
            .insert([{ prayer_id: prayerId, user_id: userId }]);
          iAmPraying = true;
        }

        const { count } = await dbClient
          .from("prayer_supporters")
          .select("*", { count: "exact", head: true })
          .eq("prayer_id", prayerId);
        prayCount = Number(count || 0);
      }

      return res.json({
        success: true,
        prayer_id: prayerId,
        i_am_praying: iAmPraying,
        pray_count: prayCount,
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error registrando apoyo en oración:", error);
      return res.status(500).json({ error: "No se pudo registrar tu apoyo en oración." });
    }
  });

  app.patch("/api/prayer-wall/:id/answer", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petición inválido." });
      }
      const userId = req.authUser!.id;
      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      const isAnswered = req.body?.is_answered !== false;
      const testimony = typeof req.body?.answered_testimony === "string"
        ? req.body.answered_testimony.trim().slice(0, 1200)
        : null;

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      const patch = {
        is_answered: isAnswered,
        answered_testimony: isAnswered ? testimony || null : null,
        answered_at: isAnswered ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      };

      const { data: existingRow, error: fetchErr } = await dbClient
        .from("prayer_requests")
        .select("*")
        .eq("id", prayerId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingRelationOrSchemaErr(fetchErr, "prayer_requests")) {
          migrationPending = true;
          const mem = inMemoryPrayerRequests.get(prayerId);
          if (!mem) return res.status(404).json({ error: "Petición no encontrada." });
          if (mem.user_id !== userId && !isStaff) {
            return res.status(403).json({ error: "Solo el autor o un docente pueden actualizar esta petición." });
          }
          const updatedMem = { ...mem, ...patch };
          inMemoryPrayerRequests.set(prayerId, updatedMem);
          const supSet = inMemoryPrayerSupporters.get(prayerId) || new Set<string>();
          return res.json({
            success: true,
            prayer: serializePrayerRow(updatedMem, supSet, userId, isStaff),
            migrationPending,
          });
        }
        throw fetchErr;
      }

      if (!existingRow) {
        return res.status(404).json({ error: "Petición no encontrada." });
      }
      if (existingRow.user_id !== userId && !isStaff) {
        return res.status(403).json({ error: "Solo el autor o un docente pueden actualizar esta petición." });
      }

      const { data: updatedRow, error: updErr } = await dbClient
        .from("prayer_requests")
        .update(patch)
        .eq("id", prayerId)
        .select()
        .single();
      if (updErr) throw updErr;

      const { data: supRows } = await dbClient
        .from("prayer_supporters")
        .select("user_id")
        .eq("prayer_id", prayerId);
      const supSet = new Set<string>((supRows || []).map((s: any) => String(s.user_id)));

      return res.json({
        success: true,
        prayer: serializePrayerRow(updatedRow, supSet, userId, isStaff),
        migrationPending,
      });
    } catch (error: any) {
      console.error("Error actualizando testimonio de oración:", error);
      return res.status(500).json({ error: "No se pudo actualizar el estado de la petición." });
    }
  });

  app.delete("/api/prayer-wall/:id", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const prayerId = String(req.params.id || "").trim();
      if (!UUID_REGEX.test(prayerId)) {
        return res.status(400).json({ error: "Identificador de petición inválido." });
      }
      const userId = req.authUser!.id;
      const isStaff = req.authUser!.role === "teacher" || req.authUser!.role === "admin";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      const { data: existingRow, error: fetchErr } = await dbClient
        .from("prayer_requests")
        .select("id, user_id")
        .eq("id", prayerId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingRelationOrSchemaErr(fetchErr, "prayer_requests")) {
          migrationPending = true;
          const mem = inMemoryPrayerRequests.get(prayerId);
          if (mem && mem.user_id !== userId && !isStaff) {
            return res.status(403).json({ error: "No tienes permiso para eliminar esta petición." });
          }
          inMemoryPrayerRequests.delete(prayerId);
          inMemoryPrayerSupporters.delete(prayerId);
          return res.json({ success: true, migrationPending });
        }
        throw fetchErr;
      }

      if (!existingRow) {
        return res.status(404).json({ error: "Petición no encontrada." });
      }
      if (existingRow.user_id !== userId && !isStaff) {
        return res.status(403).json({ error: "No tienes permiso para eliminar esta petición." });
      }

      const { error: delErr } = await dbClient.from("prayer_requests").delete().eq("id", prayerId);
      if (delErr) throw delErr;

      return res.json({ success: true, migrationPending: false });
    } catch (error: any) {
      console.error("Error eliminando petición de oración:", error);
      return res.status(500).json({ error: "No se pudo eliminar la petición." });
    }
  });

  // --- 4. Plan de Lectura Bíblica ---
  app.get("/api/reading-plan/progress", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const planId = typeof req.query.planId === "string" ? req.query.planId.trim().slice(0, 80) : "";
      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let completed: any[] = [];
      const cohortLearnersByPlan: Record<string, Set<string>> = {};

      let ownQuery = dbClient
        .from("bible_reading_progress")
        .select("*")
        .eq("user_id", userId)
        .order("completed_at", { ascending: false });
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
              if (!cohortLearnersByPlan[row.plan_id]) cohortLearnersByPlan[row.plan_id] = new Set();
              cohortLearnersByPlan[row.plan_id].add(uId);
            }
          }
        } else {
          throw ownErr;
        }
      } else {
        completed = ownData || [];
        if (hasSupabaseAdminConfig()) {
          let statsQuery = getSupabaseAdmin()
            .from("bible_reading_progress")
            .select("plan_id, user_id")
            .limit(2000);
          if (planId) statsQuery = statsQuery.eq("plan_id", planId);
          const { data: statsRows } = await statsQuery;
          for (const row of (statsRows || []) as any[]) {
            if (!cohortLearnersByPlan[row.plan_id]) cohortLearnersByPlan[row.plan_id] = new Set();
            cohortLearnersByPlan[row.plan_id].add(String(row.user_id));
          }
        }
      }

      const cohortStatsByPlan: Record<string, { learnersCount: number }> = {};
      for (const [pId, set] of Object.entries(cohortLearnersByPlan)) {
        cohortStatsByPlan[pId] = { learnersCount: set.size };
      }

      return res.json({ completed, cohortStatsByPlan, migrationPending });
    } catch (error: any) {
      console.error("Error cargando progreso del plan de lectura:", error);
      return res.status(500).json({ error: "No se pudo cargar tu progreso de lectura bíblica." });
    }
  });

  app.post("/api/reading-plan/progress", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const body = req.body || {};
      const planId = typeof body.plan_id === "string" ? body.plan_id.trim().slice(0, 80) : "";
      const moduleName = typeof body.module_name === "string" ? body.module_name.trim().slice(0, 120) : "";
      const bookId = typeof body.book_id === "string" ? body.book_id.trim().slice(0, 32) : "";
      const chapterId = typeof body.chapter_id === "string" ? body.chapter_id.trim().slice(0, 64) : "";
      const chapterRef = typeof body.chapter_ref === "string" ? body.chapter_ref.trim().slice(0, 80) : chapterId;

      if (!planId || !moduleName || !bookId || !chapterId) {
        return res.status(400).json({ error: "Datos del capítulo del plan de lectura incompletos." });
      }

      const nowIso = new Date().toISOString();
      const rowPayload = {
        user_id: userId,
        plan_id: planId,
        module_name: moduleName,
        book_id: bookId,
        chapter_id: chapterId,
        chapter_ref: chapterRef,
        completed_at: nowIso,
      };

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;
      let saved: any = rowPayload;

      const { data, error } = await dbClient
        .from("bible_reading_progress")
        .upsert(rowPayload, { onConflict: "user_id,plan_id,chapter_id" })
        .select()
        .maybeSingle();

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_reading_progress")) {
          migrationPending = true;
          saved = { id: crypto.randomUUID(), ...rowPayload };
          getUserReadingMap(userId).set(`${planId}:${chapterId}`, saved);
        } else {
          throw error;
        }
      } else if (data) {
        saved = data;
      }

      return res.json({ success: true, item: saved, migrationPending });
    } catch (error: any) {
      console.error("Error registrando capítulo leído:", error);
      return res.status(500).json({ error: "No se pudo registrar el avance del plan de lectura." });
    }
  });

  app.delete("/api/reading-plan/progress", apiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const planId = String(req.query.planId || req.body?.plan_id || "").trim().slice(0, 80);
      const chapterId = String(req.query.chapterId || req.body?.chapter_id || "").trim().slice(0, 64);

      if (!planId || !chapterId) {
        return res.status(400).json({ error: "Se requieren planId y chapterId." });
      }

      getUserReadingMap(userId).delete(`${planId}:${chapterId}`);

      const dbClient = getDbClientForRequest(req, deps);
      let migrationPending = false;

      const { error } = await dbClient
        .from("bible_reading_progress")
        .delete()
        .eq("user_id", userId)
        .eq("plan_id", planId)
        .eq("chapter_id", chapterId);

      if (error) {
        if (isMissingRelationOrSchemaErr(error, "bible_reading_progress")) {
          migrationPending = true;
        } else {
          throw error;
        }
      }

      return res.json({ success: true, migrationPending });
    } catch (error: any) {
      console.error("Error desmarcando capítulo del plan de lectura:", error);
      return res.status(500).json({ error: "No se pudo actualizar tu avance de lectura." });
    }
  });
}
