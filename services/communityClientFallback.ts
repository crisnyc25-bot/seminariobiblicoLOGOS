import { supabase, isSupabaseConfigured } from '../supabase';
import type {
  UserProfile,
  CommunityPost,
  CommunityComment,
  CommunityCategory,
  ChatPollData,
} from '../types';
import type { ChatMessageStub } from './chatUnreadService';

const VALID_CHANNELS = new Set([
  'general',
  'prayer',
  'year_1',
  'year_2',
  'year_3',
  'year_4',
  'year_5',
  'year_6',
]);

const VALID_CATEGORIES = new Set<CommunityCategory>([
  'question',
  'reflection',
  'prayer',
  'resource',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CHAT_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_BUCKETS = new Set(['community-attachments', 'student-attachments']);

export interface ParsedApiResponse<T = any> {
  data: T;
  rawText: string;
  isJson: boolean;
}

export async function parseApiJsonResponse<T = any>(
  res: Response
): Promise<ParsedApiResponse<T>> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) {
    return { data: {} as T, rawText: '', isJson: false };
  }
  try {
    const parsed = JSON.parse(rawText);
    const isJson = Boolean(
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    );
    return {
      data: (isJson ? parsed : {}) as T,
      rawText,
      isJson,
    };
  } catch {
    return { data: {} as T, rawText, isJson: false };
  }
}

export function shouldUseDirectSupabaseFallback(
  res: Response | null,
  data: any,
  isJson: boolean,
  rawText?: string
): boolean {
  if (!isSupabaseConfigured) return false;
  if (!res) return true;
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    return false;
  }
  if (!isJson) return true;
  if (res.status >= 500) return true;

  const errMsg = String(data?.error || rawText || '').toLowerCase();
  if (
    errMsg.includes('faltan las variables') ||
    errMsg.includes('falta configurar supabase') ||
    errMsg.includes('servidor no está configurado') ||
    errMsg.includes('no es posible generar enlace temporal') ||
    errMsg.includes('invalid api key')
  ) {
    return true;
  }

  return false;
}

export function formatApiFailureMessage(
  res: Response | null,
  data: any,
  fallbackText: string
): string {
  const serverErr =
    typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : '';
  if (serverErr) return serverErr;
  if (res) return `${fallbackText} (HTTP ${res.status})`;
  return fallbackText;
}

export function isUserAllowedInChatChannelClient(
  user: Pick<UserProfile, 'role' | 'year_level' | 'current_group_level'> | null | undefined,
  channelKey: string
): boolean {
  if (!user || !VALID_CHANNELS.has(channelKey)) return false;
  const role = String(user.role || '').toLowerCase();
  if (role === 'teacher' || role === 'admin') return true;
  if (channelKey === 'general' || channelKey === 'prayer') return true;
  const rawYear = Number(user.current_group_level || user.year_level || 1);
  const year = Math.min(6, Math.max(1, Number.isFinite(rawYear) ? rawYear : 1));
  return channelKey === `year_${year}`;
}

