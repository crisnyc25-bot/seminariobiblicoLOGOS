import React, { useState, useEffect, useMemo } from 'react';
import { UserProfile, PaymentRecord, AttendanceRecord } from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { sendClientEmailViaEmailJS } from '../services/emailService';
import { calculateStudentFinancialOverview } from '../services/billingService';
import { useInstitutionalSettings } from '../services/settingsService';
import {
  Mail,
  Send,
  Users,
  Filter,
  CheckSquare,
  Square,
  Search,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  BellRing,
} from 'lucide-react';

interface TeacherMassReminderPanelProps {
  allUsers: UserProfile[];
  currentUserName?: string;
  onAnnouncementPublished?: () => void;
}

type SegmentFilter = 'all' | 'by_year' | 'late_payments' | 'low_attendance';

interface ReminderPreset {
  id: string;
  label: string;
  subject: string;
  message: string;
}

const REMINDER_PRESETS: ReminderPreset[] = [
  {
    id: 'weekly_class',
    label: 'Recordatorio de clase semanal (Lunes)',
    subject: 'Recordatorio: Clase semanal Seminario Bíblico Logos (Lunes 20:00 hrs)',
    message:
      'Estimado/a estudiante,\n\nTe recordamos cordialmente nuestra clase semanal de este día lunes de 20:00 a 21:30 horas. Si presentas algún inconveniente de fuerza mayor para conectarte, recuerda justificar tu inasistencia desde el Centro de Solicitudes del Portal de Alumnos.\n\n¡Te esperamos con ánimo y disposición para seguir creciendo en la Palabra!',
  },
  {
    id: 'pending_fees',
    label: 'Regularización de mensualidades / matrícula',
    subject: 'Recordatorio cordial de Tesorería · Seminario Bíblico Logos',
    message:
      'Estimado/a estudiante,\n\nDesde Secretaría y Tesorería del Seminario Bíblico Logos te invitamos a revisar el estado de tus mensualidades en la pestaña "Pagos y Tesorería" del Portal de Alumnos.\n\nRecuerda enviar tu comprobante de transferencia para mantener tu ficha financiera al día o solicitar una prórroga en el Centro de Solicitudes si necesitas apoyo.',
  },
  {
    id: 'evaluations_progress',
    label: 'Avance de módulos y clases grabadas',
    subject: 'Seguimiento académico: Mantén tu módulo al día en SBL',
    message:
      'Estimado/a estudiante,\n\nTe animamos a revisar tus módulos activos, clases grabadas y calificaciones vigentes dentro del Portal de Alumnos. Recuerda marcar tus sesiones vistas para retomar fácilmente desde el tablero principal.\n\nCualquier consulta académica puedes canalizarla en el Centro de Solicitudes o en tu chat de curso.',
  },
];

const EXPECTED_YEAR_CLASSES = 32;

