import React, { lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import type {
  AttendanceRecord,
  Grade,
  InstitutionalSettings,
  PaymentRecord,
  UserProfile,
} from '../types';
import { ALL_MODULES_FLAT, MODULES_BY_YEAR } from '../constants';
import { doesSubjectMatchModule, normalizeSubjectName } from '../services/gradeService';
import {
  ACADEMIC_MONTHS,
  getActiveAcademicMonths,
  getStudentTypeLabel,
  getYearlyPaymentVisualGrid,
  hasValidBillingStart,
  isFeeExemptStudent,
} from '../services/billingService';
import { PortalSectionSkeleton } from './LoadingExperience';

const AcademicTrajectory = lazy(() => import('./AcademicTrajectory'));

export interface DailyEvalFormState {
  academic_year: string;
  module: string;
  date: string;
  grade_attendance: string;
  grade_camera: string;
  grade_participation: string;
}

export interface ManualAttFormState {
  module: string;
  date: string;
  year: string;
}

export interface StudentDossierModalProps {
  selectedStudent: UserProfile | null;
  currentUserRole: UserProfile['role'];
  activeDetailTab: 'daily' | 'attendance' | 'payments' | 'trajectory' | 'summary';
  setActiveDetailTab: (tab: 'daily' | 'attendance' | 'payments' | 'trajectory' | 'summary') => void;
  onClose: () => void;
  studentGrades: Grade[];
  studentAttendance: AttendanceRecord[];
  studentPayments: PaymentRecord[];
  instSettings: InstitutionalSettings;
  paymentYear: number;
  setPaymentYear: (year: number) => void;
  availablePaymentYears: number[];
  sendPaymentReceipt: boolean;
  setSendPaymentReceipt: (value: boolean) => void;
  isUpdatingPayment: string | null;
  isSendingEmail: boolean;
  isSavingGrade: boolean;
  isSavingAttendance: boolean;
  dailyEval: DailyEvalFormState;
  setDailyEval: React.Dispatch<React.SetStateAction<DailyEvalFormState>>;
  manualFilterLevel: string;
  setManualFilterLevel: (level: string) => void;
  manualAtt: ManualAttFormState;
  setManualAtt: React.Dispatch<React.SetStateAction<ManualAttFormState>>;
  formatGradeDateStr: (dateInput?: string) => string;
  formatAttendanceDateStr: (dateInput?: string) => string;
  onOpenAdminUserEdit: (student: UserProfile) => void;
  onUpdatePayment: (
    month: string,
    year: number,
    newStatus: 'paid' | 'late' | 'pending',
    exactItemName?: string
  ) => void;
  onSendPaymentReminder: () => void;
  onSaveDailyEval: (e: React.FormEvent) => void;
  onDeleteGrade: (grade: Grade) => void;
  onSaveManualAttendance: (e: React.FormEvent) => void;
  onDeleteAttendance: (attendance: AttendanceRecord) => void;
  onStudentProfileUpdated: (updated: UserProfile) => void;
  onPreviewReport?: () => void;
  onDownloadReport?: () => void;
  onNotifyReport?: () => void;
}

const calculateModuleAverage = (moduleName: string, grds: Grade[]) => {
  const moduleGrades = grds.filter((g) => doesSubjectMatchModule(g.subject, moduleName));
  if (moduleGrades.length === 0) return '0.0';
  const sum = moduleGrades.reduce((acc, curr) => acc + curr.grade, 0);
  return (sum / moduleGrades.length).toFixed(1);
};

const StudentDossierModal: React.FC<StudentDossierModalProps> = ({
  selectedStudent,
  currentUserRole,
  activeDetailTab,
  setActiveDetailTab,
  onClose,
  studentGrades,
  studentAttendance,
  studentPayments,
  instSettings,
  paymentYear,
  setPaymentYear,
  availablePaymentYears,
  sendPaymentReceipt,
  setSendPaymentReceipt,
  isUpdatingPayment,
  isSendingEmail,
  isSavingGrade,
  isSavingAttendance,
  dailyEval,
  setDailyEval,
  manualFilterLevel,
  setManualFilterLevel,
  manualAtt,
  setManualAtt,
  formatGradeDateStr,
  formatAttendanceDateStr,
  onOpenAdminUserEdit,
  onUpdatePayment,
  onSendPaymentReminder,
  onSaveDailyEval,
  onDeleteGrade,
  onSaveManualAttendance,
  onDeleteAttendance,
  onStudentProfileUpdated,
  onPreviewReport,
  onDownloadReport,
  onNotifyReport,
}) => {
  if (!selectedStudent) return null;

  const isStaff = currentUserRole === 'teacher' || (currentUserRole as string) === 'admin';

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/70 dark:bg-[#020812]/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div className="sbl-glass-strong rounded-2xl md:rounded-3xl w-[calc(100vw-16px)] sm:w-full max-w-6xl max-h-[calc(100dvh-20px)] md:max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-scale-up relative">
        <div className="p-3.5 sm:p-4 md:p-6 border-b border-slate-300/60 dark:border-sky-200/10 flex justify-between items-center gap-2 sbl-glass-subtle shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 md:gap-4 min-w-0 pr-2">
            <div className="w-9 h-9 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#040c18] rounded-xl md:rounded-2xl flex items-center justify-center text-base sm:text-lg md:text-xl font-black shadow-xs shrink-0">
              {selectedStudent.full_name ? selectedStudent.full_name[0].toUpperCase() : '?'}
            </div>
            <div className="min-w-0">
              <h3 id="student-modal-title" className="text-sm sm:text-base md:text-xl font-black text-slate-900 dark:text-white truncate">
                {selectedStudent.full_name}
              </h3>
              <p className="text-[10px] font-mono text-slate-600 dark:text-slate-400 uppercase tracking-widest truncate">
                Control Académico y Tesorería
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onPreviewReport && (
              <button
                type="button"
                onClick={onPreviewReport}
                title="Vista previa del reporte PDF"
                aria-label="Vista previa del reporte PDF"
                className="h-9 sm:h-10 px-2.5 sm:px-3 sbl-card-inner rounded-xl flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] text-[11px] font-black transition-all cursor-pointer sbl-focus-ring"
              >
                <i className="fa-solid fa-eye text-xs" aria-hidden="true"></i>
                <span className="hidden md:inline">PDF</span>
              </button>
            )}
            {onDownloadReport && (
              <button
                type="button"
                onClick={onDownloadReport}
                title="Descargar reporte académico PDF"
                aria-label="Descargar reporte académico PDF"
                className="h-9 sm:h-10 px-2.5 sm:px-3 sbl-card-inner rounded-xl flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-black transition-all cursor-pointer sbl-focus-ring"
              >
                <i className="fa-solid fa-file-arrow-down text-xs" aria-hidden="true"></i>
                <span className="hidden md:inline">Descargar</span>
              </button>
            )}
            {onNotifyReport && (
              <button
                type="button"
                disabled={isSendingEmail}
                onClick={onNotifyReport}
                title="Notificar avance por correo"
                aria-label="Notificar avance por correo"
                className="h-9 sm:h-10 px-2.5 sm:px-3 sbl-card-inner rounded-xl hidden sm:flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-300 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 sbl-focus-ring"
              >
                <i className={`fa-solid ${isSendingEmail ? 'fa-circle-notch animate-spin' : 'fa-paper-plane'} text-xs`} aria-hidden="true"></i>
                <span className="hidden lg:inline">Notificar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 md:w-11 md:h-11 sbl-card-inner rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 transition-all shrink-0 active:scale-90 sbl-focus-ring cursor-pointer"
              aria-label="Cerrar modal de gestión de alumno"
            >
              <i className="fa-solid fa-xmark text-base sm:text-lg md:text-xl" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        <div className="flex-grow overflow-y-auto p-3.5 sm:p-6 md:p-8 pb-16 sm:pb-8">
          <div className="relative mb-4 md:mb-6 sticky top-0 z-10 sbl-glass-strong -mx-3.5 sm:-mx-6 md:-mx-8 px-3.5 sm:px-6 md:px-8 border-b border-slate-300/60 dark:border-sky-200/10">
            <div className="flex overflow-x-auto scrollbar-hide scroll-smooth touch-pan-x overscroll-x-contain gap-1 sm:gap-2">
              <button
                type="button"
                onClick={(e) => {
                  setActiveDetailTab('payments');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`px-3.5 sm:px-5 md:px-6 py-3 md:py-4 text-[11px] sm:text-xs font-black uppercase transition-all whitespace-nowrap shrink-0 sbl-focus-ring cursor-pointer ${activeDetailTab === 'payments' ? 'border-b-2 border-[#fad02c] text-[#0a3352] dark:text-[#fad02c]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
              >
                Tesorería
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setActiveDetailTab('trajectory');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`px-3.5 sm:px-5 md:px-6 py-3 md:py-4 text-[11px] sm:text-xs font-black uppercase transition-all whitespace-nowrap shrink-0 sbl-focus-ring cursor-pointer ${activeDetailTab === 'trajectory' ? 'border-b-2 border-cyan-600 dark:border-[#fad02c] text-[#0a3352] dark:text-[#fad02c]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
              >
                Trayectoria Académica
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setActiveDetailTab('daily');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`px-3.5 sm:px-5 md:px-6 py-3 md:py-4 text-[11px] sm:text-xs font-black uppercase transition-all whitespace-nowrap shrink-0 sbl-focus-ring cursor-pointer ${activeDetailTab === 'daily' ? 'border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
              >
                Libro de Notas
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setActiveDetailTab('attendance');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`px-3.5 sm:px-5 md:px-6 py-3 md:py-4 text-[11px] sm:text-xs font-black uppercase transition-all whitespace-nowrap shrink-0 sbl-focus-ring cursor-pointer ${activeDetailTab === 'attendance' ? 'border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
              >
                Asistencias
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setActiveDetailTab('summary');
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }}
                className={`px-3.5 sm:px-5 md:px-6 py-3 md:py-4 text-[11px] sm:text-xs font-black uppercase transition-all whitespace-nowrap shrink-0 sbl-focus-ring cursor-pointer ${activeDetailTab === 'summary' ? 'border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
              >
                Resumen
              </button>
            </div>
          </div>

          {activeDetailTab === 'payments' && (() => {
            const yearlyGrid = getYearlyPaymentVisualGrid(
              selectedStudent,
              studentPayments,
              paymentYear,
              new Date(),
              instSettings.billing_end_month,
              instSettings.billing_end_month_by_year
            );
            const activeCycleMonths = getActiveAcademicMonths(
              paymentYear,
              instSettings.billing_end_month,
              instSettings.billing_end_month_by_year
            );
            const extraPayments = studentPayments.filter((p) => {
              const lower = p.item_name.toLowerCase();
              if (!lower.includes(String(paymentYear))) return true;
              const matchesActiveMonth =
                /matr[ií]cula/.test(lower) ||
                activeCycleMonths.some((m) => lower.includes(m.toLowerCase()));
              if (matchesActiveMonth) return false;
              const matchesClosedMonth = ACADEMIC_MONTHS.some((m) => lower.includes(m.toLowerCase()));
              if (matchesClosedMonth && p.status !== 'paid') return false;
              return true;
            });

            return (
              <div className="space-y-6 md:space-y-8 animate-scale-up">
                {isFeeExemptStudent(selectedStudent) ? (
                  <div className="sbl-glass bg-cyan-500/10 border border-cyan-500/30 rounded-3xl p-4 sm:p-5 flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                      <i className={`fa-solid ${selectedStudent.student_type === 'graduate' ? 'fa-graduation-cap' : 'fa-ear-listen'}`}></i>
                    </div>
                    <div>
                      <h4 className="font-black text-slate-900 dark:text-cyan-200 text-sm">
                        Modalidad {getStudentTypeLabel(selectedStudent.student_type)} (Exento de aranceles)
                      </h4>
                      <p className="text-xs text-slate-700 dark:text-cyan-200/80 font-medium">
                        {selectedStudent.student_type === 'graduate'
                          ? 'Este alumno graduado (6° Año completado) mantiene acceso libre sin cobros ni obligaciones financieras.'
                          : 'Este estudiante participa en modalidad oyente y no está afecto a cobros regulares.'}
                      </p>
                    </div>
                  </div>
                ) : !hasValidBillingStart(selectedStudent) && (
                  <div className="sbl-glass bg-amber-500/10 border border-amber-400/35 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-clock"></i>
                      </div>
                      <div>
                        <h4 className="font-black text-slate-900 dark:text-amber-200 text-sm">
                          Inicio de cobros no definido en ficha (mostrando ciclo anual completo)
                        </h4>
                        <p className="text-xs text-slate-700 dark:text-amber-200/80 font-medium">
                          Puedes marcar cualquier mes como pagado y enviar comprobante, o definir la fecha exacta de inicio en la ficha.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenAdminUserEdit(selectedStudent)}
                      className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all shadow-sm shrink-0 cursor-pointer active:scale-95 sbl-focus-ring"
                    >
                      <i className="fa-solid fa-gear"></i>
                      <span>Configurar ficha</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                  <div className="flex flex-wrap gap-2 md:gap-4 items-center justify-center">
                    <div className="flex gap-1.5 sbl-glass-subtle p-1 rounded-xl">
                      {availablePaymentYears.map((y) => (
                        <button
                          type="button"
                          key={y}
                          onClick={() => setPaymentYear(y)}
                          className={`px-4 md:px-6 py-2 rounded-lg font-black text-[10px] md:text-xs sbl-tabular transition-all cursor-pointer sbl-focus-ring ${paymentYear === y ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                        >
                          CICLO {y}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 sbl-card-inner px-3 py-2 rounded-xl">
                      <input type="checkbox" id="sendReceipt" checked={sendPaymentReceipt} onChange={(e) => setSendPaymentReceipt(e.target.checked)} className="w-4 h-4 accent-emerald-500 rounded cursor-pointer" />
                      <label htmlFor="sendReceipt" className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <i className="fa-solid fa-envelope-circle-check mr-1"></i> Comprobante
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSendingEmail || isFeeExemptStudent(selectedStudent)}
                    onClick={onSendPaymentReminder}
                    className="bg-[#fad02c] text-[#041423] px-6 md:px-8 py-3 md:py-4 rounded-xl font-black text-[10px] md:text-xs flex items-center gap-2 hover:bg-[#ffe066] shadow-lg transition-all disabled:opacity-50 w-full md:w-auto justify-center cursor-pointer sbl-focus-ring"
                  >
                    {isSendingEmail ? <i className="fa-solid fa-circle-notch animate-spin"></i> : <i className="fa-solid fa-bell"></i>} NOTIFICAR DEUDA
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Pagado ({yearlyGrid.paidCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                    <span className="w-2 h-2 rounded-full bg-amber-500"></span> Mes actual pendiente ({yearlyGrid.currentPendingCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35">
                    <span className="w-2 h-2 rounded-full bg-rose-500"></span> En mora ({yearlyGrid.overdueCount})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
                  {yearlyGrid.items.map((item) => {
                    const m = item.itemLabel;
                    const itemName = `${m} ${paymentYear}`;
                    const loading = isUpdatingPayment === itemName || isUpdatingPayment === item.itemName;
                    const targetItemName = item.record?.item_name || itemName;

                    if (item.visualState === 'exempt') {
                      return (
                        <div key={m} className="p-5 md:p-6 rounded-3xl sbl-glass-subtle flex flex-col justify-between min-h-[176px] opacity-60">
                          <div>
                            <p className="font-black text-lg mb-1 text-slate-600 dark:text-slate-400">{m}</p>
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">NO APLICA / EXENTO</span>
                          </div>
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {isFeeExemptStudent(selectedStudent) ? `Modalidad ${getStudentTypeLabel(selectedStudent.student_type)}` : 'Fuera del intervalo de cobros'}
                          </p>
                        </div>
                      );
                    }

                    const isPaid = item.visualState === 'paid';
                    const isCurrentPending = item.visualState === 'current_pending';
                    const isOverdue = item.visualState === 'overdue';
                    const hasExplicitLate = item.record?.status === 'late';

                    const cardStyle = isPaid
                      ? 'bg-emerald-500/15 border-emerald-500/45 shadow-sm'
                      : isCurrentPending
                        ? 'bg-amber-500/15 border-amber-400/55 shadow-sm'
                        : isOverdue
                          ? 'bg-rose-500/15 border-rose-500/45 shadow-sm'
                          : 'sbl-card-inner border-slate-200/80 dark:border-white/10';

                    const titleColor = isPaid
                      ? 'text-emerald-900 dark:text-emerald-200'
                      : isCurrentPending
                        ? 'text-amber-900 dark:text-amber-200'
                        : isOverdue
                          ? 'text-rose-900 dark:text-rose-200'
                          : 'text-slate-900 dark:text-white';

                    const badgeColor = isPaid
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : isCurrentPending
                        ? 'text-amber-700 dark:text-amber-300'
                        : isOverdue
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-slate-500 dark:text-slate-400';

                    const statusText = isPaid
                      ? 'PAGADO / RECIBIDO'
                      : isCurrentPending
                        ? 'MES ACTUAL · PENDIENTE DE PAGO'
                        : isOverdue
                          ? 'EN MORA'
                          : 'PRÓXIMO MES';

                    return (
                      <div key={m} className={`p-5 md:p-6 rounded-3xl border transition-all flex flex-col justify-between min-h-[176px] ${cardStyle}`}>
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <p className={`font-black text-lg ${titleColor}`}>{m}</p>
                            <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                              isPaid ? 'bg-emerald-500' : isCurrentPending ? 'bg-amber-500' : isOverdue ? 'bg-rose-500' : 'bg-slate-400/50'
                            }`} />
                          </div>
                          <span className={`text-[10px] font-black uppercase tracking-wider block ${badgeColor}`}>
                            {statusText}
                          </span>
                        </div>
                        <div className="pt-4">
                          {isPaid ? (
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => onUpdatePayment(m, paymentYear, 'pending', targetItemName)}
                              className="w-full py-2.5 rounded-xl font-black sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-all text-[10px] md:text-[11px] cursor-pointer sbl-focus-ring"
                            >
                              {loading ? <i className="fa-solid fa-sync animate-spin"></i> : 'REINICIAR'}
                            </button>
                          ) : hasExplicitLate ? (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => onUpdatePayment(m, paymentYear, 'paid', targetItemName)}
                                className="flex-1 py-2.5 rounded-xl font-black bg-emerald-600 text-white hover:bg-emerald-700 shadow-md transition-all text-[10px] md:text-[11px] cursor-pointer sbl-focus-ring"
                              >
                                {loading ? <i className="fa-solid fa-sync animate-spin"></i> : 'PAGADO'}
                              </button>
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => onUpdatePayment(m, paymentYear, 'pending', targetItemName)}
                                className="flex-1 py-2.5 rounded-xl font-black sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-all text-[10px] md:text-[11px] cursor-pointer sbl-focus-ring"
                              >
                                REINICIAR
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => onUpdatePayment(m, paymentYear, 'paid', targetItemName)}
                                className="flex-1 py-2.5 rounded-xl font-black bg-emerald-600 text-white hover:bg-emerald-700 shadow-md transition-all text-[10px] md:text-[11px] cursor-pointer sbl-focus-ring"
                              >
                                {loading ? <i className="fa-solid fa-sync animate-spin"></i> : 'PAGADO'}
                              </button>
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => onUpdatePayment(m, paymentYear, 'late', targetItemName)}
                                className="flex-1 py-2.5 rounded-xl font-black bg-rose-600 text-white hover:bg-rose-700 shadow-md transition-all text-[10px] md:text-[11px] cursor-pointer sbl-focus-ring"
                              >
                                MORA
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {extraPayments.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
                    <h4 className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-2">
                      <i className="fa-solid fa-receipt text-sky-700 dark:text-[#fad02c]"></i>
                      <span>Otros movimientos registrados</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {extraPayments.map((p) => {
                        const isPaid = p.status === 'paid';
                        const isLate = p.status === 'late';
                        const loading = isUpdatingPayment === p.item_name;
                        const parsedItemYear = parseInt(p.item_name.match(/\b(20\d{2})\b/)?.[1] || String(paymentYear), 10);
                        return (
                          <div key={p.id} className={`p-5 rounded-3xl border transition-all flex flex-col justify-between min-h-[150px] ${isPaid ? 'bg-emerald-500/15 border-emerald-500/40' : isLate ? 'bg-rose-500/15 border-rose-500/40' : 'bg-amber-500/12 border-amber-400/40'}`}>
                            <div>
                              <p className={`font-black text-base mb-1 ${isPaid ? 'text-emerald-900 dark:text-emerald-200' : isLate ? 'text-rose-900 dark:text-rose-200' : 'text-amber-900 dark:text-amber-200'}`}>{p.item_name}</p>
                              <span className={`text-[10px] font-black uppercase tracking-widest ${isPaid ? 'text-emerald-700 dark:text-emerald-300' : isLate ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'}`}>{isPaid ? 'PAGADO' : isLate ? 'EN MORA' : 'PENDIENTE'}</span>
                            </div>
                            <div className="pt-3">
                              {isPaid || isLate ? (
                                <button type="button" disabled={loading} onClick={() => onUpdatePayment(p.item_name, parsedItemYear, 'pending', p.item_name)} className="w-full py-2 rounded-xl font-black sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-all text-xs cursor-pointer sbl-focus-ring">{loading ? <i className="fa-solid fa-sync animate-spin"></i> : 'REINICIAR'}</button>
                              ) : (
                                <div className="flex gap-2">
                                  <button type="button" disabled={loading} onClick={() => onUpdatePayment(p.item_name, parsedItemYear, 'paid', p.item_name)} className="flex-1 py-2 rounded-xl font-black bg-emerald-600 text-white hover:bg-emerald-700 shadow-md transition-all text-xs cursor-pointer sbl-focus-ring">PAGADO</button>
                                  <button type="button" disabled={loading} onClick={() => onUpdatePayment(p.item_name, parsedItemYear, 'late', p.item_name)} className="flex-1 py-2 rounded-xl font-black bg-rose-600 text-white hover:bg-rose-700 shadow-md transition-all text-xs cursor-pointer sbl-focus-ring">MORA</button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {activeDetailTab === 'trajectory' && (
            <div className="animate-scale-up space-y-6">
              <Suspense fallback={<PortalSectionSkeleton label="Cargando trayectoria..." />}>
                <AcademicTrajectory
                  student={selectedStudent}
                  grades={studentGrades}
                  isEditable={isStaff}
                  onProfileUpdated={onStudentProfileUpdated}
                  onOpenAdminEdit={onOpenAdminUserEdit}
                />
              </Suspense>
            </div>
          )}

          {activeDetailTab === 'daily' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10 animate-scale-up">
              <div className="sbl-panel p-5 sm:p-8 rounded-3xl h-fit">
                <h5 className="font-black text-slate-900 dark:text-white mb-4 sm:mb-6 flex items-center gap-3 text-base sm:text-lg"><i className="fa-solid fa-circle-plus text-emerald-600 dark:text-emerald-400"></i> Ingreso de Notas</h5>
                <form onSubmit={onSaveDailyEval} className="space-y-4 sm:space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Año Académico</label>
                      <select required value={dailyEval.academic_year} onChange={(e) => setDailyEval({ ...dailyEval, academic_year: e.target.value, module: '' })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl sbl-input-glass font-bold text-sm sbl-focus-ring">
                        {Object.keys(MODULES_BY_YEAR).map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Módulo</label>
                      <select required value={dailyEval.module} onChange={(e) => setDailyEval({ ...dailyEval, module: e.target.value })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl sbl-input-glass font-bold text-sm sbl-focus-ring">
                        <option value="">Elegir Materia...</option>
                        {MODULES_BY_YEAR[dailyEval.academic_year]?.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Fecha de Calificación</label>
                    <input required type="date" value={dailyEval.date} onChange={(e) => setDailyEval({ ...dailyEval, date: e.target.value })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl sbl-input-glass font-bold text-sm sbl-tabular sbl-focus-ring" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:gap-4">
                    {[
                      { field: 'grade_attendance', label: 'Asistencia' },
                      { field: 'grade_camera', label: 'Cámara' },
                      { field: 'grade_participation', label: 'Participación' },
                    ].map((item) => (
                      <div key={item.field}>
                        <label className="text-[9px] font-black text-slate-600 dark:text-slate-400 uppercase ml-1 sm:ml-2 truncate block">{item.label}</label>
                        <input required type="number" step="0.1" min="1" max="7" value={(dailyEval as any)[item.field]} onChange={(e) => setDailyEval({ ...dailyEval, [item.field]: e.target.value })} className="w-full min-w-0 box-border p-2.5 sm:p-4 rounded-xl sbl-input-glass font-black text-center text-sm sm:text-base sbl-tabular sbl-focus-ring" />
                      </div>
                    ))}
                  </div>
                  <button type="submit" disabled={isSavingGrade} className="w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black py-4 rounded-2xl shadow-xl disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 text-xs sm:text-sm sbl-focus-ring">
                    {isSavingGrade && <i className="fa-solid fa-circle-notch animate-spin"></i>}
                    {isSavingGrade ? 'GUARDANDO NOTA...' : 'SUBIR NOTA AL PORTAL'}
                  </button>
                </form>
              </div>
              <div className="space-y-4 sm:space-y-6">
                <h5 className="font-black text-slate-900 dark:text-white text-lg sm:text-xl">Bitácora de Notas</h5>
                <div className="space-y-3">
                  {studentGrades.map((g) => {
                    const normKey = normalizeSubjectName(g.subject);
                    const isDuplicate = studentGrades.filter((item) => normalizeSubjectName(item.subject) === normKey).length > 1;
                    return (
                      <div key={g.id} className="flex justify-between items-center p-4 sm:p-5 sbl-card-inner rounded-2xl group hover:border-rose-400/40 transition-all">
                        <div className="space-y-1 min-w-0 pr-2">
                          <p className="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate">{g.subject}</p>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 sbl-tabular">{formatGradeDateStr(g.date)}</p>
                            {isDuplicate && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/30 flex items-center gap-1">
                                <i className="fa-solid fa-triangle-exclamation text-[9px]"></i> Posible duplicado
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                          <span className={`text-2xl sm:text-3xl font-black sbl-tabular ${g.grade >= 4 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{g.grade.toFixed(1)}</span>
                          <button
                            type="button"
                            onClick={() => onDeleteGrade(g)}
                            title={`Eliminar nota de ${g.subject} del ${formatGradeDateStr(g.date)}`}
                            aria-label={`Eliminar nota de ${g.subject} del ${formatGradeDateStr(g.date)}`}
                            className="w-10 h-10 sm:w-11 sm:h-11 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 rounded-xl flex items-center justify-center opacity-100 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer sbl-focus-ring"
                          >
                            <i className="fa-solid fa-trash-can"></i>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeDetailTab === 'attendance' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10 animate-scale-up">
              <div className="sbl-panel p-5 sm:p-8 rounded-3xl h-fit">
                <h5 className="font-black text-slate-900 dark:text-white mb-4 sm:mb-6 flex items-center gap-3 text-base sm:text-lg"><i className="fa-solid fa-user-pen text-emerald-600 dark:text-emerald-400"></i> Registro Manual</h5>
                <form onSubmit={onSaveManualAttendance} className="space-y-4 sm:space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Nivel</label>
                      <select value={manualFilterLevel} onChange={(e) => { setManualFilterLevel(e.target.value); setManualAtt({ ...manualAtt, module: '' }); }} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 sbl-input-glass rounded-2xl font-bold text-sm sbl-focus-ring">
                        {Object.keys(MODULES_BY_YEAR).map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Módulo</label>
                      <select required value={manualAtt.module} onChange={(e) => setManualAtt({ ...manualAtt, module: e.target.value })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 sbl-input-glass rounded-2xl font-bold text-sm sbl-focus-ring">
                        <option value="">Elegir...</option>
                        {MODULES_BY_YEAR[manualFilterLevel]?.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Ciclo</label>
                      <select value={manualAtt.year} onChange={(e) => setManualAtt({ ...manualAtt, year: e.target.value })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 sbl-input-glass rounded-2xl font-bold text-sm sbl-tabular sbl-focus-ring">
                        {availablePaymentYears.map((y) => <option key={y} value={String(y)}>{y}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-2">Fecha</label>
                      <input type="date" value={manualAtt.date} onChange={(e) => setManualAtt({ ...manualAtt, date: e.target.value })} className="w-full min-w-0 box-border px-4 py-3 sm:px-5 sm:py-3.5 sbl-input-glass rounded-2xl font-bold text-sm sbl-tabular sbl-focus-ring" />
                    </div>
                  </div>
                  <button type="submit" disabled={isSavingAttendance} className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-4 rounded-2xl shadow-xl text-xs sm:text-sm cursor-pointer flex items-center justify-center gap-2 sbl-focus-ring">
                    {isSavingAttendance && <i className="fa-solid fa-circle-notch animate-spin"></i>}
                    {isSavingAttendance ? 'GUARDANDO ASISTENCIA...' : 'GUARDAR ASISTENCIA'}
                  </button>
                </form>
              </div>
              <div className="space-y-4 sm:space-y-6">
                <h5 className="font-black text-slate-900 dark:text-white text-lg sm:text-xl">Bitácora Cloud</h5>
                <div className="space-y-3">
                  {studentAttendance.map((a) => (
                    <div key={a.id} className="flex justify-between items-center p-4 sm:p-5 sbl-card-inner rounded-2xl group hover:border-rose-400/40 transition-all">
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 pr-2">
                        <div className="w-10 h-10 sm:w-11 sm:h-11 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 rounded-xl flex items-center justify-center text-lg sm:text-xl shrink-0">
                          <i className="fa-solid fa-calendar-check"></i>
                        </div>
                        <div className="min-w-0">
                          <p className="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate">{a.module}</p>
                          <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 sbl-tabular">{formatAttendanceDateStr(a.class_date || a.timestamp)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteAttendance(a)}
                        title={`Eliminar asistencia de ${a.module} del ${formatAttendanceDateStr(a.class_date || a.timestamp)}`}
                        aria-label={`Eliminar asistencia de ${a.module} del ${formatAttendanceDateStr(a.class_date || a.timestamp)}`}
                        className="w-10 h-10 text-rose-500/70 hover:text-rose-600 opacity-100 sm:opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all cursor-pointer shrink-0 sbl-focus-ring rounded-xl"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeDetailTab === 'summary' && (() => {
            const yearlyGrid = getYearlyPaymentVisualGrid(
              selectedStudent,
              studentPayments,
              paymentYear,
              new Date(),
              instSettings.billing_end_month,
              instSettings.billing_end_month_by_year
            );
            return (
              <div className="space-y-8 animate-scale-up">
                <div className="sbl-panel p-6 sm:p-8 rounded-3xl space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-[#fad02c]">
                        Estado de Pagos · Ciclo {paymentYear}
                      </p>
                      <h5 className="font-black text-[#0a3352] dark:text-white text-xl">
                        Resumen Financiero del Alumno
                      </h5>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex gap-1 sbl-glass-subtle p-1 rounded-xl">
                        {availablePaymentYears.map((y) => (
                          <button
                            type="button"
                            key={y}
                            onClick={() => setPaymentYear(y)}
                            className={`px-3.5 py-1.5 rounded-lg font-black text-[11px] sbl-tabular transition-all cursor-pointer sbl-focus-ring ${
                              paymentYear === y
                                ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {y}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveDetailTab('payments')}
                        className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-[11px] hover:opacity-90 transition-all cursor-pointer sbl-focus-ring"
                      >
                        Gestionar en Tesorería
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-200">Pagados</span>
                      <span className="text-2xl font-black text-emerald-700 dark:text-emerald-300 sbl-tabular">{yearlyGrid.paidCount}</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-400/45 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-200">Mes Actual Pendiente</span>
                      <span className="text-2xl font-black text-amber-700 dark:text-amber-300 sbl-tabular">{yearlyGrid.currentPendingCount}</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-rose-800 dark:text-rose-200">En Mora</span>
                      <span className="text-2xl font-black text-rose-700 dark:text-rose-300 sbl-tabular">{yearlyGrid.overdueCount}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {yearlyGrid.items.map((item) => {
                      const tileStyles =
                        item.visualState === 'paid'
                          ? 'bg-emerald-500/18 border-emerald-500/50 text-emerald-900 dark:text-emerald-200'
                          : item.visualState === 'current_pending'
                            ? 'bg-amber-500/18 border-amber-400/55 text-amber-900 dark:text-amber-200'
                            : item.visualState === 'overdue'
                              ? 'bg-rose-500/18 border-rose-500/50 text-rose-900 dark:text-rose-200'
                              : item.visualState === 'exempt'
                                ? 'sbl-glass-subtle border-slate-200/50 dark:border-white/5 text-slate-500 dark:text-slate-400 opacity-60'
                                : 'sbl-card-inner border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300';

                      const statusBadge =
                        item.visualState === 'paid'
                          ? 'Pagado'
                          : item.visualState === 'current_pending'
                            ? 'Por pagar'
                            : item.visualState === 'overdue'
                              ? 'En mora'
                              : item.visualState === 'exempt'
                                ? 'Exento'
                                : 'Próximo';

                      return (
                        <div
                          key={item.itemLabel}
                          className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2 ${tileStyles}`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-black text-xs truncate">{item.itemLabel}</span>
                            <span className={`w-2 h-2 rounded-full shrink-0 ${
                              item.visualState === 'paid'
                                ? 'bg-emerald-500'
                                : item.visualState === 'current_pending'
                                  ? 'bg-amber-500'
                                  : item.visualState === 'overdue'
                                    ? 'bg-rose-500'
                                    : 'bg-slate-400/50'
                            }`} />
                          </div>
                          <span className="text-[10px] font-black uppercase tracking-wider opacity-90">
                            {statusBadge}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="sbl-panel p-6 sm:p-8 rounded-3xl shadow-sm">
                    <h5 className="font-black text-[#0a3352] dark:text-white mb-6 text-xl">Promedios Históricos</h5>
                    {studentGrades.length === 0 ? (
                      <div className="p-6 sbl-card-inner rounded-2xl text-center text-xs font-medium text-slate-600 dark:text-slate-400">
                        Aún no se registran calificaciones para este estudiante.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {ALL_MODULES_FLAT.map((m) => {
                          const avg = calculateModuleAverage(m, studentGrades);
                          if (avg === '0.0') return null;
                          return (
                            <div key={m} className="flex justify-between items-center p-4 sm:p-5 sbl-card-inner rounded-2xl">
                              <span className="font-bold text-slate-800 dark:text-slate-200 text-sm">{m}</span>
                              <span className={`text-2xl font-black sbl-tabular ${Number(avg) >= 4 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{avg}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="space-y-6">
                    <div className="sbl-hero-card p-8 sm:p-10 rounded-3xl text-white">
                      <p className="text-xs font-black text-sky-200/80 uppercase tracking-widest mb-2">Total Notas Registradas</p>
                      <p className="text-5xl sm:text-6xl font-black sbl-tabular">{studentGrades.length}</p>
                    </div>
                    <div className="sbl-glass p-8 sm:p-10 rounded-3xl border border-emerald-500/30">
                      <p className="text-xs font-black text-emerald-700 dark:text-emerald-300 uppercase tracking-widest mb-2">Clases Registradas</p>
                      <p className="text-5xl sm:text-6xl font-black text-slate-900 dark:text-white sbl-tabular">{studentAttendance.length}</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default StudentDossierModal;