function extractMissingColumnName(error: any): string | null {
  const message = String(error?.message || error?.details || '');
  const pgMatch = message.match(/column\s+["']?([a-zA-Z0-9_]+)["']?\s+of\s+relation/i);
  if (pgMatch?.[1]) return pgMatch[1];
  const pgrstMatch = message.match(/Could not find the ['"]([a-zA-Z0-9_]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const genericMatch = message.match(/column\s+["']?([a-zA-Z0-9_.]+)["']?\s+does not exist/i);
  if (genericMatch?.[1]) {
    const col = genericMatch[1].split('.').pop();
    return col || null;
  }
  return null;
}

function isMissingTableError(error: any, tableName: string): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes(tableName.toLowerCase()) ||
    msg.includes('does not exist')
  );
}

function sanitizeSafeWebUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseCommunityStorageRefClient(
  raw: unknown,
  expectedChannelKey: string
): { bucket: string; storagePath: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('community-storage://')) return null;
  const rest = trimmed.slice('community-storage://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return null;
  const bucket = rest.slice(0, slashIdx);
  const rawPath = rest.slice(slashIdx + 1).replace(/^\/+/, '');
  if (!ALLOWED_BUCKETS.has(bucket)) return null;
  if (!rawPath || rawPath.includes('..') || rawPath.includes('\\')) return null;
  const cleanChannel = expectedChannelKey.replace(/[^a-z0-9_]/gi, '');
  const serverPrefix = `community/${cleanChannel}/`;
  const userScopedRe = new RegExp(`^[0-9a-f-]{36}/community/${cleanChannel}/`, 'i');
  if (!rawPath.startsWith(serverPrefix) && !userScopedRe.test(rawPath)) {
    return null;
  }
  return { bucket, storagePath: rawPath };
}

function parsePollMetaFromPostRow(row: any): any | null {
  if (!row) return null;
  if (
    row.poll_data &&
    typeof row.poll_data === 'object' &&
    Array.isArray(row.poll_data.options)
  ) {
    return row.poll_data;
  }
  const rawContent = typeof row.content === 'string' ? row.content : '';
  const match = rawContent.match(/\[SBL_POLL:(\{[\s\S]*?\})\]/);
  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && Array.isArray(parsed.options)) {
        return parsed;
      }
    } catch {
      // Ignorar marcador corrupto
    }
  }
  return null;
}

function stripPollMarker(content: string): string {
  return String(content || '')
    .replace(/\n?\[SBL_POLL:\{[\s\S]*?\}\]/g, '')
    .trim();
}

function buildHydratedPollData(
  basePoll: any,
  voteRecords: Array<{ user_id: string; option_index: number }>,
  viewerUserId?: string | null
): ChatPollData | null {
  if (!basePoll || !Array.isArray(basePoll.options)) return null;
  const optionCount = basePoll.options.length;
  const counts = new Array<number>(optionCount).fill(0);
  const voterSet = new Set<string>();
  const viewerVotes = new Set<number>();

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
    id: String(basePoll.id || ''),
    question: String(basePoll.question || ''),
    options: basePoll.options.map((opt: any, idx: number) => ({
      index: idx,
      label: String(opt?.label ?? opt ?? `Opción ${idx + 1}`),
      votes: counts[idx],
      voted_by_me: viewerVotes.has(idx),
    })),
    allow_multiple: Boolean(basePoll.allow_multiple),
    is_closed: Boolean(basePoll.is_closed),
    closes_label: basePoll.closes_label ? String(basePoll.closes_label) : null,
    total_votes: totalVotes,
    total_voters: voterSet.size,
    created_by: String(basePoll.created_by || ''),
    created_at: String(basePoll.created_at || new Date().toISOString()),
  };
}

async function loadPollVoteRecordsDirect(
  postIds: string[]
): Promise<Map<string, Array<{ user_id: string; option_index: number }>>> {
  const byPost = new Map<string, Array<{ user_id: string; option_index: number }>>();
  if (postIds.length === 0) return byPost;
  try {
    const { data, error } = await supabase
      .from('community_poll_votes')
      .select('post_id, user_id, option_index')
      .in('post_id', postIds);
    if (!error && Array.isArray(data)) {
      for (const r of data as any[]) {
        const pid = String(r.post_id);
        if (!byPost.has(pid)) byPost.set(pid, []);
        byPost.get(pid)!.push({
          user_id: String(r.user_id),
          option_index: Number(r.option_index),
        });
      }
    }
  } catch {
    // No bloquear chat si falta tabla de votos
  }
  return byPost;
}

