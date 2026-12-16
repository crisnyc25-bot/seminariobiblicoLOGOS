import React, { useState, useEffect, useMemo } from 'react';
import { TabType, Announcement, Grade, PaymentRecord, UserProfile, ClassModule, StudentModuleProgress } from '../types';
import { CLASSES_BY_YEAR } from '../constants';
import { supabase } from '../supabase';
import { useInstitutionalSettings, useSiteCmsConfig, formatClp } from '../services/settingsService';
import {
  AGREEMENT_TYPE_META,
  computeEffectiveFeeCLP,
  useMyFinancialAgreement,
} from '../services/financialAgreementService';
import { 
  hasValidBillingStart, 
  calculateStudentFinancialOverview, 
  getPendingPaymentDetailsForStudent,
  PendingPaymentDetail 
} from '../services/billingService';
import { getStudentCurrentModuleGradeSummary } from '../services/gradeService';
import { authFetch } from '../services/authFetch';
import { getReadingPlanForModule } from '../services/readingPlanService';
import { SBL_CREST_LOGO_PATH } from './InstitutionalBanner';
import StudentOnboardingGuide from './StudentOnboardingGuide';
import CmsCustomBlocks from './CmsCustomBlocks';
import {
  getLastWatchedClass,
  LastWatchedClassRecord,
  VIDEO_PROGRESS_EVENT,
} from '../services/videoProgressService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';

interface DashboardSectionProps {
  user: UserProfile | null;
  announcements: Announcement[];
  grades: Grade[];
  payments: PaymentRecord[];
  allUsers: UserProfile[];
  progress?: Record<string, boolean>;
  attendanceCount?: number;
  setActiveTab: (tab: TabType) => void;
  onOpenBibleChapter?: (chapterId: string) => void;
}

interface LatestVideoInfo {
  videoId: string;
  videoTitle: string;
  moduleTitle: string;
  thumbnailUrl: string;
  publishedAt: string;
  yearName: string;
}

export type { PendingPaymentDetail };

// Función pura para derivar el estado financiero del alumno
export const getFinancialStatus = (
  pendingCount: number,
  isPendingConfig: boolean = false,
  studentTypeOrExempt: boolean | 'regular' | 'auditor' | 'graduate' = false
) => {
  const exemptType =
    typeof studentTypeOrExempt === 'string'
      ? (studentTypeOrExempt === 'auditor' || studentTypeOrExempt === 'graduate' ? studentTypeOrExempt : null)
      : studentTypeOrExempt
        ? 'auditor'
        : null;

  if (exemptType) {
    const isGrad = exemptType === 'graduate';
    return {
      status: 'up_to_date' as const,
      shortStatus: 'EXENTO',
      label: 'Exento de aranceles',
      headline: isGrad ? 'Perfil Alumno Graduado' : 'Modalidad Alumno Oyente / Libre',
      icon: isGrad ? 'fa-solid fa-user-graduate' : 'fa-solid fa-user-check',
      message: isGrad
        ? 'Perfil Graduado (6° Año completado). Estás exento de pagos y responsabilidades; disfruta el acceso a clases y recursos.'
        : 'Estás configurado como Alumno Oyente / Libre. Exento de cobros mensuales y matrícula.',
      containerClass: 'sbl-status-cyan',
      badgeClass: 'bg-cyan-600 text-white border-cyan-500 shadow-xs',
      iconClass: 'bg-cyan-600 text-white shadow-md shadow-cyan-600/25',
      accentTextClass: 'text-sky-800 dark:text-cyan-300',
      titleClass: 'text-slate-900 dark:text-white',
      textClass: 'text-slate-700 dark:text-slate-200',
      subCardClass: 'sbl-card-inner border-cyan-400/30 dark:border-cyan-400/20',
    };
  }
  if (isPendingConfig) {
    return {
      status: 'pending_config' as const,
      shortStatus: 'POR CONFIGURAR',
      label: 'En revisión administrativa',
      headline: 'Inicio de cobros pendiente de configuración',
      icon: 'fa-solid fa-clock',
      message: 'Tu ficha financiera está siendo regularizada por Secretaría Académica.',
      containerClass: 'sbl-status-amber',
      badgeClass: 'bg-amber-500 text-[#040c18] border-amber-400 shadow-xs',
      iconClass: 'bg-amber-500 text-[#040c18] shadow-md shadow-amber-500/25',
      accentTextClass: 'text-amber-800 dark:text-amber-300',
      titleClass: 'text-slate-900 dark:text-white',
      textClass: 'text-slate-700 dark:text-slate-200',
      subCardClass: 'sbl-card-inner border-amber-400/35 dark:border-amber-400/25',
    };
  }
  if (pendingCount === 0) {
    return {
      status: 'up_to_date' as const,
      shortStatus: 'AL DÍA',
      label: 'Pagos al día',
      headline: 'Situación financiera al día',
      icon: 'fa-solid fa-circle-check',
      message: 'No tienes cuotas pendientes ni atrasadas. Gracias por mantener tus compromisos al día.',
      containerClass: 'sbl-status-emerald',
      badgeClass: 'bg-emerald-600 text-white border-emerald-500 shadow-xs',
      iconClass: 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30',
      accentTextClass: 'text-emerald-800 dark:text-emerald-300',
      titleClass: 'text-slate-900 dark:text-white',
      textClass: 'text-slate-700 dark:text-slate-200',
      subCardClass: 'sbl-card-inner border-emerald-400/35 dark:border-emerald-400/25',
    };
  }
  if (pendingCount === 1) {
    return {
      status: 'warning' as const,
      shortStatus: 'ATRASADO · 1 CUOTA',
      label: '1 cuota pendiente',
      headline: 'Tienes 1 cuota pendiente / atrasada',
      icon: 'fa-solid fa-triangle-exclamation',
      message: 'Registra o regulariza tu cuota pendiente para volver a estar al día.',
      containerClass: 'sbl-status-amber',
      badgeClass: 'bg-amber-500 text-[#040c18] border-amber-400 shadow-xs',
      iconClass: 'bg-amber-500 text-[#040c18] shadow-md shadow-amber-500/30',
      accentTextClass: 'text-amber-900 dark:text-amber-300',
      titleClass: 'text-slate-900 dark:text-white',
      textClass: 'text-slate-700 dark:text-slate-200',
      subCardClass: 'sbl-card-inner border-amber-400/40 dark:border-amber-400/25',
    };
  }
  return {
    status: 'danger' as const,
    shortStatus: `ATRASADO · ${pendingCount} CUOTAS`,
    label: `${pendingCount} cuotas atrasadas`,
    headline: `Presentas ${pendingCount} obligaciones pendientes`,
    icon: 'fa-solid fa-circle-exclamation',
    message: 'Tu situación financiera figura como atrasada. Regulariza tus cuotas pendientes lo antes posible.',
    containerClass: 'sbl-status-rose',
    badgeClass: 'bg-rose-600 text-white border-rose-500 shadow-xs',
    iconClass: 'bg-rose-600 text-white shadow-md shadow-rose-600/35',
    accentTextClass: 'text-rose-800 dark:text-rose-300',
    titleClass: 'text-slate-900 dark:text-white',
    textClass: 'text-slate-700 dark:text-slate-200',
    subCardClass: 'sbl-card-inner border-rose-400/40 dark:border-rose-400/25',
  };
};

