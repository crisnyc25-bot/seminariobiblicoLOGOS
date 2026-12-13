import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { UserProfile, Grade, PaymentRecord, AttendanceRecord, RetentionPastoralLog, PastoralLogCategory } from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { getPendingPaymentDetailsForStudent, isFeeExemptStudent, getStudentTypeLabel } from '../services/billingService';
import { useInstitutionalSettings } from '../services/settingsService';
import { sendClientEmailViaEmailJS, isClientEmailConfigured } from '../services/emailService';
import {
  AlertTriangle,
  BookText,
  CalendarClock,
  CheckCircle2,
  Mail,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  RefreshCw,
  Send,
  X,
  ArrowUpRight
} from 'lucide-react';

interface RetentionRadarProps {
  allUsers: UserProfile[];
  currentUserName?: string;
  onOpenStudentFile?: (student: UserProfile) => void;
}

const PASTORAL_CATEGORY_LABELS: Record<PastoralLogCategory, string> = {
  pastoral: 'Pastoral / Personal',
  academic: 'Académico',
  financial: 'Financiero',
  attendance: 'Asistencia',
};

interface StudentRiskAnalysis {
  student: UserProfile;
  riskLevel: 'high' | 'medium' | 'low';
  signals: string[];
  averageGrade: number | null;
  pendingFeesCount: number;
  daysSinceLastAttendance: number | null;
  daysSinceLastLogin: number | null;
  totalAttendancesYear: number;
}

