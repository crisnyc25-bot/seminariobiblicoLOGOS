export interface ChatMessageStub {
  id: string;
  channel_key: string;
  author_id: string;
  created_at: string;
}

const STORAGE_PREFIX = 'sbl_chat_last_seen_v1_';
export const CHAT_UNREAD_SYNC_EVENT = 'sbl:chat-unread-sync';

function getStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function getDefaultChatBaselineIso(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
}

export function getChatLastSeenMap(userId?: string | null): Record<string, string> {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markChatChannelAsSeen(
  userId?: string | null,
  channelKey?: string | null,
  latestIso?: string | null
) {
  if (!userId || !channelKey || typeof window === 'undefined') return;
  try {
    const current = getChatLastSeenMap(userId);
    const candidateMs = latestIso ? Date.parse(latestIso) : Date.now();
    const safeCandidate = Number.isFinite(candidateMs) ? new Date(candidateMs).toISOString() : new Date().toISOString();
    const existingMs = current[channelKey] ? Date.parse(current[channelKey]) : 0;

    if (!Number.isFinite(existingMs) || Date.parse(safeCandidate) >= existingMs) {
      current[channelKey] = safeCandidate;
      localStorage.setItem(getStorageKey(userId), JSON.stringify(current));
      window.dispatchEvent(new CustomEvent(CHAT_UNREAD_SYNC_EVENT));
    }
  } catch {
    // Ignorar error de localStorage
  }
}

export function computeUnreadByChannel(
  userId: string | undefined | null,
  stubs: ChatMessageStub[],
  lastSeenMap?: Record<string, string>
): { total: number; byChannel: Record<string, number> } {
  if (!userId || !Array.isArray(stubs) || stubs.length === 0) {
    return { total: 0, byChannel: {} };
  }
  const seen = lastSeenMap || getChatLastSeenMap(userId);
  const fallbackBaselineMs = Date.parse(getDefaultChatBaselineIso());
  const byChannel: Record<string, number> = {};
  let total = 0;

  for (const msg of stubs) {
    if (!msg?.id || !msg.channel_key || msg.author_id === userId) continue;
    const msgMs = Date.parse(msg.created_at);
    if (!Number.isFinite(msgMs)) continue;

    const seenIso = seen[msg.channel_key];
    const baselineMs = seenIso && Number.isFinite(Date.parse(seenIso)) ? Date.parse(seenIso) : fallbackBaselineMs;

    if (msgMs > baselineMs) {
      byChannel[msg.channel_key] = (byChannel[msg.channel_key] || 0) + 1;
      total += 1;
    }
  }

  return { total, byChannel };
}
