export interface LastWatchedClassRecord {
  videoId: string;
  videoTitle: string;
  moduleId: string;
  moduleTitle: string;
  thumbnailUrl?: string;
  playlistUrl?: string;
  yearLabel?: string;
  lastUpdated: string;
}

export const VIDEO_PROGRESS_EVENT = 'sbl:video-progress-updated';

function getWatchedMapKey(userId?: string): string {
  return `sbl_video_progress_${userId || 'anon'}`;
}

function getLastWatchedKey(userId?: string): string {
  return `sbl_last_watched_class_${userId || 'anon'}`;
}

export function getWatchedVideosMap(userId?: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(getWatchedMapKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setVideoWatchedState(userId: string | undefined, videoId: string, watched: boolean): Record<string, boolean> {
  const current = getWatchedVideosMap(userId);
  const next = { ...current };
  if (watched) {
    next[videoId] = true;
  } else {
    delete next[videoId];
  }
  try {
    localStorage.setItem(getWatchedMapKey(userId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(VIDEO_PROGRESS_EVENT));
  } catch {
    // Ignorar errores de almacenamiento
  }
  return next;
}

export function getLastWatchedClass(userId?: string): LastWatchedClassRecord | null {
  try {
    const raw = localStorage.getItem(getLastWatchedKey(userId)) || localStorage.getItem('sbl_last_watched_class');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.videoTitle === 'string' && typeof parsed.moduleTitle === 'string') {
      return parsed as LastWatchedClassRecord;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLastWatchedClass(userId: string | undefined, record: LastWatchedClassRecord): void {
  try {
    localStorage.setItem(getLastWatchedKey(userId), JSON.stringify(record));
    localStorage.setItem('sbl_last_watched_class', JSON.stringify(record));
    window.dispatchEvent(new CustomEvent(VIDEO_PROGRESS_EVENT));
  } catch {
    // Ignorar errores de almacenamiento
  }
}