const RetentionRadar: React.FC<RetentionRadarProps> = ({
  allUsers,
  currentUserName = 'Docente',
  onOpenStudentFile
}) => {
  const instSettings = useInstitutionalSettings();
  const activeCycle = instSettings.academic_year || 2026;
  const [grades, setGrades] = useState<Grade[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [activities, setActivities] = useState<{ user_id: string; created_at: string }[]>([]);
  const [pastoralLogs, setPastoralLogs] = useState<RetentionPastoralLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [riskFilter, setRiskFilter] = useState<'all' | 'high' | 'medium' | 'low' | 'pending_followup'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal de contacto pastoral / recordatorio directo
  const [contactTarget, setContactTarget] = useState<StudentRiskAnalysis | null>(null);
  const [contactTitle, setContactTitle] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [sendEmailToo, setSendEmailToo] = useState(true);
  const [isSendingContact, setIsSendingContact] = useState(false);

  // Modal de Bitácora Pastoral por estudiante
  const [logTarget, setLogTarget] = useState<StudentRiskAnalysis | null>(null);
  const [newLogCategory, setNewLogCategory] = useState<PastoralLogCategory>('pastoral');
  const [newLogDate, setNewLogDate] = useState('');
  const [newLogNote, setNewLogNote] = useState('');
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [busyLogId, setBusyLogId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadRadarData = async () => {
    setIsLoading(true);
    try {
      const [gRes, pRes, aRes, actRes, logsRes] = await Promise.all([
        supabase.from('grades').select('id, user_id, subject, grade, date'),
        supabase.from('payments').select('id, user_id, item_name, status, updated_at, amount, category'),
        supabase.from('attendance').select('id, user_id, year, module, timestamp, class_date'),
        supabase
          .from('user_activity')
          .select('user_id, created_at')
          .order('created_at', { ascending: false })
          .limit(1000),
        authFetch('/api/retention-logs').then((r) => (r.ok ? r.json() : { logs: [] })).catch(() => ({ logs: [] })),
      ]);

      if (!gRes.error && gRes.data) setGrades(gRes.data as Grade[]);
      if (!pRes.error && pRes.data) setPayments(pRes.data as PaymentRecord[]);
      if (!aRes.error && aRes.data) setAttendances(aRes.data as AttendanceRecord[]);
      if (!actRes.error && actRes.data) setActivities(actRes.data as { user_id: string; created_at: string }[]);
      if (Array.isArray(logsRes?.logs)) setPastoralLogs(logsRes.logs as RetentionPastoralLog[]);
    } catch (err) {
      console.error('Error cargando datos del Radar de Retención:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRadarData();
  }, []);

  const analyzedStudents = useMemo<StudentRiskAnalysis[]>(() => {
    const now = Date.now();
    const activeStudents = allUsers.filter(
      (u) =>
        u.role === 'student' &&
        u.academic_status !== 'graduated' &&
        u.academic_status !== 'withdrawn'
    );

    const gradesByUser = new Map<string, Grade[]>();
    grades.forEach((g) => {
      const list = gradesByUser.get(g.user_id) || [];
      list.push(g);
      gradesByUser.set(g.user_id, list);
    });

    const paymentsByUser = new Map<string, PaymentRecord[]>();
    payments.forEach((p) => {
      const list = paymentsByUser.get(p.user_id) || [];
      list.push(p);
      paymentsByUser.set(p.user_id, list);
    });

    const attendanceByUser = new Map<string, AttendanceRecord[]>();
    attendances.forEach((a) => {
      const list = attendanceByUser.get(a.user_id) || [];
      list.push(a);
      attendanceByUser.set(a.user_id, list);
    });

    const latestActivityByUser = new Map<string, number>();
    activities.forEach((act) => {
      const ts = new Date(act.created_at).getTime();
      if (!Number.isNaN(ts)) {
        const prev = latestActivityByUser.get(act.user_id) || 0;
        if (ts > prev) latestActivityByUser.set(act.user_id, ts);
      }
    });

    return activeStudents
      .map((student) => {
        const signals: string[] = [];
        const sGrades = gradesByUser.get(student.id) || [];
        const sPayments = paymentsByUser.get(student.id) || [];
        const sAttendances = attendanceByUser.get(student.id) || [];

        const avg =
          sGrades.length > 0
            ? sGrades.reduce((sum, item) => sum + Number(item.grade || 0), 0) / sGrades.length
            : null;

        if (avg !== null && avg < 4.0) {
          signals.push(`Promedio bajo (${avg.toFixed(1)})`);
        }

        // Asistencias en el año vigente o recientes
        let latestAttMs = 0;
        let attCurrentYear = 0;
        sAttendances.forEach((att) => {
          const rawDate = att.class_date || att.timestamp;
          const ms = new Date(rawDate).getTime();
          if (!Number.isNaN(ms)) {
            if (ms > latestAttMs) latestAttMs = ms;
            if (new Date(ms).getFullYear() === activeCycle) attCurrentYear += 1;
          }
        });

        const daysSinceLastAtt =
          latestAttMs > 0 ? Math.floor((now - latestAttMs) / (1000 * 60 * 60 * 24)) : null;

        const isExempt = isFeeExemptStudent(student);
        if (!isExempt) {
          if (daysSinceLastAtt === null) {
            signals.push('Sin asistencias registradas');
          } else if (daysSinceLastAtt > 21) {
            signals.push(`${daysSinceLastAtt} días sin asistencia`);
          }
        }

        // Actividad reciente en portal
        const latestActMs = latestActivityByUser.get(student.id) || 0;
        const daysSinceLogin =
          latestActMs > 0 ? Math.floor((now - latestActMs) / (1000 * 60 * 60 * 24)) : null;

        if (daysSinceLogin !== null && daysSinceLogin > 14) {
          signals.push(`${daysSinceLogin} días sin ingresar al portal`);
        }

        // Cuotas pendientes / mora (solo regulares con configuración válida y hasta el mes de cierre del ciclo)
        const pendingDetails = getPendingPaymentDetailsForStudent(
          student,
          sPayments,
          [activeCycle],
          instSettings.billing_end_month,
          instSettings.billing_end_month_by_year
        );
        if (pendingDetails.length >= 2) {
          signals.push(`${pendingDetails.length} cuotas pendientes`);
        } else if (pendingDetails.length === 1 && pendingDetails[0].sourceStatus === 'late') {
          signals.push('1 cuota en mora');
        }

        let riskLevel: 'high' | 'medium' | 'low' = 'low';
        if (
          signals.length >= 2 ||
          (avg !== null && avg < 4.0) ||
          pendingDetails.length >= 3
        ) {
          riskLevel = 'high';
        } else if (signals.length === 1) {
          riskLevel = 'medium';
        }

        return {
          student,
          riskLevel,
          signals,
          averageGrade: avg,
          pendingFeesCount: pendingDetails.length,
          daysSinceLastAttendance: daysSinceLastAtt,
          daysSinceLastLogin: daysSinceLogin,
          totalAttendancesYear: attCurrentYear
        };
      })
      .sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 };
        if (order[a.riskLevel] !== order[b.riskLevel]) {
          return order[a.riskLevel] - order[b.riskLevel];
        }
        return b.signals.length - a.signals.length || a.student.full_name.localeCompare(b.student.full_name);
      });
  }, [allUsers, grades, payments, attendances, activities, activeCycle, instSettings.billing_end_month, instSettings.billing_end_month_by_year]);

  const logsByStudent = useMemo(() => {
    const map = new Map<string, RetentionPastoralLog[]>();
    for (const log of pastoralLogs) {
      const list = map.get(log.student_id) || [];
      list.push(log);
      map.set(log.student_id, list);
    }
    return map;
  }, [pastoralLogs]);

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const counts = useMemo(() => {
    const high = analyzedStudents.filter((s) => s.riskLevel === 'high').length;
    const medium = analyzedStudents.filter((s) => s.riskLevel === 'medium').length;
    const low = analyzedStudents.filter((s) => s.riskLevel === 'low').length;
    const pendingFollowup = analyzedStudents.filter((s) => {
      const sLogs = logsByStudent.get(s.student.id) || [];
      return sLogs.some((l) => l.status === 'active');
    }).length;
    return { total: analyzedStudents.length, high, medium, low, pendingFollowup };
  }, [analyzedStudents, logsByStudent]);

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return analyzedStudents.filter((item) => {
      if (riskFilter === 'pending_followup') {
        const sLogs = logsByStudent.get(item.student.id) || [];
        if (!sLogs.some((l) => l.status === 'active')) return false;
      } else if (riskFilter !== 'all' && item.riskLevel !== riskFilter) {
        return false;
      }
      const lvl = item.student.current_group_level || item.student.year_level || 1;
      if (yearFilter !== 'all' && String(lvl) !== yearFilter) return false;
      if (!q) return true;
      return (
        item.student.full_name.toLowerCase().includes(q) ||
        (item.student.email || '').toLowerCase().includes(q) ||
        (item.student.rut || '').toLowerCase().includes(q) ||
        item.signals.some((sig) => sig.toLowerCase().includes(q))
      );
    });
  }, [analyzedStudents, riskFilter, yearFilter, searchTerm, logsByStudent]);

  const openLogModal = (item: StudentRiskAnalysis) => {
    setLogTarget(item);
    setNewLogCategory('pastoral');
    setNewLogDate('');
    setNewLogNote('');
  };

  const handleSavePastoralLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTarget || isSavingLog) return;
    const trimmedNote = newLogNote.trim();
    if (trimmedNote.length < 3) return;
    setIsSavingLog(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/retention-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: logTarget.student.id,
          category: newLogCategory,
          note: trimmedNote,
          follow_up_date: newLogDate || null,
          status: 'active',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo registrar la nota pastoral.');
      if (data.log) {
        setPastoralLogs((prev) => [data.log as RetentionPastoralLog, ...prev]);
      }
      setNewLogNote('');
      setNewLogDate('');
      setFeedback({
        type: 'success',
        text: `Seguimiento guardado en la bitácora de ${logTarget.student.full_name}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al registrar seguimiento pastoral.',
      });
    } finally {
      setIsSavingLog(false);
    }
  };

  const handleToggleLogStatus = async (log: RetentionPastoralLog) => {
    if (busyLogId) return;
    const nextStatus = log.status === 'resolved' ? 'active' : 'resolved';
    setBusyLogId(log.id);
    try {
      const res = await authFetch(`/api/retention-logs/${encodeURIComponent(log.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el estado.');
      if (data.log) {
        setPastoralLogs((prev) => prev.map((item) => (item.id === log.id ? (data.log as RetentionPastoralLog) : item)));
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo actualizar el registro.' });
    } finally {
      setBusyLogId(null);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (busyLogId) return;
    setBusyLogId(logId);
    try {
      const res = await authFetch(`/api/retention-logs/${encodeURIComponent(logId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la nota.');
      setPastoralLogs((prev) => prev.filter((item) => item.id !== logId));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo eliminar el registro.' });
    } finally {
      setBusyLogId(null);
    }
  };

  const openContactModal = (item: StudentRiskAnalysis) => {
    setContactTarget(item);
    setContactTitle('Acompañamiento Académico - Seminario Bíblico Logos');
    const summarySignals = item.signals.length > 0 ? ` (${item.signals.join(', ')})` : '';
    setContactMessage(
      `Estimado/a ${item.student.full_name},\n\nTe saludamos con cariño desde Seminario Bíblico Logos. Queremos saber cómo te encuentras y si necesitas apoyo con tus clases o compromisos del semestre${summarySignals}.\n\nCuenta con nosotros para acompañarte en tu formación.`
    );
    setSendEmailToo(Boolean(item.student.email && isClientEmailConfigured()));
  };

  const handleSendOutreach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactTarget || isSendingContact) return;
    setIsSendingContact(true);
    setFeedback(null);

    try {
      const res = await authFetch('/api/staff/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: contactTitle.trim(),
          content: contactMessage.trim(),
          type: 'direct',
          target_type: 'student',
          target_id: contactTarget.student.id,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.success) {
        throw new Error(body?.error || 'No se pudo enviar el aviso de seguimiento.');
      }

      if (sendEmailToo && contactTarget.student.email) {
        await sendClientEmailViaEmailJS(
          contactTarget.student.full_name,
          contactTarget.student.email,
          contactTitle.trim(),
          contactMessage.trim()
        );
      }

      setFeedback({
        type: 'success',
        text: `Mensaje de seguimiento enviado a ${contactTarget.student.full_name}.`
      });
      setContactTarget(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo enviar el aviso de seguimiento.'
      });
    } finally {
      setIsSendingContact(false);
    }
  };

  const buildWhatsappHref = (item: StudentRiskAnalysis): string | null => {
    const rawDigits = (item.student.phone || '').replace(/\D+/g, '');
    if (rawDigits.length < 8) return null;
    const text = encodeURIComponent(
      `Hola ${item.student.full_name}, te saludamos desde Seminario Bíblico Logos. ¿Cómo has estado con tus clases?`
    );
    return `https://wa.me/${rawDigits}?text=${text}`;
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300">
            Acompañamiento Pastoral y Académico
          </p>
          <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight">
            Radar de Retención y Alerta Temprana
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Cruza calificaciones, asistencia, actividad en el portal y cuotas para detectar estudiantes que requieren apoyo oportuno.
          </p>
        </div>

        <button
          type="button"
          onClick={loadRadarData}
          disabled={isLoading}
          className="px-4 py-2.5 sbl-card-inner rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-cyan-500/40 flex items-center gap-2 self-start md:self-auto whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Actualizar Análisis</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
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

      {/* Resumen cuantitativo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sbl-panel rounded-2xl p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Estudiantes Evaluados
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1 sbl-tabular">
            {counts.total}
          </p>
        </div>
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 border-rose-500/30">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> Prioridad Alta
          </p>
          <p className="text-2xl sm:text-3xl font-black text-rose-700 dark:text-rose-400 mt-1 sbl-tabular">
            {counts.high}
          </p>
        </div>
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 border-amber-500/30">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Seguimiento Preventivo
          </p>
          <p className="text-2xl sm:text-3xl font-black text-amber-700 dark:text-amber-400 mt-1 sbl-tabular">
            {counts.medium}
          </p>
        </div>
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 border-emerald-500/30">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" /> Trayectoria Estable
          </p>
          <p className="text-2xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-400 mt-1 sbl-tabular">
            {counts.low}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 p-1 sbl-glass-subtle rounded-xl">
          {[
            { id: 'all', label: `Todos (${counts.total})` },
            { id: 'high', label: `Prioridad Alta (${counts.high})` },
            { id: 'medium', label: `Seguimiento (${counts.medium})` },
            { id: 'low', label: `Estable (${counts.low})` },
            { id: 'pending_followup', label: `En Bitácora (${counts.pendingFollowup})` }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRiskFilter(opt.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer sbl-focus-ring ${
                riskFilter === opt.id
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 flex-1 lg:max-w-lg">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar alumno o señal..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
            />
          </div>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filtrar por año académico"
            className="sbl-input-glass rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
          >
            <option value="all">Todos los Años</option>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <option key={y} value={String(y)}>
                {y}° Año
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Listado */}
      {isLoading ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-3">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto text-sky-700 dark:text-[#fad02c]" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
            Analizando señales de retención...
          </p>
        </div>
      ) : filteredList.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-600 dark:text-emerald-400" />
          <p className="font-bold text-slate-900 dark:text-white text-sm">
            No hay estudiantes en esta categoría con los filtros actuales.
          </p>
        </div>
      ) : (
        <div className="sbl-panel rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" aria-label="Listado de retención estudiantil">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider whitespace-nowrap">
                  <th className="px-5 py-3.5">Estudiante</th>
                  <th className="px-4 py-3.5">Nivel de Atención</th>
                  <th className="px-4 py-3.5">Señales Detectadas</th>
                  <th className="px-4 py-3.5">Bitácora Pastoral</th>
                  <th className="px-4 py-3.5 text-right">Prom.</th>
                  <th className="px-4 py-3.5 text-right">Cuotas Pend.</th>
                  <th className="px-5 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                {filteredList.map((item) => {
                  const lvl = item.student.current_group_level || item.student.year_level || 1;
                  const waHref = buildWhatsappHref(item);
                  const riskLabel =
                    item.riskLevel === 'high'
                      ? 'Prioridad Alta'
                      : item.riskLevel === 'medium'
                        ? 'Seguimiento'
                        : 'Estable';
                  const riskTextColor =
                    item.riskLevel === 'high'
                      ? 'text-rose-700 dark:text-rose-400'
                      : item.riskLevel === 'medium'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-400';

                  const studentLogs = logsByStudent.get(item.student.id) || [];
                  const activeLogsCount = studentLogs.filter((l) => l.status === 'active').length;
                  const overdueFollowup = studentLogs.some(
                    (l) => l.status === 'active' && l.follow_up_date && l.follow_up_date <= todayIso
                  );
                  const latestLog = studentLogs[0] || null;

                  return (
                    <tr key={item.student.id} className="hover:bg-slate-500/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-5 py-4">
                        <p className="font-bold text-slate-900 dark:text-white text-sm">
                          {item.student.full_name}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {lvl}° Año · {getStudentTypeLabel(item.student.student_type)}
                          {item.student.email ? ` · ${item.student.email}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <span className={`font-black inline-flex items-center gap-1.5 ${riskTextColor}`}>
                          {item.riskLevel === 'high' ? (
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                          ) : item.riskLevel === 'medium' ? (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          )}
                          {riskLabel}
                        </span>
                      </td>
                      <td className="px-4 py-4 max-w-sm">
                        {item.signals.length > 0 ? (
                          <p className="text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                            {item.signals.join(' · ')}
                          </p>
                        ) : (
                          <p className="text-slate-500 dark:text-slate-400">
                            Sin alertas activas · {item.totalAttendancesYear} asist. {activeCycle}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 max-w-[220px]">
                        {studentLogs.length === 0 ? (
                          <span className="text-slate-400 dark:text-slate-500 font-medium">Sin notas registradas</span>
                        ) : (
                          <div className="space-y-0.5">
                            <p className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                              {overdueFollowup ? (
                                <span className="text-rose-700 dark:text-rose-300">
                                  Seguimiento vencido ({activeLogsCount})
                                </span>
                              ) : activeLogsCount > 0 ? (
                                <span className="text-sky-800 dark:text-cyan-300">
                                  {activeLogsCount} {activeLogsCount === 1 ? 'seguimiento activo' : 'seguimientos activos'}
                                </span>
                              ) : (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {studentLogs.length} {studentLogs.length === 1 ? 'registro resuelto' : 'registros resueltos'}
                                </span>
                              )}
                            </p>
                            {latestLog && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                Última: {new Date(latestLog.created_at).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' })} · {latestLog.note}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right font-black sbl-tabular whitespace-nowrap">
                        {item.averageGrade !== null ? (
                          <span className={item.averageGrade >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                            {item.averageGrade.toFixed(1)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right font-black sbl-tabular whitespace-nowrap">
                        <span className={item.pendingFeesCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}>
                          {item.pendingFeesCount}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openLogModal(item)}
                            className={`px-3 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring border ${
                              overdueFollowup
                                ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35 hover:bg-rose-500/25'
                                : activeLogsCount > 0
                                  ? 'bg-sky-500/15 text-sky-800 dark:text-cyan-200 border-cyan-500/35 hover:bg-sky-500/25'
                                  : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-500/40'
                            }`}
                          >
                            <BookText className="w-3.5 h-3.5" />
                            <span>Bitácora{studentLogs.length > 0 ? ` (${studentLogs.length})` : ''}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openContactModal(item)}
                            className="px-3 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-bold text-xs inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Contactar</span>
                          </button>
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs inline-flex items-center gap-1.5 hover:bg-emerald-700 whitespace-nowrap shrink-0 sbl-focus-ring"
                              title="Abrir chat en WhatsApp"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {onOpenStudentFile && (
                            <button
                              type="button"
                              onClick={() => onOpenStudentFile(item.student)}
                              className="px-3 py-2 rounded-xl sbl-card-inner text-slate-800 dark:text-slate-100 font-bold text-xs inline-flex items-center gap-1 hover:border-cyan-500/40 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
                            >
                              <span>Ficha</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal de Contacto Directo */}
      {contactTarget && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="radar-contact-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h4 id="radar-contact-title" className="text-lg font-black text-slate-900 dark:text-white">
                  Enviar Acompañamiento
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Destinatario: {contactTarget.student.full_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactTarget(null)}
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendOutreach} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Asunto
                </label>
                <input
                  required
                  type="text"
                  value={contactTitle}
                  onChange={(e) => setContactTitle(e.target.value)}
                  className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Mensaje
                </label>
                <textarea
                  required
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-medium outline-none sbl-focus-ring"
                />
              </div>

              {contactTarget.student.email && isClientEmailConfigured() && (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendEmailToo}
                    onChange={(e) => setSendEmailToo(e.target.checked)}
                    className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] rounded"
                  />
                  <span>Enviar copia también a {contactTarget.student.email}</span>
                </label>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setContactTarget(null)}
                  className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSendingContact}
                  className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSendingContact ? 'Enviando...' : 'Enviar Aviso'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Privado de Bitácora de Acompañamiento Pastoral */}
      {logTarget && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="radar-pastoral-log-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
            <div className="px-6 py-5 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                  Registro Privado del Cuerpo Docente
                </p>
                <h4 id="radar-pastoral-log-title" className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                  Bitácora Pastoral · {logTarget.student.full_name}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">
                  {logTarget.signals.length > 0
                    ? `Señales actuales: ${logTarget.signals.join(' · ')}`
                    : 'Trayectoria académica estable'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogTarget(null)}
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer shrink-0"
                aria-label="Cerrar bitácora"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Formulario Nueva Nota de Seguimiento */}
              <form onSubmit={handleSavePastoralLog} className="sbl-card-inner rounded-2xl p-4 sm:p-5 space-y-4">
                <p className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Registrar nueva acción o conversación de acompañamiento
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Área de acompañamiento
                    </label>
                    <select
                      value={newLogCategory}
                      onChange={(e) => setNewLogCategory(e.target.value as PastoralLogCategory)}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                    >
                      {Object.entries(PASTORAL_CATEGORY_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Próxima fecha de revisión (opcional)
                    </label>
                    <input
                      type="date"
                      value={newLogDate}
                      onChange={(e) => setNewLogDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Nota confidencial del docente o dirección
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={newLogNote}
                    onChange={(e) => setNewLogNote(e.target.value)}
                    placeholder="Ej: Conversamos tras la clase; está con turno laboral nocturno esta semana y se pondrá al día con las grabaciones el viernes..."
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-medium outline-none sbl-focus-ring"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingLog || newLogNote.trim().length < 3}
                    className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 sbl-focus-ring"
                  >
                    <BookText className="w-3.5 h-3.5" />
                    <span>{isSavingLog ? 'Guardando...' : 'Guardar en Bitácora'}</span>
                  </button>
                </div>
              </form>

              {/* Historial Cronológico */}
              <div className="space-y-3">
                <h5 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Historial de Acompañamiento ({(logsByStudent.get(logTarget.student.id) || []).length})
                </h5>

                {(logsByStudent.get(logTarget.student.id) || []).length === 0 ? (
                  <div className="sbl-card-inner rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Aún no existen notas pastorales para este estudiante. Registra arriba el primer seguimiento.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(logsByStudent.get(logTarget.student.id) || []).map((entry) => {
                      const isResolved = entry.status === 'resolved';
                      const isOverdue = !isResolved && Boolean(entry.follow_up_date && entry.follow_up_date <= todayIso);
                      return (
                        <div
                          key={entry.id}
                          className={`p-4 rounded-2xl border space-y-2 transition-colors ${
                            isResolved
                              ? 'sbl-card-inner opacity-80'
                              : isOverdue
                                ? 'bg-rose-500/8 border-rose-500/35'
                                : 'sbl-card-inner border-cyan-500/25'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-black text-slate-900 dark:text-white">
                                {entry.author_name}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">·</span>
                              <span className="font-bold text-sky-800 dark:text-cyan-300">
                                {PASTORAL_CATEGORY_LABELS[entry.category] || entry.category}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-slate-400 sbl-tabular">
                                {new Date(entry.created_at).toLocaleDateString('es-CL', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                            </div>

                            <span
                              className={`text-[10px] font-black uppercase tracking-wider ${
                                isResolved
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : isOverdue
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-amber-700 dark:text-[#fad02c]'
                              }`}
                            >
                              {isResolved ? 'Resuelto' : isOverdue ? 'Revisión vencida' : 'Seguimiento activo'}
                            </span>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                            {entry.note}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-white/10">
                            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5 sbl-tabular">
                              {entry.follow_up_date ? (
                                <>
                                  <CalendarClock className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
                                  <span>Revisar: {entry.follow_up_date}</span>
                                </>
                              ) : (
                                <span>Sin fecha límite asignada</span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyLogId === entry.id}
                                onClick={() => handleToggleLogStatus(entry)}
                                className="px-2.5 py-1.5 rounded-lg sbl-card-inner text-[11px] font-bold text-slate-800 dark:text-slate-100 hover:border-emerald-500/40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                              >
                                {isResolved ? (
                                  <>
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Reabrir</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                    <span>Marcar resuelto</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={busyLogId === entry.id}
                                onClick={() => handleDeleteLog(entry.id)}
                                className="p-1.5 rounded-lg sbl-card-inner text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                                aria-label="Eliminar nota de bitácora"
                                title="Eliminar nota"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default RetentionRadar;