export async function fetchMessagesDirectSupabase(
  user: UserProfile,
  channelKey: string
): Promise<{
  messages: CommunityPost[];
  commentsByPost: Record<string, CommunityComment[]>;
  migrationPending: boolean;
}> {
  if (!VALID_CHANNELS.has(channelKey)) {
    throw new Error('Canal inválido.');
  }
  if (!isUserAllowedInChatChannelClient(user, channelKey)) {
    throw new Error(
      'Solo puedes acceder al chat de tu año asignado, Muro General y Oración.'
    );
  }

  const { data: postRows, error } = await supabase
    .from('community_posts')
    .select('*')
    .eq('channel_key', channelKey)
    .order('created_at', { ascending: false })
    .limit(120);

  if (error) {
    if (isMissingTableError(error, 'community_posts')) {
      return { messages: [], commentsByPost: {}, migrationPending: true };
    }
    throw new Error(error.message || 'No se pudo cargar el chat del grupo.');
  }

  const chronological = ([...(postRows || [])] as any[]).reverse();
  const commentsByPost: Record<string, CommunityComment[]> = {};

  if (chronological.length > 0) {
    const ids = chronological.map((p) => p.id);
    const { data: commentRows } = await supabase
      .from('community_comments')
      .select('*')
      .in('post_id', ids)
      .order('created_at', { ascending: true });

    (commentRows || []).forEach((c: any) => {
      if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
      commentsByPost[c.post_id].push(c as CommunityComment);
    });

    const pollPostIds = chronological
      .filter((p) => Boolean(parsePollMetaFromPostRow(p)))
      .map((p) => String(p.id));

    const votesMap = await loadPollVoteRecordsDirect(pollPostIds);

    for (let i = 0; i < chronological.length; i++) {
      const row = chronological[i];
      const basePoll = parsePollMetaFromPostRow(row);
      if (basePoll) {
        const hydrated = buildHydratedPollData(
          basePoll,
          votesMap.get(String(row.id)) || [],
          user.id
        );
        chronological[i] = {
          ...row,
          content: stripPollMarker(row.content),
          poll_data: hydrated,
        };
      }
    }
  }

  return {
    messages: chronological as CommunityPost[],
    commentsByPost,
    migrationPending: false,
  };
}

export async function fetchRosterDirectSupabase(
  user: UserProfile,
  channelKey: string
): Promise<
  Array<{
    id: string;
    full_name: string;
    role: 'student' | 'teacher' | 'admin';
    year_level?: number;
  }>
> {
  if (!VALID_CHANNELS.has(channelKey) || !isUserAllowedInChatChannelClient(user, channelKey)) {
    return [];
  }

  let profileRes = await supabase
    .from('profiles')
    .select('id, full_name, role, year_level, current_group_level')
    .order('full_name', { ascending: true });

  if (profileRes.error && extractMissingColumnName(profileRes.error)) {
    profileRes = (await supabase
      .from('profiles')
      .select('id, full_name, role, year_level')
      .order('full_name', { ascending: true })) as any;
  }

  if (profileRes.error) return [];

  const targetYear = channelKey.startsWith('year_')
    ? Number(channelKey.replace('year_', ''))
    : null;

  return (profileRes.data || [])
    .filter((p: any) => p?.id && p?.full_name)
    .filter((p: any) => {
      if (!targetYear) return true;
      const r = String(p.role || '').toLowerCase();
      if (r === 'admin' || r === 'teacher') return true;
      const lvl = Number(p.current_group_level || p.year_level || 1);
      return lvl === targetYear;
    })
    .map((p: any) => ({
      id: String(p.id),
      full_name: String(p.full_name),
      role: (String(p.role || 'student') as 'student' | 'teacher' | 'admin'),
      year_level: Number(p.current_group_level || p.year_level || 1),
    }));
}

export async function fetchUnreadSummaryDirectSupabase(
  user: UserProfile
): Promise<ChatMessageStub[]> {
  const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await supabase
    .from('community_posts')
    .select('id, channel_key, author_id, created_at')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(150);

  if (error || !Array.isArray(rows)) return [];
  return (rows as ChatMessageStub[]).filter((r) =>
    isUserAllowedInChatChannelClient(user, String(r?.channel_key || ''))
  );
}

export async function uploadAttachmentDirectSupabase(
  user: UserProfile,
  channelKey: string,
  file: File
): Promise<{
  attachment_url: string;
  attachment_name: string;
  attachment_mime: string;
  attachment_size: number;
}> {
  if (!VALID_CHANNELS.has(channelKey) || !isUserAllowedInChatChannelClient(user, channelKey)) {
    throw new Error('No tienes permiso para subir archivos a esta sala.');
  }
  if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error('El archivo supera el límite de 8 MB para el chat.');
  }
  const baseName = (file.name || 'archivo').split(/[\\/]/).pop()?.slice(0, 140) || 'archivo';
  const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'archivo';
  const storagePath = `${user.id}/community/${channelKey}/${Date.now()}_${safeName}`;
  const bucket = 'student-attachments';

  const { error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (error) {
    throw new Error(error.message || 'No se pudo subir el archivo adjunto.');
  }

  return {
    attachment_url: `community-storage://${bucket}/${storagePath}`,
    attachment_name: baseName,
    attachment_mime: file.type || 'application/octet-stream',
    attachment_size: file.size,
  };
}

