import { ACADEMIC_YEAR } from '../config/academic';
import { authFetch } from './authFetch';

export interface YoutubeVideoCache {
  id: string;
  module_id: string;
  module_title: string;
  year_level: number;
  academic_year: number;
  playlist_id: string | null;
  youtube_video_id: string;
  title: string;
  description_excerpt: string | null;
  thumbnail_url: string | null;
  published_at: string;
  synced_at: string;
  visible: boolean;
}

export interface ModuleVideosResult {
  videos: YoutubeVideoCache[];
  ok: boolean;
  fromCache: boolean;
  errorMessage?: string;
}

export interface LatestVideoResult {
  video: YoutubeVideoCache | null;
  ok: boolean;
  errorMessage?: string;
}

export interface PlaylistCycle {
  year: number;
  label: string;
  is_visible: boolean;
  sort_order?: number;
  updated_at?: string | null;
}

export interface ManagedModulePlaylist {
  id: string;
  year_level: number;
  academic_year?: number | null;
  title: string;
  description?: string;
  icon?: string;
  playlistUrl: string;
  defaultPlaylistUrl: string;
  isCustom?: boolean;
  isCustomOverride: boolean;
  isReleased: boolean;
  accessible: boolean;
  lockReason?: 'own_year' | 'unlocked_year' | 'explicit_module' | 'not_released' | 'other_year' | 'cycle_hidden' | 'staff';
  sortOrder?: number;
  updated_at: string | null;
}

export interface ModulePlaylistsResponse {
  modules: ManagedModulePlaylist[];
  cycles: PlaylistCycle[];
  migrationPending?: boolean;
  viewerAccess?: {
    isStaff: boolean;
    studentYear: number;
    unlockedYears: number[];
    unlockedModules: string[];
  };
}

const CLIENT_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const SESSION_STORAGE_PREFIX = 'sbl_yt_module_v1_';

const memoryModuleCache = new Map<string, { videos: YoutubeVideoCache[]; expiresAt: number }>();
const inflightModuleRequests = new Map<string, Promise<ModuleVideosResult>>();
const inflightLatestRequests = new Map<string, Promise<LatestVideoResult>>();

function readSessionModuleCache(moduleId: string): YoutubeVideoCache[] | null {
  try {
    const raw = sessionStorage.getItem(`${SESSION_STORAGE_PREFIX}${moduleId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.expiresAt === 'number' &&
      Date.now() < parsed.expiresAt &&
      Array.isArray(parsed.videos)
    ) {
      return parsed.videos;
    }
    sessionStorage.removeItem(`${SESSION_STORAGE_PREFIX}${moduleId}`);
  } catch {
    // Ignorar errores de sessionStorage
  }
  return null;
}

function writeSessionModuleCache(moduleId: string, videos: YoutubeVideoCache[]): void {
  const expiresAt = Date.now() + CLIENT_CACHE_TTL_MS;
  memoryModuleCache.set(moduleId, { videos, expiresAt });
  try {
    sessionStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${moduleId}`,
      JSON.stringify({ videos, expiresAt })
    );
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

export function clearClientYoutubeCache(): void {
  memoryModuleCache.clear();
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(SESSION_STORAGE_PREFIX) || k.startsWith('sbl_latest_video_'))) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignorar errores de sessionStorage
  }
}

/**
 * Extracts a playlist ID from a standard YouTube playlist URL or full URL.
 */
