
import React, { useState, useEffect, useMemo } from 'react';
import { UserProfile, Grade, PaymentRecord, Announcement, TabType, StudentModuleProgress, CourseValidationRecord } from '../types';
import { logUserActivity } from '../services/activityService';
import { CURRICULUM } from '../constants';
import { useInstitutionalSettings, useSiteCmsConfig, formatClp } from '../services/settingsService';
import {
  AGREEMENT_TYPE_META,
  computeEffectiveFeeCLP,
  useMyFinancialAgreement,
} from '../services/financialAgreementService';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { 
  calculateStudentFinancialOverview, 
  isMonthApplicableForStudent, 
  isMatriculaApplicableForStudent,
  isFeeExemptStudent,
  getActiveAcademicMonths
} from '../services/billingService';
import { 
  getDeduplicatedGrades, 
  getStudentCurrentModuleGradeSummary, 
  doesSubjectMatchModule 
} from '../services/gradeService';
import { 
  TrendingUp, 
  CalendarCheck, 
  Award, 
  CreditCard, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Megaphone, 
  GraduationCap, 
  User, 
  BookOpen, 
  ShieldCheck, 
  ArrowRight,
  Sparkles,
  RotateCcw,
  Layers,
  Calendar,
  FileCheck2
} from 'lucide-react';
import StudentIdCard from './StudentIdCard';

interface HojaDeVidaProps {
  student: Partial<UserProfile>;
  grades: Grade[];
  payments: PaymentRecord[];
  attendanceCount: number;
  announcements: Announcement[];
  setActiveTab: (tab: TabType) => void;
  onJustifyAbsence?: (date?: string, moduleName?: string) => void;
  progress?: Record<string, boolean>;
}