export async function getAttachmentSignedUrlDirectSupabase(
  user: UserProfile,
  channelKey: string,
  ref: string
): Promise<string> {
  if (!VALID_CHANNELS.has(channelKey) || !isUserAllowedInChatChannelClient(user, channelKey)) {
    throw new Error('No tienes acceso a esta sala.');
  }
  const parsed = parseCommunityStorageRefClient(ref, channelKey);
  if (!parsed) {
    throw new Error('Referencia de archivo inválida.');
  }
  const { data, error } = await supabase.storage
    .from(parsed.bucket)
    .createSignedUrl(parsed.storagePath, 180);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'No se pudo abrir el archivo adjunto.');
  }
  return data.signedUrl;
}

export async function insertMessageDirectSupabase(
  user: UserProfile,
  body: {
    channel_key: string;
    content?: string;
    category?: string;
    module_name?: string | null;
    reply_to_id?: string | null;
    reply_to_author?: string | null;
    reply_to_preview?: string | null;
    mentioned_user_ids?: string[];
    attachment_url?: string;
    attachment_name?: string;
    attachment_mime?: string;
    attachment_size?: number;
    poll?: {
      question: string;
      options: string[];
      allow_multiple?: boolean;
      closes_label?: string | null;
    };
  }
): Promise<{ message: CommunityPost; migrationPending: boolean }> {
  const channelKey = String(body.channel_key || 'general').trim();
  if (!VALID_CHANNELS.has(channelKey)) {
    throw new Error('Canal de chat inválido.');
  }
  if (!isUserAllowedInChatChannelClient(user, channelKey)) {
    throw new Error(
      'Solo puedes escribir en el chat de tu año asignado, Muro General y Oración.'
    );
  }

  let content = typeof body.content === 'string' ? body.content.trim().slice(0, 2000) : '';
  const rawCat = body.category as CommunityCategory;
  const category: CommunityCategory = VALID_CATEGORIES.has(rawCat)
    ? rawCat
    : channelKey === 'prayer'
      ? 'prayer'
      : 'question';
  const moduleName = typeof body.module_name === 'string' ? body.module_name.trim().slice(0, 140) : '';
  const replyToId =
    typeof body.reply_to_id === 'string' && UUID_REGEX.test(body.reply_to_id)
      ? body.reply_to_id
      : null;
  const replyToAuthor =
    typeof body.reply_to_author === 'string'
      ? body.reply_to_author.trim().slice(0, 100)
      : null;
  const replyToPreview =
    typeof body.reply_to_preview === 'string'
      ? body.reply_to_preview.trim().slice(0, 160)
      : null;
  const mentionedUserIds = Array.from(
    new Set(
      (Array.isArray(body.mentioned_user_ids) ? body.mentioned_user_ids : []).filter(
        (id): id is string => typeof id === 'string' && UUID_REGEX.test(id) && id !== user.id
      )
    )
  ).slice(0, 5);

  let initialPollData: ChatPollData | null = null;
  let migrationPending = false;
  if (body.poll && typeof body.poll === 'object') {
    const question =
      typeof body.poll.question === 'string' ? body.poll.question.trim().slice(0, 200) : '';
    const uniqueOpts: string[] = [];
    const seen = new Set<string>();
    for (const rawOpt of Array.isArray(body.poll.options) ? body.poll.options : []) {
      if (typeof rawOpt !== 'string') continue;
      const cleanOpt = rawOpt.trim().slice(0, 80);
      if (!cleanOpt) continue;
      const lower = cleanOpt.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      uniqueOpts.push(cleanOpt);
      if (uniqueOpts.length >= 6) break;
    }
    if (question.length < 3) {
      throw new Error('La pregunta de la encuesta debe tener al menos 3 caracteres.');
    }
    if (uniqueOpts.length < 2) {
      throw new Error('Agrega al menos 2 opciones distintas para la encuesta.');
    }
    initialPollData = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
      question,
      options: uniqueOpts.map((label, idx) => ({
        index: idx,
        label,
        votes: 0,
        voted_by_me: false,
      })),
      allow_multiple: Boolean(body.poll.allow_multiple),
      is_closed: false,
      closes_label:
        typeof body.poll.closes_label === 'string' && body.poll.closes_label.trim()
          ? body.poll.closes_label.trim().slice(0, 60)
          : null,
      total_votes: 0,
      total_voters: 0,
      created_by: user.id,
      created_at: new Date().toISOString(),
    };
    if (!content) {
      content = `Encuesta rápida: ${question}`.slice(0, 2000);
    }
  }

  const storageRef = parseCommunityStorageRefClient(body.attachment_url, channelKey);
  const safeWebUrl = storageRef ? null : sanitizeSafeWebUrl(body.attachment_url);
  const validAttachmentUrl = storageRef
    ? `community-storage://${storageRef.bucket}/${storageRef.storagePath}`
    : safeWebUrl;
  const attachmentName =
    validAttachmentUrl && typeof body.attachment_name === 'string'
      ? body.attachment_name.trim().slice(0, 140)
      : safeWebUrl
        ? safeWebUrl
        : null;
  const attachmentMime =
    validAttachmentUrl && typeof body.attachment_mime === 'string'
      ? body.attachment_mime.trim().slice(0, 100)
      : safeWebUrl
        ? 'text/uri-list'
        : null;
  const attachmentSize =
    validAttachmentUrl &&
    typeof body.attachment_size === 'number' &&
    Number.isFinite(body.attachment_size)
      ? Math.max(0, Math.min(CHAT_ATTACHMENT_MAX_BYTES, Math.round(body.attachment_size)))
      : null;

  if (!content && !validAttachmentUrl && !initialPollData) {
    throw new Error(
      'Escribe un mensaje, adjunta un archivo/enlace o crea una encuesta antes de enviar.'
    );
  }
  if (!content && validAttachmentUrl) {
    content = storageRef ? 'Compartió un archivo' : 'Compartió un enlace';
  }

  const titleSnippet = content.length > 70 ? `${content.slice(0, 67)}...` : content;
  const fullInsert: Record<string, any> = {
    channel_key: channelKey,
    module_name: moduleName || null,
    category,
    title: titleSnippet,
    content,
    author_id: user.id,
    author_name: user.full_name || 'Estudiante',
    author_role: user.role,
    is_pinned: false,
    reply_to_id: replyToId,
    reply_to_author: replyToAuthor,
    reply_to_preview: replyToPreview,
    mentioned_user_ids: mentionedUserIds.length > 0 ? mentionedUserIds : null,
    attachment_url: validAttachmentUrl || null,
    attachment_name: attachmentName || null,
    attachment_mime: attachmentMime || null,
    attachment_size: attachmentSize,
    poll_data: initialPollData,
  };

  let { data, error } = await supabase
    .from('community_posts')
    .insert([fullInsert])
    .select()
    .single();

  if (error && extractMissingColumnName(error)) {
    const missingFirst = extractMissingColumnName(error);
    const fallbackWithoutNewCols: Record<string, any> = { ...fullInsert };
    if (missingFirst === 'poll_data') {
      migrationPending = true;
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
    if (
      validAttachmentUrl &&
      !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, 'attachment_url')
    ) {
      const mediaMeta = JSON.stringify({
        u: validAttachmentUrl,
        n: attachmentName || 'Adjunto',
        m: attachmentMime || 'application/octet-stream',
        s: attachmentSize || 0,
      });
      fallbackContent = `${fallbackContent}\n[SBL_MEDIA:${mediaMeta}]`;
    }
    if (
      initialPollData &&
      !Object.prototype.hasOwnProperty.call(fallbackWithoutNewCols, 'poll_data')
    ) {
      migrationPending = true;
      fallbackContent = `${fallbackContent}\n[SBL_POLL:${JSON.stringify(initialPollData)}]`;
    }
    fallbackWithoutNewCols.content = fallbackContent.slice(0, 2000);

    const retry1 = await supabase
      .from('community_posts')
      .insert([fallbackWithoutNewCols])
      .select()
      .single();
    data = retry1.data;
    error = retry1.error;

    if (error && extractMissingColumnName(error)) {
      let legacyContent = content;
      if (validAttachmentUrl) {
        const mediaMeta = JSON.stringify({
          u: validAttachmentUrl,
          n: attachmentName || 'Adjunto',
          m: attachmentMime || 'application/octet-stream',
          s: attachmentSize || 0,
        });
        legacyContent = `${legacyContent}\n[SBL_MEDIA:${mediaMeta}]`;
      }
      if (initialPollData) {
        migrationPending = true;
        legacyContent = `${legacyContent}\n[SBL_POLL:${JSON.stringify(initialPollData)}]`;
      }
      const legacyInsert = {
        channel_key: channelKey,
        module_name: moduleName || null,
        category,
        title: titleSnippet,
        content: legacyContent.slice(0, 2000),
        author_id: user.id,
        author_name: user.full_name || 'Estudiante',
        author_role: user.role,
        is_pinned: false,
      };
      const retry2 = await supabase
        .from('community_posts')
        .insert([legacyInsert])
        .select()
        .single();
      data = retry2.data;
      error = retry2.error;
    }
  }

  if (error || !data) {
    throw new Error(error?.message || 'No se pudo enviar el mensaje.');
  }

  const outbound: CommunityPost = {
    ...(data as any),
    content: stripPollMarker(data.content || content),
    mentioned_user_ids:
      (data as any).mentioned_user_ids ??
      (mentionedUserIds.length > 0 ? mentionedUserIds : null),
    attachment_url: (data as any).attachment_url ?? (validAttachmentUrl || null),
    attachment_name: (data as any).attachment_name ?? (attachmentName || null),
    attachment_mime: (data as any).attachment_mime ?? (attachmentMime || null),
    attachment_size: (data as any).attachment_size ?? attachmentSize,
    poll_data: (data as any).poll_data ?? initialPollData,
  };

  return { message: outbound, migrationPending };
}

