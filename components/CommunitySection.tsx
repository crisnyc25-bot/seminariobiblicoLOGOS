import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  UserProfile,
  CommunityPost,
  CommunityComment,
  CommunityCategory,
  ChatPollData
} from '../types';
import { supabase, isSupabaseConfigured } from '../supabase';
import { authFetch } from '../services/authFetch';
import { MODULES_BY_YEAR } from '../constants';
import { markChatChannelAsSeen } from '../services/chatUnreadService';
import {
  parseApiJsonResponse,
  shouldUseDirectSupabaseFallback,
  formatApiFailureMessage,
  fetchMessagesDirectSupabase,
  fetchRosterDirectSupabase,
  uploadAttachmentDirectSupabase,
  getAttachmentSignedUrlDirectSupabase,
  insertMessageDirectSupabase,
  votePollDirectSupabase,
  closePollDirectSupabase,
  togglePinDirectSupabase,
  deleteMessageDirectSupabase,
} from '../services/communityClientFallback';
import SqlScriptBox from './SqlScriptBox';
import { SQL_POLLS_ONLY } from '../services/sqlMigrationsCatalog';
import {
  MessageCircle,
  Pin,
  Send,
  Trash2,
  X,
  Search,
  Reply,
  Smile,
  Tag,
  ArrowLeft,
  ArrowDown,
  Users,
  Wifi,
  WifiOff,
  BookOpen,
  HeartHandshake,
  GraduationCap,
  AtSign,
  BellRing,
  Paperclip,
  Link2,
  FileText,
  ExternalLink,
  Download,
  Maximize2,
  Minimize2,
  BarChart2,
  Check,
  Lock,
  Unlock,
  Plus
} from 'lucide-react';

interface CommunitySectionProps {
  user: UserProfile | null;
  unreadByChannel?: Record<string, number>;
  onOpenPrayerWall?: () => void;
}

interface OnlineUser {
  userId: string;
  fullName: string;
  role: 'student' | 'teacher' | 'admin';
}

interface RosterMember {
  id: string;
  full_name: string;
  role: 'student' | 'teacher' | 'admin';
  year_level?: number;
}

interface MentionNotice {
  id: string;
  channelKey: string;
  channelLabel: string;
  messageId: string;
  senderName: string;
  kind: 'mention' | 'reply';
  preview: string;
}

const CHANNELS = [
  { key: 'general', label: 'Muro General', subtitle: 'Toda la comunidad SBL', kind: 'general' as const },
  { key: 'prayer', label: 'Oración y Comunión', subtitle: 'Motivos de oración y apoyo', kind: 'prayer' as const },
  { key: 'year_1', label: '1° Año', subtitle: 'Grupo de estudio 1° Año', kind: 'year' as const },
  { key: 'year_2', label: '2° Año', subtitle: 'Grupo de estudio 2° Año', kind: 'year' as const },
  { key: 'year_3', label: '3° Año', subtitle: 'Grupo de estudio 3° Año', kind: 'year' as const },
  { key: 'year_4', label: '4° Año', subtitle: 'Grupo de estudio 4° Año', kind: 'year' as const },
  { key: 'year_5', label: '5° Año', subtitle: 'Grupo de estudio 5° Año', kind: 'year' as const },
  { key: 'year_6', label: '6° Año', subtitle: 'Grupo de estudio 6° Año', kind: 'year' as const }
];

const CATEGORY_LABELS: Record<CommunityCategory, string> = {
  question: 'Consulta de Clase',
  reflection: 'Reflexión Bíblica',
  prayer: 'Petición de Oración',
  resource: 'Recurso de Estudio'
};

const QUICK_EMOJIS = ['🙏', '📖', '✝️', '🙌', '❤️', '👏', '💡', '📝', '😊', '🤝'];

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return 'Hoy';
  if (sameDay(d, yesterday)) return 'Ayer';
  return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

function extractMediaAndCleanText(msg: CommunityPost): {
  cleanText: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  pollData: ChatPollData | null;
} {
  let cleanText = msg.content || '';
  let attachmentUrl = msg.attachment_url || null;
  let attachmentName = msg.attachment_name || null;
  let attachmentMime = msg.attachment_mime || null;
  let attachmentSize = typeof msg.attachment_size === 'number' ? msg.attachment_size : null;
  let pollData: ChatPollData | null = msg.poll_data || null;

  const pollMatch = cleanText.match(/\n?\[SBL_POLL:(\{[\s\S]*?\})\]/);
  if (pollMatch) {
    try {
      const parsedPoll = JSON.parse(pollMatch[1]);
      if (!pollData && parsedPoll && Array.isArray(parsedPoll.options)) {
        pollData = parsedPoll;
      }
      cleanText = cleanText.replace(pollMatch[0], '').trim();
    } catch {
      // Ignorar bloque malformado
    }
  }

  const fallbackMatch = cleanText.match(/\n?\[SBL_MEDIA:(\{[^\n]+\})\]\s*$/);
  if (fallbackMatch) {
    try {
      const parsed = JSON.parse(fallbackMatch[1]);
      if (!attachmentUrl && typeof parsed?.u === 'string') attachmentUrl = parsed.u;
      if (!attachmentName && typeof parsed?.n === 'string') attachmentName = parsed.n;
      if (!attachmentMime && typeof parsed?.m === 'string') attachmentMime = parsed.m;
      if (attachmentSize === null && typeof parsed?.s === 'number') attachmentSize = parsed.s;
      cleanText = cleanText.slice(0, fallbackMatch.index).trim();
    } catch {
      // Ignorar bloque malformado
    }
  }

  return { cleanText, attachmentUrl, attachmentName, attachmentMime, attachmentSize, pollData };
}