const HojaDeVida: React.FC<HojaDeVidaProps> = ({ student, grades, payments, attendanceCount, announcements, setActiveTab, onJustifyAbsence, progress }) => {
  const { isEditorial } = useVisualIdentity();
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.MY_GRADES];
  const activeCycle = instSettings.academic_year || 2026;
  const [selectedYear, setSelectedYear] = useState<number>(activeCycle);
  const [enrolledModule, setEnrolledModule] = useState<(StudentModuleProgress & { module?: { name?: string; nominal_year?: number } }) | null>(null);
  const [validatedModules, setValidatedModules] = useState<CourseValidationRecord[]>([]);
  const { agreement: myFinancialAgreement } = useMyFinancialAgreement(student?.id);

  useEffect(() => {
    if (selectedYear !== 2025 && activeCycle !== selectedYear) {
      setSelectedYear(activeCycle);
    }
  }, [activeCycle, selectedYear]);

  useEffect(() => {
    if (student.id && student.full_name) {
      logUserActivity(student.id, student.full_name, 'tab_change', 'Visitó su Hoja de Vida (Inicio)');
    }
  }, [student.id, student.full_name]);

  useEffect(() => {
    if (!student.id) return;
    let isMounted = true;
    const loadEnrolled = async () => {
      try {
        const { data, error } = await supabase
          .from('student_module_progress')
          .select('*, module:curriculum_modules(name, nominal_year)')
          .eq('user_id', student.id)
          .eq('status', 'enrolled')
          .limit(1);
        if (!error && data && data.length > 0 && isMounted) {
          setEnrolledModule(data[0] as any);
        }
      } catch {
        // Silencioso: fallback determinista
      }

      try {
        const valRes = await authFetch('/api/my/validations');
        if (valRes.ok) {
          const valData = await valRes.json().catch(() => ({}));
          if (isMounted && Array.isArray(valData?.validations)) {
            setValidatedModules(valData.validations as CourseValidationRecord[]);
          }
        }
      } catch {
        // Silencioso
      }
    };
    loadEnrolled();
    return () => { isMounted = false; };
  }, [student.id]);

  const deduplicatedGrades = useMemo(() => getDeduplicatedGrades(grades), [grades]);
  const gradeSummary = useMemo(
    () => getStudentCurrentModuleGradeSummary(student, grades, enrolledModule),
    [student, grades, enrolledModule]
  );

  const averageGrade = gradeSummary.overallAverage || '0.0';

  // LÓGICA DE STATUS FINANCIERO DINÁMICO CENTRALIZADA
  const financialOverview = useMemo(() => {
    return calculateStudentFinancialOverview(
      student,
      payments,
      selectedYear,
      instSettings.billing_end_month,
      instSettings.billing_end_month_by_year
    );
  }, [student, payments, selectedYear, instSettings.billing_end_month, instSettings.billing_end_month_by_year]);

  const activeCycleMonths = useMemo(() => {
    return getActiveAcademicMonths(
      selectedYear,
      instSettings.billing_end_month,
      instSettings.billing_end_month_by_year
    );
  }, [selectedYear, instSettings.billing_end_month, instSettings.billing_end_month_by_year]);

  const isExempt = isFeeExemptStudent(student);
  const financialCardStyle = isExempt
    ? {
        surface: 'sbl-status-cyan',
        badge: 'bg-cyan-600 text-white',
        tag: 'EXENTO',
      }
    : financialOverview.isPendingConfig
      ? {
          surface: 'sbl-status-amber',
          badge: 'bg-amber-500 text-[#040c18]',
          tag: 'POR CONFIGURAR',
        }
      : financialOverview.hasLatePayments
        ? {
            surface: 'sbl-status-rose',
            badge: 'bg-rose-600 text-white',
            tag: `ATRASADO · ${financialOverview.pendingCount}`,
          }
        : {
            surface: 'sbl-status-emerald',
            badge: 'bg-emerald-600 text-white',
            tag: 'AL DÍA',
          };

  // Filtramos pagos por el año seleccionado
  const currentYearPayments = payments.filter(p => p.item_name.includes(selectedYear.toString()));

  // Verificamos Matrícula del año seleccionado
  const matriculaApplicable = isMatriculaApplicableForStudent(student, selectedYear);
  const matriculaItem = currentYearPayments.find(p => p.item_name.toLowerCase().includes('matrícula') || p.item_name.toLowerCase().includes('matricula'));
  const isMatriculaPaid = matriculaItem?.status === 'paid';
  const isMatriculaPending = financialOverview.isMatriculaPending;

  const currentGroupLevel = student.current_group_level || student.year_level || 4;
  const isRound1 = (student.curriculum_round || 1) === 1;

  // Anuncios Recientes (Últimos 2)
  const recentAnnouncements = announcements
    .filter(a => a.target_type === 'all' || a.target_type === 'module' || (a.target_type === 'student' && (a.target_id === student.id || a.target_id === student.full_name)))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 2);

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado */}
      <div className="space-y-1">
        <p
          className={
            isEditorial
              ? 'sbl-editorial-kicker'
              : 'text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300'
          }
        >
          {sectionHdr?.eyebrow || 'Ficha del Estudiante'}
        </p>
        <h2
          className={`text-2xl sm:text-3xl lg:text-4xl tracking-tight ${
            isEditorial
              ? 'sbl-editorial-serif font-bold text-[#182B3A]'
              : 'font-black sbl-section-heading'
          }`}
        >
          {sectionHdr?.title || 'Perfil y Notas · Hoja de Vida'}
        </h2>
        <p
          className={`text-sm sm:text-base font-medium ${
            isEditorial ? 'text-[#303438]' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {sectionHdr?.subtitle || 'Expediente individual con carnet estudiantil, métricas, notas e historial financiero.'}
        </p>
      </div>

      {/* Resumen Superior */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <div className="sbl-panel p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Promedio Global</p>
          <div className="my-2 flex items-baseline gap-1.5">
            <span className={`text-2xl sm:text-3xl font-black tracking-tight sbl-tabular ${Number(averageGrade) >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {averageGrade}
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 sbl-tabular">/ 7.0</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium truncate" title={gradeSummary.currentModuleName}>
            En curso: <span className="font-bold text-sky-800 dark:text-cyan-300">{gradeSummary.currentModuleName}</span>
          </p>
        </div>

        <div className="sbl-panel p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Clases Asistidas</p>
          <div className="my-2">
            <span className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white sbl-tabular">
              {attendanceCount}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button 
              type="button"
              onClick={() => setActiveTab(TabType.ATTENDANCE)}
              className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] hover:underline flex items-center gap-1 cursor-pointer sbl-focus-ring rounded"
            >
              <span>Asistencia</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            {onJustifyAbsence && (
              <button
                type="button"
                onClick={() => onJustifyAbsence(undefined, gradeSummary.currentModuleName)}
                className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 hover:underline flex items-center gap-1 cursor-pointer sbl-focus-ring rounded"
              >
                <FileCheck2 className="w-3 h-3" />
                <span>Justificar falta</span>
              </button>
            )}
          </div>
        </div>

        <div className="sbl-panel p-4 sm:p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Grupo Actual</p>
          <div className="my-2">
            <span className="text-2xl sm:text-3xl font-black tracking-tight text-sky-800 dark:text-cyan-300 sbl-tabular">
              {currentGroupLevel}° Año
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">{student.curriculum_round === 2 ? '2ª Vuelta' : '1ª Vuelta'}</p>
        </div>

        <div className={`${financialCardStyle.surface} p-4 sm:p-5 rounded-2xl flex flex-col justify-between`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-widest sbl-tabular">Finanzas ({selectedYear})</p>
            <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider sbl-tabular ${financialCardStyle.badge}`}>
              {financialCardStyle.tag}
            </span>
          </div>
          <div className="my-2">
            <span className="text-xs sm:text-sm font-black tracking-tight text-slate-900 dark:text-white">
              {financialOverview.statusMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab(TabType.TRANSFER)}
            className="text-[10px] font-black uppercase tracking-wider text-slate-900 dark:text-[#fad02c] hover:underline flex items-center gap-1 cursor-pointer sbl-focus-ring rounded"
          >
            <span>Ir a Tesorería</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Carnet Estudiantil Digital con QR */}
      <div id="carnet-estudiantil">
        <StudentIdCard student={student} />
      </div>

      {/* Grilla de Pagos y Mensualidades */}
      <div className="sbl-panel p-5 sm:p-7 rounded-3xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-slate-900 dark:text-white text-base">
                Control de Mensualidades y Matrícula
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Estado mensual de obligaciones calculadas según fecha de ingreso e inicio de cobros
              </p>
            </div>
          </div>
          
          <div className="flex sbl-glass-subtle p-1 rounded-xl self-start sm:self-auto">
            <button 
              type="button"
              onClick={() => setSelectedYear(2025)} 
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black sbl-tabular transition-all cursor-pointer sbl-focus-ring ${
                isEditorial
                  ? selectedYear === 2025
                    ? 'bg-[#182B3A] text-[#F5F1E8] shadow-xs'
                    : 'text-[#5A5F64] hover:text-[#182B3A]'
                  : selectedYear === 2025
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              2025
            </button>
            <button 
              type="button"
              onClick={() => setSelectedYear(activeCycle)} 
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black sbl-tabular transition-all cursor-pointer sbl-focus-ring ${
                isEditorial
                  ? selectedYear === activeCycle
                    ? 'bg-[#182B3A] text-[#F5F1E8] shadow-xs'
                    : 'text-[#5A5F64] hover:text-[#182B3A]'
                  : selectedYear === activeCycle
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {activeCycle}
            </button>
          </div>
        </div>

        {myFinancialAgreement && myFinancialAgreement.is_active && Number(myFinancialAgreement.academic_year) === selectedYear && (
          <div className="p-3.5 rounded-2xl sbl-card-inner border border-violet-500/35 bg-violet-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase border ${AGREEMENT_TYPE_META[myFinancialAgreement.agreement_type].badgeClass}`}>
                {AGREEMENT_TYPE_META[myFinancialAgreement.agreement_type].shortLabel}
              </span>
              <span className="font-black text-slate-900 dark:text-white">{myFinancialAgreement.title}</span>
              {myFinancialAgreement.installments_note && (
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  · {myFinancialAgreement.installments_note}
                </span>
              )}
            </div>
            <div className="font-black text-emerald-700 dark:text-emerald-300 sbl-tabular shrink-0">
              Matrícula: {formatClp(computeEffectiveFeeCLP(instSettings.enrollment_fee_clp, myFinancialAgreement, 'enrollment', selectedYear).effectiveClp)} · Mensualidad: {formatClp(computeEffectiveFeeCLP(instSettings.monthly_fee_clp, myFinancialAgreement, 'monthly', selectedYear).effectiveClp)}
            </div>
          </div>
        )}
        
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 sm:gap-3">
          <div className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 ${
            !matriculaApplicable
              ? 'sbl-glass-subtle opacity-60 text-slate-600 dark:text-slate-400'
              : isMatriculaPaid 
                ? 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-900 dark:text-emerald-300' 
                : isMatriculaPending 
                  ? 'sbl-card-inner bg-rose-500/12 border-rose-400/40 text-rose-900 dark:text-rose-300' 
                  : 'sbl-card-inner text-slate-600 dark:text-slate-400'
          }`}>
            <p className="text-[10px] font-black uppercase tracking-wider">Matrícula</p>
            {!matriculaApplicable ? (
              <span className="text-[10px] font-bold">No aplica</span>
            ) : isMatriculaPaid ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            ) : isMatriculaPending ? (
              <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            ) : (
              <Clock className="w-5 h-5 text-slate-500 dark:text-slate-400" />
            )}
          </div>

          {activeCycleMonths.map(m => {
            const isApplicable = isMonthApplicableForStudent(
              student,
              m,
              selectedYear,
              instSettings.billing_end_month,
              instSettings.billing_end_month_by_year
            );
            const payment = currentYearPayments.find(p => 
              p.item_name.toLowerCase().includes(m.toLowerCase())
            );
            
            const isPaid = payment?.status === 'paid';
            const isLate = isApplicable && (payment?.status === 'late' || financialOverview.pendingMonths.includes(m));

            return (
              <div 
                key={m} 
                className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 ${
                  !isApplicable
                    ? 'sbl-glass-subtle opacity-60 text-slate-600 dark:text-slate-400'
                    : isPaid 
                      ? 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-900 dark:text-emerald-300' 
                      : isLate 
                        ? 'sbl-card-inner bg-rose-500/12 border-rose-400/40 text-rose-900 dark:text-rose-300' 
                        : 'sbl-card-inner text-slate-600 dark:text-slate-400'
                }`}
              >
                <p className="text-[10px] font-black uppercase tracking-wider">{m}</p>
                {!isApplicable ? (
                  <span className="text-[10px] font-bold">Exento</span>
                ) : isPaid ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                ) : isLate ? (
                  <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                ) : (
                  <Clock className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-bold uppercase justify-center border-t border-slate-200/60 dark:border-white/10 pt-4">
          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" /> 
            <span>Pagado</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <Clock className="w-4 h-4" /> 
            <span>Pendiente</span>
          </div>
          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-4 h-4" /> 
            <span>Atrasado</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <Calendar className="w-4 h-4" />
            <span>Exento / No Aplica</span>
          </div>
        </div>
      </div>

      {/* Sección de Anuncios Recientes */}
      <div className="sbl-panel p-5 sm:p-7 rounded-3xl space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-slate-900 dark:text-white text-base">
              Últimos Avisos y Comunicados
            </h4>
          </div>
          <button 
            type="button"
            onClick={() => setActiveTab(TabType.ANNOUNCEMENTS)}
            className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] hover:underline flex items-center gap-1 cursor-pointer sbl-focus-ring rounded"
          >
            <span>Ver todos</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {recentAnnouncements.length > 0 ? (
            recentAnnouncements.map((announcement) => (
              <div 
                key={announcement.id} 
                className="p-4 sm:p-5 rounded-2xl sbl-card-inner space-y-2.5"
              >
                <div className="flex justify-between items-center">
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                    announcement.type === 'urgent' ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300' :
                    announcement.type === 'reminder' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' :
                    'bg-sky-500/15 text-sky-800 dark:text-cyan-300'
                  }`}>
                    {announcement.type === 'urgent' ? 'Urgente' : announcement.type === 'reminder' ? 'Recordatorio' : 'Informativo'}
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 sbl-tabular">
                    {new Date(announcement.created_at).toLocaleDateString()}
                  </span>
                </div>
                <h5 className="font-bold text-slate-900 dark:text-white text-sm line-clamp-1">
                  {announcement.title}
                </h5>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                  {announcement.content}
                </p>
              </div>
            ))
          ) : (
            <div className="col-span-2 text-center py-6">
              <p className="text-slate-600 dark:text-slate-400 text-xs font-medium">No hay anuncios recientes.</p>
            </div>
          )}
        </div>
      </div>

      {/* Notas y Asistencia Detallada */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Resumen de Notas y Calificaciones */}
        <div className="sbl-panel p-5 sm:p-7 rounded-3xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base">
                  Resumen de Notas
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Promedio global y avance del módulo en curso
                </p>
              </div>
            </div>
          </div>

          {/* Tarjetas Resumen: Promedio Global y Módulo en Curso */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 sbl-card-inner rounded-2xl">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Promedio Global
              </p>
              <div className="flex items-baseline gap-1.5 mt-1 sbl-tabular">
                <span className={`text-2xl font-black ${gradeSummary.overallAverage && Number(gradeSummary.overallAverage) >= 4 ? 'text-sky-700 dark:text-cyan-300' : 'text-slate-700 dark:text-slate-300'}`}>
                  {gradeSummary.overallAverage || '—'}
                </span>
                {gradeSummary.overallAverage && (
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">/ 7.0</span>
                )}
              </div>
              <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 mt-1 sbl-tabular">
                {gradeSummary.evaluatedCount} {gradeSummary.evaluatedCount === 1 ? 'asignatura evaluada' : 'asignaturas evaluadas'}
              </p>
            </div>

            <div className="p-3.5 sbl-card-inner rounded-2xl border-cyan-500/25 dark:border-cyan-400/20">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-sky-800 dark:text-cyan-300">
                  Módulo en Curso
                </p>
                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-cyan-300 sbl-tabular">
                  {gradeSummary.currentYearLabel}
                </span>
              </div>
              <p className="text-xs font-black text-slate-900 dark:text-white truncate mt-1" title={gradeSummary.currentModuleName}>
                {gradeSummary.currentModuleName}
              </p>
              {gradeSummary.currentModuleAverage ? (
                <div className="flex items-baseline justify-between gap-2 mt-1 sbl-tabular">
                  <div className="flex items-baseline gap-1">
                    <span className={`text-xl font-black ${Number(gradeSummary.currentModuleAverage) >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {gradeSummary.currentModuleAverage}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">prom.</span>
                  </div>
                  {gradeSummary.currentModuleGrades.length > 0 && (
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      Notas: {gradeSummary.currentModuleGrades.map(g => g.grade.toFixed(1)).join(' · ')}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    Cursando · Sin notas aún
                  </span>
                  {gradeSummary.currentCohortAverage && (
                    <span className="text-[10px] font-black text-slate-600 dark:text-slate-300 sbl-tabular">
                      Año: {gradeSummary.currentCohortAverage}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {deduplicatedGrades.length === 0 ? (
            <p className="text-slate-600 dark:text-slate-400 text-xs italic py-4 text-center">Aún no hay notas registradas en el sistema.</p>
          ) : (
            <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
              {deduplicatedGrades.map(g => {
                const isCurrentModule = doesSubjectMatchModule(g.subject, gradeSummary.currentModuleName);
                return (
                  <div key={g.id} className={`flex justify-between items-center p-3.5 sbl-card-inner rounded-2xl ${isCurrentModule ? 'border-cyan-500/40 dark:border-cyan-400/35' : ''}`}>
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100 block text-xs sm:text-sm truncate">
                          {g.subject}
                        </span>
                        {isCurrentModule && (
                          <span className="shrink-0 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-cyan-500/15 text-sky-800 dark:text-cyan-300">
                            En curso
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase sbl-tabular">
                        {new Date(g.date).toLocaleDateString()}
                      </span>
                    </div>
                    <span className={`font-black text-lg shrink-0 sbl-tabular ${g.grade >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {g.grade.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Información del Alumno */}
        <div className="sbl-panel p-5 sm:p-7 rounded-3xl space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-slate-900 dark:text-white text-base">
              Información del Alumno
            </h4>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 sbl-card-inner rounded-2xl">
              <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase mb-0.5">Nombre Completo</p>
              <p className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">{student.full_name}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 sbl-card-inner rounded-2xl">
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase mb-0.5">Año de Ingreso</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base sbl-tabular">
                  {student.admission_year || 'Por completar'}
                </p>
              </div>
              <div className="p-3.5 sbl-card-inner rounded-2xl">
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase mb-0.5">Grupo Actual (Año)</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base sbl-tabular">
                  {currentGroupLevel}° Año
                </p>
              </div>
              <div className="col-span-2 p-3.5 sbl-card-inner rounded-2xl">
                <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase mb-0.5">Ronda Curricular</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                  {student.curriculum_round === 2 ? '2ª Vuelta (Recuperación)' : '1ª Vuelta (Módulos activos)'}
                </p>
              </div>
            </div>

            <div className="p-3.5 sbl-card-inner rounded-2xl">
              <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase mb-0.5">Título de Grado Obtenible</p>
              <p className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                {(() => {
                  const approvedSubjects = CURRICULUM.filter(subject => {
                    const isValidated = validatedModules.some(v =>
                      doesSubjectMatchModule(v.module_name, subject.name)
                    );
                    if (isValidated) return true;
                    const gradeRecord = grades.find(g =>
                      doesSubjectMatchModule(g.subject, subject.name)
                    );
                    return gradeRecord && gradeRecord.grade >= 4.0;
                  });

                  const count = approvedSubjects.length;
                  if (count >= 24) return 'Bachiller en Biblia y Teología (24 Módulos)';
                  if (count >= 16) return 'Estudios Teológicos (16 Módulos)';
                  if (count >= 8) return 'Estudios Bíblicos (8 Módulos)';
                  return `En curso (${count} módulos aprobados)`;
                })()}
              </p>
              {validatedModules.length > 0 && (
                <p className="text-[11px] font-bold text-violet-700 dark:text-violet-300 mt-1 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Incluye {validatedModules.length}{' '}
                    {validatedModules.length === 1 ? 'asignatura convalidada' : 'asignaturas convalidadas'}
                  </span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 p-3.5 sbl-card-inner bg-sky-500/10 rounded-2xl text-sky-900 dark:text-cyan-300 border-sky-400/25">
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <p className="text-xs font-medium">Expediente verificado y protegido por la Secretaría Académica SBL.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HojaDeVida;