export async function votePollDirectSupabase(
  user: UserProfile,
  postId: string,
  optionIndex: number
): Promise<ChatPollData> {
  if (!UUID_REGEX.test(postId)) {
    throw new Error('Identificador de encuesta inválido.');
  }
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= 6) {
    throw new Error('Opción de voto inválida.');
  }

  const { data: postRow, error: postErr } = await supabase
    .from('community_posts')
    .select('*')
    .eq('id', postId)
    .maybeSingle();

  if (postErr) throw new Error(postErr.message || 'No se pudo consultar la encuesta.');
  if (!postRow) throw new Error('Encuesta no encontrada.');
  if (!isUserAllowedInChatChannelClient(user, String(postRow.channel_key || ''))) {
    throw new Error('No tienes acceso a esta sala del chat.');
  }

  const basePoll = parsePollMetaFromPostRow(postRow);
  if (!basePoll) throw new Error('Este mensaje no contiene una encuesta activa.');
  if (basePoll.is_closed) throw new Error('Esta encuesta ya fue cerrada.');
  if (optionIndex >= basePoll.options.length) {
    throw new Error('La opción seleccionada no existe.');
  }

  const { data: existingVotes, error: existingErr } = await supabase
    .from('community_poll_votes')
    .select('id, option_index')
    .eq('post_id', postId)
    .eq('user_id', user.id);

  if (existingErr) {
    if (isMissingTableError(existingErr, 'community_poll_votes')) {
      throw new Error('Falta ejecutar la migración SQL de votos para encuestas.');
    }
    throw new Error(existingErr.message || 'No se pudo registrar tu voto.');
  }

  const currentSet = new Set<number>(
    (existingVotes || []).map((v: any) => Number(v.option_index))
  );

  if (basePoll.allow_multiple) {
    if (currentSet.has(optionIndex)) {
      await supabase
        .from('community_poll_votes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id)
        .eq('option_index', optionIndex);
    } else {
      await supabase
        .from('community_poll_votes')
        .insert([{ post_id: postId, user_id: user.id, option_index: optionIndex }]);
    }
  } else {
    const alreadyVotedSame = currentSet.has(optionIndex);
    if (currentSet.size > 0) {
      await supabase
        .from('community_poll_votes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id);
    }
    if (!alreadyVotedSame) {
      await supabase
        .from('community_poll_votes')
        .insert([{ post_id: postId, user_id: user.id, option_index: optionIndex }]);
    }
  }

  const votesMap = await loadPollVoteRecordsDirect([postId]);
  const hydrated = buildHydratedPollData(
    basePoll,
    votesMap.get(postId) || [],
    user.id
  );
  if (!hydrated) throw new Error('No se pudo actualizar la encuesta.');
  return hydrated;
}

export async function closePollDirectSupabase(
  user: UserProfile,
  postId: string,
  isClosed: boolean
): Promise<ChatPollData> {
  if (!UUID_REGEX.test(postId)) {
    throw new Error('Identificador de encuesta inválido.');
  }

  const { data: postRow, error: postErr } = await supabase
    .from('community_posts')
    .select('*')
    .eq('id', postId)
    .maybeSingle();

  if (postErr) throw new Error(postErr.message || 'No se pudo consultar la encuesta.');
  if (!postRow) throw new Error('Encuesta no encontrada.');

  const isStaff = user.role === 'teacher' || user.role === 'admin';
  if (!isStaff && String(postRow.author_id) !== user.id) {
    throw new Error('Solo el autor de la encuesta o un docente/admin puede cerrarla.');
  }

  const basePoll = parsePollMetaFromPostRow(postRow);
  if (!basePoll) throw new Error('El mensaje no contiene una encuesta.');

  const nextBasePoll = { ...basePoll, is_closed: isClosed };
  const { error: updErr } = await supabase
    .from('community_posts')
    .update({ poll_data: nextBasePoll })
    .eq('id', postId);

  if (updErr && extractMissingColumnName(updErr)) {
    const cleanTxt = stripPollMarker(postRow.content || '');
    const updatedContent = `${cleanTxt}\n[SBL_POLL:${JSON.stringify(nextBasePoll)}]`.slice(
      0,
      2000
    );
    const { error: contentErr } = await supabase
      .from('community_posts')
      .update({ content: updatedContent })
      .eq('id', postId);
    if (contentErr) {
      throw new Error(contentErr.message || 'No se pudo actualizar la encuesta.');
    }
  } else if (updErr) {
    throw new Error(updErr.message || 'No se pudo actualizar la encuesta.');
  }

  const votesMap = await loadPollVoteRecordsDirect([postId]);
  const hydrated = buildHydratedPollData(
    nextBasePoll,
    votesMap.get(postId) || [],
    user.id
  );
  if (!hydrated) throw new Error('No se pudo actualizar la encuesta.');
  return hydrated;
}

export async function togglePinDirectSupabase(
  user: UserProfile,
  postId: string,
  nextPinned: boolean
): Promise<boolean> {
  const isStaff = user.role === 'teacher' || user.role === 'admin';
  if (!isStaff) {
    throw new Error('Solo docentes y administradores pueden fijar mensajes.');
  }
  const { error } = await supabase
    .from('community_posts')
    .update({ is_pinned: nextPinned })
    .eq('id', postId);
  if (error) {
    throw new Error(error.message || 'No se pudo actualizar el mensaje fijado.');
  }
  return nextPinned;
}

export async function deleteMessageDirectSupabase(
  user: UserProfile,
  msg: CommunityPost
): Promise<void> {
  const isStaff = user.role === 'teacher' || user.role === 'admin';
  if (!isStaff && msg.author_id !== user.id) {
    throw new Error('Solo puedes eliminar tus propios mensajes.');
  }
  const { error } = await supabase
    .from('community_posts')
    .delete()
    .eq('id', msg.id);
  if (error) {
    throw new Error(error.message || 'No se pudo eliminar el mensaje.');
  }
}