export function extractPlaylistId(url: string | undefined): string | null {
  if (!url) return null;
  const match = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

/**
 * Extracts a direct video ID if no playlist is present.
 */
export function extractDirectVideoId(url: string | undefined): string | null {
  if (!url) return null;
  if (url.includes('list=')) return null;
  const match = url.match(/(?:youtu\.be\/|v\/|watch\?v=)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export const youtubeCacheService = {
  getCachedVideosSync: (moduleId: string): YoutubeVideoCache[] | null => {
    const mem = memoryModuleCache.get(moduleId);
    if (mem && Date.now() < mem.expiresAt) {
      return mem.videos;
    }
    const stored = readSessionModuleCache(moduleId);
    if (stored) {
      memoryModuleCache.set(moduleId, { videos: stored, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
      return stored;
    }
    return null;
  },

  getVideosForModuleDetailed: async (moduleId: string, forceRefresh = false): Promise<ModuleVideosResult> => {
    if (!forceRefresh) {
      const mem = memoryModuleCache.get(moduleId);
      if (mem && Date.now() < mem.expiresAt) {
        return { videos: mem.videos, ok: true, fromCache: true };
      }
      const stored = readSessionModuleCache(moduleId);
      if (stored) {
        memoryModuleCache.set(moduleId, { videos: stored, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
        return { videos: stored, ok: true, fromCache: true };
      }
    }

    const existing = inflightModuleRequests.get(moduleId);
    if (existing) {
      return existing;
    }

    const requestPromise = (async (): Promise<ModuleVideosResult> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await authFetch(`/api/youtube/module-videos?moduleId=${encodeURIComponent(moduleId)}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          let errMsg = `El servidor respondió con estado ${res.status}.`;
          try {
            const errData = await res.json();
            if (errData?.message) errMsg = errData.message;
          } catch {
            // Ignorar error al parsear JSON
          }
          // Si tenemos caché previa aunque expirada, mantenerla como respaldo
          const stale = memoryModuleCache.get(moduleId)?.videos;
          if (stale && stale.length > 0) {
            return { videos: stale, ok: true, fromCache: true };
          }
          return { videos: [], ok: false, fromCache: false, errorMessage: errMsg };
        }

        const data = await res.json();
        const videos: YoutubeVideoCache[] = Array.isArray(data.videos) ? data.videos : [];
        writeSessionModuleCache(moduleId, videos);
        return { videos, ok: true, fromCache: false };
      } catch (err: any) {
        clearTimeout(timeoutId);
        const stale = memoryModuleCache.get(moduleId)?.videos;
        if (stale && stale.length > 0) {
          return { videos: stale, ok: true, fromCache: true };
        }
        return {
          videos: [],
          ok: false,
          fromCache: false,
          errorMessage: err?.name === 'AbortError'
            ? 'Tiempo de espera agotado al consultar el listado.'
            : 'No se pudo conectar con el servidor para listar los videos individuales.'
        };
      } finally {
        inflightModuleRequests.delete(moduleId);
      }
    })();

    inflightModuleRequests.set(moduleId, requestPromise);
    return requestPromise;
  },

  getVideosForModule: async (moduleId: string): Promise<YoutubeVideoCache[]> => {
    const result = await youtubeCacheService.getVideosForModuleDetailed(moduleId);
    return result.videos;
  },

  getLatestVideoForLevelDetailed: async (
    yearLevel: number,
    academicYear: number = ACADEMIC_YEAR
  ): Promise<LatestVideoResult> => {
    const key = `${yearLevel}_${academicYear}`;
    const existing = inflightLatestRequests.get(key);
    if (existing) return existing;

    const requestPromise = (async (): Promise<LatestVideoResult> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await authFetch(`/api/youtube/latest?yearLevel=${yearLevel}&academicYear=${academicYear}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) {
          let errMsg = 'No fue posible obtener la última clase.';
          try {
            const errData = await res.json();
            if (errData?.message) errMsg = errData.message;
          } catch {
            // Ignorar
          }
          return { video: null, ok: false, errorMessage: errMsg };
        }
        const data = await res.json();
        return { video: data.video || null, ok: true };
      } catch {
        clearTimeout(timeoutId);
        return { video: null, ok: false, errorMessage: 'No se pudo conectar con el servidor.' };
      } finally {
        inflightLatestRequests.delete(key);
      }
    })();

    inflightLatestRequests.set(key, requestPromise);
    return requestPromise;
  },

  getLatestVideoForLevel: async (yearLevel: number, academicYear: number = ACADEMIC_YEAR): Promise<YoutubeVideoCache | null> => {
    const result = await youtubeCacheService.getLatestVideoForLevelDetailed(yearLevel, academicYear);
    return result.video;
  },

  syncFromYoutube: async (
    onProgress?: (msg: string) => void
  ): Promise<{ updated: number, errors: number, skipped: number }> => {
    if (onProgress) onProgress("Sincronizando la caché en memoria del servidor...");
    try {
      const res = await authFetch('/api/youtube/refresh', { method: 'POST' });
      if (!res.ok) {
        return { updated: 0, errors: 1, skipped: 0 };
      }
      clearClientYoutubeCache();
      const data = await res.json();
      return { updated: data.updated || 1, errors: data.errors || 0, skipped: data.skipped || 0 };
    } catch {
      return { updated: 0, errors: 1, skipped: 0 };
    }
  },

  getModulePlaylists: async (previewStudentYear?: number | null): Promise<ModulePlaylistsResponse> => {
    try {
      const query =
        previewStudentYear && previewStudentYear >= 1 && previewStudentYear <= 6
          ? `?previewStudentYear=${Math.trunc(previewStudentYear)}`
          : '';
      const res = await authFetch(`/api/youtube/playlists${query}`);
      if (!res.ok) {
        return { modules: [], cycles: [] };
      }
      const data = await res.json();
      return {
        modules: Array.isArray(data.modules) ? data.modules : [],
        cycles: Array.isArray(data.cycles) ? data.cycles : [],
        migrationPending: Boolean(data.migrationPending),
        viewerAccess: data.viewerAccess,
      };
    } catch {
      return { modules: [], cycles: [] };
    }
  },

  createModulePlaylist: async (payload: {
    title: string;
    description?: string;
    year_level: number;
    academic_year?: number | null;
    playlist_url?: string;
    icon?: string;
    is_released?: boolean;
  }): Promise<{ ok: boolean; module_id?: string; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch('/api/admin/youtube/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || data.message || 'No se pudo crear la lista de reproducción.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        module_id: data.module_id,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al crear lista de reproducción.' };
    }
  },

  saveModulePlaylists: async (
    items: Array<{
      module_id: string;
      playlist_url?: string;
      is_released?: boolean;
      title?: string;
      description?: string;
      year_level?: number;
      academic_year?: number | null;
      icon?: string;
      sort_order?: number;
    }>
  ): Promise<{ ok: boolean; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch('/api/admin/youtube/playlists', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || data.message || 'No se pudieron guardar las listas de reproducción.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al guardar listas de reproducción.' };
    }
  },

  deleteModulePlaylist: async (
    moduleId: string
  ): Promise<{ ok: boolean; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch(`/api/admin/youtube/playlists/${encodeURIComponent(moduleId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo eliminar el módulo.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al eliminar módulo.' };
    }
  },

  createPlaylistCycle: async (payload: {
    year: number;
    label?: string;
    is_visible?: boolean;
    hide_other_cycles?: boolean;
    copy_mode?: 'empty' | 'structure_only' | 'with_urls';
    copy_from_year?: number | null;
  }): Promise<{ ok: boolean; year?: number; clonedCount?: number; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch('/api/admin/youtube/cycles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo crear el año / ciclo.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        year: data.year,
        clonedCount: data.clonedCount,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al crear el ciclo.' };
    }
  },

  updatePlaylistCycle: async (
    year: number,
    payload: { label?: string; is_visible?: boolean; hide_other_cycles?: boolean }
  ): Promise<{ ok: boolean; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch(`/api/admin/youtube/cycles/${encodeURIComponent(String(year))}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo actualizar el año / ciclo.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al actualizar el ciclo.' };
    }
  },

  bulkCycleVisibility: async (payload: {
    show_all?: boolean;
    only_year?: number;
  }): Promise<{ ok: boolean; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch('/api/admin/youtube/cycles/visibility-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo actualizar la visibilidad de los ciclos.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al actualizar ciclos.' };
    }
  },

  deletePlaylistCycle: async (
    year: number
  ): Promise<{ ok: boolean; migrationPending?: boolean; message?: string; error?: string }> => {
    try {
      const res = await authFetch(`/api/admin/youtube/cycles/${encodeURIComponent(String(year))}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo eliminar el año / ciclo.' };
      }
      clearClientYoutubeCache();
      return {
        ok: true,
        migrationPending: Boolean(data.migrationPending),
        message: data.message,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión al eliminar el ciclo.' };
    }
  },
};