function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CommunitySection: React.FC<CommunitySectionProps> = ({ user, unreadByChannel = {}, onOpenPrayerWall }) => {
  const isStaff = user?.role === 'teacher' || user?.role === 'admin';
  const rawStudentYear = Number(user?.current_group_level || user?.year_level || 1);
  const studentYear = Math.min(6, Math.max(1, Number.isFinite(rawStudentYear) ? rawStudentYear : 1));
  const ownYearChannelKey = `year_${studentYear}`;

  const accessibleChannels = useMemo(() => {
    if (isStaff) return CHANNELS;
    return CHANNELS.filter(
      (c) => c.key === 'general' || c.key === 'prayer' || c.key === ownYearChannelKey
    );
  }, [isStaff, ownYearChannelKey]);

  const defaultChannel = !isStaff ? ownYearChannelKey : 'general';

  const [selectedChannel, setSelectedChannel] = useState<string>(defaultChannel);
  const [mobileView, setMobileView] = useState<'groups' | 'chat'>('chat');
  const [groupFilter, setGroupFilter] = useState('');

  useEffect(() => {
    if (!accessibleChannels.some((c) => c.key === selectedChannel)) {
      setSelectedChannel(defaultChannel);
    }
  }, [accessibleChannels, selectedChannel, defaultChannel]);

  const [messages, setMessages] = useState<CommunityPost[]>([]);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityComment[]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [pollMigrationPending, setPollMigrationPending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Buscador dentro del chat
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Tiempo real (Supabase Realtime multi-instancia + WebSocket local con respaldo)
  const [wsConnected, setWsConnected] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [pollingMode, setPollingMode] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef(false);
  wsConnectedRef.current = wsConnected;
  const realtimeConnectedRef = useRef(false);
  realtimeConnectedRef.current = realtimeConnected;
  const realtimeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const realtimeSyncTimerRef = useRef<number | null>(null);
  const seenMentionIdsRef = useRef<Set<string>>(new Set());
  const selectedChannelRef = useRef(selectedChannel);
  selectedChannelRef.current = selectedChannel;
  const messagesRef = useRef<CommunityPost[]>([]);
  messagesRef.current = messages;

  const isUserAllowedInChannel = useCallback(
    (channelKey: string) =>
      isStaff || channelKey === 'general' || channelKey === 'prayer' || channelKey === ownYearChannelKey,
    [isStaff, ownYearChannelKey]
  );

  // Compositor estilo WhatsApp
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<CommunityPost | null>(null);
  const [showTagOptions, setShowTagOptions] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<CommunityCategory>('question');
  const [selectedModule, setSelectedModule] = useState('');

  // Nómina de sala para @menciones y notificaciones en vivo
  const [rosterMembers, setRosterMembers] = useState<RosterMember[]>([]);
  const [selectedMentions, setSelectedMentions] = useState<Record<string, string>>({}); // { id: full_name }
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionActiveIdx, setMentionActiveIdx] = useState<number>(0);
  const [mentionBanner, setMentionBanner] = useState<MentionNotice | null>(null);
  const [pendingJumpMsgId, setPendingJumpMsgId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  // Scroll & referencias
  const streamRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const lastTypingSentRef = useRef<number>(0);

  // Compartir archivos o enlaces en el chat
  const [showAttachTray, setShowAttachTray] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingLinkUrl, setPendingLinkUrl] = useState('');
  const [pendingLinkLabel, setPendingLinkLabel] = useState('');
  const [savedLinkAttachment, setSavedLinkAttachment] = useState<{ url: string; label: string } | null>(null);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  // Mini encuestas rápidas de coordinación
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [pollClosesLabel, setPollClosesLabel] = useState('');
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [closingPollId, setClosingPollId] = useState<string | null>(null);

  useEffect(() => {
    if (!isExpanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const raf = window.requestAnimationFrame(() => {
      const el = streamRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.cancelAnimationFrame(raf);
    };
  }, [isExpanded]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    });
  }, []);

  const fetchMessages = useCallback(async (channelKey: string, keepScroll = false, silent = false) => {
    if (!silent) {
      setIsLoading(true);
    }
    try {
      let result: {
        messages: CommunityPost[];
        commentsByPost: Record<string, CommunityComment[]>;
        migrationPending: boolean;
      } | null = null;

      let res: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };

      try {
        res = await authFetch(
          `/api/community/messages?channel_key=${encodeURIComponent(channelKey)}`
        );
        parsed = await parseApiJsonResponse(res);
      } catch {
        res = null;
      }

      if (res && res.ok && parsed.isJson && Array.isArray(parsed.data?.messages)) {
        result = {
          messages: (parsed.data.messages as CommunityPost[]) || [],
          commentsByPost: (parsed.data.commentsByPost as Record<string, CommunityComment[]>) || {},
          migrationPending: Boolean(parsed.data.migrationPending),
        };
      } else if (
        user &&
        shouldUseDirectSupabaseFallback(res, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        result = await fetchMessagesDirectSupabase(user, channelKey);
      } else {
        throw new Error(
          formatApiFailureMessage(res, parsed.data, 'No se pudo cargar el chat.')
        );
      }

      setMigrationPending(Boolean(result.migrationPending));
      setMessages(result.messages);
      setCommentsByPost(result.commentsByPost);
      const latestIso =
        result.messages.length > 0
          ? result.messages[result.messages.length - 1].created_at
          : new Date().toISOString();
      markChatChannelAsSeen(user?.id, channelKey, latestIso);
      if (!keepScroll) {
        requestAnimationFrame(() => scrollToBottom(false));
      }
    } catch (err: any) {
      if (!silent) {
        setFeedback({ type: 'error', text: err?.message || 'No se pudo cargar la conversación.' });
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, [scrollToBottom, user]);

  const fetchRoster = useCallback(async (channelKey: string) => {
    try {
      let res: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        res = await authFetch(
          `/api/community/roster?channel_key=${encodeURIComponent(channelKey)}`
        );
        parsed = await parseApiJsonResponse(res);
      } catch {
        res = null;
      }

      if (res && res.ok && parsed.isJson && Array.isArray(parsed.data?.members)) {
        setRosterMembers(parsed.data.members as RosterMember[]);
        return;
      }

      if (
        user &&
        shouldUseDirectSupabaseFallback(res, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        const directMembers = await fetchRosterDirectSupabase(user, channelKey);
        setRosterMembers(directMembers);
      }
    } catch {
      // Silencioso: si falla nómina, se mantiene lista previa o vacía
    }
  }, [user]);

  // Cargar mensajes y nómina de menciones al cambiar de grupo
  useEffect(() => {
    setTypingUsers({});
    setOnlineUsers([]);
    setReplyingTo(null);
    setMentionQuery(null);
    setSelectedCategory(selectedChannel === 'prayer' ? 'prayer' : 'question');
    fetchMessages(selectedChannel);
    fetchRoster(selectedChannel);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'channel:join',
          channelKey: selectedChannel
        })
      );
    }
  }, [selectedChannel, fetchMessages, fetchRoster]);

  // Conexión WebSocket local en entornos Node persistentes (se omite limpiamente en Vercel Serverless)
  useEffect(() => {
    if (!user?.id) return;
    let isCancelled = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let fallbackPollTimer: number | null = null;
    let retryDelay = 1200;
    let hasConnectedOnce = false;
    let initialFailures = 0;
    const MAX_INITIAL_WS_FAILURES = 1;

    const startFallbackPolling = () => {
      if (fallbackPollTimer || isCancelled || realtimeConnectedRef.current) return;
      setPollingMode(true);
      fallbackPollTimer = window.setInterval(() => {
        if (!isCancelled && !realtimeConnectedRef.current && !wsConnectedRef.current && document.visibilityState === 'visible') {
          void fetchMessages(selectedChannelRef.current, true, true);
        }
      }, 15000);
    };

    const isVercelDeployment =
      typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');
    let wsMarkedUnsupported = false;
    try {
      wsMarkedUnsupported = sessionStorage.getItem('sbl_ws_unsupported') === '1';
    } catch {
      // Ignorar bloqueo de sessionStorage
    }

    if (isVercelDeployment || wsMarkedUnsupported) {
      if (!isSupabaseConfigured) {
        startFallbackPolling();
      }
      return () => {
        isCancelled = true;
        if (fallbackPollTimer) window.clearInterval(fallbackPollTimer);
      };
    }

    const connectWs = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || isCancelled) return;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/community`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (isCancelled) {
            ws.close();
            return;
          }
          hasConnectedOnce = true;
          initialFailures = 0;
          retryDelay = 1200;
          setPollingMode(false);
          if (fallbackPollTimer) {
            window.clearInterval(fallbackPollTimer);
            fallbackPollTimer = null;
          }
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              channelKey: selectedChannelRef.current
            })
          );
          if (heartbeatTimer) window.clearInterval(heartbeatTimer);
          heartbeatTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (!payload || typeof payload !== 'object') return;

            if (payload.type === 'auth:ok' || payload.type === 'channel:joined') {
              setWsConnected(true);
              if (Array.isArray(payload.onlineUsers) && !realtimeConnectedRef.current) {
                setOnlineUsers(payload.onlineUsers);
              }
              return;
            }

            if (payload.type === 'presence:update' && payload.channelKey === selectedChannelRef.current) {
              if (Array.isArray(payload.onlineUsers) && !realtimeConnectedRef.current) {
                setOnlineUsers(payload.onlineUsers);
              }
              return;
            }

            if (payload.type === 'chat:typing' && payload.channelKey === selectedChannelRef.current) {
              const uid = String(payload.userId || '');
              const fullName = String(payload.fullName || 'Alguien');
              if (!uid || uid === user.id) return;
              setTypingUsers((prev) => {
                const next = { ...prev };
                if (payload.isTyping) {
                  next[uid] = fullName;
                } else {
                  delete next[uid];
                }
                return next;
              });
              return;
            }

            if (payload.type === 'chat:message:created' && payload.channelKey === selectedChannelRef.current) {
              const incoming = payload.message as CommunityPost | undefined;
              if (!incoming?.id) return;
              setTypingUsers((prev) => {
                if (!prev[incoming.author_id]) return prev;
                const copy = { ...prev };
                delete copy[incoming.author_id];
                return copy;
              });
              setMessages((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                return [...prev, incoming];
              });
              markChatChannelAsSeen(user?.id, selectedChannelRef.current, incoming.created_at);
              const el = streamRef.current;
              const isNearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 180;
              if (isNearBottom || incoming.author_id === user.id) {
                requestAnimationFrame(() => scrollToBottom(true));
              }
              return;
            }

            if (payload.type === 'chat:message:pinned' && payload.channelKey === selectedChannelRef.current) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === payload.messageId ? { ...m, is_pinned: Boolean(payload.is_pinned) } : m
                )
              );
              return;
            }

            if (payload.type === 'chat:message:deleted' && payload.channelKey === selectedChannelRef.current) {
              setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
              return;
            }

            if (payload.type === 'chat:poll:updated' && payload.channelKey === selectedChannelRef.current && payload.pollData) {
              const incomingPoll = payload.pollData as ChatPollData;
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== payload.postId) return m;
                  const prevPoll = m.poll_data;
                  const mergedOptions = incomingPoll.options.map((opt, idx) => ({
                    ...opt,
                    voted_by_me: prevPoll?.options?.[idx]?.voted_by_me ?? false,
                  }));
                  return {
                    ...m,
                    poll_data: {
                      ...incomingPoll,
                      options: mergedOptions,
                    },
                  };
                })
              );
              return;
            }

            if (payload.type === 'chat:mention:notify' && payload.messageId) {
              const msgId = String(payload.messageId);
              if (!seenMentionIdsRef.current.has(msgId)) {
                seenMentionIdsRef.current.add(msgId);
                setMentionBanner({
                  id: `${msgId}-${Date.now()}`,
                  channelKey: String(payload.channelKey || selectedChannelRef.current),
                  channelLabel: String(payload.channelLabel || 'Comunidad'),
                  messageId: msgId,
                  senderName: String(payload.senderName || 'Un compañero'),
                  kind: payload.kind === 'reply' ? 'reply' : 'mention',
                  preview: String(payload.preview || ''),
                });
              }
            }
          } catch {
            // Ignorar payload inválido
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (heartbeatTimer) {
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          if (isCancelled) return;
          if (!hasConnectedOnce) {
            initialFailures += 1;
            if (initialFailures >= MAX_INITIAL_WS_FAILURES) {
              try {
                sessionStorage.setItem('sbl_ws_unsupported', '1');
              } catch {
                // Ignorar bloqueo de sessionStorage
              }
              if (!isSupabaseConfigured) {
                startFallbackPolling();
              }
              return;
            }
          }
          reconnectTimer = window.setTimeout(() => {
            retryDelay = Math.min(retryDelay * 1.6, 12000);
            connectWs();
          }, retryDelay);
        };

        ws.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
        if (!isCancelled) {
          if (!hasConnectedOnce) {
            initialFailures += 1;
            if (initialFailures >= MAX_INITIAL_WS_FAILURES) {
              try {
                sessionStorage.setItem('sbl_ws_unsupported', '1');
              } catch {
                // Ignorar bloqueo de sessionStorage
              }
              if (!isSupabaseConfigured) {
                startFallbackPolling();
              }
              return;
            }
          }
          reconnectTimer = window.setTimeout(() => {
            retryDelay = Math.min(retryDelay * 1.6, 12000);
            connectWs();
          }, retryDelay);
        }
      }
    };

    connectWs();

    return () => {
      isCancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (fallbackPollTimer) window.clearInterval(fallbackPollTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.id, scrollToBottom, fetchMessages]);

  // Motor principal en tiempo real vía Supabase Realtime (<1s en Vercel y multi-instancia)
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured || !isUserAllowedInChannel(selectedChannel)) {
      setRealtimeConnected(false);
      return;
    }

    let isCancelled = false;
    let fallbackPollTimer: number | null = null;

    const scheduleSilentSync = () => {
      if (realtimeSyncTimerRef.current) {
        window.clearTimeout(realtimeSyncTimerRef.current);
      }
      realtimeSyncTimerRef.current = window.setTimeout(() => {
        if (!isCancelled) {
          void fetchMessages(selectedChannelRef.current, true, true);
        }
      }, 280);
    };

    const channel = supabase.channel(`sbl-chat:${selectedChannel}`, {
      config: {
        presence: { key: user.id },
      },
    });
    realtimeChannelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        if (isCancelled) return;
        const state = channel.presenceState();
        const deduped = new Map<string, OnlineUser>();
        for (const entries of Object.values(state)) {
          if (!Array.isArray(entries)) continue;
          for (const entry of entries as any[]) {
            const uid = String(entry?.userId || entry?.presence_ref || '').trim();
            if (!uid) continue;
            const rawRole = String(entry?.role || 'student');
            const role: OnlineUser['role'] =
              rawRole === 'admin' || rawRole === 'teacher' ? rawRole : 'student';
            deduped.set(uid, {
              userId: uid,
              fullName: String(entry?.fullName || 'Miembro'),
              role,
            });
          }
        }
        setOnlineUsers(Array.from(deduped.values()));
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (isCancelled || !payload || typeof payload !== 'object') return;
        const uid = String((payload as any).userId || '');
        const fullName = String((payload as any).fullName || 'Alguien');
        const isTyping = Boolean((payload as any).isTyping);
        if (!uid || uid === user.id) return;
        setTypingUsers((prev) => {
          const next = { ...prev };
          if (isTyping) {
            next[uid] = fullName;
          } else {
            delete next[uid];
          }
          return next;
        });
      })
      .on('broadcast', { event: 'new_message' }, ({ payload }) => {
        if (isCancelled || !payload || typeof payload !== 'object') return;
        const incoming = (payload as any).message as CommunityPost | undefined;
        if (!incoming?.id || incoming.channel_key !== selectedChannelRef.current) return;
        if (!isUserAllowedInChannel(incoming.channel_key)) return;

        setTypingUsers((prev) => {
          if (!prev[incoming.author_id]) return prev;
          const copy = { ...prev };
          delete copy[incoming.author_id];
          return copy;
        });

        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });

        markChatChannelAsSeen(user.id, selectedChannelRef.current, incoming.created_at);

        const el = streamRef.current;
        const isNearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 180;
        if (isNearBottom || incoming.author_id === user.id) {
          requestAnimationFrame(() => scrollToBottom(true));
        }

        if (incoming.author_id !== user.id && !seenMentionIdsRef.current.has(incoming.id)) {
          const lowerContent = (incoming.content || '').toLowerCase();
          const selfNameLower = (user.full_name || '').trim().toLowerCase();
          const isMention =
            (Array.isArray(incoming.mentioned_user_ids) &&
              incoming.mentioned_user_ids.includes(user.id)) ||
            Boolean(selfNameLower && lowerContent.includes(`@${selfNameLower}`));
          const isReplyToMe =
            Boolean(
              incoming.reply_to_id &&
                messagesRef.current.some(
                  (m) => m.id === incoming.reply_to_id && m.author_id === user.id
                )
            ) ||
            Boolean(user.full_name && incoming.reply_to_author === user.full_name);

          if (isMention || isReplyToMe) {
            seenMentionIdsRef.current.add(incoming.id);
            const channelMeta = CHANNELS.find((c) => c.key === incoming.channel_key);
            const cleanPreview =
              extractMediaAndCleanText(incoming).cleanText || incoming.title || '';
            setMentionBanner({
              id: `${incoming.id}-${Date.now()}`,
              channelKey: incoming.channel_key,
              channelLabel: channelMeta?.label || 'Comunidad',
              messageId: incoming.id,
              senderName: incoming.author_name || 'Un compañero',
              kind: isMention ? 'mention' : 'reply',
              preview: cleanPreview.slice(0, 120),
            });
          }
        }
      })
      .on('broadcast', { event: 'poll_updated' }, ({ payload }) => {
        if (isCancelled || !payload || typeof payload !== 'object') return;
        const postId = String((payload as any).postId || '');
        const incomingPoll = (payload as any).pollData as ChatPollData | undefined;
        if (!postId || !incomingPoll) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== postId) return m;
            const prevPoll = m.poll_data;
            return {
              ...m,
              poll_data: {
                ...incomingPoll,
                options: incomingPoll.options.map((opt, idx) => ({
                  ...opt,
                  voted_by_me: prevPoll?.options?.[idx]?.voted_by_me ?? false,
                })),
              },
            };
          })
        );
      })
      .on('broadcast', { event: 'message_pinned' }, ({ payload }) => {
        if (isCancelled || !payload || typeof payload !== 'object') return;
        const messageId = String((payload as any).messageId || '');
        if (!messageId) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, is_pinned: Boolean((payload as any).is_pinned) } : m
          )
        );
      })
      .on('broadcast', { event: 'message_deleted' }, ({ payload }) => {
        if (isCancelled || !payload || typeof payload !== 'object') return;
        const messageId = String((payload as any).messageId || '');
        if (!messageId) return;
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'community_posts',
          filter: `channel_key=eq.${selectedChannel}`,
        },
        (payload) => {
          if (isCancelled) return;
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as CommunityPost | undefined;
            if (!incoming?.id || incoming.channel_key !== selectedChannelRef.current) return;
            if (!isUserAllowedInChannel(incoming.channel_key)) return;

            setTypingUsers((prev) => {
              if (!prev[incoming.author_id]) return prev;
              const copy = { ...prev };
              delete copy[incoming.author_id];
              return copy;
            });

            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, incoming];
            });

            markChatChannelAsSeen(user.id, selectedChannelRef.current, incoming.created_at);

            const el = streamRef.current;
            const isNearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 180;
            if (isNearBottom || incoming.author_id === user.id) {
              requestAnimationFrame(() => scrollToBottom(true));
            }

            if (incoming.author_id !== user.id && !seenMentionIdsRef.current.has(incoming.id)) {
              const lowerContent = (incoming.content || '').toLowerCase();
              const selfNameLower = (user.full_name || '').trim().toLowerCase();
              const isMention =
                (Array.isArray(incoming.mentioned_user_ids) &&
                  incoming.mentioned_user_ids.includes(user.id)) ||
                Boolean(selfNameLower && lowerContent.includes(`@${selfNameLower}`));
              const isReplyToMe =
                Boolean(
                  incoming.reply_to_id &&
                    messagesRef.current.some(
                      (m) => m.id === incoming.reply_to_id && m.author_id === user.id
                    )
                ) ||
                Boolean(user.full_name && incoming.reply_to_author === user.full_name);

              if (isMention || isReplyToMe) {
                seenMentionIdsRef.current.add(incoming.id);
                const channelMeta = CHANNELS.find((c) => c.key === incoming.channel_key);
                const cleanPreview =
                  extractMediaAndCleanText(incoming).cleanText || incoming.title || '';
                setMentionBanner({
                  id: `${incoming.id}-${Date.now()}`,
                  channelKey: incoming.channel_key,
                  channelLabel: channelMeta?.label || 'Comunidad',
                  messageId: incoming.id,
                  senderName: incoming.author_name || 'Un compañero',
                  kind: isMention ? 'mention' : 'reply',
                  preview: cleanPreview.slice(0, 120),
                });
              }
            }
            return;
          }

          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Partial<CommunityPost> | undefined;
            if (!updated?.id) return;
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== updated.id) return m;
                let mergedPoll = m.poll_data;
                if (updated.poll_data && Array.isArray(updated.poll_data.options)) {
                  const prevPoll = m.poll_data;
                  mergedPoll = {
                    ...updated.poll_data,
                    options: updated.poll_data.options.map((opt, idx) => ({
                      ...opt,
                      voted_by_me: prevPoll?.options?.[idx]?.voted_by_me ?? false,
                    })),
                  };
                }
                return {
                  ...m,
                  is_pinned:
                    typeof updated.is_pinned === 'boolean' ? updated.is_pinned : m.is_pinned,
                  content: typeof updated.content === 'string' ? updated.content : m.content,
                  poll_data: mergedPoll,
                };
              })
            );
            return;
          }

          if (payload.eventType === 'DELETE') {
            const deletedId = String((payload.old as any)?.id || '');
            if (!deletedId) return;
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_poll_votes' },
        (payload) => {
          if (isCancelled) return;
          const postId = String((payload.new as any)?.post_id || (payload.old as any)?.post_id || '');
          if (!postId || !messagesRef.current.some((m) => m.id === postId)) return;
          scheduleSilentSync();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_comments' },
        (payload) => {
          if (isCancelled) return;
          const postId = String((payload.new as any)?.post_id || (payload.old as any)?.post_id || '');
          if (!postId || !messagesRef.current.some((m) => m.id === postId)) return;
          scheduleSilentSync();
        }
      )
      .subscribe(async (status) => {
        if (isCancelled) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true);
          setPollingMode(false);
          if (fallbackPollTimer) {
            window.clearInterval(fallbackPollTimer);
            fallbackPollTimer = null;
          }
          try {
            await channel.track({
              userId: user.id,
              fullName: user.full_name || 'Miembro',
              role: user.role || 'student',
            });
          } catch {
            // Ignorar error transitorio de presencia
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeConnected(false);
          if (!wsConnectedRef.current && !fallbackPollTimer) {
            setPollingMode(true);
            fallbackPollTimer = window.setInterval(() => {
              if (!isCancelled && document.visibilityState === 'visible') {
                void fetchMessages(selectedChannelRef.current, true, true);
              }
            }, 18000);
          }
        }
      });

    return () => {
      isCancelled = true;
      setRealtimeConnected(false);
      if (fallbackPollTimer) window.clearInterval(fallbackPollTimer);
      if (realtimeSyncTimerRef.current) {
        window.clearTimeout(realtimeSyncTimerRef.current);
        realtimeSyncTimerRef.current = null;
      }
      if (realtimeChannelRef.current === channel) {
        realtimeChannelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [
    user?.id,
    user?.full_name,
    user?.role,
    selectedChannel,
    isUserAllowedInChannel,
    fetchMessages,
    scrollToBottom,
  ]);

  // Limpiar indicadores de escritura automáticamente después de 4s sin actividad
  useEffect(() => {
    const keys = Object.keys(typingUsers);
    if (keys.length === 0) return;
    const t = window.setTimeout(() => {
      setTypingUsers({});
    }, 4000);
    return () => window.clearTimeout(t);
  }, [typingUsers]);

  const emitTyping = (isTyping: boolean) => {
    if (!user?.id) return;
    const now = Date.now();
    if (isTyping && now - lastTypingSentRef.current < 1600) return;
    lastTypingSentRef.current = now;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:typing',
          isTyping
        })
      );
    }

    if (realtimeChannelRef.current && realtimeConnectedRef.current) {
      void realtimeChannelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          userId: user.id,
          fullName: user.full_name || 'Miembro',
          isTyping,
        },
      });
    }
  };

  const broadcastRealtimeEvent = useCallback(
    (event: string, payload: Record<string, any>) => {
      if (realtimeChannelRef.current && realtimeConnectedRef.current) {
        void realtimeChannelRef.current.send({
          type: 'broadcast',
          event,
          payload,
        });
      }
    },
    []
  );

  const filteredRosterForMention = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return rosterMembers
      .filter((m) => m.id !== user?.id)
      .filter((m) => !q || m.full_name.toLowerCase().includes(q))
      .slice(0, 7);
  }, [rosterMembers, mentionQuery, user?.id]);

  const detectMentionAtCaret = (textValue: string, caretPos: number) => {
    const beforeCaret = textValue.slice(0, caretPos);
    const match = beforeCaret.match(/(?:^|\s)@([^\n@]{0,40})$/);
    if (match) {
      setMentionQuery(match[1]);
      setMentionActiveIdx(0);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMentionIntoDraft = (member: RosterMember) => {
    const el = inputRef.current;
    const caret = el ? (el.selectionStart ?? draft.length) : draft.length;
    const beforeCaret = draft.slice(0, caret);
    const afterCaret = draft.slice(caret);

    const tokenMatch = beforeCaret.match(/(^|\s)@([^\n@]{0,40})$/);
    let nextDraft = draft;
    let nextCaret = caret;

    if (tokenMatch) {
      const prefixSpace = tokenMatch[1] || '';
      const startPos = beforeCaret.length - tokenMatch[0].length + prefixSpace.length;
      const inserted = `@${member.full_name} `;
      nextDraft = draft.slice(0, startPos) + inserted + afterCaret;
      nextCaret = startPos + inserted.length;
    } else {
      const needsSpace = beforeCaret.length > 0 && !/\s$/.test(beforeCaret);
      const inserted = `${needsSpace ? ' ' : ''}@${member.full_name} `;
      nextDraft = beforeCaret + inserted + afterCaret;
      nextCaret = beforeCaret.length + inserted.length;
    }

    setDraft(nextDraft);
    setSelectedMentions((prev) => ({ ...prev, [member.id]: member.full_name }));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleAttachWebLink = () => {
    const raw = pendingLinkUrl.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const safe = getSafeExternalUrl(normalized);
    if (!safe) {
      setFeedback({ type: 'error', text: 'Ingresa un enlace web válido (ej. https://...).' });
      return;
    }
    setPendingFile(null);
    setSavedLinkAttachment({
      url: safe,
      label: pendingLinkLabel.trim() || safe.replace(/^https?:\/\//i, '').slice(0, 60),
    });
    setPendingLinkUrl('');
    setPendingLinkLabel('');
    setShowAttachTray(false);
    setFeedback(null);
  };

  const handleOpenMessageAttachment = async (msg: CommunityPost, attachmentUrl: string) => {
    if (attachmentUrl.startsWith('community-storage://')) {
      setOpeningAttachmentId(msg.id);
      try {
        const channel = msg.channel_key || selectedChannel;
        let res: Response | null = null;
        let parsed: { data: any; rawText: string; isJson: boolean } = {
          data: {},
          rawText: '',
          isJson: false,
        };
        try {
          res = await authFetch(
            `/api/community/attachment?channel_key=${encodeURIComponent(channel)}&ref=${encodeURIComponent(attachmentUrl)}`
          );
          parsed = await parseApiJsonResponse(res);
        } catch {
          res = null;
        }

        let signedUrl = '';
        if (res && res.ok && parsed.isJson && parsed.data?.signedUrl) {
          signedUrl = String(parsed.data.signedUrl);
        } else if (
          user &&
          shouldUseDirectSupabaseFallback(res, parsed.data, parsed.isJson, parsed.rawText)
        ) {
          signedUrl = await getAttachmentSignedUrlDirectSupabase(user, channel, attachmentUrl);
        } else {
          throw new Error(
            formatApiFailureMessage(res, parsed.data, 'No se pudo abrir el archivo adjunto.')
          );
        }
        window.open(signedUrl, '_blank', 'noopener,noreferrer');
      } catch (err: any) {
        setFeedback({ type: 'error', text: err?.message || 'No se pudo descargar el archivo.' });
      } finally {
        setOpeningAttachmentId(null);
      }
      return;
    }

    const safe = getSafeExternalUrl(attachmentUrl);
    if (safe) {
      window.open(safe, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user?.id || isSending) return;
    const cleanText = draft.trim();
    if (!cleanText && !pendingFile && !savedLinkAttachment) return;

    setIsSending(true);
    setFeedback(null);
    emitTyping(false);

    // Recopilar IDs de usuarios mencionados presentes en el texto actual
    const lowerText = cleanText.toLowerCase();
    const detectedMentionIds = new Set<string>();
    for (const [uid, name] of Object.entries(selectedMentions)) {
      if (uid !== user.id && lowerText.includes(`@${name.toLowerCase()}`)) {
        detectedMentionIds.add(uid);
      }
    }
    for (const member of rosterMembers) {
      if (member.id !== user.id && lowerText.includes(`@${member.full_name.toLowerCase()}`)) {
        detectedMentionIds.add(member.id);
      }
    }
    const mentionedUserIds = Array.from(detectedMentionIds).slice(0, 5);

    try {
      let attachmentPayload: {
        attachment_url?: string;
        attachment_name?: string;
        attachment_mime?: string;
        attachment_size?: number;
      } = {};

      if (pendingFile) {
        const formData = new FormData();
        formData.append('channel_key', selectedChannel);
        formData.append('file', pendingFile);
        let uploadRes: Response | null = null;
        let uploadParsed: { data: any; rawText: string; isJson: boolean } = {
          data: {},
          rawText: '',
          isJson: false,
        };
        try {
          uploadRes = await authFetch('/api/community/upload', {
            method: 'POST',
            body: formData,
          });
          uploadParsed = await parseApiJsonResponse(uploadRes);
        } catch {
          uploadRes = null;
        }

        if (uploadRes && uploadRes.ok && uploadParsed.isJson && uploadParsed.data?.attachment_url) {
          attachmentPayload = {
            attachment_url: uploadParsed.data.attachment_url,
            attachment_name: uploadParsed.data.attachment_name,
            attachment_mime: uploadParsed.data.attachment_mime,
            attachment_size: uploadParsed.data.attachment_size,
          };
        } else if (
          shouldUseDirectSupabaseFallback(
            uploadRes,
            uploadParsed.data,
            uploadParsed.isJson,
            uploadParsed.rawText
          )
        ) {
          attachmentPayload = await uploadAttachmentDirectSupabase(user, selectedChannel, pendingFile);
        } else {
          throw new Error(
            formatApiFailureMessage(
              uploadRes,
              uploadParsed.data,
              'No se pudo subir el archivo adjunto.'
            )
          );
        }
      } else if (savedLinkAttachment) {
        attachmentPayload = {
          attachment_url: savedLinkAttachment.url,
          attachment_name: savedLinkAttachment.label,
          attachment_mime: 'text/uri-list',
        };
      }

      const messagePayload = {
        channel_key: selectedChannel,
        content: cleanText,
        category: selectedChannel === 'prayer' ? 'prayer' : selectedCategory,
        module_name: selectedModule || null,
        reply_to_id: replyingTo?.id || null,
        reply_to_author: replyingTo?.author_name || null,
        reply_to_preview: replyingTo
          ? (extractMediaAndCleanText(replyingTo).cleanText || replyingTo.title || '').slice(0, 120)
          : null,
        mentioned_user_ids: mentionedUserIds,
        ...attachmentPayload,
      };

      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch('/api/community/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(messagePayload)
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      let created: CommunityPost | null = null;
      let emailNotifiedCount = 0;

      if (response && response.ok && parsed.isJson && parsed.data?.success && parsed.data?.message) {
        created = parsed.data.message as CommunityPost;
        emailNotifiedCount = Number(parsed.data.emailNotifiedCount || 0);
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        const directRes = await insertMessageDirectSupabase(user, messagePayload);
        created = directRes.message;
      } else {
        throw new Error(
          formatApiFailureMessage(response, parsed.data, 'No se pudo enviar el mensaje.')
        );
      }

      if (created) {
        setMessages((prev) => (prev.some((m) => m.id === created!.id) ? prev : [...prev, created!]));
        markChatChannelAsSeen(user.id, selectedChannel, created.created_at);
        broadcastRealtimeEvent('new_message', { message: created });
      }

      if (emailNotifiedCount > 0) {
        setFeedback({
          type: 'success',
          text: `Mensaje enviado y notificación por correo despachada (${emailNotifiedCount} ${emailNotifiedCount === 1 ? 'destinatario' : 'destinatarios'}).`,
        });
      }

      setDraft('');
      setSelectedMentions({});
      setMentionQuery(null);
      setReplyingTo(null);
      setPendingFile(null);
      setSavedLinkAttachment(null);
      setShowAttachTray(false);
      setShowEmojiPicker(false);
      requestAnimationFrame(() => scrollToBottom(true));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al enviar tu mensaje.' });
    } finally {
      setIsSending(false);
    }
  };

  const handlePublishPoll = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user || isSending) return;
    const cleanQ = pollQuestion.trim();
    const cleanOpts: string[] = [];
    const seen = new Set<string>();
    for (const rawOpt of pollOptions) {
      const trimmed = rawOpt.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      cleanOpts.push(trimmed);
    }
    if (cleanQ.length < 3) {
      setFeedback({ type: 'error', text: 'Escribe una pregunta de al menos 3 caracteres para la encuesta.' });
      return;
    }
    if (cleanOpts.length < 2) {
      setFeedback({ type: 'error', text: 'Ingresa al menos 2 opciones diferentes para votar.' });
      return;
    }

    setIsSending(true);
    setFeedback(null);
    try {
      const pollPayload = {
        channel_key: selectedChannel,
        content: draft.trim(),
        category: selectedChannel === 'prayer' ? 'prayer' : selectedCategory,
        module_name: selectedModule || null,
        poll: {
          question: cleanQ,
          options: cleanOpts,
          allow_multiple: pollAllowMultiple,
          closes_label: pollClosesLabel.trim() || null,
        },
      };

      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch('/api/community/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pollPayload),
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      let created: CommunityPost | null = null;
      let pendingPollSql = false;

      if (response && response.ok && parsed.isJson && parsed.data?.success && parsed.data?.message) {
        created = parsed.data.message as CommunityPost;
        pendingPollSql = Boolean(parsed.data.migrationPending);
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        const directRes = await insertMessageDirectSupabase(user, pollPayload);
        created = directRes.message;
        pendingPollSql = directRes.migrationPending;
      } else {
        throw new Error(
          formatApiFailureMessage(response, parsed.data, 'No se pudo publicar la encuesta.')
        );
      }

      if (created) {
        setMessages((prev) => (prev.some((m) => m.id === created!.id) ? prev : [...prev, created!]));
        markChatChannelAsSeen(user.id, selectedChannel, created.created_at);
        broadcastRealtimeEvent('new_message', { message: created });
      }
      if (pendingPollSql) {
        setPollMigrationPending(true);
      }
      setShowPollComposer(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(false);
      setPollClosesLabel('');
      setDraft('');
      requestAnimationFrame(() => scrollToBottom(true));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al publicar la encuesta.' });
    } finally {
      setIsSending(false);
    }
  };

  const handleVotePoll = async (postId: string, optionIndex: number) => {
    if (!user || votingPollId) return;
    setVotingPollId(postId);
    try {
      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch(`/api/community/polls/${encodeURIComponent(postId)}/vote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ optionIndex }),
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      let nextPollData: ChatPollData | null = null;
      if (response && response.ok && parsed.isJson && parsed.data?.pollData) {
        nextPollData = parsed.data.pollData as ChatPollData;
        if (parsed.data.migrationPending) {
          setPollMigrationPending(true);
        }
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        nextPollData = await votePollDirectSupabase(user, postId, optionIndex);
      } else {
        throw new Error(
          formatApiFailureMessage(response, parsed.data, 'No se pudo registrar tu voto.')
        );
      }

      if (nextPollData) {
        setMessages((prev) =>
          prev.map((m) => (m.id === postId ? { ...m, poll_data: nextPollData! } : m))
        );
        broadcastRealtimeEvent('poll_updated', { postId, pollData: nextPollData });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo registrar tu voto.' });
    } finally {
      setVotingPollId(null);
    }
  };

  const handleToggleClosePoll = async (msg: CommunityPost, nextClosed: boolean) => {
    if (!user || closingPollId) return;
    setClosingPollId(msg.id);
    try {
      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch(`/api/community/polls/${encodeURIComponent(msg.id)}/close`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_closed: nextClosed }),
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      let nextPollData: ChatPollData | null = null;
      if (response && response.ok && parsed.isJson && parsed.data?.pollData) {
        nextPollData = parsed.data.pollData as ChatPollData;
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        nextPollData = await closePollDirectSupabase(user, msg.id, nextClosed);
      } else {
        throw new Error(
          formatApiFailureMessage(
            response,
            parsed.data,
            'No se pudo actualizar el estado de la encuesta.'
          )
        );
      }

      if (nextPollData) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, poll_data: nextPollData! } : m))
        );
        broadcastRealtimeEvent('poll_updated', { postId: msg.id, pollData: nextPollData });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo actualizar la encuesta.' });
    } finally {
      setClosingPollId(null);
    }
  };

  const handleTogglePin = async (msg: CommunityPost) => {
    if (!isStaff || !user) return;
    try {
      const nextPinned = !msg.is_pinned;
      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch(`/api/community/messages/${encodeURIComponent(msg.id)}/pin`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_pinned: nextPinned })
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      if (response && response.ok && parsed.isJson && parsed.data?.success) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, is_pinned: nextPinned } : m))
        );
        broadcastRealtimeEvent('message_pinned', { messageId: msg.id, is_pinned: nextPinned });
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        await togglePinDirectSupabase(user, msg.id, nextPinned);
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, is_pinned: nextPinned } : m))
        );
        broadcastRealtimeEvent('message_pinned', { messageId: msg.id, is_pinned: nextPinned });
      } else {
        throw new Error(
          formatApiFailureMessage(response, parsed.data, 'No se pudo actualizar el mensaje fijado.')
        );
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo actualizar el mensaje fijado.' });
    }
  };

  const handleDeleteMessage = async (msg: CommunityPost) => {
    const canDelete = isStaff || msg.author_id === user?.id;
    if (!canDelete || !user) return;
    try {
      let response: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        response = await authFetch(`/api/community/messages/${encodeURIComponent(msg.id)}`, {
          method: 'DELETE'
        });
        parsed = await parseApiJsonResponse(response);
      } catch {
        response = null;
      }

      if (response && response.ok && parsed.isJson) {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        broadcastRealtimeEvent('message_deleted', { messageId: msg.id });
      } else if (
        shouldUseDirectSupabaseFallback(response, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        await deleteMessageDirectSupabase(user, msg);
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        broadcastRealtimeEvent('message_deleted', { messageId: msg.id });
      } else {
        throw new Error(
          formatApiFailureMessage(response, parsed.data, 'No se pudo eliminar el mensaje.')
        );
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo eliminar el mensaje.' });
    }
  };

  const handleScrollStream = () => {
    const el = streamRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distFromBottom > 240);
  };

  const jumpToMessage = useCallback((messageId?: string | null) => {
    if (!messageId) return;
    const node = messageRefs.current[messageId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMessageId(messageId);
      window.setTimeout(() => {
        setHighlightedMessageId((curr) => (curr === messageId ? null : curr));
      }, 2200);
    }
  }, []);

  useEffect(() => {
    if (!pendingJumpMsgId || isLoading) return;
    if (messageRefs.current[pendingJumpMsgId]) {
      jumpToMessage(pendingJumpMsgId);
      setPendingJumpMsgId(null);
    }
  }, [pendingJumpMsgId, isLoading, messages, jumpToMessage]);

  const renderTextWithLinks = (segment: string, isOwnBubble: boolean, keyPrefix: string) => {
    const urlParts = segment.split(/(https?:\/\/[^\s<>"{}|\\^`[\]]+)/gi);
    return urlParts.map((chunk, i) => {
      if (/^https?:\/\//i.test(chunk)) {
        const safe = getSafeExternalUrl(chunk);
        if (safe) {
          return (
            <a
              key={`${keyPrefix}-url-${i}`}
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline break-all font-bold ${
                isOwnBubble
                  ? 'text-[#0a3352] dark:text-[#fad02c] hover:opacity-80'
                  : 'text-sky-700 dark:text-cyan-300 hover:opacity-80'
              }`}
            >
              {chunk}
            </a>
          );
        }
      }
      return <React.Fragment key={`${keyPrefix}-txt-${i}`}>{chunk}</React.Fragment>;
    });
  };

  const renderMessageContentWithMentions = (
    text: string,
    isOwnBubble: boolean
  ) => {
    const names = Array.from(
      new Set([
        ...rosterMembers.map((m) => m.full_name),
        ...(user?.full_name ? [user.full_name] : []),
      ])
    )
      .filter((n) => n && n.length >= 2)
      .sort((a, b) => b.length - a.length);

    if (names.length === 0) return renderTextWithLinks(text, isOwnBubble, 'plain');
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(@(?:${escaped.join('|')}))`, 'gi');
    const parts = text.split(regex);

    return parts.map((part, idx) => {
      if (part.startsWith('@') && names.some((n) => `@${n.toLowerCase()}` === part.toLowerCase())) {
        const isSelfMention =
          Boolean(user?.full_name) && part.toLowerCase() === `@${user!.full_name!.toLowerCase()}`;
        return (
          <span
            key={idx}
            className={`font-black rounded px-1 ${
              isSelfMention
                ? 'bg-[#fad02c] text-[#041423]'
                : isOwnBubble
                  ? 'bg-[#0a3352]/12 text-[#0a3352] dark:bg-white/20 dark:text-[#fad02c]'
                  : 'bg-sky-500/15 text-sky-900 dark:text-[#fad02c]'
            }`}
          >
            {part}
          </span>
        );
      }
      return <React.Fragment key={idx}>{renderTextWithLinks(part, isOwnBubble, `p-${idx}`)}</React.Fragment>;
    });
  };

  const visibleChannels = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!q) return accessibleChannels;
    return accessibleChannels.filter(
      (c) => c.label.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q)
    );
  }, [groupFilter, accessibleChannels]);

  const filteredMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.author_name.toLowerCase().includes(q) ||
        (m.module_name || '').toLowerCase().includes(q)
    );
  }, [messages, searchTerm]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.is_pinned),
    [messages]
  );

  const activeChannelObj = CHANNELS.find((c) => c.key === selectedChannel) || CHANNELS[0];
  const typingNames = Object.values(typingUsers);
  const isLive = wsConnected || realtimeConnected;

  const getChannelIcon = (kind: 'general' | 'prayer' | 'year') => {
    if (kind === 'prayer') return <HeartHandshake className="w-5 h-5" />;
    if (kind === 'year') return <GraduationCap className="w-5 h-5" />;
    return <BookOpen className="w-5 h-5" />;
  };

  const chatWorkspace = (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-md p-0 sm:p-3 md:p-5 flex flex-col gap-2.5'
          : 'space-y-3 animate-fade-in pb-4'
      }
    >
      {migrationPending && (
        <div className="sbl-panel rounded-2xl p-4 border-amber-500/35 text-amber-900 dark:text-amber-200 text-xs font-semibold shrink-0">
          Ejecuta la migración SQL de Comunidad en Supabase para activar el historial del chat grupal.
        </div>
      )}

      {isStaff && pollMigrationPending && (
        <SqlScriptBox
          title="SQL pendiente para Mini Encuestas en Chat Grupal"
          description="Las encuestas están operando en respaldo temporal; ejecuta este script en Supabase SQL Editor para persistencia permanente."
          sql={SQL_POLLS_ONLY}
        />
      )}

      {mentionBanner && (
        <div
          role="status"
          className="p-3.5 rounded-2xl text-xs font-bold flex flex-wrap items-center justify-between gap-3 border bg-amber-500/14 border-amber-500/40 text-slate-900 dark:text-amber-100 animate-fade-in shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BellRing className="w-4 h-4 text-amber-700 dark:text-[#fad02c] shrink-0" />
            <div className="min-w-0">
              <span className="font-black">
                {mentionBanner.senderName}{' '}
                {mentionBanner.kind === 'reply' ? 'respondió a tu mensaje' : 'te mencionó'} en{' '}
                {mentionBanner.channelLabel}:
              </span>{' '}
              <span className="opacity-85">&ldquo;{mentionBanner.preview}&rdquo;</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (mentionBanner.channelKey !== selectedChannel) {
                  setSelectedChannel(mentionBanner.channelKey);
                  setPendingJumpMsgId(mentionBanner.messageId);
                } else {
                  jumpToMessage(mentionBanner.messageId);
                }
                setMobileView('chat');
                setMentionBanner(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black cursor-pointer whitespace-nowrap"
            >
              Ir al mensaje
            </button>
            <button
              type="button"
              onClick={() => setMentionBanner(null)}
              aria-label="Cerrar aviso de mención"
              className="p-1 cursor-pointer opacity-75 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-3 border shrink-0 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Contenedor Principal Tipo WhatsApp Web con Gran Presencia */}
      <div
        className={`sbl-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-2xl border border-slate-300/60 dark:border-white/15 ${
          isExpanded
            ? 'flex-1 w-full max-w-[1600px] mx-auto rounded-none sm:rounded-3xl min-h-0'
            : 'rounded-2xl sm:rounded-3xl h-[calc(100dvh-11.25rem)] sm:h-[calc(100dvh-11.75rem)] min-h-[500px] sm:min-h-[560px] lg:min-h-[680px] max-h-[960px]'
        }`}
      >
        {/* Panel Izquierdo: Lista de Grupos estilo WhatsApp */}
        <aside
          className={`lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-white/10 flex flex-col min-h-0 bg-white/85 dark:bg-[#091828] ${
            mobileView === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Barra superior del panel izquierdo */}
          <div className="px-4 py-3.5 bg-[#f0f2f5] dark:bg-[#0d1f33] border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center font-black text-sm shrink-0 shadow-xs">
                {user?.full_name ? user.full_name[0].toUpperCase() : <Users className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                  Chats SBL
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  {isLive ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <Wifi className="w-3 h-3" />
                      <span>En vivo</span>
                    </span>
                  ) : pollingMode ? (
                    <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
                      <Wifi className="w-3 h-3" />
                      <span>Sincronizado</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <WifiOff className="w-3 h-3" />
                      <span>Reconectando</span>
                    </span>
                  )}
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300 sbl-tabular">
                    {accessibleChannels.length} {accessibleChannels.length === 1 ? 'sala' : 'salas'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 border-b border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-[#091828] shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar grupo o chat..."
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 bg-[#f0f2f5] dark:bg-[#11243a] border border-transparent focus:border-cyan-500/40 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none sbl-focus-ring"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/5">
            {visibleChannels.map((ch) => {
              const isSelected = selectedChannel === ch.key;
              const isOwnGroup = !isStaff && ch.key === ownYearChannelKey;
              return (
                <button
                  key={ch.key}
                  type="button"
                  onClick={() => {
                    setSelectedChannel(ch.key);
                    setMobileView('chat');
                  }}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer min-h-[68px] sbl-focus-ring ${
                    isSelected
                      ? 'bg-[#e8f0f6] dark:bg-[#142c44]'
                      : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 shadow-xs ${
                      isSelected
                        ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                        : 'bg-[#e2ecf4] dark:bg-[#13293f] text-[#0a3352] dark:text-cyan-300'
                    }`}
                  >
                    {getChannelIcon(ch.kind)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[15px] font-black text-slate-900 dark:text-white truncate">
                        {ch.label}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(unreadByChannel[ch.key] || 0) > 0 && !isSelected && (
                          <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#00a884] text-white text-[11px] font-black flex items-center justify-center sbl-tabular">
                            {unreadByChannel[ch.key] > 99 ? '99+' : unreadByChannel[ch.key]}
                          </span>
                        )}
                        {isOwnGroup && (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            Tu año
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {ch.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {!isStaff && (
            <div className="px-4 py-3 border-t border-slate-200/70 dark:border-white/10 text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug shrink-0 bg-[#f0f2f5]/60 dark:bg-[#0d1f33]/70">
              Acceso al Muro General, Oración y al grupo exclusivo de {studentYear}° Año.
            </div>
          )}
        </aside>

        {/* Panel Derecho: Conversación del Grupo */}
        <section
          className={`lg:col-span-8 xl:col-span-9 flex flex-col min-h-0 relative ${
            mobileView === 'groups' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Cabecera del Grupo estilo WhatsApp */}
          <div className="px-3.5 sm:px-5 py-3 bg-[#f0f2f5] dark:bg-[#0d1f33] border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileView('groups')}
                className="lg:hidden min-w-[44px] min-h-[44px] p-2 rounded-xl bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 flex items-center justify-center cursor-pointer shrink-0 sbl-focus-ring"
                aria-label="Ver lista de grupos"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="w-11 h-11 rounded-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] flex items-center justify-center shrink-0 shadow-xs">
                {getChannelIcon(activeChannelObj.kind)}
              </div>

              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate leading-tight">
                  {activeChannelObj.label}
                </h3>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5 sbl-tabular">
                  {typingNames.length > 0 ? (
                    <span className="text-emerald-700 dark:text-[#00a884] font-bold">
                      {typingNames.slice(0, 2).join(', ')} {typingNames.length > 1 ? 'están' : 'está'} escribiendo...
                    </span>
                  ) : onlineUsers.length > 0 ? (
                    <span>
                      {onlineUsers.length} en línea · {onlineUsers.slice(0, 4).map((u) => u.fullName.split(' ')[0]).join(', ')}
                      {onlineUsers.length > 4 ? ` +${onlineUsers.length - 4}` : ''}
                    </span>
                  ) : isLive ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>En vivo · {activeChannelObj.subtitle}</span>
                    </span>
                  ) : (
                    <span>{activeChannelObj.subtitle}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowChatSearch((prev) => !prev);
                  if (showChatSearch) setSearchTerm('');
                }}
                title="Buscar mensajes en este grupo"
                aria-label="Buscar mensajes en este grupo"
                className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 flex items-center justify-center cursor-pointer sbl-focus-ring ${
                  showChatSearch
                    ? 'text-[#0a3352] dark:text-[#fad02c]'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                title={isExpanded ? 'Salir de pantalla completa (Esc)' : 'Expandir chat a pantalla completa'}
                aria-label={isExpanded ? 'Reducir chat' : 'Expandir chat a pantalla completa'}
                className="min-h-[40px] px-3 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] text-xs font-black inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                <span className="hidden sm:inline">{isExpanded ? 'Reducir' : 'Pantalla completa'}</span>
              </button>
            </div>
          </div>

          {selectedChannel === 'prayer' && onOpenPrayerWall && (
            <div className="px-4 sm:px-5 py-2.5 border-b border-rose-500/20 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0 text-xs font-semibold text-rose-900 dark:text-rose-100">
                <HeartHandshake className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
                <span>¿Prefieres una petición permanente, anónima o con testimonio respondido?</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsExpanded(false);
                  onOpenPrayerWall();
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
              >
                Abrir Muro Vivo de Oración →
              </button>
            </div>
          )}

          {/* Barra de Búsqueda en Chat */}
          {showChatSearch && (
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/70 dark:border-white/10 bg-white/90 dark:bg-[#0b1b2d] flex items-center gap-2.5 shrink-0">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar palabra, nombre o ramo en este grupo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="flex-1 bg-transparent text-xs sm:text-sm font-semibold outline-none text-slate-900 dark:text-white"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  Limpiar
                </button>
              )}
            </div>
          )}

          {/* Banner de Mensaje Fijado (estilo WhatsApp) */}
          {pinnedMessages.length > 0 && (
            <button
              type="button"
              onClick={() => jumpToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
              className="px-4 sm:px-5 py-2.5 border-b border-amber-500/25 bg-amber-500/12 text-left flex items-center justify-between gap-3 shrink-0 hover:bg-amber-500/18 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Pin className="w-3.5 h-3.5 text-amber-700 dark:text-[#fad02c] shrink-0" />
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  <span className="text-amber-800 dark:text-[#fad02c]">Fijado: </span>
                  {pinnedMessages[pinnedMessages.length - 1].content}
                </p>
              </div>
              <span className="text-[11px] font-black text-amber-800 dark:text-[#fad02c] shrink-0">
                Ver
              </span>
            </button>
          )}

          {/* Flujo de Mensajes con Wallpaper WhatsApp */}
          <div
            ref={streamRef}
            onScroll={handleScrollStream}
            className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-10 py-5 space-y-2.5 sbl-chat-wallpaper"
          >
            {isLoading ? (
              <div className="h-full flex items-center justify-center text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
                Cargando mensajes del grupo...
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 px-4">
                <MessageCircle className="w-9 h-9 text-slate-400" />
                <p className="text-sm font-black text-slate-800 dark:text-white">
                  {searchTerm
                    ? 'No se encontraron mensajes con esa búsqueda.'
                    : `Aún no hay mensajes en ${activeChannelObj.label}.`}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm">
                  Escribe abajo para saludar a tu grupo, compartir una consulta de clase o pedir oración.
                </p>
              </div>
            ) : (
              filteredMessages.map((msg, idx) => {
                const isOwn = msg.author_id === user?.id;
                const canDelete = isStaff || isOwn;
                const legacyComments = commentsByPost[msg.id] || [];
                const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
                const currentDay = new Date(msg.created_at).toDateString();
                const prevDay = prevMsg ? new Date(prevMsg.created_at).toDateString() : '';
                const showDateDivider = idx === 0 || currentDay !== prevDay;

                const roleLabel =
                  msg.author_role === 'admin'
                    ? 'Admin'
                    : msg.author_role === 'teacher'
                      ? 'Docente'
                      : '';

                const parentQuotedMsg = msg.reply_to_id
                  ? messages.find((m) => m.id === msg.reply_to_id)
                  : undefined;
                const isDirectReplyToMe =
                  !isOwn &&
                  Boolean(user?.id) &&
                  (parentQuotedMsg?.author_id === user?.id ||
                    (Boolean(user?.full_name) && msg.reply_to_author === user.full_name));
                const isMentionOfMe =
                  !isOwn &&
                  Boolean(user?.id) &&
                  (Boolean(msg.mentioned_user_ids?.includes(user!.id!)) ||
                    (Boolean(user?.full_name) &&
                      msg.content.toLowerCase().includes(`@${user!.full_name!.toLowerCase()}`)));
                const isHighlighted = highlightedMessageId === msg.id;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && (
                      <div className="flex justify-center my-2">
                        <span className="px-3 py-1 rounded-lg bg-white/85 dark:bg-slate-800/80 text-[11px] font-bold text-slate-600 dark:text-slate-300 shadow-2xs">
                          {formatDateDivider(msg.created_at)}
                        </span>
                      </div>
                    )}

                    <div
                      ref={(el) => {
                        messageRefs.current[msg.id] = el;
                      }}
                      className={`flex items-end gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isOwn && (
                        <div className="hidden sm:flex w-8 h-8 rounded-full bg-[#0a3352] dark:bg-[#1a3653] text-[#fad02c] text-xs font-black items-center justify-center shrink-0 shadow-2xs mb-0.5">
                          {msg.author_name ? msg.author_name[0].toUpperCase() : '?'}
                        </div>
                      )}
                      <div
                        className={`group relative max-w-[88%] sm:max-w-[74%] lg:max-w-[66%] rounded-2xl px-4 py-2.5 shadow-sm space-y-1.5 border transition-all ${
                          isOwn
                            ? 'bg-[#d9fdd3] text-[#111b21] border-[#bce6b5] dark:bg-[#005c4b] dark:text-[#e9edef] dark:border-[#067560] rounded-tr-xs'
                            : isMentionOfMe || isDirectReplyToMe
                              ? 'bg-amber-50/95 dark:bg-[#182c44] text-[#111b21] dark:text-[#e9edef] border-amber-400/70 dark:border-[#fad02c]/50 rounded-tl-xs'
                              : 'bg-white text-[#111b21] border-slate-200/85 dark:bg-[#13263a] dark:text-[#e9edef] dark:border-white/10 rounded-tl-xs'
                        } ${isHighlighted ? 'ring-2 ring-amber-400 dark:ring-[#fad02c] shadow-lg' : ''}`}
                      >
                        {(isMentionOfMe || isDirectReplyToMe) && (
                          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#fad02c]">
                            <AtSign className="w-3 h-3 shrink-0" />
                            <span>{isDirectReplyToMe ? 'Te respondieron' : 'Te mencionaron'}</span>
                          </div>
                        )}
                        {/* Cabecera de remitente (estilo grupo WhatsApp) */}
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-black min-w-0">
                            {!isOwn && (
                              <span className="text-[#0a3352] dark:text-[#fad02c] truncate">
                                {msg.author_name}
                              </span>
                            )}
                            {!isOwn && roleLabel && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                · {roleLabel}
                              </span>
                            )}
                            {msg.module_name && (
                              <span
                                className={`font-semibold truncate ${
                                  isOwn ? 'text-[#0a3352]/80 dark:text-emerald-200/90' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isOwn ? '' : '· '}
                                {msg.module_name}
                              </span>
                            )}
                            {msg.category === 'prayer' && (
                              <span
                                className={`font-bold ${
                                  isOwn ? 'text-rose-700 dark:text-amber-200' : 'text-rose-600 dark:text-rose-300'
                                }`}
                              >
                                · Oración
                              </span>
                            )}
                          </div>

                          {/* Acciones rápidas en el mensaje */}
                          <div className="flex items-center gap-1 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo(msg);
                                inputRef.current?.focus();
                              }}
                              title="Responder citando este mensaje"
                              className={`p-1 rounded-lg cursor-pointer ${
                                isOwn
                                  ? 'hover:bg-black/10 dark:hover:bg-white/15 text-slate-700 dark:text-emerald-100'
                                  : 'hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300'
                              }`}
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            {isStaff && (
                              <button
                                type="button"
                                onClick={() => handleTogglePin(msg)}
                                title={msg.is_pinned ? 'Desfijar mensaje' : 'Fijar arriba'}
                                className={`p-1 rounded-lg cursor-pointer ${
                                  msg.is_pinned
                                    ? 'text-amber-600 dark:text-[#fad02c]'
                                    : isOwn
                                      ? 'hover:bg-black/10 dark:hover:bg-white/15 text-slate-700 dark:text-emerald-100'
                                      : 'hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300'
                                }`}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg)}
                                title="Eliminar mensaje"
                                className={`p-1 rounded-lg cursor-pointer ${
                                  isOwn
                                    ? 'hover:bg-rose-500/20 text-rose-700 dark:text-rose-200'
                                    : 'hover:bg-rose-500/15 text-slate-500 hover:text-rose-600 dark:text-slate-300'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Cita estilo WhatsApp si es respuesta destacada a otro mensaje */}
                        {msg.reply_to_preview && (
                          <button
                            type="button"
                            onClick={() => jumpToMessage(msg.reply_to_id)}
                            title="Ir al mensaje citado"
                            className={`w-full text-left px-3 py-2 rounded-xl text-xs border cursor-pointer transition-all hover:opacity-95 ${
                              isOwn
                                ? 'bg-black/6 dark:bg-black/25 border-emerald-700/20 dark:border-white/15 text-[#111b21] dark:text-slate-100'
                                : 'bg-slate-100/90 dark:bg-white/8 border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-black text-[11px] truncate text-[#0a3352] dark:text-[#fad02c]">
                                {msg.reply_to_author || 'Mensaje citado'}
                              </p>
                              <span className="text-[10px] font-bold opacity-70 shrink-0">Ver citado</span>
                            </div>
                            <p className="line-clamp-2 opacity-85 mt-0.5">{msg.reply_to_preview}</p>
                          </button>
                        )}

                        {/* Contenido del mensaje con @menciones, mini encuestas y adjuntos clicables */}
                        {(() => {
                          const media = extractMediaAndCleanText(msg);
                          const isStorageFile = Boolean(media.attachmentUrl?.startsWith('community-storage://'));
                          const isExternalLink = Boolean(media.attachmentUrl && !isStorageFile);
                          const poll = media.pollData;
                          const canClosePoll = isStaff || isOwn;
                          return (
                            <>
                              {media.cleanText && !poll && (
                                <p className="text-[14.5px] sm:text-[15px] whitespace-pre-wrap break-words leading-[1.48]">
                                  {renderMessageContentWithMentions(media.cleanText, isOwn)}
                                </p>
                              )}

                              {poll && (
                                <div
                                  className={`rounded-2xl p-3 sm:p-3.5 border space-y-2.5 min-w-[240px] sm:min-w-[290px] ${
                                    isOwn
                                      ? 'bg-white/65 dark:bg-black/25 border-emerald-700/20 dark:border-white/15'
                                      : 'bg-slate-50/90 dark:bg-[#0d1f33]/90 border-slate-200 dark:border-white/15'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-sky-800 dark:text-[#fad02c]">
                                      <BarChart2 className="w-3.5 h-3.5" />
                                      <span>Encuesta de coordinación</span>
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-500/12 text-slate-600 dark:text-slate-300">
                                        {poll.allow_multiple ? 'Múltiple' : '1 opción'}
                                      </span>
                                      {poll.is_closed && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300">
                                          <Lock className="w-2.5 h-2.5" />
                                          Cerrada
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <p className="text-sm font-black text-slate-900 dark:text-white leading-snug">
                                    {poll.question}
                                  </p>

                                  {poll.closes_label && (
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Plazo: {poll.closes_label}
                                    </p>
                                  )}

                                  <div className="space-y-1.5">
                                    {poll.options.map((opt) => {
                                      const pct =
                                        poll.total_votes > 0
                                          ? Math.round((opt.votes / poll.total_votes) * 100)
                                          : 0;
                                      const voted = Boolean(opt.voted_by_me);
                                      return (
                                        <button
                                          key={`${msg.id}-opt-${opt.index}`}
                                          type="button"
                                          disabled={poll.is_closed || votingPollId === msg.id}
                                          onClick={() => handleVotePoll(msg.id, opt.index)}
                                          className={`w-full relative overflow-hidden rounded-xl border px-3 py-2 text-left transition-all cursor-pointer disabled:cursor-default ${
                                            voted
                                              ? 'border-sky-600 dark:border-[#fad02c] ring-1 ring-sky-500/30 dark:ring-[#fad02c]/30'
                                              : 'border-slate-200/90 dark:border-white/15 hover:border-cyan-500/50'
                                          }`}
                                        >
                                          <div
                                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                              voted
                                                ? 'bg-sky-500/18 dark:bg-[#fad02c]/20'
                                                : 'bg-slate-400/12 dark:bg-white/10'
                                            }`}
                                            style={{ width: `${pct}%` }}
                                          />
                                          <div className="relative flex items-center justify-between gap-2 text-xs">
                                            <span className="flex items-center gap-2 font-bold text-slate-900 dark:text-white min-w-0">
                                              <span
                                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                                  voted
                                                    ? 'bg-[#0a3352] dark:bg-[#fad02c] border-[#0a3352] dark:border-[#fad02c] text-white dark:text-[#041423]'
                                                    : 'border-slate-400 dark:border-slate-500'
                                                }`}
                                              >
                                                {voted && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                              </span>
                                              <span className="truncate">{opt.label}</span>
                                            </span>
                                            <span className="shrink-0 font-black sbl-tabular text-[11px] text-slate-700 dark:text-slate-200">
                                              {opt.votes} ({pct}%)
                                            </span>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                    <span className="sbl-tabular">
                                      {poll.total_voters} {poll.total_voters === 1 ? 'participante' : 'participantes'} ·{' '}
                                      {poll.total_votes} {poll.total_votes === 1 ? 'voto' : 'votos'}
                                    </span>
                                    {canClosePoll && (
                                      <button
                                        type="button"
                                        disabled={closingPollId === msg.id}
                                        onClick={() => handleToggleClosePoll(msg, !poll.is_closed)}
                                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-700 dark:text-cyan-300 hover:underline cursor-pointer disabled:opacity-50"
                                      >
                                        {poll.is_closed ? (
                                          <>
                                            <Unlock className="w-3 h-3" />
                                            <span>Reabrir</span>
                                          </>
                                        ) : (
                                          <>
                                            <Lock className="w-3 h-3" />
                                            <span>Cerrar votación</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {media.attachmentUrl && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenMessageAttachment(msg, media.attachmentUrl!)}
                                  disabled={openingAttachmentId === msg.id}
                                  className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer disabled:opacity-60 ${
                                    isOwn
                                      ? 'bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15 border-emerald-700/20 dark:border-white/20 text-[#111b21] dark:text-white'
                                      : 'sbl-card-inner hover:border-cyan-500/45 text-slate-900 dark:text-white'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div
                                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                        isOwn
                                          ? 'bg-[#0a3352] text-[#fad02c] dark:bg-[#fad02c] dark:text-[#041423]'
                                          : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                                      }`}
                                    >
                                      {isExternalLink ? (
                                        <Link2 className="w-4 h-4" />
                                      ) : (
                                        <FileText className="w-4 h-4" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-black truncate">
                                        {media.attachmentName || (isExternalLink ? 'Enlace compartido' : 'Archivo adjunto')}
                                      </p>
                                      <p className={`text-[10px] font-semibold truncate ${isOwn ? 'text-slate-600 dark:text-emerald-100/80' : 'text-slate-500 dark:text-slate-400'}`}>
                                        {isExternalLink
                                          ? media.attachmentUrl
                                          : [formatBytes(media.attachmentSize), 'Archivo de estudio'].filter(Boolean).join(' · ')}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-[11px] font-black inline-flex items-center gap-1 opacity-90">
                                    {openingAttachmentId === msg.id ? (
                                      <span>Abriendo...</span>
                                    ) : isExternalLink ? (
                                      <ExternalLink className="w-4 h-4" />
                                    ) : (
                                      <Download className="w-4 h-4" />
                                    )}
                                  </span>
                                </button>
                              )}
                            </>
                          );
                        })()}

                        {/* Respuestas heredadas del formato foro anterior (si existen) */}
                        {legacyComments.length > 0 && (
                          <div
                            className={`mt-2 pt-2 border-t space-y-1.5 ${
                              isOwn ? 'border-emerald-700/20 dark:border-white/15' : 'border-slate-200/70 dark:border-white/10'
                            }`}
                          >
                            {legacyComments.map((c) => (
                              <div key={c.id} className="text-xs opacity-90">
                                <span className="font-black">{c.author_name}: </span>
                                <span>{c.content}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Hora */}
                        <div className="flex items-center justify-end gap-1.5 text-[10.5px] opacity-75 sbl-tabular">
                          {msg.is_pinned && <Pin className="w-2.5 h-2.5" />}
                          <span>{formatMessageTime(msg.created_at)}</span>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })
            )}
          </div>

          {/* Botón flotante bajar al final */}
          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="absolute right-5 bottom-24 w-11 h-11 rounded-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-lg flex items-center justify-center cursor-pointer sbl-focus-ring"
              aria-label="Bajar al último mensaje"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
          )}

          {/* Barra Inferior estilo WhatsApp: Respuesta Citada + Autocompletado @Mención + Input */}
          <div className="border-t border-slate-200/80 dark:border-white/10 p-3 sm:px-5 sm:py-3.5 bg-[#f0f2f5] dark:bg-[#0d1f33] space-y-2.5 shrink-0 relative">
            {mentionQuery !== null && filteredRosterForMention.length > 0 && (
              <div
                role="listbox"
                aria-label="Mencionar compañero o docente"
                className="absolute left-3 right-3 sm:left-4 sm:right-auto sm:w-80 bottom-full mb-2 sbl-glass-strong rounded-2xl border border-slate-300/70 dark:border-white/15 shadow-2xl overflow-hidden z-30"
              >
                <div className="px-3 py-2 border-b border-slate-200/60 dark:border-white/10 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>Mencionar en {activeChannelObj.label}</span>
                  <span>Notifica por correo</span>
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/5">
                  {filteredRosterForMention.map((member, mIdx) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => insertMentionIntoDraft(member)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-colors ${
                        mIdx === mentionActiveIdx
                          ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                          : 'text-slate-900 dark:text-slate-100 hover:bg-sky-500/10'
                      }`}
                    >
                      <span className="truncate">@{member.full_name}</span>
                      <span className="text-[10px] opacity-75 shrink-0">
                        {member.role === 'admin'
                          ? 'Admin'
                          : member.role === 'teacher'
                            ? 'Docente'
                            : member.year_level
                              ? `${member.year_level}° Año`
                              : 'Alumno'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {replyingTo && (
              <div className="px-3.5 py-2.5 rounded-xl sbl-card-inner border-l-2 border-l-[#0a3352] dark:border-l-[#fad02c] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-sky-800 dark:text-[#fad02c] flex items-center gap-1.5">
                    <Reply className="w-3 h-3 shrink-0" />
                    <span>Respondiendo a {replyingTo.author_name}</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                    {replyingTo.content}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="p-1 text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                  aria-label="Cancelar respuesta"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {showTagOptions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-2xl sbl-card-inner">
                <select
                  value={selectedChannel === 'prayer' ? 'prayer' : selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as CommunityCategory)}
                  aria-label="Categoría del mensaje"
                  className="px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedModule}
                  onChange={(e) => setSelectedModule(e.target.value)}
                  aria-label="Asignatura relacionada"
                  className="px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                >
                  <option value="">Sin asignatura específica</option>
                  {Object.entries(MODULES_BY_YEAR)
                    .filter(([yearLabel]) => isStaff || yearLabel === `${studentYear}° Año`)
                    .map(([yearLabel, mods]) => (
                    <optgroup key={yearLabel} label={yearLabel}>
                      {mods.map((modName) => (
                        <option key={`${yearLabel}-${modName}`} value={modName}>
                          {yearLabel} · {modName}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}

            {showEmojiPicker && (
              <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-2xl sbl-card-inner">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => `${prev}${em}`);
                      inputRef.current?.focus();
                    }}
                    className="w-9 h-9 rounded-xl hover:bg-white/60 dark:hover:bg-white/10 text-lg flex items-center justify-center cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {showAttachTray && (
              <div className="p-3 rounded-2xl sbl-card-inner space-y-3 border border-cyan-500/25">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" />
                    <span>Compartir archivo o enlace con el grupo</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAttachTray(false)}
                    className="p-1 text-slate-500 hover:text-rose-500 cursor-pointer"
                    aria-label="Cerrar panel de adjuntos"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-xl bg-white/50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 space-y-2">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Subir archivo (PDF, imagen, Word · máx. 8 MB)
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        if (file && file.size > 8 * 1024 * 1024) {
                          setFeedback({ type: 'error', text: 'El archivo no puede superar los 8 MB.' });
                          e.target.value = '';
                          return;
                        }
                        if (file) {
                          setPendingFile(file);
                          setSavedLinkAttachment(null);
                          setShowAttachTray(false);
                        }
                      }}
                      className="block w-full text-xs text-slate-700 dark:text-slate-200 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-black file:bg-[#0a3352] file:text-white dark:file:bg-[#fad02c] dark:file:text-[#041423] cursor-pointer"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-white/50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 space-y-2">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Adjuntar enlace web (https://...)
                    </p>
                    <div className="flex flex-col sm:flex-row gap-1.5">
                      <input
                        type="url"
                        placeholder="https://..."
                        value={pendingLinkUrl}
                        onChange={(e) => setPendingLinkUrl(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 sbl-input-glass rounded-lg text-xs font-semibold outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Título (opcional)"
                        value={pendingLinkLabel}
                        onChange={(e) => setPendingLinkLabel(e.target.value)}
                        className="sm:w-32 px-2.5 py-1.5 sbl-input-glass rounded-lg text-xs font-semibold outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAttachWebLink}
                        className="px-3 py-1.5 rounded-lg bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black cursor-pointer shrink-0"
                      >
                        Añadir
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(pendingFile || savedLinkAttachment) && (
              <div className="px-3.5 py-2 rounded-xl sbl-card-inner border border-cyan-500/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {pendingFile ? (
                    <FileText className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
                  ) : (
                    <Link2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {pendingFile ? pendingFile.name : savedLinkAttachment?.label}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {pendingFile
                        ? `${formatBytes(pendingFile.size)} · Listo para enviar`
                        : savedLinkAttachment?.url}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setSavedLinkAttachment(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Quitar adjunto"
                  className="p-1 text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {showPollComposer && (
              <form
                onSubmit={handlePublishPoll}
                className="p-3.5 rounded-2xl sbl-card-inner border border-cyan-500/30 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <BarChart2 className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                    <span>Nueva mini encuesta de coordinación</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPollComposer(false)}
                    className="p-1 text-slate-500 hover:text-rose-500 cursor-pointer"
                    aria-label="Cerrar creador de encuesta"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="text"
                  maxLength={200}
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Pregunta (ej: ¿Qué día coordinamos la sesión de repaso?)"
                  className="w-full px-3 py-2 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring"
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {pollOptions.map((optVal, idx) => (
                    <div key={`poll-draft-opt-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={80}
                        value={optVal}
                        onChange={(e) =>
                          setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder={`Opción ${idx + 1}`}
                        className="flex-1 px-3 py-1.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Eliminar opción ${idx + 1}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    {pollOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => [...prev, ''])}
                        className="px-2.5 py-1.5 rounded-lg sbl-glass-subtle text-xs font-extrabold text-sky-800 dark:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Opción</span>
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pollAllowMultiple}
                        onChange={(e) => setPollAllowMultiple(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0a3352] dark:accent-[#fad02c] rounded"
                      />
                      <span>Varias opciones</span>
                    </label>

                    <input
                      type="text"
                      maxLength={60}
                      value={pollClosesLabel}
                      onChange={(e) => setPollClosesLabel(e.target.value)}
                      placeholder="Plazo (opcional, ej: Hasta hoy 21:00)"
                      className="px-2.5 py-1.5 sbl-input-glass rounded-lg text-xs font-semibold outline-none w-48"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSending}
                    className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {isSending ? 'Publicando...' : 'Publicar Encuesta'}
                  </button>
                </div>
              </form>
            )}

            <form onSubmit={handleSendMessage} className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                title="Insertar emoji"
                className={`min-w-[42px] min-h-[42px] p-2.5 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer sbl-focus-ring ${
                  showEmojiPicker ? 'text-[#0a3352] dark:text-[#fad02c]' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smile className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowAttachTray((prev) => !prev)}
                title="Adjuntar archivo o enlace web"
                aria-label="Adjuntar archivo o enlace web"
                className={`min-w-[42px] min-h-[42px] p-2.5 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer sbl-focus-ring ${
                  showAttachTray || pendingFile || savedLinkAttachment
                    ? 'text-[#0a3352] dark:text-[#fad02c]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowPollComposer((prev) => !prev)}
                title="Crear mini encuesta rápida de coordinación"
                aria-label="Crear mini encuesta"
                className={`min-w-[42px] min-h-[42px] p-2.5 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer sbl-focus-ring ${
                  showPollComposer
                    ? 'text-[#0a3352] dark:text-[#fad02c] ring-1 ring-cyan-500/40'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <BarChart2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (mentionQuery !== null) {
                    setMentionQuery(null);
                  } else {
                    setDraft((prev) => (prev && !/\s$/.test(prev) ? `${prev} @` : `${prev}@`));
                    setMentionQuery('');
                    setMentionActiveIdx(0);
                    inputRef.current?.focus();
                  }
                }}
                title="Mencionar a un compañero o docente (@)"
                aria-label="Mencionar usuario"
                className={`min-w-[42px] min-h-[42px] p-2.5 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer sbl-focus-ring ${
                  mentionQuery !== null
                    ? 'text-[#0a3352] dark:text-[#fad02c]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <AtSign className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowTagOptions((prev) => !prev)}
                title="Etiquetar tema o asignatura"
                className={`hidden sm:inline-flex min-w-[42px] min-h-[42px] p-2.5 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/10 items-center justify-center shrink-0 cursor-pointer sbl-focus-ring ${
                  showTagOptions || selectedModule
                    ? 'text-[#0a3352] dark:text-[#fad02c]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Tag className="w-5 h-5" />
              </button>

              <textarea
                ref={inputRef}
                rows={1}
                placeholder={`Escribe un mensaje en ${activeChannelObj.label}...`}
                value={draft}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft(val);
                  emitTyping(val.trim().length > 0);
                  detectMentionAtCaret(val, e.target.selectionStart ?? val.length);
                }}
                onKeyDown={(e) => {
                  if (mentionQuery !== null && filteredRosterForMention.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionActiveIdx((prev) => (prev + 1) % filteredRosterForMention.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionActiveIdx((prev) =>
                        prev === 0 ? filteredRosterForMention.length - 1 : prev - 1
                      );
                      return;
                    }
                    if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      insertMentionIntoDraft(filteredRosterForMention[mentionActiveIdx] || filteredRosterForMention[0]);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setMentionQuery(null);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                className="flex-1 min-h-[44px] px-4 py-2.5 bg-white dark:bg-[#172c44] border border-slate-200/80 dark:border-white/10 rounded-2xl text-[15px] font-medium text-slate-900 dark:text-white outline-none resize-none max-h-32 sbl-focus-ring"
              />

              <button
                type="submit"
                disabled={isSending || (!draft.trim() && !pendingFile && !savedLinkAttachment)}
                className="px-4 sm:px-5 min-h-[44px] rounded-2xl bg-[#00a884] hover:bg-[#008f70] dark:bg-[#00a884] dark:hover:bg-[#06bf97] text-white font-black text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-sm transition-all shrink-0 cursor-pointer disabled:opacity-45 sbl-focus-ring"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{isSending ? 'Enviando' : 'Enviar'}</span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );

  if (isExpanded && typeof document !== 'undefined') {
    return createPortal(chatWorkspace, document.body);
  }

  return chatWorkspace;
};

export default CommunitySection;