const TeacherMassReminderPanel: React.FC<TeacherMassReminderPanelProps> = ({
  allUsers,
  onAnnouncementPublished,
}) => {
  const instSettings = useInstitutionalSettings();
  const activeCycle = instSettings.academic_year || new Date().getFullYear();

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [loadingMetrics, setLoadingMetrics] = useState(true);

  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [yearFilter, setYearFilter] = useState<number>(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [subject, setSubject] = useState(REMINDER_PRESETS[0].subject);
  const [message, setMessage] = useState(REMINDER_PRESETS[0].message);
  const [publishAnnouncement, setPublishAnnouncement] = useState(false);

  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadMetrics = async () => {
      setLoadingMetrics(true);
      try {
        const [pRes, aRes] = await Promise.all([
          supabase.from('payments').select('id, user_id, item_name, status, updated_at, amount, category'),
          supabase.from('attendance').select('id, user_id, year, module, timestamp, class_date'),
        ]);
        if (!mounted) return;
        if (!pRes.error && pRes.data) setPayments(pRes.data as PaymentRecord[]);
        if (!aRes.error && aRes.data) setAttendances(aRes.data as AttendanceRecord[]);
      } catch {
        // Silencioso: filtros siguen funcionando por rol y año
      } finally {
        if (mounted) setLoadingMetrics(false);
      }
    };
    loadMetrics();
    return () => {
      mounted = false;
    };
  }, []);

  const studentMetrics = useMemo(() => {
    const paymentsByUser = new Map<string, PaymentRecord[]>();
    payments.forEach((p) => {
      const list = paymentsByUser.get(p.user_id) || [];
      list.push(p);
      paymentsByUser.set(p.user_id, list);
    });

    const attendanceCountByUser = new Map<string, number>();
    attendances.forEach((a) => {
      attendanceCountByUser.set(a.user_id, (attendanceCountByUser.get(a.user_id) || 0) + 1);
    });

    const students = allUsers.filter(
      (u) =>
        u.role === 'student' &&
        u.academic_status !== 'withdrawn' &&
        u.academic_status !== 'graduated'
    );

    return students.map((student) => {
      const userPayments = paymentsByUser.get(student.id) || [];
      const overview = calculateStudentFinancialOverview(
        student,
        userPayments,
        activeCycle,
        instSettings.billing_end_month,
        instSettings.billing_end_month_by_year
      );
      const attCount = attendanceCountByUser.get(student.id) || 0;
      const attPct = Math.min(100, Math.round((attCount / EXPECTED_YEAR_CLASSES) * 100));
      const level = Number(student.current_group_level || student.year_level || 1);

      return {
        student,
        level,
        hasPendingFees: overview.pendingCount > 0 || overview.hasLatePayments,
        pendingFeesCount: overview.pendingCount,
        attPct,
        attCount,
        hasEmail: Boolean(student.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email.trim())),
      };
    });
  }, [allUsers, payments, attendances, activeCycle, instSettings.billing_end_month, instSettings.billing_end_month_by_year]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return studentMetrics.filter((item) => {
      if (segment === 'by_year' && item.level !== yearFilter) return false;
      if (segment === 'late_payments' && !item.hasPendingFees) return false;
      if (segment === 'low_attendance' && item.attPct >= 75) return false;
      if (!q) return true;
      return (
        item.student.full_name?.toLowerCase().includes(q) ||
        item.student.email?.toLowerCase().includes(q) ||
        item.student.rut?.toLowerCase().includes(q)
      );
    });
  }, [studentMetrics, segment, yearFilter, searchTerm]);

  // Seleccionar automáticamente los correos válidos cuando cambia el filtro de segmento
  useEffect(() => {
    const next = new Set<string>();
    filteredStudents.forEach((item) => {
      if (item.hasEmail) next.add(item.student.id);
    });
    setSelectedIds(next);
  }, [segment, yearFilter, loadingMetrics, allUsers.length]);

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredStudents.forEach((item) => {
        if (item.hasEmail) next.add(item.student.id);
      });
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const applyPreset = (preset: ReminderPreset) => {
    setSubject(preset.subject);
    setMessage(preset.message);
  };

  const selectedWithEmailCount = useMemo(
    () => studentMetrics.filter((m) => selectedIds.has(m.student.id) && m.hasEmail).length,
    [studentMetrics, selectedIds]
  );

  const handleSendMassReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending) return;

    const targetIds = studentMetrics
      .filter((m) => selectedIds.has(m.student.id) && m.hasEmail)
      .map((m) => m.student.id);

    if (targetIds.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Selecciona al menos un estudiante que tenga correo electrónico registrado.',
      });
      return;
    }

    if (subject.trim().length < 3 || message.trim().length < 8) {
      setFeedback({
        type: 'error',
        text: 'Ingresa un asunto válido y un mensaje de al menos 8 caracteres.',
      });
      return;
    }

    setIsSending(true);
    setFeedback(null);

    try {
      const res = await authFetch('/api/staff/mass-reminder-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentIds: targetIds,
          subject: subject.trim(),
          message: message.trim(),
          publishAnnouncement,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo enviar el recordatorio masivo.');
      }

      let serverSent = Number(data.sentCount || 0);
      let browserSent = 0;
      const fallbackList: Array<{ id: string; full_name: string; email: string }> = Array.isArray(
        data.fallbackRecipients
      )
        ? data.fallbackRecipients
        : [];

      for (const rec of fallbackList) {
        const ok = await sendClientEmailViaEmailJS(
          rec.full_name || 'Estudiante',
          rec.email,
          subject.trim(),
          message.trim()
        );
        if (ok) browserSent += 1;
      }

      const totalSent = serverSent + browserSent;
      const failedCount = Math.max(0, targetIds.length - totalSent);

      if (publishAnnouncement) {
        onAnnouncementPublished?.();
      }

      if (totalSent > 0 && failedCount === 0) {
        setFeedback({
          type: 'success',
          text: `Recordatorio enviado por correo a ${totalSent} ${totalSent === 1 ? 'estudiante' : 'estudiantes'}${publishAnnouncement ? ' y publicado en Anuncios' : ''}.`,
        });
      } else if (totalSent > 0) {
        setFeedback({
          type: 'warning',
          text: `Se enviaron ${totalSent} correos. ${failedCount} no pudieron entregarse (verifica el proveedor EmailJS en variables de entorno).`,
        });
      } else {
        setFeedback({
          type: publishAnnouncement ? 'warning' : 'error',
          text: publishAnnouncement
            ? 'No se enviaron correos porque falta configurar las llaves de EmailJS, pero el aviso interno quedó publicado.'
            : 'No se pudo enviar ningún correo: configura las variables de EmailJS para habilitar el despacho.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error inesperado enviando el recordatorio masivo.',
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="sbl-panel rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-white/10 shadow-md space-y-6 animate-fade-in">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/60 dark:border-white/10">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
            Envío Manual Bajo Demanda · Cero Automatismos
          </p>
          <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-xs shrink-0">
              <Mail className="w-5 h-5" />
            </span>
            <span>Recordatorio Masivo por Correo</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
            Selecciona manualmente al grupo de estudiantes y dispara el recordatorio solo cuando presiones enviar.
          </p>
        </div>

        <div className="sbl-card-inner px-4 py-2.5 rounded-2xl text-left sm:text-right shrink-0">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Destinatarios listos
          </p>
          <p className="text-lg font-black text-sky-800 dark:text-[#fad02c] sbl-tabular">
            {selectedWithEmailCount} seleccionados
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-start gap-2.5 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Izquierda: Filtros y Lista de Estudiantes */}
        <div className="lg:col-span-5 sbl-glass-subtle rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
              <Filter className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
              <span>1. Filtrar Destinatarios</span>
            </h4>
            {loadingMetrics && <Loader2 className="w-4 h-4 animate-spin text-sky-700 dark:text-cyan-300" />}
          </div>

          {/* Segmentos */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'all' as const, label: 'Todos activos' },
              { id: 'by_year' as const, label: 'Por Año (1°–6°)' },
              { id: 'late_payments' as const, label: 'Cuotas pendientes' },
              { id: 'low_attendance' as const, label: 'Asistencia < 75%' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSegment(opt.id)}
                className={`px-3 py-2 rounded-xl text-[11px] font-black transition-all cursor-pointer sbl-focus-ring border ${
                  segment === opt.id
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] border-transparent shadow-sm'
                    : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-cyan-500/35'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {segment === 'by_year' && (
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setYearFilter(yr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer sbl-tabular ${
                    yearFilter === yr
                      ? 'bg-sky-600 text-white'
                      : 'sbl-card-inner text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {yr}° Año
                </button>
              ))}
            </div>
          )}

          {/* Buscador y selección rápida */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar alumno o correo..."
                className="w-full pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-600 dark:text-slate-400">
                Mostrando {filteredStudents.length} alumnos
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="text-sky-700 dark:text-[#fad02c] hover:underline cursor-pointer"
                >
                  Marcar todos
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>
          </div>

          {/* Lista de Estudiantes */}
          <div className="max-h-[340px] overflow-y-auto space-y-1.5 pr-1">
            {filteredStudents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-400 font-semibold">
                No hay alumnos que coincidan con este filtro.
              </div>
            ) : (
              filteredStudents.map((item) => {
                const isSelected = selectedIds.has(item.student.id);
                return (
                  <button
                    key={item.student.id}
                    type="button"
                    disabled={!item.hasEmail}
                    onClick={() => toggleStudent(item.student.id)}
                    className={`w-full p-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-all border ${
                      !item.hasEmail
                        ? 'opacity-50 cursor-not-allowed sbl-card-inner'
                        : isSelected
                          ? 'bg-cyan-500/12 border-cyan-600/35 dark:border-[#fad02c]/45 cursor-pointer'
                          : 'sbl-card-inner hover:border-cyan-500/30 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isSelected && item.hasEmail ? (
                        <CheckSquare className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                          {item.student.full_name}
                        </p>
                        <p className="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate">
                          {item.hasEmail ? item.student.email : 'Sin correo registrado'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900/5 dark:bg-white/10 text-[9px] font-black sbl-tabular">
                        {item.level}°
                      </span>
                      {item.hasPendingFees && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[9px] font-black sbl-tabular">
                          ${item.pendingFeesCount}p
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Columna Derecha: Redactor y Presets */}
        <form onSubmit={handleSendMassReminder} className="lg:col-span-7 space-y-4">
          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
              <span>2. Plantillas Rápidas (opcional)</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {REMINDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="px-3 py-1.5 rounded-xl sbl-card-inner hover:border-cyan-500/40 text-slate-800 dark:text-slate-200 text-[11px] font-bold transition-all cursor-pointer sbl-focus-ring"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mass-reminder-subject"
              className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Asunto del Correo
            </label>
            <input
              id="mass-reminder-subject"
              type="text"
              required
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mass-reminder-message"
              className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Contenido del Recordatorio
            </label>
            <textarea
              id="mass-reminder-message"
              required
              rows={7}
              maxLength={2500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-4 py-3 sbl-input-glass rounded-xl text-xs sm:text-sm font-medium outline-none sbl-focus-ring resize-y leading-relaxed"
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl sbl-glass-subtle cursor-pointer select-none">
            <input
              type="checkbox"
              checked={publishAnnouncement}
              onChange={(e) => setPublishAnnouncement(e.target.checked)}
              className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] rounded cursor-pointer"
            />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
              Publicar también una copia en el tablón de Anuncios del portal
            </span>
          </label>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Solo se enviará al presionar este botón (lote máx. 150 alumnos).</span>
            </p>
            <button
              type="submit"
              disabled={isSending || selectedWithEmailCount === 0}
              className="px-6 py-3 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-50 sbl-focus-ring shrink-0"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando correos...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Enviar Recordatorio Masivo ({selectedWithEmailCount})</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TeacherMassReminderPanel;