const DashboardSection: React.FC<DashboardSectionProps> = ({
  user,
  announcements,
  grades,
  payments,
  allUsers,
  attendanceCount = 0,
  setActiveTab,
  onOpenBibleChapter,
}) => {
  const { isEditorial } = useVisualIdentity();
  const isStudent = user?.role === 'student';
  const isTeacher = user?.role === 'teacher' || user?.role === 'admin';
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const activeCycle = instSettings.academic_year || 2026;
  const { agreement: myAgreement } = useMyFinancialAgreement(isStudent ? user?.id : null);

  const [studentAttendances, setStudentAttendances] = useState<{ id: string; class_date: string; module: string }[]>([]);
  const [enrolledModule, setEnrolledModule] = useState<(StudentModuleProgress & { module?: { name?: string; nominal_year?: number } }) | null>(null);
  const [showAllPending, setShowAllPending] = useState<boolean>(false);
  const [readingCompletedIds, setReadingCompletedIds] = useState<Set<string>>(new Set());
  
  // Estado para la última clase publicada real del año
  const [latestVideo, setLatestVideo] = useState<LatestVideoInfo | null>(null);
  const [loadingVideo, setLoadingVideo] = useState<boolean>(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);
  const [lastWatched, setLastWatched] = useState<LastWatchedClassRecord | null>(() => getLastWatchedClass(user?.id));

  useEffect(() => {
    const syncLastWatched = () => setLastWatched(getLastWatchedClass(user?.id));
    syncLastWatched();
    window.addEventListener(VIDEO_PROGRESS_EVENT, syncLastWatched);
    window.addEventListener('storage', syncLastWatched);
    return () => {
      window.removeEventListener(VIDEO_PROGRESS_EVENT, syncLastWatched);
      window.removeEventListener('storage', syncLastWatched);
    };
  }, [user?.id]);

  const currentYearName = user?.year_level ? `${user.year_level}° Año` : '1° Año';
  const currentYearClasses: ClassModule[] = CLASSES_BY_YEAR[currentYearName] || CLASSES_BY_YEAR['1° Año'] || [];

  const handleRetryVideo = () => {
    try {
      const cacheKey = `sbl_latest_video_v3_${activeCycle}_${currentYearName}`;
      sessionStorage.removeItem(cacheKey);
    } catch {
      // Ignorar fallos de acceso a sessionStorage
    }
    setRetryToken((prev) => prev + 1);
  };

  // 1. Cargar asistencias y módulo en curso del alumno
  useEffect(() => {
    if (!user?.id || !isStudent) return;
    let isMounted = true;

    const fetchAttendance = async () => {
      try {
        const { data, error } = await supabase
          .from('attendance')
          .select('id, class_date, module')
          .eq('user_id', user.id)
          .order('class_date', { ascending: false });

        if (!error && data && isMounted) {
          setStudentAttendances(data);
        }
      } catch (err) {
        console.error("Error al cargar asistencias para dashboard:", err);
      }
    };

    const fetchEnrolledModule = async () => {
      try {
        const { data, error } = await supabase
          .from('student_module_progress')
          .select('*, module:curriculum_modules(name, nominal_year)')
          .eq('user_id', user.id)
          .eq('status', 'enrolled')
          .limit(1);

        if (!error && data && data.length > 0 && isMounted) {
          setEnrolledModule(data[0] as any);
        }
      } catch {
        // Silencioso: fallback determinista por cohorte e índice
      }
    };

    fetchAttendance();
    fetchEnrolledModule();
    return () => {
      isMounted = false;
    };
  }, [user?.id, isStudent]);

  // 2. Consultar el video real más reciente de las asignaturas del año del alumno
  useEffect(() => {
    if (!isStudent) return;

    const cacheKey = `sbl_latest_video_v3_${activeCycle}_${currentYearName}`;
    const CACHE_DURATION_MS = 15 * 60 * 1000; // 15 minutos

    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        const isValid =
          parsed &&
          typeof parsed.timestamp === 'number' &&
          Date.now() - parsed.timestamp < CACHE_DURATION_MS &&
          parsed.data;
          
        if (isValid) {
          setLatestVideo(parsed.data.videoTitle ? parsed.data : null); // null if 'empty' cached
          setLoadingVideo(false);
          setVideoError(parsed.data.videoTitle ? null : 'Aún no hay clases sincronizadas para el ciclo vigente.');
          return;
        } else {
          sessionStorage.removeItem(cacheKey);
        }
      }
    } catch {
      // Ignorar
    }

    const fetchLatestYearVideo = async () => {
      setLoadingVideo(true);
      setVideoError(null);

      if (currentYearClasses.length === 0) {
        setVideoError('No hay asignaturas registradas para tu año.');
        setLoadingVideo(false);
        return;
      }

      try {
        const { youtubeCacheService } = await import('../services/youtubeCacheService');
        const result = await youtubeCacheService.getLatestVideoForLevelDetailed(
          user?.current_group_level || user?.year_level || 4,
          activeCycle
        );

        if (result.video) {
          const latestInfo: LatestVideoInfo = {
            videoId: result.video.youtube_video_id,
            videoTitle: result.video.title,
            moduleTitle: result.video.module_title,
            thumbnailUrl: result.video.thumbnail_url || '',
            publishedAt: result.video.published_at,
            yearName: currentYearName,
          };
          setLatestVideo(latestInfo);
          setVideoError(null);
          sessionStorage.setItem(cacheKey, JSON.stringify({
            timestamp: Date.now(),
            data: latestInfo,
          }));
        } else if (result.ok) {
          setLatestVideo(null);
          setVideoError('Aún no hay clases sincronizadas para el ciclo vigente.');
          sessionStorage.setItem(cacheKey, JSON.stringify({
            timestamp: Date.now(),
            data: {}, // represent empty state so it doesn't try repeatedly
          }));
        } else {
          setLatestVideo(null);
          setVideoError(result.errorMessage || 'No fue posible cargar la última clase desde la caché.');
        }
      } catch (err: any) {
        console.error(`[Dashboard] Error en consulta de caché de ${currentYearName}:`, err.message || 'Error');
        setVideoError('No fue posible cargar la última clase desde la caché.');
        setLatestVideo(null);
      } finally {
        setLoadingVideo(false);
      }
    };

    fetchLatestYearVideo();

  }, [user?.year_level, user?.current_group_level, isStudent, currentYearName, retryToken, activeCycle]);

  // 3. Avisos para el estudiante
  const studentAnnouncements = announcements
    .filter(
      (a) =>
        a.target_type === 'all' ||
        a.target_type === 'module' ||
        (a.target_type === 'student' && (a.target_id === user?.id || a.target_id === user?.full_name))
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const mostRecentAnnouncement = studentAnnouncements[0] || null;

  // 4. Métricas de Asistencia
  const totalAttended = studentAttendances.length || attendanceCount || 0;
  const expectedClasses = 32;
  const attendancePercentage = Math.min(100, Math.round((totalAttended / expectedClasses) * 100));
  const latestAttendance = studentAttendances[0] || null;

  // 5. Métricas de Calificaciones y Promedio (Global + Módulo en Curso)
  const gradeSummary = useMemo(
    () => getStudentCurrentModuleGradeSummary(user, grades, enrolledModule),
    [user, grades, enrolledModule]
  );
  const { overallAverage, latestGrade } = gradeSummary;

  const currentReadingPlan = useMemo(
    () => getReadingPlanForModule(gradeSummary.currentModuleName, user?.current_group_level || user?.year_level || 1),
    [gradeSummary.currentModuleName, user?.current_group_level, user?.year_level]
  );

  useEffect(() => {
    if (!user?.id || !isStudent || !currentReadingPlan?.id) return;
    let cancelled = false;
    authFetch(`/api/reading-plan/progress?planId=${encodeURIComponent(currentReadingPlan.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.completed)) return;
        setReadingCompletedIds(new Set(data.completed.map((row: any) => String(row.chapter_id))));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id, isStudent, currentReadingPlan?.id]);

  const readingPlanStats = useMemo(() => {
    const total = currentReadingPlan.chapters.length;
    const completedCount = currentReadingPlan.chapters.filter((ch) =>
      readingCompletedIds.has(ch.chapterId)
    ).length;
    const nextChapter =
      currentReadingPlan.chapters.find((ch) => !readingCompletedIds.has(ch.chapterId)) ||
      currentReadingPlan.chapters[0] ||
      null;
    const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;
    return { total, completedCount, nextChapter, percent };
  }, [currentReadingPlan, readingCompletedIds]);

  // 6. Cálculo de Estado Financiero Centralizado
  const yearsToConsider = Array.from(new Set([2025, activeCycle])).sort((a, b) => a - b);
  const hasStart = hasValidBillingStart(user);
  const financialOverview = calculateStudentFinancialOverview(
    user,
    payments,
    activeCycle,
    instSettings.billing_end_month,
    instSettings.billing_end_month_by_year
  );
  const pendingPaymentDetails: PendingPaymentDetail[] = getPendingPaymentDetailsForStudent(
    user,
    payments,
    yearsToConsider,
    instSettings.billing_end_month,
    instSettings.billing_end_month_by_year
  );

  const totalPendingItems = pendingPaymentDetails.length;
  const financialStatus = getFinancialStatus(totalPendingItems, financialOverview.isPendingConfig, user?.student_type);
  const visiblePendingDetails = showAllPending ? pendingPaymentDetails : pendingPaymentDetails.slice(0, 4);

  // Último pago registrado con estado paid
  const paidPayments = payments
    .filter((p) => p.status === 'paid' && p.updated_at && !isNaN(new Date(p.updated_at).getTime()))
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  const lastPaidPayment = paidPayments[0] || null;

  const formatCLP = (val?: number) => {
    if (typeof val !== 'number' || isNaN(val) || val <= 0) return null;
    return new Intl.NumberFormat('es-CL', {
      style: 'currency',
      currency: 'CLP',
      maximumFractionDigits: 0,
    }).format(val);
  };

  const getSourceStatusBadge = (sourceStatus?: 'pending' | 'late' | 'missing') => {
    if (!hasStart) {
      return {
        text: 'Pendiente de revisión',
        className: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
        icon: 'fa-regular fa-clock',
      };
    }
    if (sourceStatus === 'late') {
      return {
        text: 'Vencida',
        className: 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/80',
        icon: 'fa-solid fa-clock-rotate-left',
      };
    }
    if (sourceStatus === 'pending') {
      return {
        text: 'Pendiente',
        className: 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80',
        icon: 'fa-regular fa-clock',
      };
    }
    return {
      text: 'Sin pago registrado',
      className: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      icon: 'fa-solid fa-triangle-exclamation',
    };
  };

  // --- Vista Docente ---
  const activeStudents = allUsers.filter((u) => u.role === 'student');
  const teacherAnnouncements = announcements.slice(0, 3);

  return (
    <div className="animate-fade-in space-y-6 sm:space-y-8 max-w-6xl mx-auto pb-8">
      {/* Header Saludo Personalizado con Identidad Visual SBL */}
      <div
        className={`p-6 sm:p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 sm:gap-6 relative overflow-hidden ${
          isEditorial
            ? 'bg-[#182B3A] rounded-2xl border border-[#A98B51]/45 text-[#F5F1E8] shadow-[0_14px_34px_-12px_rgba(24,43,58,0.22)]'
            : 'sbl-hero-card rounded-3xl text-white'
        }`}
      >
        <img
          src="/assets/aistudio/1796500173940_cfee6714.jpg"
          alt=""
          aria-hidden="true"
          className={`hidden sm:block absolute right-0 top-0 h-full w-1/2 object-cover object-center pointer-events-none select-none z-0 ${
            isEditorial ? 'opacity-[0.12]' : 'opacity-[0.16]'
          }`}
          style={{
            maskImage: 'linear-gradient(to left, black 15%, transparent 92%)',
            WebkitMaskImage: 'linear-gradient(to left, black 15%, transparent 92%)',
          }}
          loading="eager"
        />
        <div
          className="absolute -right-8 -bottom-10 w-44 sm:w-52 h-52 sm:h-60 pointer-events-none select-none z-0"
          aria-hidden="true"
        >
          <img
            src={SBL_CREST_LOGO_PATH}
            alt=""
            className="w-full h-full object-contain opacity-[0.09] mix-blend-screen"
            style={{
              maskImage: 'radial-gradient(ellipse 75% 75% at 55% 55%, black 25%, transparent 86%)',
              WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 55% 55%, black 25%, transparent 86%)',
            }}
          />
        </div>

        <div className="flex-1 min-w-0 relative z-10 space-y-1.5">
          <div
            className={`flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] ${
              isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'
            }`}
          >
            <span>{cms.portal.dashboard.panelLabel || 'Panel Principal'}</span>
            {isStudent && (
              <>
                <span className="opacity-50" aria-hidden="true">·</span>
                <span className={isEditorial ? 'text-[#F5F1E8]' : 'text-cyan-200'}>{currentYearName}</span>
                <span className="opacity-50" aria-hidden="true">·</span>
                <span className={`sbl-tabular ${isEditorial ? 'text-[#EDE7DA]' : 'text-sky-100'}`}>Ciclo {activeCycle}</span>
              </>
            )}
            {isTeacher && (
              <>
                <span className="opacity-50" aria-hidden="true">·</span>
                <span className={isEditorial ? 'text-[#F5F1E8]' : 'text-cyan-200'}>
                  {cms.portal.dashboard.staffBadge || 'Perfil Docente / Administrativo'}
                </span>
              </>
            )}
          </div>
          <h2
            className={`text-2xl md:text-3xl tracking-tight ${
              isEditorial ? 'sbl-editorial-serif font-bold text-[#FAF7F0]' : 'font-black text-white'
            }`}
          >
            {cms.portal.dashboard.greetingPrefix || 'Bienvenido'}, {user?.full_name?.split(' ')[0] || 'Estudiante'}
          </h2>
          <p
            className={`text-xs sm:text-sm font-medium max-w-2xl ${
              isEditorial ? 'text-[#EDE7DA]/85' : 'text-sky-100/85'
            }`}
          >
            {isTeacher
              ? cms.portal.dashboard.teacherSubtitle || 'Gestión académica, registro de notas, asistencias y tesorería estudiantil.'
              : cms.portal.dashboard.studentSubtitle || 'Resumen de tu estado financiero, progreso curricular y avisos del ciclo.'}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-end gap-3 shrink-0">
          {isStudent && (
            <button
              type="button"
              onClick={() => setActiveTab(TabType.MY_GRADES)}
              className={`rounded-2xl px-4 py-3 text-left transition-all cursor-pointer sbl-focus-ring flex items-center gap-2.5 whitespace-nowrap shrink-0 shadow-md ${
                isEditorial
                  ? 'bg-[#A98B51] hover:bg-[#8F7441] text-[#FAF7F0]'
                  : 'bg-[#fad02c] hover:bg-[#ffe066] text-[#041423]'
              }`}
            >
              <i className="fa-solid fa-id-card text-base" aria-hidden="true"></i>
              <span className="text-xs font-black">{cms.portal.dashboard.digitalCardButton || 'Ver mi Carnet Digital'}</span>
            </button>
          )}
          <div
            className={`rounded-2xl px-4 py-3 text-left md:text-right shrink-0 border ${
              isEditorial
                ? 'bg-[#FAF7F0]/10 border-[#A98B51]/35'
                : 'bg-white/10 backdrop-blur-md border-white/15'
            }`}
          >
            <p className={`text-[10px] font-extrabold uppercase tracking-widest ${isEditorial ? 'text-[#A98B51]' : 'text-sky-200/80'}`}>
              Fecha Actual
            </p>
            <p className="text-sm sm:text-base font-black text-white capitalize mt-0.5 sbl-tabular">
              {new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          </div>
        </div>
      </div>

      {/* DASHBOARD PARA ESTUDIANTE: En móvil prioriza lo académico/diario arriba manteniendo claridad financiera */}
      {isStudent && (
        <div className="flex flex-col gap-6 sm:gap-8">

          {/* RUTA DE BIENVENIDA GUIADA PARA ALUMNOS NUEVOS */}
          <StudentOnboardingGuide
            userId={user?.id}
            studentType={user?.student_type}
            yearLevel={user?.current_group_level || user?.year_level || 1}
            onNavigate={setActiveTab}
          />

          {/* 0. RESUMEN RÁPIDO MÓVIL Y ACCESOS DIRECTOS */}
          <section aria-label="Resumen rápido de tu portal" className="order-1 md:order-2">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  const finEl = document.getElementById('financial-status-heading');
                  if (finEl) {
                    finEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    setActiveTab(TabType.TRANSFER);
                  }
                }}
                className="sbl-panel p-3.5 sm:p-4 rounded-2xl text-left hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring flex flex-col justify-between gap-1.5"
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  {cms.portal.dashboard.quickAccessFinancesTitle || 'Finanzas'}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs sm:text-sm font-black truncate ${financialStatus.accentTextClass}`}>
                    {financialStatus.shortStatus}
                  </span>
                  <i className={`${financialStatus.icon} text-sm ${financialStatus.accentTextClass} shrink-0`} aria-hidden="true"></i>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab(TabType.MY_GRADES)}
                className="sbl-panel p-3.5 sm:p-4 rounded-2xl text-left hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring flex flex-col justify-between gap-1.5"
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  {cms.portal.dashboard.quickAccessGradesTitle || 'Promedio Global'}
                </span>
                <div className="flex items-center justify-between gap-2 sbl-tabular">
                  <span className="text-sm sm:text-base font-black text-sky-800 dark:text-cyan-300">
                    {overallAverage ? `${overallAverage} / 7.0` : 'Sin notas'}
                  </span>
                  <i className="fa-solid fa-graduation-cap text-sm text-sky-700 dark:text-cyan-300 shrink-0" aria-hidden="true"></i>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab(TabType.ATTENDANCE)}
                className="sbl-panel p-3.5 sm:p-4 rounded-2xl text-left hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring flex flex-col justify-between gap-1.5"
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  {cms.portal.dashboard.quickAccessAttendanceTitle || 'Asistencia'}
                </span>
                <div className="flex items-center justify-between gap-2 sbl-tabular">
                  <span className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-400">
                    {totalAttended} ({attendancePercentage}%)
                  </span>
                  <i className="fa-solid fa-clipboard-check text-sm text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true"></i>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab(TabType.RECORDED_CLASSES)}
                className="sbl-panel p-3.5 sm:p-4 rounded-2xl text-left hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring flex flex-col justify-between gap-1.5"
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  {cms.portal.dashboard.quickAccessClassesTitle || 'Clases Grabadas'}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-[#fad02c] truncate">
                    {lastWatched ? 'Continuar clase' : 'Ver catálogo'}
                  </span>
                  <i className="fa-solid fa-video text-sm text-amber-600 dark:text-[#fad02c] shrink-0" aria-hidden="true"></i>
                </div>
              </button>
            </div>
          </section>
          
          {/* 1. ESTADO FINANCIERO (Ancho Completo, Semáforo Destacado: #1 en Desktop, orden 5 en Móvil) */}
          <section aria-labelledby="financial-status-heading" className="order-5 md:order-1">
            <div
              role="status"
              aria-live="polite"
              className={`rounded-3xl p-6 sm:p-8 transition-all ${financialStatus.containerClass}`}
            >
              {/* Header / Resumen del Semáforo */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="flex items-start gap-4">
                  <div className={`w-13 h-13 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-xl sm:text-2xl shrink-0 ${financialStatus.iconClass}`}>
                    <i className={financialStatus.icon}></i>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 dark:text-slate-300">
                        Estado Financiero
                      </span>
                      <span className={`text-[11px] font-black px-3 py-1 rounded-lg uppercase tracking-wider border sbl-tabular ${financialStatus.badgeClass}`}>
                        {financialStatus.shortStatus}
                      </span>
                    </div>
                    <h3 id="financial-status-heading" className={`text-xl sm:text-2xl font-black tracking-tight ${financialStatus.titleClass}`}>
                      {financialStatus.headline}
                    </h3>
                    <p className={`text-xs sm:text-sm font-semibold ${financialStatus.textClass} max-w-2xl`}>
                      {financialStatus.message}
                    </p>
                    {myAgreement && myAgreement.is_active && (
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase border ${AGREEMENT_TYPE_META[myAgreement.agreement_type].badgeClass}`}>
                          {AGREEMENT_TYPE_META[myAgreement.agreement_type].shortLabel}: {myAgreement.title}
                        </span>
                        <span className="font-bold text-slate-700 dark:text-slate-200 sbl-tabular">
                          Mensualidad: {formatClp(computeEffectiveFeeCLP(instSettings.monthly_fee_clp, myAgreement, 'monthly', activeCycle).effectiveClp)}
                          {myAgreement.installments_note ? ` · ${myAgreement.installments_note}` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveTab(TabType.TRANSFER)}
                    className={`w-full sm:w-auto px-5 py-3.5 active:scale-[0.99] text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 shadow-md group cursor-pointer sbl-focus-ring ${
                      isEditorial
                        ? 'bg-[#182B3A] hover:bg-[#213A4E] text-[#F5F1E8]'
                        : 'bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423]'
                    }`}
                  >
                    <span>Ir a Pagos y Tesorería</span>
                    <i className="fa-solid fa-arrow-right text-[11px] group-hover:translate-x-1 transition-transform"></i>
                  </button>
                </div>
              </div>

              {/* Resumen Ejecutivo Semáforo (3 Indicadores Clave) */}
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 ${financialStatus.subCardClass}`}>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">Situación Actual</p>
                    <p className={`text-sm sm:text-base font-black mt-0.5 ${financialStatus.accentTextClass}`}>
                      {financialStatus.label}
                    </p>
                  </div>
                  <i className={`${financialStatus.icon} text-lg ${financialStatus.accentTextClass}`}></i>
                </div>

                <div className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 ${financialStatus.subCardClass}`}>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">Obligaciones Pendientes</p>
                    <p className={`text-sm sm:text-base font-black mt-0.5 sbl-tabular ${totalPendingItems > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                      {totalPendingItems === 0 ? '0 pendientes' : `${totalPendingItems} ${totalPendingItems === 1 ? 'cuota por regularizar' : 'cuotas por regularizar'}`}
                    </p>
                  </div>
                  <i className={`fa-solid ${totalPendingItems > 0 ? 'fa-file-invoice-dollar text-rose-600 dark:text-rose-300' : 'fa-shield-check text-emerald-600 dark:text-emerald-300'} text-lg`}></i>
                </div>

                <div className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 ${financialStatus.subCardClass}`}>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">Último Pago</p>
                    <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-0.5 truncate">
                      {lastPaidPayment ? lastPaidPayment.item_name : 'Sin registros'}
                    </p>
                  </div>
                  <i className="fa-solid fa-receipt text-lg text-sky-700 dark:text-cyan-300 shrink-0"></i>
                </div>
              </div>

              {/* Detalle en 2 columnas: Cuotas pendientes + Último pago registrado */}
              <div className="mt-5 pt-5 border-t border-black/10 dark:border-white/12 grid grid-cols-1 md:grid-cols-2 gap-5">
                
                {/* Columna A: Cuotas pendientes */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                      <i className="fa-solid fa-list-check text-slate-500"></i>
                      <span>{hasStart ? 'Cuotas pendientes' : 'Registros financieros existentes'}</span>
                    </h4>
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 sbl-tabular">
                      {hasStart 
                        ? (totalPendingItems === 0 ? 'Sin pendientes' : `${totalPendingItems} ${totalPendingItems === 1 ? 'obligación' : 'obligaciones'}`)
                        : 'Pendiente de revisión/configuración administrativa'}
                    </span>
                  </div>

                  {totalPendingItems === 0 ? (
                    <div className="sbl-card-inner rounded-2xl p-4 flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-xl ${financialOverview.isPendingConfig ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'} flex items-center justify-center shrink-0`}>
                        <i className={`fa-solid ${financialOverview.isPendingConfig ? 'fa-clock' : 'fa-check'} text-sm`}></i>
                      </div>
                      <p className={`text-xs sm:text-sm font-bold ${financialOverview.isPendingConfig ? 'text-amber-900 dark:text-amber-200' : 'text-emerald-900 dark:text-emerald-200'}`}>
                        {financialOverview.isPendingConfig
                          ? 'Situación financiera pendiente de configuración.'
                          : 'No tienes cuotas pendientes registradas.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <ul id="pending-payments-list" className="space-y-2">
                        {visiblePendingDetails.map((item) => {
                          const badge = getSourceStatusBadge(item.sourceStatus);
                          const amountFormatted = formatCLP(item.amount);
                          return (
                            <li
                              key={item.key}
                              className="sbl-card-inner rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-slate-900/5 dark:bg-white/10 text-slate-700 dark:text-slate-300 flex items-center justify-center text-xs shrink-0">
                                  <i
                                    className={
                                      item.category === 'matricula'
                                        ? 'fa-solid fa-id-card'
                                        : item.category === 'mensualidad'
                                        ? 'fa-regular fa-calendar'
                                        : 'fa-solid fa-receipt'
                                    }
                                  ></i>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                                    {item.label}
                                  </p>
                                  <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider sbl-tabular">
                                    Ciclo {item.year}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                                {amountFormatted && (
                                  <span className="text-xs font-black text-slate-900 dark:text-white sbl-tabular">
                                    {amountFormatted}
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider border flex items-center gap-1.5 ${badge.className}`}
                                >
                                  <i className={`${badge.icon} text-[9px]`}></i>
                                  <span>{badge.text}</span>
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      {pendingPaymentDetails.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllPending(!showAllPending)}
                          aria-expanded={showAllPending}
                          aria-controls="pending-payments-list"
                          className="w-full py-2 px-3 sbl-card-inner hover:opacity-90 text-slate-900 dark:text-slate-200 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                        >
                          <span>
                            {showAllPending
                              ? 'Ver menos'
                              : `Ver todas las cuotas pendientes (${pendingPaymentDetails.length})`}
                          </span>
                          <i
                            className={`fa-solid ${
                              showAllPending ? 'fa-chevron-up' : 'fa-chevron-down'
                            } text-[10px]`}
                          ></i>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Columna B: Último pago registrado */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <i className="fa-solid fa-receipt text-slate-600 dark:text-slate-400"></i>
                    <span>Último pago registrado</span>
                  </h4>

                  {lastPaidPayment ? (
                    <div className="sbl-card-inner rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1 mb-0.5">
                            <i className="fa-solid fa-circle-check text-[10px]"></i> Pago Acreditado
                          </span>
                          <h5 className="text-sm font-black text-slate-900 dark:text-white">
                            {lastPaidPayment.item_name}
                          </h5>
                        </div>
                        {formatCLP(lastPaidPayment.amount) && (
                          <span className="text-sm font-black text-slate-900 dark:text-emerald-400 shrink-0 sbl-tabular">
                            {formatCLP(lastPaidPayment.amount)}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 font-medium">
                        <span className="flex items-center gap-1.5">
                          <i className="fa-regular fa-calendar-check"></i>
                          Fecha de registro:
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 sbl-tabular">
                          {new Date(lastPaidPayment.updated_at).toLocaleDateString('es-CL', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="sbl-card-inner rounded-2xl p-4 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-slate-900/5 dark:bg-white/10 text-slate-600 dark:text-slate-400 flex items-center justify-center shrink-0">
                        <i className="fa-regular fa-folder-open text-sm"></i>
                      </div>
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                          Aún no hay pagos registrados
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Los comprobantes validados por secretaría aparecerán aquí.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

              </div>
            </div>
          </section>

          {/* 1B. CONTINUAR DONDE QUEDASTE (si el alumno ya reprodujo/marcó una clase) */}
          {lastWatched && (
            <section aria-labelledby="resume-class-heading" className="order-2 md:order-3">
              <div className="sbl-panel rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-sky-400/30 dark:border-cyan-400/20">
                <div className="flex items-center gap-4 min-w-0">
                  {lastWatched.thumbnailUrl ? (
                    <img
                      src={lastWatched.thumbnailUrl}
                      alt={lastWatched.videoTitle}
                      className="w-24 sm:w-28 aspect-video rounded-xl object-cover shrink-0 border border-slate-200 dark:border-white/15"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-20 h-14 rounded-xl bg-sky-500/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center shrink-0">
                      <i className="fa-solid fa-play text-lg"></i>
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300">
                      Continuar donde quedaste · {lastWatched.moduleTitle}
                    </p>
                    <h3 id="resume-class-heading" className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate mt-0.5">
                      {lastWatched.videoTitle}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mt-0.5 sbl-tabular">
                      Última actividad: {new Date(lastWatched.lastUpdated).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {lastWatched.videoId && (
                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(lastWatched.videoId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 bg-[#0a3352] dark:bg-[#fad02c] hover:bg-[#0f4a75] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0 sbl-focus-ring"
                    >
                      <i className="fa-solid fa-play text-[10px]"></i>
                      <span>Reanudar en YouTube</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab(TabType.RECORDED_CLASSES)}
                    className="inline-flex items-center gap-1.5 sbl-card-inner hover:opacity-90 text-slate-900 dark:text-white font-bold text-xs px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
                  >
                    <span>Ir a Clases</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 2. ÚLTIMA CLASE PUBLICADA DEL AÑO ACADÉMICO (Ancho Completo) */}
          <section aria-labelledby="latest-class-title" className="order-3 md:order-4">
            <div className="sbl-hero-card rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden transition-all">
              <div className="relative z-10">
                <div
                  className={`flex items-center gap-2 mb-3 text-[11px] font-bold uppercase tracking-[0.18em] ${
                    isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'
                  }`}
                >
                  <i className="fa-solid fa-play text-[9px]"></i>
                  <span>Última clase publicada</span>
                  <span className="opacity-70 hidden sm:inline">· {currentYearName}</span>
                </div>

                {loadingVideo ? (
                  <div role="status" aria-live="polite" className="py-10 text-center space-y-3">
                    <div
                      className={`inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/10 animate-spin text-xl ${
                        isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'
                      }`}
                    >
                      <i className="fa-solid fa-circle-notch"></i>
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-white/90">Buscando la última clase de tu año…</p>
                  </div>
                ) : latestVideo ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                    {/* Contenido Descriptivo */}
                    <div className="lg:col-span-7 space-y-3.5">
                      <div>
                        <span
                          className={`text-[10px] font-black uppercase tracking-widest block ${
                            isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'
                          }`}
                        >
                          Asignatura: {latestVideo.moduleTitle}
                        </span>
                        <h3
                          id="latest-class-title"
                          className={`text-xl sm:text-2xl text-white leading-tight mt-1 ${
                            isEditorial ? 'sbl-editorial-serif font-bold' : 'font-black'
                          }`}
                        >
                          {latestVideo.videoTitle}
                        </h3>
                      </div>

                      {/* Metadatos de la clase */}
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white/80 pt-0.5">
                        <span className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-lg backdrop-blur-sm">
                          <i className={`fa-solid fa-graduation-cap ${isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'}`}></i>
                          {latestVideo.yearName}
                        </span>
                        {latestVideo.publishedAt && (
                          <span className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-lg backdrop-blur-sm">
                            <i className="fa-regular fa-calendar-days text-white/70"></i>
                            {new Date(latestVideo.publishedAt).toLocaleDateString('es-CL', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                        <span className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-lg backdrop-blur-sm">
                          <i className="fa-brands fa-youtube text-red-400"></i>
                          Clase Oficial
                        </span>
                      </div>

                      {/* Botones de Acción */}
                      <div className="pt-2 flex flex-wrap items-center gap-2.5">
                        <a
                          href={latestVideo.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(latestVideo.videoId)}` : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`active:scale-[0.99] px-6 py-3 rounded-xl font-black text-xs sm:text-sm transition-all shadow-md flex items-center gap-2.5 group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                            isEditorial
                              ? 'bg-[#A98B51] hover:bg-[#8F7441] text-[#FAF7F0]'
                              : 'bg-[#fad02c] hover:bg-[#ffe066] text-[#0a3352]'
                          }`}
                        >
                          <i className="fa-solid fa-circle-play text-base group-hover:scale-110 transition-transform"></i>
                          <span>Ver clase en YouTube</span>
                          <i className="fa-solid fa-arrow-up-right-from-square text-[10px] group-hover:translate-x-0.5 transition-transform"></i>
                        </a>

                        <button
                          type="button"
                          onClick={() => setActiveTab(TabType.RECORDED_CLASSES)}
                          className="bg-white/10 hover:bg-white/20 active:scale-[0.99] text-white px-5 py-3 rounded-xl font-bold text-xs transition-all backdrop-blur-sm flex items-center gap-2 cursor-pointer border border-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <i className="fa-solid fa-layer-group text-white/70"></i>
                          <span>Ver todas las clases</span>
                        </button>
                      </div>
                    </div>

                    {/* Miniatura visual real del video */}
                    <div className="lg:col-span-5">
                      <a
                        href={latestVideo.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(latestVideo.videoId)}` : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Ver clase ${latestVideo.videoTitle} en YouTube`}
                        className="relative rounded-2xl overflow-hidden bg-black/60 border border-white/20 shadow-xl group cursor-pointer aspect-video flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        {latestVideo.thumbnailUrl ? (
                          <img 
                            src={latestVideo.thumbnailUrl} 
                            alt={latestVideo.videoTitle}
                            className="w-full h-full object-cover group-hover:scale-105 transition-all duration-500"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 flex items-center justify-center p-6 text-center">
                            <i className="fa-brands fa-youtube text-5xl text-red-500/80"></i>
                          </div>
                        )}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-between p-3.5">
                          <div className="self-end bg-[#0a3352]/90 backdrop-blur-md px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase text-[#fad02c] border border-white/10">
                            {latestVideo.moduleTitle}
                          </div>

                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-full bg-[#fad02c] text-[#0a3352] flex items-center justify-center text-lg font-black shadow-md group-hover:scale-110 group-hover:bg-white transition-all shrink-0">
                              <i className="fa-solid fa-play ml-0.5"></i>
                            </div>
                            <div className="min-w-0">
                              <p className="text-white font-black text-xs truncate">{latestVideo.videoTitle}</p>
                              <p className="text-white/70 text-[10px] font-semibold">Reproducir en YouTube</p>
                            </div>
                          </div>
                        </div>
                      </a>
                    </div>
                  </div>
                ) : videoError === 'No se encontraron videos disponibles para las materias de tu año.' ? (
                  <div className="py-6 px-4 text-center bg-white/5 rounded-2xl border border-white/10 space-y-3">
                    <p className="text-xs sm:text-sm font-bold text-white/90">
                      No se encontraron videos disponibles para las materias de tu año.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() => setActiveTab(TabType.RECORDED_CLASSES)}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#fad02c] hover:bg-[#ffe066] text-[#0a3352] text-xs font-black rounded-xl transition-all shadow-sm cursor-pointer"
                      >
                        <i className="fa-solid fa-layer-group"></i>
                        <span>Ver todas las clases</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div role="alert" className="py-6 px-4 text-center bg-white/5 rounded-2xl border border-white/10 space-y-3">
                    <p className="text-xs sm:text-sm font-bold text-white/90">
                      {videoError || 'No fue posible cargar la última clase de tu año.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        disabled={loadingVideo}
                        onClick={handleRetryVideo}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-white/15 hover:bg-white/25 active:scale-[0.99] text-white text-xs font-bold rounded-xl transition-all border border-white/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <i className={`fa-solid fa-rotate-right ${loadingVideo ? 'animate-spin' : ''}`}></i>
                        <span>Reintentar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab(TabType.RECORDED_CLASSES)}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#fad02c] hover:bg-[#ffe066] text-[#0a3352] text-xs font-black rounded-xl transition-all shadow-sm cursor-pointer"
                      >
                        <i className="fa-solid fa-layer-group"></i>
                        <span>Ver todas las clases</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Grilla con 3. ASISTENCIA y 4. PROMEDIO ACADÉMICO */}
          <div className="order-4 md:order-5 grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">

            {/* 3. ASISTENCIA */}
            <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between transition-all">
              <div>
                <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-xl flex items-center justify-center">
                      <i className="fa-solid fa-clipboard-check text-sm"></i>
                    </div>
                    <h4 className="font-black text-slate-900 dark:text-white text-base">Asistencia</h4>
                  </div>
                  <span className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-black px-2.5 py-1 rounded-lg border border-emerald-400/30 sbl-tabular">
                    {attendancePercentage}% Cumplimiento
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5 my-2">
                  <div className="sbl-card-inner p-3.5 rounded-2xl">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-1">Clases Asistidas</span>
                    <span className="text-2xl font-black text-slate-900 dark:text-white sbl-tabular">
                      {totalAttended} <span className="text-xs font-bold text-slate-600 dark:text-slate-400 font-sans">clases</span>
                    </span>
                  </div>

                  <div className="sbl-card-inner p-3.5 rounded-2xl">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-1">Porcentaje</span>
                    <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400 sbl-tabular">
                      {attendancePercentage}%
                    </span>
                  </div>
                </div>

                <div className="mt-3 p-3 bg-emerald-500/10 rounded-xl border border-emerald-400/25">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 sbl-tabular">
                    <strong className="text-emerald-800 dark:text-emerald-300 uppercase">Último registro:</strong>{' '}
                    {latestAttendance 
                      ? `${latestAttendance.module} (${latestAttendance.class_date})` 
                      : 'Sin asistencias registradas aún'}
                  </p>
                </div>
              </div>

              <div className="pt-5 mt-4 border-t border-slate-200/60 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.ATTENDANCE)}
                  className={`w-full py-2.5 active:scale-[0.99] text-white text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 group shadow-sm cursor-pointer sbl-focus-ring ${
                    isEditorial ? 'bg-[#697565] hover:bg-[#576253]' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <i className="fa-solid fa-plus text-xs"></i>
                  <span>Marcar asistencia</span>
                </button>
              </div>
            </div>

            {/* 4. RESUMEN DE NOTAS (Promedio Global + Módulo en Curso) */}
            <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between transition-all">
              <div>
                <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-sky-500/15 text-sky-700 dark:text-cyan-300 rounded-xl flex items-center justify-center">
                      <i className="fa-solid fa-graduation-cap text-sm"></i>
                    </div>
                    <h4 className="font-black text-slate-900 dark:text-white text-base">Resumen de Notas</h4>
                  </div>
                  <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest sbl-tabular">
                    Escala 1.0 - 7.0
                  </span>
                </div>

                {/* Bloques Paralelos: Promedio Global & Módulo en Curso */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 my-2">
                  {/* Promedio Global */}
                  <div className="sbl-card-inner p-3.5 rounded-2xl flex flex-col justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-1">
                      Promedio Global
                    </span>
                    {overallAverage ? (
                      <div className="flex items-baseline gap-1.5 sbl-tabular">
                        <span className={`text-2xl sm:text-3xl font-black ${Number(overallAverage) >= 4 ? 'text-sky-700 dark:text-cyan-300' : 'text-rose-600 dark:text-rose-400'}`}>
                          {overallAverage}
                        </span>
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-400">/ 7.0</span>
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-400 italic">Sin calificaciones</span>
                    )}
                    <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 mt-1.5 sbl-tabular">
                      {gradeSummary.evaluatedCount} {gradeSummary.evaluatedCount === 1 ? 'módulo evaluado' : 'módulos evaluados'}
                    </p>
                  </div>

                  {/* Módulo en Curso */}
                  <div className="sbl-card-inner p-3.5 rounded-2xl border-cyan-500/25 dark:border-cyan-400/20 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-sky-800 dark:text-cyan-300">
                        Módulo en Curso
                      </span>
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-cyan-300 sbl-tabular">
                        {gradeSummary.currentYearLabel}
                      </span>
                    </div>

                    <p className="text-xs font-black text-slate-900 dark:text-white truncate mb-1" title={gradeSummary.currentModuleName}>
                      {gradeSummary.currentModuleName}
                    </p>

                    {gradeSummary.currentModuleAverage ? (
                      <div className="flex items-baseline justify-between gap-2 sbl-tabular">
                        <div className="flex items-baseline gap-1">
                          <span className={`text-xl sm:text-2xl font-black ${Number(gradeSummary.currentModuleAverage) >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {gradeSummary.currentModuleAverage}
                          </span>
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">prom.</span>
                        </div>
                        {gradeSummary.currentModuleGrades.length > 0 && (
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {gradeSummary.currentModuleGrades.map(g => g.grade.toFixed(1)).join(' · ')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          Cursando · Sin nota aún
                        </span>
                        {gradeSummary.currentCohortAverage && (
                          <span className="text-[10px] font-black text-slate-700 dark:text-slate-300 sbl-tabular">
                            Año: {gradeSummary.currentCohortAverage}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Detalle Última Nota Registrada */}
                <div className="mt-3 p-3 bg-sky-500/10 rounded-xl border border-sky-400/25 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-wider text-sky-800 dark:text-cyan-300">
                      Última Nota Registrada
                    </p>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {latestGrade ? latestGrade.subject : 'Aún no hay evaluaciones registradas'}
                    </p>
                  </div>
                  {latestGrade && (
                    <span className={`text-base font-black shrink-0 sbl-tabular ${latestGrade.grade >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {latestGrade.grade.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-5 mt-4 border-t border-slate-200/60 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.MY_GRADES)}
                  className="w-full py-2.5 sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-cyan-500/20 text-slate-900 dark:text-slate-100 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 group cursor-pointer sbl-focus-ring"
                >
                  <span>Ver Hoja de Vida y Desglose de Notas</span>
                  <i className="fa-solid fa-arrow-right text-[10px] group-hover:translate-x-1 transition-transform"></i>
                </button>
              </div>
            </div>

          </div>

          {/* 5. AVISO RECIENTE */}
          <section aria-labelledby="recent-announcement-title" className="order-6">
            <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between transition-all">
              <div>
                <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-amber-500/15 text-amber-700 dark:text-amber-300 rounded-xl flex items-center justify-center">
                      <i className="fa-solid fa-bell text-sm"></i>
                    </div>
                    <h4 id="recent-announcement-title" className="font-black text-slate-900 dark:text-white text-base">
                      Aviso Reciente
                    </h4>
                  </div>
                  {mostRecentAnnouncement && (
                    <span className="bg-rose-500/15 text-rose-800 dark:text-rose-300 text-[10px] font-black px-2.5 py-0.5 rounded-lg uppercase tracking-wider border border-rose-400/30">
                      Nuevo
                    </span>
                  )}
                </div>

                {mostRecentAnnouncement ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h5 className="font-black text-slate-900 dark:text-white text-base leading-snug">
                        {mostRecentAnnouncement.title}
                      </h5>
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest shrink-0 sbl-tabular">
                        {new Date(mostRecentAnnouncement.created_at).toLocaleDateString('es-CL', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric'
                        })}
                      </span>
                    </div>

                    <p className="text-xs md:text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                      {mostRecentAnnouncement.content}
                    </p>
                  </div>
                ) : (
                  <div className="py-6 text-center sbl-card-inner rounded-2xl">
                    <i className="fa-regular fa-bell-slash text-xl text-slate-400 dark:text-slate-500 mb-1.5 block"></i>
                    <p className="text-xs text-slate-600 dark:text-slate-400 font-bold">No hay avisos recientes.</p>
                  </div>
                )}
              </div>

              <div className="pt-5 mt-4 border-t border-slate-200/60 dark:border-white/10 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.ANNOUNCEMENTS)}
                  className="w-full sm:w-auto px-6 py-2.5 sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-cyan-500/20 text-slate-900 dark:text-slate-100 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 group cursor-pointer sbl-focus-ring"
                >
                  <span>Ver todos los avisos</span>
                  <i className="fa-solid fa-arrow-right text-[10px] group-hover:translate-x-1 transition-transform"></i>
                </button>
              </div>
            </div>
          </section>

          {/* 6. PLAN DE LECTURA BÍBLICA DEL MÓDULO + COMUNIDAD Y SECRETARÍA */}
          <section aria-label="Lectura bíblica del módulo y servicios comunitarios" className="order-7 space-y-5 sm:space-y-6">
            {/* Plan de Lectura Bíblica ligado al Módulo en Curso */}
            <div className="sbl-panel rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 border border-cyan-500/25">
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
                    Plan de Lectura del Módulo
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                    {currentReadingPlan.moduleName}
                  </span>
                </div>
                <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                  {currentReadingPlan.title}
                </h4>
                <div className="flex items-center gap-3">
                  <div className={`flex-1 h-2 rounded-full overflow-hidden max-w-md ${isEditorial ? 'bg-[#EDE7DA]' : 'bg-slate-200 dark:bg-white/10'}`}>
                    <div
                      className={`h-full transition-all duration-300 ${
                        isEditorial
                          ? 'bg-[#182B3A]'
                          : 'bg-gradient-to-r from-[#0a3352] to-cyan-500 dark:from-[#fad02c] dark:to-amber-400'
                      }`}
                      style={{ width: `${readingPlanStats.percent}%` }}
                    />
                  </div>
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200 sbl-tabular whitespace-nowrap">
                    {readingPlanStats.completedCount} / {readingPlanStats.total} cap. ({readingPlanStats.percent}%)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {readingPlanStats.nextChapter && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenBibleChapter
                        ? onOpenBibleChapter(readingPlanStats.nextChapter!.chapterId)
                        : setActiveTab(TabType.BIBLE)
                    }
                    className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring ${
                      isEditorial
                        ? 'bg-[#182B3A] hover:bg-[#213A4E] text-[#F5F1E8]'
                        : 'bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423]'
                    }`}
                  >
                    <i className="fa-solid fa-book-bible text-xs"></i>
                    <span>
                      {readingPlanStats.completedCount === readingPlanStats.total
                        ? 'Repasar plan en Biblia Online'
                        : `Leer ${readingPlanStats.nextChapter.label}`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
              <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 bg-amber-500/15 text-amber-700 dark:text-[#fad02c] rounded-xl flex items-center justify-center shrink-0">
                    <i className="fa-solid fa-file-circle-check text-base"></i>
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-black text-slate-900 dark:text-white text-base">
                      Centro de Solicitudes
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-1">
                      Justifica inasistencias con respaldo o solicita certificados y prórrogas en línea.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.REQUESTS)}
                  className="w-full py-2.5 sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-[#fad02c] dark:hover:text-[#040c18] text-slate-900 dark:text-white text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <span>Abrir mis solicitudes</span>
                  <i className="fa-solid fa-arrow-right text-[10px]"></i>
                </button>
              </div>

              <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-xl flex items-center justify-center shrink-0">
                    <i className="fa-solid fa-comments text-base"></i>
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-black text-slate-900 dark:text-white text-base">
                      Chat Grupal SBL
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-1">
                      Comparte preguntas de clase, archivos de estudio y versículos en vivo con tu curso.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.COMMUNITY)}
                  className="w-full py-2.5 sbl-card-inner hover:bg-emerald-600 hover:text-white text-slate-900 dark:text-white text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <span>Entrar al chat</span>
                  <i className="fa-solid fa-arrow-right text-[10px]"></i>
                </button>
              </div>

              <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between gap-4 border border-rose-500/20">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded-xl flex items-center justify-center shrink-0">
                    <i className="fa-solid fa-hands-praying text-base"></i>
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-black text-slate-900 dark:text-white text-base">
                      Muro Vivo de Oración
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-1">
                      Un espacio sereno para compartir motivos de intercesión y celebrar respuestas de Dios.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab(TabType.PRAYER_WALL)}
                  className="w-full py-2.5 sbl-card-inner hover:bg-rose-600 hover:text-white text-slate-900 dark:text-white text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <span>Abrir Muro de Oración</span>
                  <i className="fa-solid fa-arrow-right text-[10px]"></i>
                </button>
              </div>
            </div>
          </section>

          <div className="order-8">
            <CmsCustomBlocks placement={['dashboard', 'students']} />
          </div>
        </div>
      )}

      {/* DASHBOARD PARA DOCENTES */}
      {isTeacher && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {/* Active Students Card */}
          <div 
            onClick={() => setActiveTab(TabType.TEACHER_PANEL)}
            className="sbl-hero-card rounded-3xl p-6 sm:p-7 text-white cursor-pointer hover:brightness-105 transition-all"
          >
            <div className="flex justify-between items-start mb-3">
              <div className="w-11 h-11 bg-white/15 rounded-xl flex items-center justify-center text-xl">
                <i className="fa-solid fa-users text-[#fad02c]"></i>
              </div>
              <i className="fa-solid fa-arrow-right text-sky-200/70 text-xs"></i>
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-sky-200/80 mb-1">Alumnos Activos</p>
            <p className="text-4xl font-black sbl-tabular">{activeStudents.length}</p>
          </div>

          {/* Quick Actions Card */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-center gap-3">
            <h3 className="font-black text-slate-900 dark:text-white text-base mb-1">Acciones Rápidas</h3>
            <button 
              type="button"
              onClick={() => setActiveTab(TabType.TEACHER_PANEL)}
              className={`w-full sbl-card-inner font-extrabold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2 text-xs cursor-pointer sbl-focus-ring ${
                isEditorial
                  ? 'hover:bg-[#182B3A] hover:text-[#F5F1E8] text-[#182B3A]'
                  : 'hover:bg-[#0a3352] hover:text-white dark:hover:bg-cyan-500/20 text-slate-900 dark:text-white'
              }`}
            >
              <i className="fa-solid fa-pen-to-square"></i> Ingresar Notas
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab(TabType.ANNOUNCEMENTS)}
              className={`w-full text-white font-extrabold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm text-xs cursor-pointer sbl-focus-ring ${
                isEditorial ? 'bg-[#697565] hover:bg-[#576253]' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <i className="fa-solid fa-bullhorn"></i> Crear Comunicado
            </button>
          </div>

          {/* Recent Announcements Card */}
          <div 
            onClick={() => setActiveTab(TabType.ANNOUNCEMENTS)}
            className="sbl-panel rounded-3xl p-6 sm:p-7 cursor-pointer transition-all flex flex-col"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                <i className="fa-solid fa-clock-rotate-left text-sky-700 dark:text-[#fad02c]"></i> Historial Avisos
              </h3>
            </div>
            <div className="space-y-2.5 flex-grow">
              {teacherAnnouncements.length > 0 ? (
                teacherAnnouncements.map((ann) => (
                  <div key={ann.id} className="sbl-card-inner rounded-xl p-2.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{ann.title}</p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400 sbl-tabular">{new Date(ann.created_at).toLocaleDateString()}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-400 italic">No has creado avisos.</p>
              )}
            </div>
          </div>

          {/* Nuevos Módulos de Gestión y Comunidad para Docentes/Admin */}
          <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => setActiveTab(TabType.REQUESTS)}
              className="sbl-panel rounded-2xl p-5 text-left hover:border-amber-500/40 transition-all cursor-pointer sbl-focus-ring flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-[#fad02c]">Secretaría</p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">Solicitudes y Justificativos</p>
              </div>
              <i className="fa-solid fa-file-circle-check text-xl text-amber-600 dark:text-[#fad02c] shrink-0"></i>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(TabType.COMMUNITY)}
              className="sbl-panel rounded-2xl p-5 text-left hover:border-emerald-500/40 transition-all cursor-pointer sbl-focus-ring flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Chat SBL</p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">Comunidad por Año</p>
              </div>
              <i className="fa-solid fa-comments text-xl text-emerald-600 dark:text-emerald-400 shrink-0"></i>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(TabType.PRAYER_WALL)}
              className="sbl-panel rounded-2xl p-5 text-left hover:border-rose-500/40 transition-all cursor-pointer sbl-focus-ring flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-rose-700 dark:text-rose-300">Intercesión</p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">Muro Vivo de Oración</p>
              </div>
              <i className="fa-solid fa-hands-praying text-xl text-rose-600 dark:text-rose-300 shrink-0"></i>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(TabType.ADMINISTRATION)}
              className="sbl-panel rounded-2xl p-5 text-left hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-cyan-300">Admisión Online</p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">Postulantes y Matrícula</p>
              </div>
              <i className="fa-solid fa-user-plus text-xl text-sky-700 dark:text-cyan-300 shrink-0"></i>
            </button>
          </div>

          <div className="md:col-span-3">
            <StudentOnboardingGuide
              userId={user?.id ? `staff_preview_${user.id}` : undefined}
              studentType="regular"
              yearLevel={1}
              defaultCollapsed
              isStaffPreview
              onNavigate={setActiveTab}
            />
          </div>
          <div className="md:col-span-3">
            <CmsCustomBlocks placement="dashboard" />
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardSection;

