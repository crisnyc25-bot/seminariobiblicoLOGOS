import type { Express } from "express";
import type { ServerRouteDeps } from "../types.ts";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class BibleLRUCache<T> {
  private cache = new Map<string, CacheEntry<T>>();
  private maxItems: number;

  constructor(maxItems = 200) {
    this.maxItems = maxItems;
  }

  get(key: string): T | null {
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

  set(key: string, value: T, ttlMs: number): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxItems) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
}

export function registerBibleRoutes(app: Express, deps: ServerRouteDeps) {
  const { bibleLimiter, bibleSearchLimiter } = deps;
  const bibleCache = new BibleLRUCache<any>(200);
  const inflightBibleRequests = new Map<string, Promise<any>>();

  async function fetchFromApiBible(endpointPath: string, timeoutMs = 10000): Promise<any> {
    const apiKey = process.env.API_BIBLE_KEY;
    if (!apiKey || apiKey.trim() === "") {
      const err: any = new Error("La clave de API.Bible (API_BIBLE_KEY) no está configurada en las variables de entorno del servidor.");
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
          "Accept": "application/json",
        },
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const err: any = new Error(`API.Bible respondió con estado ${response.status}`);
        err.httpStatus = response.status;
        if (response.status === 401 || response.status === 403) {
          err.code = "UNAUTHORIZED";
          err.status = response.status;
          err.message = "Clave de API.Bible no válida o sin autorización para este recurso.";
        } else if (response.status === 429) {
          err.code = "QUOTA_EXCEEDED";
          err.status = 429;
          err.message = "Se ha alcanzado la cuota de consultas de API.Bible. Intente más tarde.";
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
    } catch (error: any) {
      clearTimeout(timer);
      if (error.name === "AbortError") {
        const err: any = new Error("Tiempo de espera agotado al conectar con API.Bible.");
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

  async function fetchBibleCached<T>(cacheKey: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    const cached = bibleCache.get(cacheKey);
    if (cached !== null) {
      return cached;
    }

    if (inflightBibleRequests.has(cacheKey)) {
      return inflightBibleRequests.get(cacheKey)!;
    }

    const promise = fetcher()
      .then((data) => {
        bibleCache.set(cacheKey, data, ttlMs);
        return data;
      })
      .finally(() => {
        inflightBibleRequests.delete(cacheKey);
      });

    inflightBibleRequests.set(cacheKey, promise);
    return promise;
  }

  // 1. GET /api/bible/versions
  app.get("/api/bible/versions", bibleLimiter, async (_req, res) => {
    const cacheKey = "versions:spa";
    const TTL_VERSIONS = 24 * 60 * 60 * 1000;

    try {
      const data = await fetchBibleCached(cacheKey, TTL_VERSIONS, async () => {
        const raw = await fetchFromApiBible("/bibles?language=spa&include-full-details=true");
        const list = Array.isArray(raw?.data) ? raw.data : [];
        return list
          .map((v: any) => ({
            id: String(v.id || ""),
            abbreviation: String(v.abbreviationLocal || v.abbreviation || v.id || ""),
            abbreviationLocal: v.abbreviationLocal ? String(v.abbreviationLocal) : undefined,
            name: String(v.nameLocal || v.name || ""),
            nameLocal: v.nameLocal ? String(v.nameLocal) : undefined,
            language: String(v.language?.id || "spa"),
            description: String(v.description || ""),
            copyright: String(v.copyright || ""),
          }))
          .filter((v: any) => v.id);
      });

      res.json({ versions: data });
    } catch (error: any) {
      console.error("Error en /api/bible/versions:", error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener versiones de la Biblia.",
      });
    }
  });

  // 2. GET /api/bible/books?bibleId=...
  app.get("/api/bible/books", bibleLimiter, async (req, res) => {
    const bibleId = req.query.bibleId as string;
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;

    if (!bibleId || !safeIdRegex.test(bibleId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "El parámetro bibleId es requerido y debe ser un identificador válido.",
      });
    }

    const cacheKey = `books:${bibleId}`;
    const TTL_BOOKS = 24 * 60 * 60 * 1000;

    try {
      const data = await fetchBibleCached(cacheKey, TTL_BOOKS, async () => {
        const raw = await fetchFromApiBible(`/bibles/${encodeURIComponent(bibleId)}/books?include-chapters=true`);
        const list = Array.isArray(raw?.data) ? raw.data : [];
        return list
          .map((b: any) => ({
            id: String(b.id || ""),
            name: String(b.name || b.nameLong || b.id || ""),
            abbreviation: String(b.abbreviation || b.id || ""),
            chapters: Array.isArray(b.chapters)
              ? b.chapters
                  .map((c: any) => ({
                    id: String(c.id || ""),
                    number: String(c.number || ""),
                  }))
                  .filter((c: any) => c.id && c.number !== "intro")
              : [],
          }))
          .filter((b: any) => b.id);
      });

      res.json({ books: data });
    } catch (error: any) {
      console.error(`Error en /api/bible/books (${bibleId}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener libros de la Biblia.",
      });
    }
  });

  // 3. GET /api/bible/chapter?bibleId=...&chapterId=...
  app.get("/api/bible/chapter", bibleLimiter, async (req, res) => {
    const bibleId = req.query.bibleId as string;
    const chapterId = req.query.chapterId as string;
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;
    const safeChapterIdRegex = /^[a-zA-Z0-9_.-]{1,64}$/;

    if (!bibleId || !safeIdRegex.test(bibleId) || !chapterId || !safeChapterIdRegex.test(chapterId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "Los parámetros bibleId y chapterId son requeridos y deben ser válidos.",
      });
    }

    const cacheKey = `chapter:${bibleId}:${chapterId}`;
    const TTL_CHAPTER = 6 * 60 * 60 * 1000;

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
          previous: ch.previous ? { id: String(ch.previous.id || ""), number: String(ch.previous.number || "") } : null,
        };
      });

      res.json(data);
    } catch (error: any) {
      console.error(`Error en /api/bible/chapter (${bibleId}/${chapterId}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al obtener el capítulo de la Biblia.",
      });
    }
  });

  // 4. GET /api/bible/search?bibleId=...&query=...&limit=20&offset=0
  app.get("/api/bible/search", bibleSearchLimiter, async (req, res) => {
    const bibleId = req.query.bibleId as string;
    const rawQuery = ((req.query.query as string) || "").trim();
    const safeIdRegex = /^[a-zA-Z0-9_-]{1,64}$/;

    if (!bibleId || !safeIdRegex.test(bibleId)) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "El parámetro bibleId es requerido y debe ser un identificador válido.",
      });
    }

    if (!rawQuery || rawQuery.length < 3 || rawQuery.length > 80) {
      return res.status(400).json({
        error: "INVALID_PARAM",
        message: "La consulta de búsqueda debe tener entre 3 y 80 caracteres.",
      });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 20, 1), 20);
    const offset = Math.min(Math.max(parseInt(req.query.offset as string) || 0, 0), 1000);

    const cacheKey = `search:${bibleId}:${rawQuery}:${limit}:${offset}`;
    const TTL_SEARCH = 15 * 60 * 1000;

    try {
      const data = await fetchBibleCached(cacheKey, TTL_SEARCH, async () => {
        const endpoint = `/bibles/${encodeURIComponent(bibleId)}/search?query=${encodeURIComponent(rawQuery)}&limit=${limit}&offset=${offset}&sort=relevance&fuzziness=AUTO`;
        const raw = await fetchFromApiBible(endpoint);
        const s = raw?.data || {};

        const verses = Array.isArray(s.verses)
          ? s.verses.map((v: any) => ({
              id: String(v.id || ""),
              bookId: String(v.bookId || ""),
              chapterId: String(v.chapterId || ""),
              reference: String(v.reference || ""),
              text: String(v.text || ""),
            }))
          : [];

        const passages = Array.isArray(s.passages)
          ? s.passages.map((p: any) => ({
              id: String(p.id || ""),
              bookId: String(p.bookId || ""),
              chapterId: String(p.chapterId || ""),
              reference: String(p.reference || ""),
              content: String(p.content || ""),
              verseCount: typeof p.verseCount === "number" ? p.verseCount : 0,
            }))
          : [];

        return {
          query: rawQuery,
          total: typeof s.total === "number" ? s.total : verses.length + passages.length,
          verseCount: typeof s.verseCount === "number" ? s.verseCount : verses.length,
          limit,
          offset,
          verses,
          passages,
        };
      });

      res.json(data);
    } catch (error: any) {
      console.error(`Error en /api/bible/search (${bibleId}/${rawQuery}):`, error.message);
      const status = error.status || 500;
      res.status(status).json({
        error: error.code || "SERVER_ERROR",
        message: error.message || "Error al realizar la búsqueda bíblica.",
      });
    }
  });
}
