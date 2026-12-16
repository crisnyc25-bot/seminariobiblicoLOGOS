
import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { TabType, Announcement, Grade, PaymentRecord, UserProfile, AttendanceRecord } from './types';
import Header from './components/Header';
import { SblWatermarkBackground } from './components/InstitutionalBanner';
import TabNavigation from './components/TabNavigation';
import PDFViewerModal from './components/PDFViewerModal';
import Login from './components/Auth/Login';
import ResetPassword from './components/Auth/ResetPassword';
import UserProfileModal from './components/UserProfileModal';
import HelpModal from './components/HelpModal';
import SectionErrorBoundary from './components/SectionErrorBoundary';
import ToolGuideBanner from './components/ToolGuideBanner';
import PlatformUpdatesModal from './components/PlatformUpdatesModal';
import { CookieConsentBanner, LegalDocumentsModal } from './components/CookieConsentAndLegal';
import { OfflineIndicator } from './components/PWAInstallButton';
import SettingsHubButton from './components/SettingsHubButton';
import { ThemeMode, readStoredTheme, applyThemeToDocument } from './services/themeService';
import { ChatMessageStub, CHAT_UNREAD_SYNC_EVENT, computeUnreadByChannel } from './services/chatUnreadService';
import {
  parseApiJsonResponse,
  shouldUseDirectSupabaseFallback,
  fetchUnreadSummaryDirectSupabase,
} from './services/communityClientFallback';
import { dispatchStaffEventEmail, sendClientEmailWithDetails } from './services/emailService';
import NotFoundPage from './components/NotFoundPage';
import QuickSearchModal from './components/QuickSearchModal';
import { FullscreenBookLoader, PortalSectionSkeleton } from './components/LoadingExperience';
import { YEAR1_CLASSES, YEAR2_CLASSES, YEAR3_CLASSES, YEAR4_CLASSES, YEAR5_CLASSES, YEAR6_CLASSES, MODULES_BY_YEAR, CURRICULUM } from './constants';
import { supabase, clearSupabaseSession, isSupabaseConfigured } from './supabase';
import { authFetch } from './services/authFetch';
import { generateStudentReportPdf } from './services/studentReportPdf';
import { youtubeCacheService, ManagedModulePlaylist, PlaylistCycle } from './services/youtubeCacheService';
import { pushNotificationService } from './services/pushNotificationService';
import { logUserActivity } from './services/activityService';
import { loadInstitutionalSettings, useInstitutionalSettings, useSiteCmsConfig, formatClp } from './services/settingsService';
import { normalizeSubjectName, doesSubjectMatchModule, getStudentCurrentModuleGradeSummary } from './services/gradeService';
import {
  isFeeExemptStudent,
  getStudentTypeLabel,
  MONTH_INDICES,
  getYearlyPaymentVisualGrid
} from './services/billingService';
import StudentDossierModal from './components/StudentDossierModal';
import { BarChart3, Users, Search, ShieldAlert, FileCheck2, Mail, GraduationCap, Repeat, ShieldCheck } from 'lucide-react';
import { ACADEMIC_YEAR, ACADEMIC_YEAR_STRING, PORTAL_VERSION } from './config/academic';
import MaintenanceScreen from './components/MaintenanceScreen';
import type { AbsenceJustificationDraft } from './components/RequestsSection';
import {
  StudentPreviewConfig,
  DEFAULT_STUDENT_PREVIEW_CONFIG,
  readSavedPreviewConfig,
  savePreviewConfig,
  clearPreviewConfig,
  buildPreviewStudentProfile,
  buildSandboxStudentDataset,
} from './services/adminStudentPreviewService';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.FC<React.ComponentProps<T>> {
  let CachedLazy: React.LazyExoticComponent<T> | null = null;

  const loadWithRetry = async (): Promise<{ default: T }> => {
    const delays = [0, 400, 1000];
    let lastError: unknown;
    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (delays[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
      try {
        return await factory();
      } catch (err) {
        lastError = err;
      }
    }
    CachedLazy = null;
    throw lastError;
  };

  const RetryableLazyWrapper: React.FC<React.ComponentProps<T>> = (props) => {
    if (!CachedLazy) {
      CachedLazy = lazy(loadWithRetry);
    }
    const Target = CachedLazy;
    return <Target {...props} />;
  };

  return RetryableLazyWrapper;
}

// Carga perezosa (Lazy loading) de secciones con reintento automático ante fallos transitorios
const ClassSection = lazyWithRetry(() => import('./components/ClassSection'));
const DocumentSection = lazyWithRetry(() => import('./components/DocumentSection'));
const TransferSection = lazyWithRetry(() => import('./components/TransferSection'));
const ToolsSection = lazyWithRetry(() => import('./components/ToolsSection'));
const AttendanceSection = lazyWithRetry(() => import('./components/AttendanceSection'));
const AcademicProgress = lazyWithRetry(() => import('./components/AcademicProgress'));
const HojaDeVida = lazyWithRetry(() => import('./components/HojaDeVida'));
const AnnouncementsSection = lazyWithRetry(() => import('./components/AnnouncementsSection'));
const CertificatesSection = lazyWithRetry(() => import('./components/CertificatesSection'));
const CertificateVerificationPage = lazyWithRetry(() => import('./components/CertificateVerificationPage'));
const CalendarSection = lazyWithRetry(() => import('./components/CalendarSection'));
const TeacherMassGrades = lazyWithRetry(() => import('./components/TeacherMassGrades'));
const BibleSection = lazyWithRetry(() => import('./components/BibleSection'));
const Library = lazyWithRetry(() => import('./components/Library'));
const UsageStats = lazyWithRetry(() => import('./components/UsageStats'));
const DashboardSection = lazyWithRetry(() => import('./components/DashboardSection'));
const AdminSection = lazyWithRetry(() => import('./components/AdminSection'));
const AttendanceMaster = lazyWithRetry(() => import('./components/AttendanceMaster'));
const RetentionRadar = lazyWithRetry(() => import('./components/RetentionRadar'));
const RequestsSection = lazyWithRetry(() => import('./components/RequestsSection'));
const CommunitySection = lazyWithRetry(() => import('./components/CommunitySection'));
const PrayerWallSection = lazyWithRetry(() => import('./components/PrayerWallSection'));
const TeacherMassReminderPanel = lazyWithRetry(() => import('./components/TeacherMassReminderPanel'));

const SectionLoadingFallback = () => (
  <PortalSectionSkeleton label="Preparando el salón..." />
);

const isKnownAppPath = (pathname: string) => {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/' || normalized === '/index.html' || normalized === '/verify';
};

const App: React.FC = () => {
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const activeCycle = instSettings.academic_year || ACADEMIC_YEAR;
  const activeCycleStr = String(activeCycle);
  const [realUser, setRealUser] = useState<UserProfile | null>(null);
  const [studentPreview, setStudentPreview] = useState<StudentPreviewConfig>(() => readSavedPreviewConfig());
  const [sandboxProgressMap, setSandboxProgressMap] = useState<Record<string, boolean>>({});
  const isRealAdmin = realUser?.role === 'admin';
  const isStudentPreviewActive = Boolean(isRealAdmin && studentPreview.active);
  const user = useMemo<UserProfile | null>(() => {
    if (!realUser) return null;
    return isStudentPreviewActive
      ? buildPreviewStudentProfile(realUser, studentPreview, activeCycle)
      : realUser;
  }, [realUser, isStudentPreviewActive, studentPreview, activeCycle]);

  const [activeTab, setActiveTab] = useState<TabType>(TabType.DASHBOARD);
  const [modalPdf, setModalPdf] = useState<{ url: string; title: string } | null>(null);
  const [progress, setProgress] = useState<Record<string, boolean>>({});
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [attendanceCount, setAttendanceCount] = useState(0);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isInitialCheckDone, setIsInitialCheckDone] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showUpdatesModal, setShowUpdatesModal] = useState(false);
  const hasAutoPromptedV2Ref = useRef<string | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<'cookies' | 'privacy' | null>(null);
  const [playlistCatalog, setPlaylistCatalog] = useState<Record<string, ManagedModulePlaylist>>({});
  const [playlistCycles, setPlaylistCycles] = useState<PlaylistCycle[]>([]);
  const [viewerClassAccess, setViewerClassAccess] = useState<{
    isStaff: boolean;
    studentYear: number;
    unlockedYears: number[];
    unlockedModules: string[];
  } | null>(null);
  const [playlistsLoaded, setPlaylistsLoaded] = useState(false);
  const [showPublicPresentation, setShowPublicPresentation] = useState(false);
  const [attendanceToken, setAttendanceToken] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState<string | null>(null);
  const [currentPathname, setCurrentPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [recentChatStubs, setRecentChatStubs] = useState<ChatMessageStub[]>([]);
  const [unreadChatSyncTick, setUnreadChatSyncTick] = useState(0);
  const [justifyDraft, setJustifyDraft] = useState<AbsenceJustificationDraft | null>(null);
  const [bibleTargetChapter, setBibleTargetChapter] = useState<string | null>(null);

  const handleCloseUpdatesModal = useCallback(() => {
    setShowUpdatesModal(false);
    const targetId = realUser?.id || user?.id;
    if (targetId) {
      try {
        localStorage.setItem(`sbl_portal_welcome_v${PORTAL_VERSION}_${targetId}`, 'seen');
      } catch {
        // Ignorar errores de almacenamiento local
      }
    }
  }, [realUser?.id, user?.id]);

  useEffect(() => {
    if (!isInitialCheckDone || !realUser?.id || isRecoveryMode || showPublicPresentation) return;
    if (instSettings.maintenance_mode === true && !realUser.is_general_admin) return;
    if (isStudentPreviewActive) return;
    if (hasAutoPromptedV2Ref.current === realUser.id) return;

    hasAutoPromptedV2Ref.current = realUser.id;
    try {
      const storageKey = `sbl_portal_welcome_v${PORTAL_VERSION}_${realUser.id}`;
      if (localStorage.getItem(storageKey) !== 'seen') {
        const timer = window.setTimeout(() => {
          setShowUpdatesModal(true);
        }, 350);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }
    return undefined;
  }, [isInitialCheckDone, realUser?.id, realUser?.is_general_admin, isRecoveryMode, showPublicPresentation, instSettings.maintenance_mode, isStudentPreviewActive]);

  const handleOpenJustifyAbsence = useCallback((date?: string, moduleName?: string) => {
    setJustifyDraft({ date, moduleName });
    setActiveTab(TabType.REQUESTS);
  }, []);

  useEffect(() => {
    const handlePopState = () => setCurrentPathname(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleUnreadSync = () => setUnreadChatSyncTick((t) => t + 1);
    window.addEventListener(CHAT_UNREAD_SYNC_EVENT, handleUnreadSync);
    return () => window.removeEventListener(CHAT_UNREAD_SYNC_EVENT, handleUnreadSync);
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setRecentChatStubs([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let res: Response | null = null;
        let parsed: { data: any; rawText: string; isJson: boolean } = {
          data: {},
          rawText: '',
          isJson: false,
        };
        try {
          res = await authFetch('/api/community/unread-summary');
          parsed = await parseApiJsonResponse(res);
        } catch {
          res = null;
        }
        if (cancelled) return;
        if (res && res.ok && parsed.isJson && Array.isArray(parsed.data?.recentMessages)) {
          setRecentChatStubs(parsed.data.recentMessages as ChatMessageStub[]);
          return;
        }
        if (shouldUseDirectSupabaseFallback(res, parsed.data, parsed.isJson, parsed.rawText)) {
          const directStubs = await fetchUnreadSummaryDirectSupabase(user);
          if (!cancelled) {
            setRecentChatStubs(directStubs);
          }
        }
      } catch {
        // Silencioso en resumen de no leídos
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user?.id) return;
    let isCancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let retryDelay = 1500;
    let hasConnectedOnce = false;
    let initialFailures = 0;
    const MAX_INITIAL_WS_FAILURES = 1;

    const isVercelDeployment =
      typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');
    let wsMarkedUnsupported = false;
    try {
      wsMarkedUnsupported = sessionStorage.getItem('sbl_ws_unsupported') === '1';
    } catch {
      // Ignorar bloqueo de sessionStorage
    }

    const connectBadgeWs = async () => {
      if (isVercelDeployment || wsMarkedUnsupported) return;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || isCancelled) return;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/community`);

        ws.onopen = () => {
          if (isCancelled || !ws) {
            ws?.close();
            return;
          }
          hasConnectedOnce = true;
          initialFailures = 0;
          retryDelay = 1500;
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              channelKey: '__global_badge__',
            })
          );
          if (heartbeatTimer) window.clearInterval(heartbeatTimer);
          heartbeatTimer = window.setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload?.type === 'chat:unread:new' && payload.messageId && payload.channelKey) {
              const incomingStub: ChatMessageStub = {
                id: String(payload.messageId),
                channel_key: String(payload.channelKey),
                author_id: String(payload.authorId || ''),
                created_at: String(payload.created_at || new Date().toISOString()),
              };
              setRecentChatStubs((prev) => {
                if (prev.some((m) => m.id === incomingStub.id)) return prev;
                return [incomingStub, ...prev].slice(0, 200);
              });
            }
          } catch {
            // Ignorar mensaje WS malformado
          }
        };

        ws.onclose = () => {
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
              return;
            }
          }
          reconnectTimer = window.setTimeout(connectBadgeWs, retryDelay);
          retryDelay = Math.min(20000, Math.round(retryDelay * 1.6));
        };

        ws.onerror = () => {
          // onclose gestiona el reintento o desactivación limpia
        };
      } catch {
        if (isCancelled) return;
        if (!hasConnectedOnce) {
          initialFailures += 1;
          if (initialFailures >= MAX_INITIAL_WS_FAILURES) {
            try {
              sessionStorage.setItem('sbl_ws_unsupported', '1');
            } catch {
              // Ignorar bloqueo de sessionStorage
            }
            return;
          }
        }
        reconnectTimer = window.setTimeout(connectBadgeWs, retryDelay);
        retryDelay = Math.min(20000, Math.round(retryDelay * 1.6));
      }
    };

    connectBadgeWs();

    const isStaffUser = user.role === 'teacher' || user.role === 'admin';
    const rawYear = Number(user.current_group_level || user.year_level || 1);
    const safeYear = Math.min(6, Math.max(1, Number.isFinite(rawYear) ? rawYear : 1));
    const ownYearKey = `year_${safeYear}`;

    const realtimeBadgeChannel = isSupabaseConfigured
      ? supabase
          .channel(`sbl-global-unread:${user.id}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'community_posts' },
            (payload) => {
              if (isCancelled) return;
              const row = payload.new as any;
              const id = String(row?.id || '');
              const channelKey = String(row?.channel_key || '');
              if (!id || !channelKey) return;
              if (
                !isStaffUser &&
                channelKey !== 'general' &&
                channelKey !== 'prayer' &&
                channelKey !== ownYearKey
              ) {
                return;
              }
              const incomingStub: ChatMessageStub = {
                id,
                channel_key: channelKey,
                author_id: String(row?.author_id || ''),
                created_at: String(row?.created_at || new Date().toISOString()),
              };
              setRecentChatStubs((prev) => {
                if (prev.some((m) => m.id === incomingStub.id)) return prev;
                return [incomingStub, ...prev].slice(0, 200);
              });
            }
          )
          .on(
            'postgres_changes',
            { event: 'DELETE', schema: 'public', table: 'community_posts' },
            (payload) => {
              if (isCancelled) return;
              const deletedId = String((payload.old as any)?.id || '');
              if (!deletedId) return;
              setRecentChatStubs((prev) => prev.filter((m) => m.id !== deletedId));
            }
          )
          .subscribe()
      : null;

    return () => {
      isCancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
      if (realtimeBadgeChannel) {
        void supabase.removeChannel(realtimeBadgeChannel);
      }
    };
  }, [user?.id, user?.role, user?.current_group_level, user?.year_level]);

  const { total: unreadChatCount, byChannel: unreadByChannel } = useMemo(
    () => computeUnreadByChannel(user?.id, recentChatStubs),
    [user?.id, recentChatStubs, unreadChatSyncTick]
  );

  const refreshDynamicPlaylists = useCallback(async () => {
    if (!user?.id) {
      setPlaylistCatalog({});
      setPlaylistCycles([]);
      setViewerClassAccess(null);
      setPlaylistsLoaded(false);
      return;
    }
    try {
      const res = await youtubeCacheService.getModulePlaylists(
        isStudentPreviewActive ? studentPreview.yearLevel : null
      );
      const nextMap: Record<string, ManagedModulePlaylist> = {};
      for (const m of res.modules || []) {
        nextMap[m.id] = m;
      }
      setPlaylistCatalog(nextMap);
      setPlaylistCycles(Array.isArray(res.cycles) ? res.cycles : []);
      if (res.viewerAccess) {
        setViewerClassAccess(res.viewerAccess);
      }
      setPlaylistsLoaded(true);
    } catch {
      setPlaylistsLoaded(true);
    }
  }, [user?.id, isStudentPreviewActive, studentPreview.yearLevel]);

  useEffect(() => {
    refreshDynamicPlaylists();
  }, [refreshDynamicPlaylists]);

  useEffect(() => {
    loadInstitutionalSettings().catch(() => {});
  }, []);

  const clearAttendanceToken = useCallback(() => {
    setAttendanceToken(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('attendance');
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch (e) {
      console.error("Error clearing attendance token from URL:", e);
    }
  }, []);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const token = searchParams.get('attendance');
    if (token) {
      setAttendanceToken(token);
    }
    const verify = searchParams.get('verify');
    if (verify) {
      setVerificationCode(verify);
    }
    const initialTab = searchParams.get('tab');
    if (initialTab && (Object.values(TabType) as string[]).includes(initialTab)) {
      setActiveTab(initialTab as TabType);
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        const msg = event?.data;
        if (msg?.type === 'SBL_PUSH_NAVIGATE' && typeof msg.tab === 'string') {
          if ((Object.values(TabType) as string[]).includes(msg.tab)) {
            setActiveTab(msg.tab as TabType);
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      };
    }
    return undefined;
  }, []);
  
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [adminEditingUser, setAdminEditingUser] = useState<UserProfile | null>(null);

  const handleOpenAdminUserEdit = (student: UserProfile) => {
    setSelectedStudent(null);
    setAdminEditingUser(student);
    setActiveTab(TabType.ADMINISTRATION);
  };
  const [studentGrades, setStudentGrades] = useState<Grade[]>([]);
  const [studentAttendance, setStudentAttendance] = useState<AttendanceRecord[]>([]);
  const [studentPayments, setStudentPayments] = useState<PaymentRecord[]>([]);
  const [activeDetailTab, setActiveDetailTab] = useState<'daily' | 'attendance' | 'payments' | 'trajectory' | 'summary'>('payments');
  const [paymentYear, setPaymentYear] = useState<number>(activeCycle);
  const [classCycle, setClassCycle] = useState<number>(activeCycle);
  const [isUpdatingPayment, setIsUpdatingPayment] = useState<string | null>(null);
  const [isSavingGrade, setIsSavingGrade] = useState(false);
  const [isSavingAttendance, setIsSavingAttendance] = useState(false);
  const [sendPaymentReceipt, setSendPaymentReceipt] = useState(true); 
  const availableCycles = useMemo<PlaylistCycle[]>(() => {
    if (playlistsLoaded) {
      return [...playlistCycles].sort((a, b) => a.year - b.year);
    }
    const years = Array.from(new Set([2025, activeCycle])).sort((a, b) => a - b);
    return years.map((y) => ({ year: y, label: `Ciclo ${y}`, is_visible: true }));
  }, [playlistsLoaded, playlistCycles, activeCycle]);

  const availablePaymentYears = useMemo<number[]>(() => {
    return Array.from(
      new Set([2025, activeCycle, ...playlistCycles.map((c) => c.year)])
    ).sort((a, b) => a - b);
  }, [activeCycle, playlistCycles]);

  useEffect(() => {
    if (availableCycles.length === 0) return;
    if (!availableCycles.some((c) => c.year === classCycle)) {
      setClassCycle(availableCycles[availableCycles.length - 1].year);
    }
  }, [availableCycles, classCycle]);

  useEffect(() => {
    setPaymentYear((prev) => (prev !== 2025 ? activeCycle : prev));
    setClassCycle((prev) => (prev !== 2025 ? activeCycle : prev));
    setManualAtt((prev) => (prev.year !== '2025' ? { ...prev, year: activeCycleStr } : prev));
  }, [activeCycle, activeCycleStr]); 
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredTheme());
  const isDarkMode = themeMode !== 'light';

  // Estado para alternar vista en Panel Profesor
  const [teacherViewMode, setTeacherViewMode] = useState<'individual' | 'mass' | 'stats' | 'attendance' | 'radar' | 'requests' | 'reminders'>('individual');
  const [studentSearchTerm, setStudentSearchTerm] = useState('');

  // Colección derivada exclusivamente de alumnos
  const studentUsers = useMemo(() => {
    return allUsers.filter(u => u.role === 'student');
  }, [allUsers]);

  // Colección filtrada para búsqueda en Directorio Estudiantil
  const filteredStudents = useMemo(() => {
    const term = studentSearchTerm.trim().toLowerCase();
    if (!term) return studentUsers;
    return studentUsers.filter(u => 
      (u.full_name && u.full_name.toLowerCase().includes(term)) ||
      (u.email && u.email.toLowerCase().includes(term)) ||
      (u.rut && u.rut.toLowerCase().includes(term))
    );
  }, [studentUsers, studentSearchTerm]);

  // Estados para formularios manuales (Profesor)
  const [manualFilterLevel, setManualFilterLevel] = useState('1° Año');
  const [manualAtt, setManualAtt] = useState({ module: '', date: new Date().toISOString().split('T')[0], year: ACADEMIC_YEAR_STRING });
  
  const [dailyEval, setDailyEval] = useState({ 
    academic_year: '1° Año',
    module: '', 
    date: new Date().toISOString().split('T')[0], 
    grade_attendance: '7.0', 
    grade_camera: '7.0', 
    grade_participation: '7.0'
  });
  
  const [newAnn, setNewAnn] = useState({ 
    title: '', 
    content: '', 
    type: 'info' as Announcement['type'], 
    target_type: 'all' as Announcement['target_type'], 
    target_id: '' 
  });
  const [sendEmailCopy, setSendEmailCopy] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  const [toast, setToast] = useState<{message: string, type: 'success'|'error'|'info'} | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{message: string, onConfirm: () => void} | null>(null);

  // --- LÓGICA DE INACTIVIDAD Y AHORRO DE RECURSOS ---
  const [isAppActive, setIsAppActive] = useState(true);
  const isAppActiveRef = useRef(true);
  const lastActivityRef = useRef(Date.now());
  const INACTIVITY_TIMEOUT = 180000; // 3 minutos de inactividad (ajustable)

  useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      if (!isAppActiveRef.current) {
        isAppActiveRef.current = true;
        setIsAppActive(true);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        isAppActiveRef.current = false;
        setIsAppActive(false);
      } else {
        lastActivityRef.current = Date.now();
        isAppActiveRef.current = true;
        setIsAppActive(true);
      }
    };

    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('scroll', handleActivity, { passive: true });
    window.addEventListener('click', handleActivity);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const interval = setInterval(() => {
      if (isAppActiveRef.current && Date.now() - lastActivityRef.current > INACTIVITY_TIMEOUT) {
        isAppActiveRef.current = false;
        setIsAppActive(false);
      }
    }, 30000); // Revisar cada 30 segundos

    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('scroll', handleActivity);
      window.removeEventListener('click', handleActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    applyThemeToDocument(themeMode);
  }, [themeMode]);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!confirmDialog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmDialog(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDialog]);

  const showToast = useCallback((message: string, type: 'success'|'error'|'info' = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const showConfirm = useCallback((message: string, onConfirm: () => void) => {
    setConfirmDialog({ message, onConfirm });
  }, []);

  // Scroll to top inmediato al cambiar de pestaña activa
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [activeTab]);

  // Log de cambio de pestañas
  useEffect(() => {
    if (isInitialCheckDone && !isStudentPreviewActive && user?.id && user?.full_name) {
      logUserActivity(user.id, user.full_name, 'tab_change', `Cambió a pestaña: ${activeTab}`);
    }
  }, [activeTab, user?.id, user?.full_name, isInitialCheckDone, isStudentPreviewActive]);

  const fetchUserContent = useCallback(async (userId: string, role: string) => {
    if (!userId) return;
    setIsLoadingData(true);
    try {
      const { data: prog } = await supabase.from('user_progress').select('module_id, completed').eq('user_id', userId);
      if (prog) {
        const progMap: Record<string, boolean> = {};
        prog.forEach(p => progMap[p.module_id] = p.completed);
        setProgress(progMap);
      }
      const { data: anns } = await supabase
        .from('announcements')
        .select('id, title, content, type, created_at, author, target_type, target_id')
        .order('created_at', { ascending: false })
        .limit(80);
      if (anns) setAnnouncements(anns);
      
      const roleLower = (role || '').toLowerCase();
      if (roleLower === 'student') {
        const { data: grds } = await supabase
          .from('grades')
          .select('id, user_id, subject, grade, date')
          .eq('user_id', userId)
          .order('date', { ascending: false });
        if (grds) setGrades(grds);
        const { data: pays } = await supabase
          .from('payments')
          .select('id, user_id, item_name, status, updated_at, amount, category')
          .eq('user_id', userId);
        if (pays) setPayments(pays);
        const { count } = await supabase.from('attendance').select('id', { count: 'exact', head: true }).eq('user_id', userId);
        if (count !== null) setAttendanceCount(count);
        setAllUsers([]);
      } else if (roleLower === 'teacher' || roleLower === 'admin') {
        const { data: profiles } = await supabase.from('profiles').select('*').order('full_name', { ascending: true });
        if (profiles) setAllUsers(profiles as UserProfile[]);
      } else {
        setAllUsers([]);
      }
    } catch (e) { console.error(e); } finally { setIsLoadingData(false); }
  }, []);

  useEffect(() => {
    // Pausar auto-refresh cuando el navegador está sin conexión para evitar errores de red en segundo plano
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      supabase.auth.stopAutoRefresh().catch(() => {});
    }

    const handleOffline = () => {
      supabase.auth.stopAutoRefresh().catch(() => {});
    };
    const handleOnline = () => {
      supabase.auth.startAutoRefresh().catch(() => {});
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    // Interceptor para capturar errores asíncronos de refresh token y errores transitorios de red
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const name = typeof reason === 'object' && reason ? String((reason as any).name || '') : '';
      const message = typeof reason === 'string' ? reason : reason?.message || '';
      if (
        message.includes('Refresh Token Not Found') ||
        message.includes('invalid_refresh_token') ||
        message.includes('Invalid Refresh Token')
      ) {
        event.preventDefault();
        console.warn('Refresh token no encontrado o inválido detectado. Limpiando almacenamiento local...');
        clearSupabaseSession().then(() => {
          setRealUser(null);
          setStudentPreview({ ...DEFAULT_STUDENT_PREVIEW_CONFIG });
          clearPreviewConfig();
          setIsInitialCheckDone(true);
        });
        return;
      }

      if (
        name === 'AuthRetryableFetchError' ||
        message.includes('Failed to fetch') ||
        message.includes('network_unavailable')
      ) {
        event.preventDefault();
        console.warn('Error transitorio de red en autenticación interceptado:', message || name);
      }
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    // Listener para eventos de autenticación (incluyendo recuperación)
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT') {
        setRealUser(null);
        setStudentPreview({ ...DEFAULT_STUDENT_PREVIEW_CONFIG });
        clearPreviewConfig();
        setAllUsers([]);
        setIsRecoveryMode(false);
      }
    });

    const initSession = async () => {
      if (!isSupabaseConfigured) {
        setIsInitialCheckDone(true);
        return;
      }
      try {
        const { data, error } = await supabase.auth.getSession();
        
        if (error) {
          const isRetryableNetErr =
            error.name === 'AuthRetryableFetchError' ||
            error.status === 503 ||
            (error.message || '').toLowerCase().includes('fetch') ||
            (error.message || '').toLowerCase().includes('network') ||
            (error.message || '').toLowerCase().includes('conexión');

          if (isRetryableNetErr) {
            console.warn("Conexión temporalmente no disponible al verificar sesión:", error.message);
            setIsInitialCheckDone(true);
            return;
          }

          console.warn("Sesión expirada o inválida, limpiando...", error.message);
          await clearSupabaseSession();
          setRealUser(null);
          setIsInitialCheckDone(true);
          return;
        }

        const session = data?.session;
        if (session?.user) {
          const { data: profile } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
          if (profile) {
            let userRole = String(profile.role || 'student').trim().toLowerCase() as 'student' | 'teacher' | 'admin';
            let isGeneralAdmin = Boolean((profile as any).is_general_admin);
            try {
              const meRes = await authFetch('/api/auth/me');
              if (meRes.ok) {
                const meData = await meRes.json().catch(() => ({}));
                if (typeof meData?.role === 'string' && ['student', 'teacher', 'admin'].includes(meData.role.toLowerCase())) {
                  userRole = meData.role.toLowerCase() as 'student' | 'teacher' | 'admin';
                }
                if (typeof meData?.is_general_admin === 'boolean') {
                  isGeneralAdmin = meData.is_general_admin;
                }
              }
            } catch {
              // Mantener valor leído desde perfil
            }
            setRealUser({ ...(profile as UserProfile), role: userRole, is_general_admin: isGeneralAdmin });
            fetchUserContent(session.user.id, userRole);
            if (userRole === 'student') {
              const urlParams = new URLSearchParams(window.location.search);
              if (urlParams.get('attendance')) {
                setActiveTab(TabType.ATTENDANCE);
              } else {
                setActiveTab(TabType.DASHBOARD);
              }
              logUserActivity(session.user.id, profile.full_name, 'login', 'Inicio de sesión automático (Estudiante)');
            }
            else if (userRole === 'teacher' || userRole === 'admin') {
              setActiveTab(TabType.DASHBOARD);
              logUserActivity(session.user.id, profile.full_name, 'login', `Inicio de sesión automático (${userRole === 'admin' ? 'Administrador' : 'Profesor'})`);
            }
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || '').toLowerCase();
        const isNetErr =
          err?.name === 'AuthRetryableFetchError' ||
          msg.includes('fetch') ||
          msg.includes('network') ||
          msg.includes('conexión');
        console.warn("Error al obtener sesión:", err?.message || err);
        if (!isNetErr) {
          await clearSupabaseSession();
        }
        setRealUser(null);
      } finally {
        setIsInitialCheckDone(true);
      }
    };
    initSession();

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      authListener.subscription.unsubscribe();
    };
  }, [fetchUserContent]);

  useEffect(() => {
    if (selectedStudent) {
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setSelectedStudent(null);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = 'auto';
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else {
      document.body.style.overflow = 'auto';
    }
  }, [selectedStudent]);

  const [showQuickSearch, setShowQuickSearch] = useState(false);

  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  const handleLogout = useCallback(async () => {
    setRealUser(null);
    setStudentPreview({ ...DEFAULT_STUDENT_PREVIEW_CONFIG });
    clearPreviewConfig();
    setAllUsers([]);
    setIsRecoveryMode(false);
    setShowPublicPresentation(false);
    setShowQuickSearch(false);
    await clearSupabaseSession();
  }, []);

  const sandboxData = useMemo(
    () =>
      realUser && isStudentPreviewActive
        ? buildSandboxStudentDataset(realUser.id, studentPreview, activeCycle)
        : null,
    [realUser, isStudentPreviewActive, studentPreview, activeCycle]
  );

  const effectiveGrades = sandboxData ? sandboxData.grades : grades;
  const effectivePayments = sandboxData ? sandboxData.payments : payments;
  const effectiveAttendanceCount = sandboxData ? sandboxData.attendanceCount : attendanceCount;
  const effectiveProgress = useMemo(
    () => (sandboxData ? { ...sandboxData.progress, ...sandboxProgressMap } : progress),
    [sandboxData, sandboxProgressMap, progress]
  );

  const handleUpdateStudentPreviewConfig = useCallback((patch: Partial<StudentPreviewConfig>) => {
    setStudentPreview((prev) => {
      const next = { ...prev, ...patch };
      savePreviewConfig(next);
      return next;
    });
  }, []);

  const handleToggleStudentPreview = useCallback(
    (activate?: boolean) => {
      if (!realUser || realUser.role !== 'admin') return;
      const targetActive = typeof activate === 'boolean' ? activate : !studentPreview.active;
      const nextConfig: StudentPreviewConfig = { ...studentPreview, active: targetActive };
      setStudentPreview(nextConfig);
      savePreviewConfig(nextConfig);
      setSandboxProgressMap({});

      if (targetActive) {
        if (activeTab === TabType.ADMINISTRATION || activeTab === TabType.TEACHER_PANEL) {
          setActiveTab(TabType.DASHBOARD);
        }
        showToast(`Vista Alumno de Prueba activada (${nextConfig.yearLevel}° Año)`, 'info');
      } else {
        setActiveTab(TabType.DASHBOARD);
        fetchUserContent(realUser.id, realUser.role);
        showToast('Regresaste a tu perfil Administrador', 'success');
      }
    },
    [realUser, studentPreview, activeTab, fetchUserContent, showToast]
  );

  const refreshCurrentUserFlags = useCallback(async () => {
    try {
      const meRes = await authFetch('/api/auth/me');
      if (!meRes.ok) return;
      const meData = await meRes.json().catch(() => ({}));
      setRealUser((prev) => {
        if (!prev) return prev;
        const nextRole =
          typeof meData?.role === 'string' && ['student', 'teacher', 'admin'].includes(meData.role.toLowerCase())
            ? (meData.role.toLowerCase() as 'student' | 'teacher' | 'admin')
            : prev.role;
        const nextGeneral =
          typeof meData?.is_general_admin === 'boolean' ? meData.is_general_admin : prev.is_general_admin;
        return { ...prev, role: nextRole, is_general_admin: nextGeneral };
      });
    } catch {
      // Silencioso
    }
  }, []);

  const handleManualLogin = async (role: 'student' | 'teacher' | 'admin', name: string, id: string) => {
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
    if (profile) {
      let normalizedRole = String(profile.role || role || 'student').trim().toLowerCase() as 'student' | 'teacher' | 'admin';
      let isGeneralAdmin = Boolean((profile as any).is_general_admin);
      try {
        const meRes = await authFetch('/api/auth/me');
        if (meRes.ok) {
          const meData = await meRes.json().catch(() => ({}));
          if (typeof meData?.role === 'string' && ['student', 'teacher', 'admin'].includes(meData.role.toLowerCase())) {
            normalizedRole = meData.role.toLowerCase() as 'student' | 'teacher' | 'admin';
          }
          if (typeof meData?.is_general_admin === 'boolean') {
            isGeneralAdmin = meData.is_general_admin;
          }
        }
      } catch {
        // Mantener flag de perfil
      }
      setRealUser({ ...(profile as UserProfile), role: normalizedRole, is_general_admin: isGeneralAdmin });
      fetchUserContent(id, normalizedRole);
      if (normalizedRole === 'student') {
        if (attendanceToken) {
          setActiveTab(TabType.ATTENDANCE);
        } else {
          setActiveTab(TabType.DASHBOARD);
        }
        logUserActivity(id, name, 'login', 'Inicio de sesión manual (Estudiante)');
      }
      else if (normalizedRole === 'teacher' || normalizedRole === 'admin') {
        setActiveTab(TabType.DASHBOARD);
        logUserActivity(id, name, 'login', `Inicio de sesión manual (${normalizedRole === 'admin' ? 'Administrador' : 'Profesor'})`);
      }
    }
  };

  const toggleProgress = async (moduleId: string) => {
    if (!user?.id) return;
    if (isStudentPreviewActive) {
      const currentVal = Boolean(effectiveProgress[moduleId]);
      setSandboxProgressMap((prev) => ({ ...prev, [moduleId]: !currentVal }));
      return;
    }
    const previousValue = Boolean(progress[moduleId]);
    const newValue = !previousValue;
    setProgress(prev => ({ ...prev, [moduleId]: newValue }));
    try {
      const res = await authFetch('/api/profile/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module_id: moduleId, completed: newValue }),
      });
      if (!res.ok) {
        setProgress(prev => ({ ...prev, [moduleId]: previousValue }));
      }
    } catch {
      setProgress(prev => ({ ...prev, [moduleId]: previousValue }));
    }
  };

  const loadStudentDetails = async (student: UserProfile) => {
    setSelectedStudent(student);
    setActiveDetailTab('payments');
    setIsLoadingData(true);
    try {
      const [gradesRes, attendanceRes, paymentsRes] = await Promise.all([
        supabase.from('grades').select('*').eq('user_id', student.id).order('date', { ascending: false }),
        supabase.from('attendance').select('*').eq('user_id', student.id).order('timestamp', { ascending: false }),
        supabase.from('payments').select('*').eq('user_id', student.id)
      ]);
      setStudentGrades(gradesRes.data || []);
      setStudentAttendance(attendanceRes.data || []);
      setStudentPayments(paymentsRes.data || []);
    } catch (e) { console.error(e); } finally { setIsLoadingData(false); }
  };

  const getSubjectYearStr = (subjectName: string): string => {
    if (!subjectName) return '';
    for (const [yearStr, modules] of Object.entries(MODULES_BY_YEAR)) {
      if (modules.some(m => m.toLowerCase().trim() === subjectName.toLowerCase().trim())) {
        return yearStr;
      }
    }
    const curr = CURRICULUM.find(c => c.name.toLowerCase().trim() === subjectName.toLowerCase().trim());
    if (curr) return `${curr.year}° Año`;
    return '';
  };

  const formatGradeDateStr = (dateInput?: string): string => {
    if (!dateInput) return "";
    const clean = dateInput.trim();
    let d: Date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      d = new Date(`${clean}T00:00:00.000Z`);
    } else {
      d = new Date(clean);
    }
    if (!isNaN(d.getTime())) {
      const formatted = new Intl.DateTimeFormat("es-CL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Santiago",
      }).format(d);
      return formatted.replace(/-/g, "/");
    }
    return clean;
  };

  const formatAttendanceDateStr = (dateInput?: string): string => {
    if (!dateInput) return "";
    const clean = dateInput.trim();
    const matchISO = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchISO) {
      const [, yyyy, mm, dd] = matchISO;
      return `${dd}/${mm}/${yyyy}`;
    }
    const matchDMY = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (matchDMY) {
      return matchDMY[0];
    }
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      const formatted = new Intl.DateTimeFormat("es-CL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Santiago",
      }).format(d);
      return formatted.replace(/-/g, "/");
    }
    return clean;
  };

  const handleDeleteGrade = (grade: Grade) => {
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden eliminar notas.', 'error');
      return;
    }
    const studentName = selectedStudent?.full_name || 'Estudiante';
    const formattedGrade = grade.grade.toFixed(1).replace('.', ',');
    const yearStr = getSubjectYearStr(grade.subject);
    const yearPart = yearStr ? ` (${yearStr})` : '';
    const dateFormatted = formatGradeDateStr(grade.date);

    const confirmMessage = `¿Eliminar definitivamente la nota ${formattedGrade} de ${grade.subject}${yearPart}, registrada el ${dateFormatted} para ${studentName}?`;

    showConfirm(confirmMessage, async () => {
      try {
        const resp = await authFetch(`/api/staff/grades/${encodeURIComponent(grade.id)}`, { method: 'DELETE' });
        const resJson = await resp.json().catch(() => ({}));
        if (!resp.ok || !resJson.success) {
          throw new Error(resJson.error || 'No se pudo eliminar la calificación.');
        }
        setStudentGrades(prev => prev.filter(g => g.id !== grade.id));
        showToast("Nota eliminada correctamente", "success");
      } catch (err: any) {
        showToast(`Error al eliminar nota: ${err.message || 'No se pudo eliminar'}`, "error");
      }
    });
  };

  const handleDeleteAttendance = (attendance: AttendanceRecord) => {
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden eliminar asistencias.', 'error');
      return;
    }
    const studentName = selectedStudent?.full_name || 'Estudiante';
    const rawDate = attendance.class_date || attendance.timestamp;
    const dateFormatted = formatAttendanceDateStr(rawDate);

    const confirmMessage = `¿Eliminar la asistencia de ${studentName} a ${attendance.module} del ${dateFormatted}?`;

    showConfirm(confirmMessage, async () => {
      try {
        const resp = await authFetch(`/api/staff/attendance/${encodeURIComponent(attendance.id)}`, {
          method: 'DELETE',
        });
        const resJson = await resp.json().catch(() => ({}));
        if (!resp.ok || !resJson.success) {
          throw new Error(resJson.error || 'No se pudo eliminar la asistencia.');
        }
        setStudentAttendance(prev => prev.filter(a => a.id !== attendance.id));
        showToast("Asistencia eliminada", "success");
      } catch (err: any) {
        showToast(`Error al eliminar asistencia: ${err.message || 'No se pudo eliminar'}`, "error");
      }
    });
  };

  const handleDeleteAnnouncement = (id: string) => {
    const cleanId = id.trim();
    showConfirm("¿CONFIRMAR: Eliminar este comunicado?", async () => {
      try {
        const resp = await authFetch(`/api/staff/announcements/${encodeURIComponent(cleanId)}`, {
          method: 'DELETE',
        });
        const resJson = await resp.json().catch(() => ({}));
        if (!resp.ok || !resJson.success) {
          throw new Error(resJson.error || 'No se pudo eliminar el comunicado.');
        }
        setAnnouncements(prev => prev.filter(a => a.id !== cleanId));
        showToast("Anuncio eliminado correctamente.", "success");
      } catch (error: any) {
        showToast(`No se pudo eliminar: ${error.message}`, "error");
      }
    });
  };

  const sendEmailNotification = async (
    toName: string,
    toEmail: string,
    subject: string,
    message: string,
    suppressToast: boolean = false
  ) => {
    const result = await sendClientEmailWithDetails(toName, toEmail, subject, message);
    if (!result.sent && !suppressToast) {
      showToast(
        result.missingConfig
          ? "No se pudo enviar el correo: Configuración de EmailJS incompleta en variables de entorno."
          : `Error al enviar notificación por correo: ${result.errorMessage || 'Error en el servicio'}`,
        "error"
      );
    }
    return result.sent;
  };

  const handlePreviewReport = async () => {
    if (!selectedStudent) return;
    try {
      const doc = await generateStudentReportPdf(selectedStudent, studentGrades, studentAttendance, studentPayments);
      const blobUrl = URL.createObjectURL(doc.output("blob"));
      setModalPdf({
        url: blobUrl,
        title: `Reporte Académico - ${selectedStudent.full_name}`
      });
      if (user) {
        logUserActivity(user.id, user.full_name, 'report', `Previsualizó reporte de: ${selectedStudent.full_name}`);
      }
    } catch (err) {
      console.error("Error al previsualizar reporte:", err);
      showToast("Error al generar vista previa del reporte.", "error");
    }
  };

  const handleDownloadReport = async () => {
    if (!selectedStudent) return;
    try {
      const doc = await generateStudentReportPdf(selectedStudent, studentGrades, studentAttendance, studentPayments);
      doc.save(`Reporte_${selectedStudent.full_name.replace(/\s+/g, '_')}.pdf`);
      logUserActivity(user!.id, user!.full_name, 'report', `Descargó reporte de: ${selectedStudent.full_name}`);
    } catch (err) {
      console.error("Error al descargar reporte:", err);
      showToast("Error al descargar el archivo PDF del reporte.", "error");
    }
  };

  const handleNotifyReport = async () => {
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden enviar notificaciones.', 'error');
      return;
    }
    if (!selectedStudent) {
      showToast('Selecciona un alumno para enviar la notificación.', 'error');
      return;
    }
    const email = selectedStudent.email;
    if (!email) {
      showToast(`El alumno ${selectedStudent.full_name} no tiene un correo electrónico registrado.`, 'error');
      return;
    }
    setIsSendingEmail(true);
    try {
      const message = `Hola ${selectedStudent.full_name}, tu reporte de progreso académico ha sido actualizado. Por favor, ingresa al portal en la sección 'Mi Hoja de Vida' para revisarlo.`;
      const sent = await sendEmailNotification(selectedStudent.full_name, email, "Actualización de Progreso Académico", message);
      
      if (sent) {
        showToast('Notificación enviada con éxito al alumno.', 'success');
        logUserActivity(user.id, user.full_name, 'report', `Notificó reporte a: ${selectedStudent.full_name}`);
      } else {
        throw new Error("Error al enviar el correo.");
      }
    } catch (error: any) {
      showToast(error.message || "Error al enviar la notificación.", 'error');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleUpdatePayment = async (
    month: string,
    year: number,
    newStatus: 'paid' | 'late' | 'pending',
    exactItemName?: string
  ) => {
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden modificar pagos.', 'error');
      return;
    }
    if (!selectedStudent) return;
    
    const itemName = exactItemName ? exactItemName : `${month} ${year}`;
    const itemLower = itemName.toLowerCase();
    const isMatricula = itemLower.includes('matrícula') || itemLower.includes('matricula');
    const category = isMatricula ? 'Matrícula' : 'Mensualidad';
    const yearMatch = itemName.match(/\b(20\d{2})\b/);
    const effectiveYear = yearMatch ? parseInt(yearMatch[1], 10) : year;
    const matchedMonthEntry = Object.entries(MONTH_INDICES).find(([mName]) =>
      itemLower.includes(mName.toLowerCase())
    );
    const installmentMonth = isMatricula ? null : matchedMonthEntry ? matchedMonthEntry[1] + 1 : null;
    
    // Para el detalle del comprobante usamos el nombre completo
    const fullItemName = exactItemName
      ? `${exactItemName} - ${selectedStudent.full_name}`
      : isMatricula 
        ? `Matrícula ${effectiveYear} - ${selectedStudent.full_name}`
        : `Mensualidad ${month} ${effectiveYear} - ${selectedStudent.full_name}`;
      
    const numericAmount = isMatricula ? instSettings.enrollment_fee_clp : instSettings.monthly_fee_clp;
    const nowIso = new Date().toISOString();

    const fullPayload = {
      user_id: selectedStudent.id,
      item_name: itemName,
      amount: numericAmount,
      category: category,
      academic_year: effectiveYear,
      payment_kind: isMatricula ? 'enrollment' : 'tuition',
      installment_month: installmentMonth,
      status: newStatus,
      updated_at: nowIso
    };
    
    setIsUpdatingPayment(itemName);
    let savedRecord: any = null;

    try {
      const resp = await authFetch('/api/staff/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullPayload)
      });
      const rawText = await resp.text();
      let resJson: any = {};
      try {
        resJson = rawText ? JSON.parse(rawText) : {};
      } catch {
        resJson = {};
      }
      if (!resp.ok || !resJson.success) {
        throw new Error(resJson.error || `No se pudo actualizar el pago (HTTP ${resp.status}).`);
      }
      savedRecord = resJson.data || null;

      if (Array.isArray(resJson.payments)) {
        setStudentPayments(resJson.payments);
      } else {
        const { data: refreshedPayments, error: refreshErr } = await supabase
          .from('payments')
          .select('*')
          .eq('user_id', selectedStudent.id);

        if (!refreshErr && Array.isArray(refreshedPayments) && refreshedPayments.length > 0) {
          if (savedRecord && !refreshedPayments.some(p => p.id === savedRecord.id || p.item_name === savedRecord.item_name)) {
            setStudentPayments([...refreshedPayments, savedRecord]);
          } else {
            setStudentPayments(refreshedPayments);
          }
        } else if (savedRecord) {
          setStudentPayments(prev => {
            const filtered = prev.filter(p => p.item_name !== savedRecord.item_name && p.id !== savedRecord.id);
            return [...filtered, savedRecord];
          });
        }
      }

      if (newStatus === 'paid' && sendPaymentReceipt) {
        if (!selectedStudent.email) {
          showToast(`Pago de ${itemName} registrado (el alumno no tiene correo electrónico registrado).`, 'info');
        } else {
          const studentEmail = selectedStudent.email;
          const amountStr = formatClp(isMatricula ? instSettings.enrollment_fee_clp : instSettings.monthly_fee_clp);
          const today = new Date().toLocaleDateString('es-CL');
          const receiptMessage = `
COMPROBANTE DE PAGO DIGITAL - SBL

Estimado(a) ${selectedStudent.full_name}:

Confirmamos la recepción de su pago con el siguiente detalle:

-------------------------------------
CONCEPTO      : ${fullItemName}
MONTO PAGADO  : ${amountStr}
FECHA REGISTRO: ${today}
ESTADO        : PAGADO / APROBADO
-------------------------------------
          `.trim();
          const sent = await sendEmailNotification(selectedStudent.full_name, studentEmail, `COMPROBANTE DE PAGO - ${fullItemName}`, receiptMessage);
          if (sent) {
            showToast(`Pago registrado y comprobante enviado a ${studentEmail}`, 'success');
          } else {
            showToast(`Pago de ${itemName} marcado como pagado.`, 'success');
          }
        }
      } else {
        const statusLabel = newStatus === 'paid' ? 'pagado' : newStatus === 'late' ? 'en mora' : 'pendiente';
        showToast(`${itemName} marcado como ${statusLabel}.`, 'success');
      }
    } catch (err: any) {
      console.error('Error al actualizar pago:', err);
      showToast(`Error al actualizar pago: ${err?.message || 'Error inesperado'}`, 'error');
    } finally {
      setIsUpdatingPayment(null);
    }
  };

  const handleSendPaymentReminder = async () => {
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden enviar recordatorios.', 'error');
      return;
    }
    if (!selectedStudent || !user?.full_name) return;

    if (isFeeExemptStudent(selectedStudent)) {
      showToast(`Los alumnos en modalidad ${getStudentTypeLabel(selectedStudent.student_type)} están exentos de cobros.`, 'info');
      return;
    }

    const visualSummary = getYearlyPaymentVisualGrid(
      selectedStudent,
      studentPayments,
      paymentYear,
      new Date(),
      instSettings.billing_end_month,
      instSettings.billing_end_month_by_year
    );
    const pendingMonths = visualSummary.items
      .filter(item => item.visualState === 'overdue' || item.visualState === 'current_pending')
      .map(item => item.itemLabel);

    if (pendingMonths.length === 0) {
      showToast("El alumno está al día.", 'success');
      return;
    }
    const message = `Se informa que se registra deuda pendiente en el ciclo académico ${paymentYear}: ${pendingMonths.join(', ')}. Favor regularizar.`;
    
    const resp = await authFetch('/api/staff/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RECORDATORIO DE PAGO PENDIENTE',
        content: message,
        type: 'urgent',
        target_type: 'student',
        target_id: selectedStudent.id,
      }),
    });
    const resJson = await resp.json().catch(() => ({}));

    if (resp.ok && resJson.success && resJson.announcement) {
      setAnnouncements(prev => [resJson.announcement, ...prev]);
      const emailToSend = selectedStudent.email;
      if (!emailToSend) {
        showToast("Aviso registrado en tablón (alumno sin correo electrónico registrado).", 'info');
      } else {
        setIsSendingEmail(true);
        const sent = await sendEmailNotification(selectedStudent.full_name, emailToSend, "AVISO DE COBRANZA - SBL", message);
        setIsSendingEmail(false);
        if (sent) {
          showToast(`Notificado por correo a ${emailToSend}.`, 'success');
        } else {
          showToast("Aviso guardado en el tablón del alumno.", 'success');
        }
      }
    } else {
      showToast(`Error al enviar recordatorio: ${resJson.error || 'No se pudo enviar'}`, 'error');
    }
  };

  const handleSaveDailyEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden registrar calificaciones.', 'error');
      return;
    }
    if (!selectedStudent || !dailyEval.module || isSavingGrade) return;

    const rawGrades = [
      parseFloat(String(dailyEval.grade_attendance).replace(',', '.')),
      parseFloat(String(dailyEval.grade_camera).replace(',', '.')),
      parseFloat(String(dailyEval.grade_participation).replace(',', '.'))
    ];
    if (rawGrades.some(n => isNaN(n) || n < 1.0 || n > 7.0)) {
      showToast('Todas las notas parciales deben estar en el rango válido de 1.0 a 7.0.', 'error');
      return;
    }

    const avg = rawGrades.reduce((a, b) => a + b, 0) / rawGrades.length;
    const finalGrade = parseFloat(avg.toFixed(1));
    const parsedLevel = parseInt(dailyEval.academic_year, 10) || 1;
    const parsedYear = new Date(`${dailyEval.date}T12:00:00`).getFullYear() || activeCycle;
    const targetSubject = `${dailyEval.module} (${dailyEval.academic_year})`;
    const targetNorm = normalizeSubjectName(targetSubject);

    const executeSaveGrade = async (existingGradeId?: string) => {
      setIsSavingGrade(true);
      try {
        const fullPayload = {
          user_id: selectedStudent.id,
          subject: targetSubject,
          grade: finalGrade,
          date: dailyEval.date,
          academic_year: parsedYear,
          level: parsedLevel,
          subject_name: dailyEval.module
        };

        const resp = await authFetch('/api/staff/grades', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...fullPayload,
            existing_id: existingGradeId || undefined
          })
        });
        const resJson = await resp.json().catch(() => ({}));
        if (!resp.ok || !resJson.success) {
          throw new Error(resJson.error || 'No se pudo guardar la calificación.');
        }
        const savedRow: any = resJson.data?.[0] || null;

        const { data: refreshedGrades } = await supabase
          .from('grades')
          .select('*')
          .eq('user_id', selectedStudent.id)
          .order('date', { ascending: false });

        if (Array.isArray(refreshedGrades)) {
          if (savedRow && !refreshedGrades.some(g => g.id === savedRow.id)) {
            setStudentGrades([savedRow, ...refreshedGrades]);
          } else {
            setStudentGrades(refreshedGrades);
          }
        } else if (savedRow) {
          setStudentGrades(prev => {
            const filtered = existingGradeId ? prev.filter(g => g.id !== existingGradeId) : prev;
            return [savedRow, ...filtered];
          });
        }

        showToast(
          existingGradeId ? `Nota de ${dailyEval.module} actualizada a ${finalGrade.toFixed(1)}.` : `Nota ${finalGrade.toFixed(1)} de ${dailyEval.module} guardada.`,
          'success'
        );

        void dispatchStaffEventEmail({
          targetUserId: selectedStudent.id,
          eventType: 'grade_published',
          subject: `[SBL Notas] Calificación ${existingGradeId ? 'actualizada' : 'registrada'} en ${dailyEval.module}`,
          message: `Hola ${selectedStudent.full_name || 'Estudiante'},\n\nSe ha ${existingGradeId ? 'actualizado' : 'registrado'} tu nota en "${dailyEval.module}" (${dailyEval.academic_year}): ${finalGrade.toFixed(1)} (escala 1.0 a 7.0).\n\nIngresa al Portal de Alumnos para revisar tu Hoja de Vida y promedio.`,
        });

        // Lógica de Progresión Automática
        if (!existingGradeId && selectedStudent.role === 'student') {
          const currentYear = selectedStudent.year_level ? `${selectedStudent.year_level}° Año` : '1° Año';
          const modules = MODULES_BY_YEAR[currentYear] || [];
          const currentIndex = selectedStudent.current_module_index || 0;
          
          if (dailyEval.module === modules[currentIndex]) {
            const nextIndex = currentIndex + 1;
            if (nextIndex < modules.length) {
              const progResp = await authFetch(`/api/staff/students/${encodeURIComponent(selectedStudent.id)}/module-index`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ current_module_index: nextIndex }),
              });
              if (progResp.ok) {
                setSelectedStudent(prev => (prev ? { ...prev, current_module_index: nextIndex } : prev));
                showToast(`¡Progreso! El alumno ha avanzado al módulo: ${modules[nextIndex]}`, 'info');
              }
            } else {
              showToast(`¡Felicitaciones! El alumno ha completado todos los módulos de ${currentYear}`, 'success');
            }
            if (user) fetchUserContent(user.id, user.role);
          }
        }
      } catch (err: any) {
        console.error('Error guardando nota:', err);
        showToast(`Error al guardar nota: ${err.message || 'Error inesperado'}`, 'error');
      } finally {
        setIsSavingGrade(false);
      }
    };

    // Comprobar si ya existe una calificación guardada para la misma asignatura/módulo
    const existingDuplicate = studentGrades.find(
      g =>
        normalizeSubjectName(g.subject) === targetNorm ||
        (doesSubjectMatchModule(g.subject, dailyEval.module) &&
          (g.subject.includes(dailyEval.academic_year) || !/\(\d°\s*A[nñ]o\)/i.test(g.subject)))
    );
    if (existingDuplicate) {
      showConfirm(
        `Ya existe una nota (${existingDuplicate.grade.toFixed(1)}) para ${dailyEval.module} en ${dailyEval.academic_year}. ¿Deseas reemplazarla con ${finalGrade.toFixed(1)}?`,
        () => { void executeSaveGrade(existingDuplicate.id); }
      );
      return;
    }

    await executeSaveGrade();
  };

  const handleSaveManualAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden registrar asistencias.', 'error');
      return;
    }
    if (!selectedStudent || !manualAtt.module || isSavingAttendance) return;

    const alreadyRecorded = studentAttendance.some(
      a => a.module === manualAtt.module && a.class_date === manualAtt.date
    );
    if (alreadyRecorded) {
      showToast(`Ya existe un registro de asistencia para ${manualAtt.module} en la fecha ${manualAtt.date}.`, 'info');
      return;
    }

    setIsSavingAttendance(true);
    try {
      const resp = await authFetch('/api/staff/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: selectedStudent.id,
          year: manualAtt.year,
          module: manualAtt.module,
          class_date: manualAtt.date,
          source: 'Manual',
        }),
      });
      const resJson = await resp.json().catch(() => ({}));
      if (!resp.ok || !resJson.success) {
        throw new Error(resJson.error || 'No se pudo registrar la asistencia.');
      }
      if (resJson.attendance) {
        setStudentAttendance(prev => [resJson.attendance, ...prev]);
        showToast("Asistencia registrada.", 'success');
      }
    } catch (err: any) {
      showToast(`Error al registrar asistencia: ${err.message || 'Error de conexión'}`, 'error');
    } finally {
      setIsSavingAttendance(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || (user.role !== 'teacher' && (user.role as string) !== 'admin')) {
      showToast('Acceso denegado: Solo profesores o administradores pueden crear comunicados.', 'error');
      return;
    }
    if (!newAnn.title || !newAnn.content || !user?.full_name) return;
    
    let dbTargetId = null;
    let emailTarget: { name: string; email: string } | null = null;

    if (newAnn.target_type === 'student') {
      const studentObj = allUsers.find(u => u.id === newAnn.target_id);
      if (!studentObj) return;
      dbTargetId = studentObj.id;
      if (studentObj.email) {
        emailTarget = { name: studentObj.full_name, email: studentObj.email };
      }
    }

    const resp = await authFetch('/api/staff/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newAnn.title,
        content: newAnn.content,
        type: newAnn.type,
        target_type: newAnn.target_type,
        target_id: dbTargetId,
      }),
    });
    const resJson = await resp.json().catch(() => ({}));

    if (!resp.ok || !resJson.success) {
      showToast(`No se pudo publicar el comunicado: ${resJson.error || 'Error inesperado'}`, 'error');
      return;
    }

    if (resJson.announcement) {
      setAnnouncements(prev => [resJson.announcement, ...prev]);
      let emailSummaryMsg = "Comunicado enviado.";

      if (sendEmailCopy) {
        setIsSendingEmail(true);
        if (newAnn.target_type === 'student') {
          if (emailTarget?.email) {
            const sent = await sendEmailNotification(emailTarget.name, emailTarget.email, `[SBL] ${newAnn.title}`, newAnn.content, true);
            emailSummaryMsg = sent
              ? `Comunicado publicado y enviado por correo a ${emailTarget.name}.`
              : "Comunicado publicado, pero falló el envío de la copia por correo.";
          } else {
            emailSummaryMsg = "Comunicado publicado (el alumno no tiene correo registrado).";
          }
        } else if (newAnn.target_type === 'all') {
          const recipients = allUsers
            .filter(u => u.role === 'student' && u.email)
            .map(u => ({ name: u.full_name, email: u.email! }));
          const results = await Promise.all(
            recipients.map(r => sendEmailNotification(r.name, r.email, `[SBL] ${newAnn.title}`, newAnn.content, true))
          );
          const sentCount = results.filter(Boolean).length;
          const failCount = results.length - sentCount;
          emailSummaryMsg =
            failCount === 0
              ? `Comunicado enviado con copia por correo a ${sentCount} estudiante(s).`
              : `Comunicado publicado. Correos enviados: ${sentCount}; fallidos: ${failCount}.`;
        }
        setIsSendingEmail(false);
      }

      if (newAnn.target_type === 'all') {
        pushNotificationService
          .sendStaffBroadcast({
            title: newAnn.title.trim(),
            message: newAnn.content.trim().slice(0, 200),
            audience: 'all',
            tab: 'announcements',
            category: 'announcements',
          })
          .catch(() => {});
      }

      setNewAnn({ title: '', content: '', type: 'info', target_type: 'all', target_id: '' });
      setSendEmailCopy(false);
      showToast(emailSummaryMsg, 'success');
    }
  };

  const isStaffUser = user?.role === 'teacher' || user?.role === 'admin';

  const applyPlaylistOverride = useCallback(
    (yearLevel: number, list: typeof YEAR1_CLASSES) => {
      const filteredByCycle = list.filter((c) => !c.cycle || c.cycle === classCycle);
      return filteredByCycle.map((c) => {
        const catalogEntry = playlistCatalog[c.id];
        if (catalogEntry) {
          return {
            ...c,
            playlistUrl: catalogEntry.accessible ? catalogEntry.playlistUrl : '',
            isReleased: catalogEntry.isReleased,
            accessible: catalogEntry.accessible,
            lockReason: catalogEntry.lockReason,
          };
        }
        // Seguridad: para alumnos, no exponer playlists base antes de cargar la autorización del servidor
        if (!isStaffUser) {
          return {
            ...c,
            playlistUrl: '',
            isReleased: false,
            accessible: false,
            lockReason: 'other_year' as const,
          };
        }
        return { ...c, isReleased: true, accessible: true };
      });
    },
    [classCycle, playlistCatalog, isStaffUser, user?.current_group_level, user?.year_level, playlistsLoaded]
  );

  const filteredClassesByYear = useMemo(() => {
    const headerBorderPalette = ['border-b-[#fad02c]', 'border-b-[#10b981]', 'border-b-[#f97316]', 'border-b-[#0a3352]'];

    if (playlistsLoaded) {
      const grouped: Record<number, typeof YEAR1_CLASSES> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
      const dynamicList = Object.values(playlistCatalog).filter((m) => {
        if (m.academic_year !== null && m.academic_year !== undefined) {
          return m.academic_year === classCycle;
        }
        return classCycle <= 2026;
      });

      dynamicList.sort((a, b) => {
        const sA = a.sortOrder ?? 999;
        const sB = b.sortOrder ?? 999;
        if (sA !== sB) return sA - sB;
        return a.title.localeCompare(b.title, 'es');
      });

      for (const m of dynamicList) {
        const yr = Number(m.year_level) || 1;
        if (!grouped[yr]) grouped[yr] = [];
        const idx = grouped[yr].length;
        grouped[yr].push({
          id: m.id,
          title: m.title,
          description: m.description || 'Clase oficial del seminario.',
          playlistUrl: m.accessible ? m.playlistUrl : '',
          icon: m.icon || 'fa-play-circle',
          headerClass: headerBorderPalette[idx % headerBorderPalette.length],
          cycle: m.academic_year ?? null,
          yearLevel: yr,
          isCustom: m.isCustom,
          isReleased: m.isReleased,
          accessible: m.accessible,
          lockReason: m.lockReason,
        });
      }

      return {
        y1: grouped[1],
        y2: grouped[2],
        y3: grouped[3],
        y4: grouped[4],
        y5: grouped[5],
        y6: grouped[6],
      };
    }

    return {
      y1: applyPlaylistOverride(1, YEAR1_CLASSES),
      y2: applyPlaylistOverride(2, YEAR2_CLASSES),
      y3: applyPlaylistOverride(3, YEAR3_CLASSES),
      y4: applyPlaylistOverride(4, YEAR4_CLASSES),
      y5: applyPlaylistOverride(5, YEAR5_CLASSES),
      y6: applyPlaylistOverride(6, YEAR6_CLASSES),
    };
  }, [playlistsLoaded, playlistCatalog, classCycle, applyPlaylistOverride]);

  const visibleClassYears = useMemo(() => {
    const allYears = [
      { year: 1, title: '1° Año', classes: filteredClassesByYear.y1 },
      { year: 2, title: '2° Año', classes: filteredClassesByYear.y2 },
      { year: 3, title: '3° Año', classes: filteredClassesByYear.y3 },
      { year: 4, title: '4° Año', classes: filteredClassesByYear.y4 },
      { year: 5, title: '5° Año', classes: filteredClassesByYear.y5 },
      { year: 6, title: '6° Año', classes: filteredClassesByYear.y6 },
    ];
    if (isStaffUser) {
      return allYears.filter((entry) => entry.classes.length > 0);
    }

    const studentYear =
      viewerClassAccess?.studentYear || Number(user?.current_group_level || user?.year_level) || 1;
    const unlockedYears = viewerClassAccess?.unlockedYears || (Array.isArray(user?.unlocked_years) ? user.unlocked_years : []);
    const unlockedModules = viewerClassAccess?.unlockedModules || (Array.isArray(user?.unlocked_modules) ? user.unlocked_modules : []);

    return allYears
      .map((entry) => {
        const isBaseOrUnlockedYear = entry.year === studentYear || unlockedYears.includes(entry.year);
        const visibleModules = entry.classes.filter((m) => {
          const isExplicit = unlockedModules.includes(m.id);
          if (isExplicit) return true;
          if (!isBaseOrUnlockedYear) return false;
          return m.isReleased !== false;
        });
        if (visibleModules.length > 0) {
          return { ...entry, classes: visibleModules };
        }
        return null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [filteredClassesByYear, isStaffUser, viewerClassAccess, user?.current_group_level, user?.year_level, user?.unlocked_years, user?.unlocked_modules]);

  const activeStudentModuleName = useMemo(() => {
    if (!user || user.role !== 'student') return null;
    return getStudentCurrentModuleGradeSummary(user, effectiveGrades).currentModuleName;
  }, [user, effectiveGrades]);

  const renderContent = () => {
    if (isLoadingData && activeTab !== TabType.TEACHER_PANEL && activeTab !== TabType.BIBLE && activeTab !== TabType.PRAYER_WALL) {
      return <PortalSectionSkeleton label="Preparando el salón y tus datos académicos..." />;
    }
    
    switch (activeTab) {
      case TabType.DASHBOARD:
        return (
          <DashboardSection
            user={user}
            announcements={announcements}
            grades={effectiveGrades}
            payments={effectivePayments}
            allUsers={isStudentPreviewActive ? [] : allUsers}
            progress={effectiveProgress}
            attendanceCount={effectiveAttendanceCount}
            setActiveTab={setActiveTab}
            onOpenBibleChapter={(chId) => {
              setBibleTargetChapter(chId);
              setActiveTab(TabType.BIBLE);
            }}
          />
        );
      case TabType.RECORDED_CLASSES: {
        const recordedHdr = cms.portal.sectionHeaders?.[TabType.RECORDED_CLASSES];
        return (
          <div className="space-y-6">
            {recordedHdr && (recordedHdr.eyebrow || recordedHdr.title || recordedHdr.subtitle) && (
              <div className="space-y-1">
                {recordedHdr.eyebrow && (
                  <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
                    {recordedHdr.eyebrow}
                  </p>
                )}
                {recordedHdr.title && (
                  <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
                    {recordedHdr.title}
                  </h2>
                )}
                {recordedHdr.subtitle && (
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
                    {recordedHdr.subtitle}
                  </p>
                )}
              </div>
            )}
            {/* Selector de Ciclo Académico Aurora Glass */}
            <div className="flex flex-col items-center gap-3 mb-2">
              {availableCycles.length > 0 && (
                <div className="sbl-glass p-1.5 rounded-2xl flex flex-wrap justify-center gap-1.5">
                  {availableCycles.map((cycleObj) => (
                    <button
                      key={cycleObj.year}
                      onClick={() => setClassCycle(cycleObj.year)}
                      className={`px-6 sm:px-7 py-3 rounded-xl font-black text-sm transition-all flex items-center gap-2 cursor-pointer sbl-focus-ring ${
                        classCycle === cycleObj.year 
                          ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#040c18] shadow-md' 
                          : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                      }`}
                    >
                      <i className={`fa-solid ${cycleObj.year === activeCycle ? 'fa-star text-[#fad02c] dark:text-[#040c18]' : 'fa-history'}`}></i>
                      <span>{cycleObj.label || `Ciclo ${cycleObj.year}`}</span>
                      {isStaffUser && !cycleObj.is_visible && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-700 dark:text-rose-200 text-[10px] font-black uppercase">
                          Oculto
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {!isStaffUser && availableCycles.length > 0 && (
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">
                  Mostrando las clases habilitadas para tu nivel ({viewerClassAccess?.studentYear || user?.current_group_level || user?.year_level || 1}° Año)
                  {(viewerClassAccess?.unlockedYears?.length || 0) > 0 || (viewerClassAccess?.unlockedModules?.length || 0) > 0
                    ? ' y tus módulos adicionales liberados por administración.'
                    : '.'}
                </p>
              )}
            </div>

            {!playlistsLoaded && !isStaffUser ? (
              <SectionLoadingFallback />
            ) : availableCycles.length === 0 ? (
              <div className="sbl-panel rounded-3xl p-10 text-center space-y-2">
                <p className="font-black text-lg text-slate-900 dark:text-white">
                  No hay ciclos de clases visibles en este momento
                </p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  La administración habilitará las próximas clases grabadas pronto.
                </p>
              </div>
            ) : visibleClassYears.length === 0 ? (
              <div className="sbl-panel rounded-3xl p-10 text-center space-y-2">
                <p className="font-black text-lg text-slate-900 dark:text-white">
                  Aún no hay clases liberadas para el Ciclo {classCycle}
                </p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {isStaffUser
                    ? `Puedes agregar o liberar clases para el Ciclo ${classCycle} desde Administración → Playlists.`
                    : 'Cuando tu docente o administración libere los módulos de este ciclo, aparecerán aquí automáticamente.'}
                </p>
              </div>
            ) : (
              visibleClassYears.map((yr) => (
                <ClassSection
                  key={yr.year}
                  user={user}
                  title={yr.title}
                  classes={yr.classes}
                  progress={effectiveProgress}
                  toggleProgress={toggleProgress}
                  isStaff={isStaffUser}
                />
              ))
            )}
          </div>
        );
      }
      case TabType.ANNOUNCEMENTS: return <AnnouncementsSection announcements={announcements} isTeacher={user?.role === 'teacher' || user?.role === 'admin'} currentUserName={user?.full_name} currentUserId={user?.id} allUsers={allUsers} onDelete={handleDeleteAnnouncement} />;
      case TabType.CALENDAR: return <CalendarSection announcements={announcements} isTeacher={user?.role === 'teacher' || user?.role === 'admin'} currentUser={user?.full_name || 'Profesor'} studentYearLevel={user?.current_group_level || user?.year_level || null} onRefresh={() => fetchUserContent(user!.id!, user!.role!)} />;
      case TabType.BIBLE:
        return (
          <BibleSection
            user={user}
            currentModuleName={activeStudentModuleName}
            initialChapterId={bibleTargetChapter}
            onClearInitialChapter={() => setBibleTargetChapter(null)}
          />
        );
      case TabType.PRAYER_WALL:
        return <PrayerWallSection user={user} />;
      case TabType.DOCUMENTS: return <DocumentSection user={user} onOpenPdf={(url, title) => setModalPdf({ url, title })} />;
      case TabType.TRANSFER: return <TransferSection user={user} />;
      case TabType.TOOLS: return <ToolsSection />;
      case TabType.ATTENDANCE: return <AttendanceSection user={user} attendanceToken={attendanceToken} onClearToken={clearAttendanceToken} onJustifyAbsence={handleOpenJustifyAbsence} />;
      case TabType.CERTIFICATES: return <CertificatesSection user={user || {role: 'student'}} grades={effectiveGrades} payments={effectivePayments} allUsers={isStudentPreviewActive ? [] : allUsers} />;
      case TabType.ACADEMIC_PROGRESS: return <AcademicProgress grades={effectiveGrades} studentYear={user?.current_group_level || user?.year_level || null} />;
      case TabType.LIBRARY: return <Library user={user} onOpenPdf={(url, title) => setModalPdf({ url, title })} />;
      case TabType.MY_GRADES: return <HojaDeVida student={user || {}} grades={effectiveGrades} payments={effectivePayments} attendanceCount={effectiveAttendanceCount} announcements={announcements} setActiveTab={setActiveTab} onJustifyAbsence={handleOpenJustifyAbsence} progress={effectiveProgress} />;
      case TabType.REQUESTS: return <RequestsSection user={user} initialDraft={justifyDraft} onClearDraft={() => setJustifyDraft(null)} />;
      case TabType.COMMUNITY: return <CommunitySection user={user} unreadByChannel={unreadByChannel} onOpenPrayerWall={() => setActiveTab(TabType.PRAYER_WALL)} />;
      case TabType.ADMINISTRATION: return (
        <AdminSection 
          allUsers={allUsers} 
          onRefreshUsers={() => fetchUserContent(user!.id, user!.role)} 
          initialEditingUser={adminEditingUser}
          onClearInitialEditingUser={() => setAdminEditingUser(null)}
          currentUserRole={(String(user?.role || 'teacher').toLowerCase() as 'student' | 'teacher' | 'admin')}
          currentUserId={user?.id}
          currentUserIsGeneralAdmin={Boolean(String(user?.role || '').toLowerCase() === 'admin' && user?.is_general_admin)}
          onGeneralAdminClaimed={refreshCurrentUserFlags}
          onPlaylistsUpdated={refreshDynamicPlaylists}
        />
      );
      case TabType.TEACHER_PANEL:
        return (
          <div className="animate-scale-up space-y-8 pb-20">
            {/* Toggle de Vistas Profesor Aurora Glass */}
            <div className="flex justify-center mb-6">
              <div className="sbl-glass p-2 rounded-2xl flex flex-wrap justify-center gap-2">
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('individual')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'individual' 
                      ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <i className="fa-solid fa-user-gear"></i> <span>Gestión Individual</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('mass')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'mass' 
                      ? 'bg-emerald-600 text-white shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <i className="fa-solid fa-table"></i> <span>Planilla Masiva</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('stats')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'stats' 
                      ? 'bg-cyan-600 dark:bg-sky-400 text-white dark:text-[#040c18] shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" /> <span>Estadísticas de Uso</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('attendance')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'attendance' 
                      ? 'bg-indigo-600 text-white shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <i className="fa-solid fa-calendar-check"></i> <span>Asistencia Maestro</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('radar')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'radar' 
                      ? 'bg-rose-600 text-white shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" /> <span>Radar de Retención</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTeacherViewMode('requests')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'requests' 
                      ? 'bg-amber-500 text-[#040c18] shadow-md' 
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <FileCheck2 className="w-4 h-4" /> <span>Solicitudes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTeacherViewMode('reminders')}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center gap-2 sbl-focus-ring cursor-pointer ${
                    teacherViewMode === 'reminders'
                      ? 'bg-sky-600 text-white shadow-md'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <Mail className="w-4 h-4" /> <span>Recordatorio Masivo</span>
                </button>
              </div>
            </div>

            {teacherViewMode === 'mass' ? (
              <TeacherMassGrades allUsers={allUsers} modulesByYear={MODULES_BY_YEAR} />
            ) : teacherViewMode === 'stats' ? (
              <UsageStats />
            ) : teacherViewMode === 'attendance' ? (
              <AttendanceMaster allUsers={allUsers} />
            ) : teacherViewMode === 'radar' ? (
              <RetentionRadar
                allUsers={allUsers}
                currentUserName={user?.full_name}
                onOpenStudentFile={(student) => loadStudentDetails(student)}
              />
            ) : teacherViewMode === 'requests' ? (
              <RequestsSection user={user} />
            ) : teacherViewMode === 'reminders' ? (
              <TeacherMassReminderPanel
                allUsers={allUsers}
                currentUserName={user?.full_name}
                onAnnouncementPublished={() => fetchUserContent(user!.id!, user!.role!)}
              />
            ) : (
              <>
                {/* --- VISTA INDIVIDUAL (Canal de Comunicación) --- */}
                <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10 border border-slate-200/80 dark:border-white/10 shadow-md space-y-6">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-200/60 dark:border-slate-800">
                    <div className="space-y-1">
                      <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-[#0a3352] dark:text-[#fad02c]">
                        Mensajería Institucional
                      </p>
                      <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#0a3352] flex items-center justify-center shadow-xs shrink-0">
                          <i className="fa-solid fa-envelope-open-text text-lg"></i>
                        </div>
                        Canal de Comunicación
                      </h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                        Emite comunicados generales o mensajes directos a alumnos con copia opcional por correo.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleCreateAnnouncement} className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor="announcement-title" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                          Asunto del Mensaje
                        </label>
                        <input 
                          id="announcement-title"
                          required 
                          type="text" 
                          placeholder="Ej: Aviso de Examen, Recordatorio..." 
                          className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white sbl-focus-ring" 
                          value={newAnn.title} 
                          onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })} 
                        />
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="announcement-target-type" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                            Alcance
                          </label>
                          <select 
                            id="announcement-target-type"
                            required 
                            className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white cursor-pointer sbl-focus-ring" 
                            value={newAnn.target_type} 
                            onChange={(e) => { 
                              const type = e.target.value as any; 
                              setNewAnn({ ...newAnn, target_type: type, target_id: '' }); 
                            }}
                          >
                            <option value="all">📢 A Todos</option>
                            <option value="student">👤 Un Alumno</option>
                          </select>
                        </div>

                        {newAnn.target_type === 'student' ? (
                          <div className="space-y-1.5">
                            <label htmlFor="announcement-target-student" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                              Elige Alumno
                            </label>
                            <select 
                              id="announcement-target-student"
                              required 
                              className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white cursor-pointer sbl-focus-ring" 
                              value={newAnn.target_id} 
                              onChange={(e) => setNewAnn({ ...newAnn, target_id: e.target.value })} 
                            >
                              <option value="">Seleccionar alumno...</option>
                              {studentUsers.map(u => (
                                <option key={u.id} value={u.id}>
                                  {u.full_name} {u.email ? '' : '(⚠ Sin Email)'}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <label htmlFor="announcement-priority-general" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                              Prioridad
                            </label>
                            <select 
                              id="announcement-priority-general"
                              required 
                              className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white cursor-pointer sbl-focus-ring" 
                              value={newAnn.type} 
                              onChange={(e) => setNewAnn({ ...newAnn, type: e.target.value as any })}
                            >
                              <option value="info">🔵 Informativo</option>
                              <option value="reminder">🟠 Recordatorio</option>
                              <option value="urgent">🔴 Urgente / Alerta</option>
                            </select>
                          </div>
                        )}
                      </div>
                      
                      {newAnn.target_type === 'student' && (
                        <div className="space-y-1.5">
                          <label htmlFor="announcement-priority-individual" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                            Prioridad
                          </label>
                          <select 
                            id="announcement-priority-individual"
                            required 
                            className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white cursor-pointer sbl-focus-ring" 
                            value={newAnn.type} 
                            onChange={(e) => setNewAnn({ ...newAnn, type: e.target.value as any })}
                          >
                            <option value="info">🔵 Informativo</option>
                            <option value="reminder">🟠 Recordatorio</option>
                            <option value="urgent">🔴 Urgente / Alerta</option>
                          </select>
                        </div>
                      )}

                      <div className="flex items-center gap-3 bg-slate-100/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-700/80 mt-2">
                        <input 
                          type="checkbox" 
                          id="sendEmailCopy" 
                          checked={sendEmailCopy} 
                          onChange={(e) => setSendEmailCopy(e.target.checked)} 
                          className="w-4 h-4 rounded-md accent-[#0a3352] dark:accent-[#fad02c] cursor-pointer" 
                        />
                        <label htmlFor="sendEmailCopy" className="text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none flex items-center gap-2">
                          <i className="fa-solid fa-paper-plane text-[#0a3352] dark:text-[#fad02c]" aria-hidden="true"></i> 
                          <span>Enviar copia REAL por email (EmailJS)</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5 flex flex-col">
                      <label htmlFor="announcement-content" className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                        Contenido del Comunicado
                      </label>
                      <textarea 
                        id="announcement-content"
                        required 
                        placeholder="Escribe el mensaje aquí..." 
                        className="w-full px-4 py-3 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-bold resize-none outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white flex-grow min-h-[140px] sbl-focus-ring" 
                        value={newAnn.content} 
                        onChange={(e) => setNewAnn({ ...newAnn, content: e.target.value })}
                      />
                    </div>

                    <div className="md:col-span-2 flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                      <div role="status" aria-live="polite" className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                        {isSendingEmail ? 'Enviando comunicado y despachando notificación...' : ''}
                      </div>
                      <button 
                        type="submit" 
                        disabled={isSendingEmail} 
                        className="w-full sm:w-auto bg-[#10b981] hover:bg-[#059669] text-white px-10 py-3.5 rounded-xl font-black text-xs uppercase tracking-wider shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                      >
                        {isSendingEmail && <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>}
                        <span>{isSendingEmail ? 'ENVIANDO...' : 'ENVIAR COMUNICADO'}</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* --- DIRECTORIO ESTUDIANTIL --- */}
                <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10 border border-slate-200/80 dark:border-white/10 shadow-md space-y-6">
                  {/* Encabezado y Barra de Búsqueda */}
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-6 border-b border-slate-200/60 dark:border-slate-800">
                    <div className="space-y-1">
                      <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-[#0a3352] dark:text-[#fad02c]">
                        Nómina Académica
                      </p>
                      <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#0a3352] flex items-center justify-center shadow-xs shrink-0">
                          <Users className="w-5 h-5" aria-hidden="true" />
                        </div>
                        Directorio Estudiantil
                      </h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                        Gestión individual de ficha académica, calificaciones y tesorería de cada estudiante.
                      </p>
                    </div>
                    
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
                      {/* Input de Búsqueda */}
                      <div className="relative min-w-[260px] sm:min-w-[300px]">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                        <input 
                          id="search-student-dir"
                          type="text" 
                          placeholder="Buscar por nombre, email o RUT..." 
                          aria-label="Buscar alumno por nombre, email o RUT"
                          className="w-full pl-10 pr-9 py-2.5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs font-bold outline-none focus:border-[#0a3352] dark:focus:border-[#fad02c] text-slate-800 dark:text-white sbl-focus-ring" 
                          value={studentSearchTerm}
                          onChange={(e) => setStudentSearchTerm(e.target.value)}
                        />
                        {studentSearchTerm && (
                          <button 
                            type="button"
                            onClick={() => setStudentSearchTerm('')}
                            aria-label="Limpiar búsqueda de alumnos"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                          >
                            <i className="fa-solid fa-circle-xmark text-xs" aria-hidden="true"></i>
                          </button>
                        )}
                      </div>

                      <span className="bg-[#0a3352]/10 dark:bg-[#fad02c]/10 text-[#0a3352] dark:text-[#fad02c] px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-center whitespace-nowrap">
                        {studentUsers.length} {studentUsers.length === 1 ? 'Alumno Activo' : 'Alumnos Activos'}
                      </span>
                    </div>
                  </div>

                  {/* Vista Tabla Desktop */}
                  <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800/80">
                    <table className="w-full text-left border-collapse" aria-label="Directorio de Estudiantes Activos">
                      <thead>
                        <tr className="bg-slate-100/70 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest whitespace-nowrap">
                          <th scope="col" className="px-6 py-4">Estudiante</th>
                          <th scope="col" className="px-6 py-4">Nivel / Rol</th>
                          <th scope="col" className="px-6 py-4">Identificación</th>
                          <th scope="col" className="px-6 py-4 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                        {filteredStudents.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-500/5 dark:hover:bg-white/5 transition-colors group">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3.5">
                                <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#0a3352] flex items-center justify-center font-black text-sm shadow-2xs shrink-0">
                                  {u.full_name ? u.full_name[0].toUpperCase() : '?'}
                                </div>
                                <div className="min-w-0">
                                  <span className="font-black text-[#0a3352] dark:text-white block text-sm group-hover:text-blue-600 dark:group-hover:text-[#fad02c] transition-colors">
                                    {u.full_name}
                                  </span>
                                  <span className="text-xs text-slate-400 dark:text-slate-500 font-medium block break-all">
                                    {u.email || 'Sin correo registrado'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
                                {u.year_level ? `${u.year_level}° Año` : 'Estudiante'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-xs font-mono text-slate-500 dark:text-slate-400">
                              {u.rut || '—'}
                            </td>
                            <td className="px-6 py-4 text-right whitespace-nowrap">
                              <button 
                                type="button"
                                onClick={() => loadStudentDetails(u)} 
                                aria-label={`Gestionar perfil académico de ${u.full_name}`}
                                className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#0a3352] px-5 py-2.5 rounded-xl text-xs font-black hover:bg-[#0d4168] dark:hover:bg-[#e5bd20] transition-all shadow-xs active:scale-95 sbl-focus-ring cursor-pointer"
                              >
                                GESTIONAR
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Vista Cards Móvil */}
                  <div className="grid grid-cols-1 gap-3 sm:gap-4 md:hidden">
                    {filteredStudents.map((u) => (
                      <div key={u.id} className="sbl-glass rounded-2xl p-4 border border-slate-200/80 dark:border-white/10 shadow-2xs space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#0a3352] flex items-center justify-center font-black text-base shadow-xs shrink-0">
                            {u.full_name ? u.full_name[0].toUpperCase() : '?'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="font-black text-[#0a3352] dark:text-white block text-sm truncate">
                              {u.full_name}
                            </span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium block break-all">
                              {u.email || 'Sin correo registrado'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-200/60 dark:border-slate-800">
                          <span className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider">
                            {u.year_level ? `${u.year_level}° Año` : 'Estudiante'}
                          </span>
                          <button 
                            type="button"
                            onClick={() => loadStudentDetails(u)} 
                            aria-label={`Gestionar perfil académico de ${u.full_name}`}
                            className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#0a3352] px-4 py-2 rounded-xl text-xs font-black hover:bg-[#0d4168] dark:hover:bg-[#e5bd20] transition-all shadow-xs active:scale-95 sbl-focus-ring cursor-pointer"
                          >
                            GESTIONAR PERFIL
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Empty state si no hay coincidencias */}
                  {filteredStudents.length === 0 && (
                    <div className="text-center py-12 px-4 space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                        <Search className="w-6 h-6" aria-hidden="true" />
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 font-bold text-sm">
                        {studentSearchTerm 
                          ? `No se encontraron alumnos con el criterio "${studentSearchTerm}".`
                          : 'No hay alumnos registrados en el sistema.'}
                      </p>
                      {studentSearchTerm && (
                        <button 
                          type="button"
                          onClick={() => setStudentSearchTerm('')}
                          className="text-xs font-black text-[#0a3352] dark:text-[#fad02c] hover:underline cursor-pointer"
                        >
                          Limpiar búsqueda
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        );
      default: return null;
    }
  };

  if (verificationCode) {
    return (
      <Suspense fallback={<SectionLoadingFallback />}>
        <CertificateVerificationPage
          code={verificationCode}
          onClose={() => setVerificationCode(null)}
        />
      </Suspense>
    );
  }

  if (!isKnownAppPath(currentPathname)) {
    return (
      <NotFoundPage
        requestedPath={currentPathname}
        isAuthenticated={Boolean(user)}
        onGoHome={() => {
          window.history.pushState({}, '', '/');
          setCurrentPathname('/');
        }}
      />
    );
  }

  if (!isInitialCheckDone) {
    return <FullscreenBookLoader />;
  }

  if (isRecoveryMode) {
    return (
      <div className="min-h-screen flex flex-col sbl-page-shell">
        <Header />
        <ResetPassword onSuccess={() => { setIsRecoveryMode(false); showToast("Contraseña actualizada. Ya puedes usar tu cuenta.", "success"); }} />
      </div>
    );
  }

  const isCurrentUserGeneralAdmin = Boolean(realUser?.role === 'admin' && realUser?.is_general_admin);

  if (instSettings.maintenance_mode === true && !isCurrentUserGeneralAdmin) {
    return (
      <MaintenanceScreen
        settings={instSettings}
        onGeneralAdminLogin={handleManualLogin}
        blockedNonGeneralAdmin={Boolean(user)}
        blockedUserName={user?.full_name}
        onLogoutBlockedUser={handleLogout}
      />
    );
  }

  if (!user) {
    return (
      <>
        {!isSupabaseConfigured && (
          <div className="bg-amber-500 text-[#040c18] px-4 py-2.5 text-center text-xs sm:text-sm font-extrabold border-b border-amber-600/30">
            Faltan variables públicas de Supabase (<code className="font-mono">VITE_SUPABASE_URL</code> y <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> sin marcar &ldquo;Sensitive&rdquo;). Agrégalas en Vercel y ejecuta un <strong>Redeploy</strong>.
          </div>
        )}
        <Login 
          onLogin={handleManualLogin} 
          isDarkMode={isDarkMode} 
          onToggleDarkMode={() => setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'))}
          themeMode={themeMode}
          onChangeThemeMode={setThemeMode}
        />
      </>
    );
  }

  if (showPublicPresentation) {
    return (
      <Login
        onLogin={handleManualLogin}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'))}
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        isAuthenticatedPreview={true}
        onReturnToPortal={() => setShowPublicPresentation(false)}
        userDisplayName={user.full_name}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col sbl-page-shell selection:bg-[#fad02c] selection:text-[#040c18] relative">
      {/* Capa Ambiental Aurora Boreal / Crepúsculo GPU-only + Filigrana Monumental SBL */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className={`sbl-aurora-ribbon-a absolute -top-32 -left-24 w-[36rem] h-[36rem] rounded-full blur-3xl ${
            themeMode === 'sunset'
              ? 'bg-gradient-to-br from-orange-500/24 via-amber-400/14 to-transparent'
              : 'bg-gradient-to-br from-cyan-400/20 via-sky-500/12 to-transparent dark:from-cyan-400/24 dark:via-blue-600/16'
          }`}
        ></div>
        <div
          className={`sbl-aurora-ribbon-b absolute top-1/4 -right-28 w-[34rem] h-[34rem] rounded-full blur-3xl ${
            themeMode === 'sunset'
              ? 'bg-gradient-to-bl from-rose-500/22 via-fuchsia-700/14 to-transparent'
              : 'bg-gradient-to-bl from-blue-500/16 via-teal-400/12 to-transparent dark:from-blue-600/22 dark:via-teal-400/14'
          }`}
        ></div>
        <div
          className={`absolute -bottom-24 left-1/4 w-[30rem] h-[30rem] rounded-full blur-3xl ${
            themeMode === 'sunset'
              ? 'bg-gradient-to-tr from-amber-400/16 via-rose-500/10 to-transparent'
              : 'bg-gradient-to-tr from-emerald-400/10 via-amber-400/8 to-transparent dark:from-emerald-500/14 dark:via-[#fad02c]/10'
          }`}
        ></div>
        <SblWatermarkBackground />
      </div>

      <TabNavigation 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        userRole={user.role} 
        unreadChatCount={unreadChatCount}
      />
      
      <div className="flex-grow flex flex-col min-w-0 pb-[calc(6.5rem+env(safe-area-inset-bottom,16px))] sm:pb-[calc(7.5rem+env(safe-area-inset-bottom,16px))] relative z-10">
        <Header />
        
        <main className={`container mx-auto flex-grow ${
          activeTab === TabType.COMMUNITY
            ? 'max-w-[1440px] px-2 sm:px-4 md:px-6 py-2 md:py-4'
            : 'max-w-7xl px-4 py-4 md:py-6'
        }`}>
          {instSettings.maintenance_mode === true && isCurrentUserGeneralAdmin && (
            <div className="mb-4 p-3.5 sm:px-5 rounded-2xl bg-rose-600 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-bold">
                <i className="fa-solid fa-triangle-exclamation text-[#fad02c] text-sm shrink-0" aria-hidden="true"></i>
                <span>
                  Modo Mantención Activo: la web está restringida al mundo. Solo tú como Administrador General puedes acceder al portal.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab(TabType.ADMINISTRATION)}
                className="px-3.5 py-1.5 rounded-xl bg-[#fad02c] text-[#040c18] font-black text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Gestionar Mantención
              </button>
            </div>
          )}

          {isStudentPreviewActive && (
            <div className="mb-4 p-3.5 sm:px-5 rounded-2xl sbl-glass border border-cyan-500/40 dark:border-[#fad02c]/45 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3 animate-fade-in">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-cyan-600 dark:bg-[#fad02c] text-white dark:text-[#041423] flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      Modo Prueba: Alumno Ficticio ({studentPreview.yearLevel}° Año)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-sky-900 dark:text-[#fad02c] text-[10px] font-black uppercase">
                      Sin afectar tu cuenta real
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Estás viendo todo el portal exactamente como lo ve un estudiante. Cambia el nivel o vuelve a tu perfil Administrador cuando quieras.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 sbl-card-inner p-1 rounded-xl">
                  {[1, 2, 3, 4, 5, 6].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => handleUpdateStudentPreviewConfig({ yearLevel: yr })}
                      className={`px-2 py-1 rounded-lg text-[11px] font-black sbl-tabular transition-all cursor-pointer ${
                        studentPreview.yearLevel === yr
                          ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-cyan-500/10'
                      }`}
                    >
                      {yr}°
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Tipo de alumno de prueba"
                  value={studentPreview.studentType}
                  onChange={(e) =>
                    handleUpdateStudentPreviewConfig({
                      studentType: e.target.value as StudentPreviewConfig['studentType'],
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl sbl-input-glass text-[11px] font-bold outline-none cursor-pointer"
                >
                  <option value="regular">Regular</option>
                  <option value="auditor">Oyente</option>
                  <option value="graduate">Graduado</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateStudentPreviewConfig({
                      simulateDemoData: !studentPreview.simulateDemoData,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                    studentPreview.simulateDemoData
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                      : 'sbl-card-inner text-slate-600 dark:text-slate-300'
                  }`}
                  title="Alternar entre notas/pagos de ejemplo o perfil vacío"
                >
                  {studentPreview.simulateDemoData ? 'Datos ejemplo: Sí' : 'Datos ejemplo: No'}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleStudentPreview(false)}
                  className="px-3.5 py-2 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer sbl-focus-ring"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Volver a Administrador</span>
                </button>
              </div>
            </div>
          )}

          {/* Barra Aurora Glass de Perfil y Acciones Rápidas */}
          <div className={`sbl-panel rounded-2xl md:rounded-3xl flex flex-col md:flex-row items-center justify-between gap-3 md:gap-4 animate-fade-in ${
            activeTab === TabType.COMMUNITY ? 'p-2.5 sm:p-3 mb-3 md:mb-4' : 'p-3 sm:p-4 mb-6 md:mb-8'
          }`}>
            
            {/* Bloque de Perfil de Usuario */}
            <button 
              type="button"
              onClick={() => setShowProfileModal(true)}
              aria-label={`Ver perfil de ${user.full_name}`}
              className="flex items-center gap-3.5 sbl-card-inner hover:border-cyan-500/35 dark:hover:border-sky-300/30 p-2.5 sm:p-3 pr-5 sm:pr-6 rounded-xl sm:rounded-2xl cursor-pointer transition-all group w-full md:w-auto text-left sbl-focus-ring"
            >
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#040c18] flex items-center justify-center font-black text-base shadow-sm shrink-0">
                {user.full_name ? user.full_name[0].toUpperCase() : <i className="fa-solid fa-user"></i>}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  {isStudentPreviewActive
                    ? `Alumno de Prueba · ${user.year_level || 1}° Año`
                    : isCurrentUserGeneralAdmin
                      ? 'Administrador General'
                      : user.role === 'admin'
                        ? 'Administrador'
                        : user.role === 'teacher'
                          ? 'Docente'
                          : `${user.year_level ? `${user.year_level}° Año` : 'Estudiante'}`}
                </p>
                <p className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base truncate group-hover:text-cyan-800 dark:group-hover:text-[#fad02c] transition-colors">
                  {user.full_name}
                </p>
              </div>
            </button>

            {/* Acciones Concentradas y Salida */}
            <div className="flex items-center justify-end gap-2 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowQuickSearch(true)}
                title="Buscador rápido del portal (Ctrl+K)"
                aria-label="Abrir buscador rápido"
                className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-xl sbl-card-inner hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 font-bold text-[11px] sm:text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c] shrink-0" />
                <span className="hidden sm:inline">Buscar</span>
                <span className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                  Ctrl+K
                </span>
              </button>

              {isRealAdmin && !isStudentPreviewActive && (
                <button
                  type="button"
                  onClick={() => handleToggleStudentPreview(true)}
                  title="Cambiar instantáneamente a un usuario ficticio de alumno para probar el portal"
                  className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl bg-cyan-500/14 dark:bg-sky-400/15 text-sky-900 dark:text-cyan-200 hover:bg-cyan-500/22 border border-cyan-500/30 font-black text-[11px] sm:text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
                >
                  <Repeat className="w-3.5 h-3.5 shrink-0" />
                  <span>Vista Alumno</span>
                </button>
              )}

              <SettingsHubButton
                isDarkMode={isDarkMode}
                onToggleDarkMode={() => setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'))}
                themeMode={themeMode}
                onChangeThemeMode={setThemeMode}
                showInstallApp={true}
                onOpenUpdates={() => setShowUpdatesModal(true)}
                onOpenHelp={() => setShowHelpModal(true)}
                label="Configuración"
              />

              <button 
                type="button"
                onClick={handleLogout} 
                className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl bg-rose-500/12 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 dark:hover:bg-rose-500/25 border border-rose-500/25 font-bold text-[11px] sm:text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                <i className="fa-solid fa-right-from-bracket text-xs" aria-hidden="true"></i>
                <span>Salir</span>
              </button>
            </div>
          </div>

          {activeTab !== TabType.COMMUNITY && (
            <ToolGuideBanner
              activeTab={activeTab}
              userRole={user.role}
              onOpenFullHelp={() => setShowHelpModal(true)}
            />
          )}
          
          <div className="min-h-[600px]">
            <SectionErrorBoundary 
              resetKey={`${activeTab}-${teacherViewMode}`} 
              onGoHome={() => setActiveTab(TabType.DASHBOARD)}
            >
              <Suspense fallback={<SectionLoadingFallback />}>
                {renderContent()}
              </Suspense>
            </SectionErrorBoundary>
          </div>

          {/* Pie de portal discreto con versión y enlaces legales */}
          <footer className="mt-10 pt-5 border-t border-slate-300/50 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-400">
            <span>
              {cms.brand.portalFooterTitle || 'Seminario Bíblico Logos · Portal Académico'} ·{' '}
              <strong className="font-extrabold text-[#0a3352] dark:text-[#fad02c]">
                Versión {PORTAL_VERSION}
              </strong>
            </span>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => setShowUpdatesModal(true)}
                className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
              >
                Novedades Versión {PORTAL_VERSION}
              </button>
              <button
                type="button"
                onClick={() => setLegalModalTab('cookies')}
                className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
              >
                Declaración de Cookies
              </button>
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
              >
                Política de Privacidad
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Modal de Gestión de Alumno Aurora Glass */}
      <StudentDossierModal
        selectedStudent={selectedStudent}
        currentUserRole={user.role}
        activeDetailTab={activeDetailTab}
        setActiveDetailTab={setActiveDetailTab}
        onClose={() => setSelectedStudent(null)}
        studentGrades={studentGrades}
        studentAttendance={studentAttendance}
        studentPayments={studentPayments}
        instSettings={instSettings}
        paymentYear={paymentYear}
        setPaymentYear={setPaymentYear}
        availablePaymentYears={availablePaymentYears}
        sendPaymentReceipt={sendPaymentReceipt}
        setSendPaymentReceipt={setSendPaymentReceipt}
        isUpdatingPayment={isUpdatingPayment}
        isSendingEmail={isSendingEmail}
        isSavingGrade={isSavingGrade}
        isSavingAttendance={isSavingAttendance}
        dailyEval={dailyEval}
        setDailyEval={setDailyEval}
        manualFilterLevel={manualFilterLevel}
        setManualFilterLevel={setManualFilterLevel}
        manualAtt={manualAtt}
        setManualAtt={setManualAtt}
        formatGradeDateStr={formatGradeDateStr}
        formatAttendanceDateStr={formatAttendanceDateStr}
        onOpenAdminUserEdit={handleOpenAdminUserEdit}
        onUpdatePayment={handleUpdatePayment}
        onSendPaymentReminder={handleSendPaymentReminder}
        onSaveDailyEval={handleSaveDailyEval}
        onDeleteGrade={handleDeleteGrade}
        onSaveManualAttendance={handleSaveManualAttendance}
        onDeleteAttendance={handleDeleteAttendance}
        onStudentProfileUpdated={(updated) => {
          setSelectedStudent(updated);
          setAllUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
        }}
        onPreviewReport={handlePreviewReport}
        onDownloadReport={handleDownloadReport}
        onNotifyReport={handleNotifyReport}
      />

      {modalPdf && createPortal(
        <PDFViewerModal
          url={modalPdf.url}
          title={modalPdf.title}
          onClose={() => {
            if (modalPdf.url.startsWith('blob:')) {
              URL.revokeObjectURL(modalPdf.url);
            }
            setModalPdf(null);
          }}
        />,
        document.body
      )}
      {showProfileModal && createPortal(
        <UserProfileModal
          user={user}
          onClose={() => setShowProfileModal(false)}
          onViewPresentation={() => setShowPublicPresentation(true)}
          onViewUpdates={() => setShowUpdatesModal(true)}
          canUseStudentPreview={isRealAdmin}
          studentPreview={studentPreview}
          onUpdateStudentPreviewConfig={handleUpdateStudentPreviewConfig}
          onToggleStudentPreview={handleToggleStudentPreview}
          onProfileUpdated={(updated) => {
            setRealUser((prev) => (prev ? { ...prev, ...updated } : prev));
            const targetId = updated.id || realUser?.id;
            if (targetId) {
              setAllUsers((prev) =>
                prev.map((u) => (u.id === targetId ? { ...u, ...updated } : u))
              );
            }
          }}
        />,
        document.body
      )}
      {showHelpModal && createPortal(
        <HelpModal
          isOpen={showHelpModal}
          onClose={() => setShowHelpModal(false)}
          userRole={user.role}
          onOpenUpdates={() => setShowUpdatesModal(true)}
          onOpenLegal={(tab) => setLegalModalTab(tab)}
        />,
        document.body
      )}
      <PlatformUpdatesModal
        isOpen={showUpdatesModal}
        onClose={handleCloseUpdatesModal}
        userRole={user.role}
        userName={user.full_name}
        onNavigateTab={(tab) => {
          handleCloseUpdatesModal();
          setActiveTab(tab);
        }}
      />
      <CookieConsentBanner onOpenLegal={(tab) => setLegalModalTab(tab)} />
      <LegalDocumentsModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'cookies'}
        onClose={() => setLegalModalTab(null)}
      />
      <QuickSearchModal
        isOpen={showQuickSearch}
        onClose={() => setShowQuickSearch(false)}
        userRole={user.role}
        allUsers={allUsers}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onSelectStudent={(student) => {
          setActiveTab(TabType.TEACHER_PANEL);
          loadStudentDetails(student);
        }}
      />
      
      {/* Overlay de Inactividad / Ahorro de Recursos */}
      {!isAppActive && user && (
        <div className="fixed inset-0 z-[10000] bg-[#040c18]/92 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center animate-fade-in">
          <div className="w-24 h-24 sbl-glass rounded-3xl flex items-center justify-center mb-8 border border-sky-300/20">
            <i className="fa-solid fa-moon text-5xl text-[#fad02c]"></i>
          </div>
          <h2 className="text-3xl font-black text-white mb-4">Modo de Ahorro Activo</h2>
          <p className="text-slate-300 max-w-md mb-10 font-medium leading-relaxed">
            Hemos pausado la conexión para ahorrar recursos y batería. Haz clic en el botón para reanudar tu sesión.
          </p>
          <button 
            onClick={() => {
              lastActivityRef.current = Date.now();
              isAppActiveRef.current = true;
              setIsAppActive(true);
            }}
            className="bg-[#fad02c] text-[#040c18] px-10 py-4 rounded-2xl font-black shadow-xl hover:bg-[#ffe066] active:scale-95 transition-all flex items-center gap-3 cursor-pointer"
          >
            <i className="fa-solid fa-bolt"></i> REANUDAR ACTIVIDAD
          </button>
        </div>
      )}

      {/* Toast Notification Aurora Glass */}
      {toast && createPortal(
        <div className="fixed bottom-24 right-4 sm:right-6 z-[9999] animate-fade-in">
          <div className={`flex items-center gap-3 px-5 py-3.5 rounded-2xl backdrop-blur-xl border shadow-2xl text-white font-bold text-sm ${
            toast.type === 'success' ? 'bg-emerald-600/90 border-emerald-400/40' : toast.type === 'error' ? 'bg-rose-600/90 border-rose-400/40' : 'bg-[#0a3352]/95 border-sky-300/30'
          }`}>
            <i className={`fa-solid ${
              toast.type === 'success' ? 'fa-circle-check' : toast.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info'
            } text-lg`}></i>
            <span>{toast.message}</span>
          </div>
        </div>,
        document.body
      )}

      {/* Confirm Modal Aurora Glass */}
      {confirmDialog && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020812]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true">
          <div className="sbl-glass-strong rounded-3xl p-8 max-w-sm w-full shadow-2xl animate-scale-up text-center">
            <div className="w-16 h-16 bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-5 border border-rose-500/25">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h3 className="text-xl font-black text-slate-900 dark:text-white mb-3">¿Estás seguro?</h3>
            <p className="text-slate-600 dark:text-slate-300 font-medium text-sm mb-7 leading-relaxed">{confirmDialog.message}</p>
            <div className="flex gap-3">
              <button 
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="flex-1 sbl-card-inner text-slate-700 dark:text-slate-200 py-3.5 rounded-xl font-bold text-xs hover:opacity-90 transition-all cursor-pointer sbl-focus-ring"
              >
                CANCELAR
              </button>
              <button 
                type="button"
                onClick={() => {
                  confirmDialog.onConfirm();
                  setConfirmDialog(null);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white py-3.5 rounded-xl font-black text-xs shadow-lg transition-all cursor-pointer sbl-focus-ring"
              >
                CONFIRMAR
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      <OfflineIndicator />
    </div>
  );
};

export default App;
