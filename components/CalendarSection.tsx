import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Announcement,
  CalendarEvent,
  CalendarEventCategory,
  TabType,
} from '../types';
import { MODULES_BY_YEAR } from '../constants';
import { useSiteCmsConfig } from '../services/settingsService';
import {
  CALENDAR_CATEGORY_META,
  addToMobileCalendar,
  buildGoogleCalendarUrl,
  calendarService,
  downloadCalendarIcs,
} from '../services/calendarService';
import { PushNotificationSettings } from './PushNotificationSettings';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  AlertCircle,
  Clock,
  Download,
  ExternalLink,
  List,
  LayoutGrid,
  Pencil,
  Trash2,
  MapPin,
  BookOpen,
  BellRing,
  Search,
  Database,
  Copy,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Smartphone,
  CalendarPlus,
} from 'lucide-react';

interface CalendarSectionProps {
  announcements: Announcement[];
  isTeacher: boolean;
  currentUser: string;
  studentYearLevel?: number | null;
  onRefresh: () => void;
}

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const CATEGORY_KEYS: CalendarEventCategory[] = [
  'class',
  'exam',
  'assignment',
  'payment',
  'special',
  'holiday',
];

const CALENDAR_PUSH_SQL = `-- Migración: Agenda Académica por Nivel y Notificaciones Push PWA
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date DATE NOT NULL,
  start_time TEXT NULL,
  end_time TEXT NULL,
  category TEXT NOT NULL DEFAULT 'class' CHECK (category IN ('class', 'exam', 'assignment', 'payment', 'special', 'holiday')),
  target_year_level INTEGER NULL CHECK (target_year_level IS NULL OR (target_year_level BETWEEN 1 AND 6)),
  module_name TEXT NULL,
  location_or_link TEXT NULL,
  is_urgent BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT 'Docente',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "calendar_events_select_auth" ON public.calendar_events;
CREATE POLICY "calendar_events_select_auth" ON public.calendar_events FOR SELECT TO authenticated USING (target_year_level IS NULL OR public.is_staff_user(auth.uid()) OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND (p.year_level = calendar_events.target_year_level OR p.current_group_level = calendar_events.target_year_level)));
DROP POLICY IF EXISTS "calendar_events_staff_insert" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_insert" ON public.calendar_events FOR INSERT TO authenticated WITH CHECK (public.is_staff_user(auth.uid()));
DROP POLICY IF EXISTS "calendar_events_staff_update" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_update" ON public.calendar_events FOR UPDATE TO authenticated USING (public.is_staff_user(auth.uid())) WITH CHECK (public.is_staff_user(auth.uid()));
DROP POLICY IF EXISTS "calendar_events_staff_delete" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_delete" ON public.calendar_events FOR DELETE TO authenticated USING (public.is_staff_user(auth.uid()));

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NULL,
  device_label TEXT NULL,
  preferences JSONB NOT NULL DEFAULT '{"calendar": true, "announcements": true, "academic": true, "chat": true}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_notified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "push_subscriptions_own_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_select" ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "push_subscriptions_own_insert" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_insert" ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "push_subscriptions_own_update" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_update" ON public.push_subscriptions FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "push_subscriptions_own_delete" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_delete" ON public.push_subscriptions FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.push_vapid_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'mailto:contacto@seminariologos.cl',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.push_vapid_config ENABLE ROW LEVEL SECURITY;`;

function toIsoDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d, 12, 0, 0);
  return dateObj.toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function inferLegacyCategory(ann: Announcement): CalendarEventCategory {
  const text = `${ann.title} ${ann.content}`.toLowerCase();
  if (/examen|evaluaci|prueba|control|nota/.test(text)) return 'exam';
  if (/trabajo|entrega|ensayo|tarea/.test(text)) return 'assignment';
  if (/cuota|mensualidad|pago|arancel|tesorer/.test(text)) return 'payment';
  if (/feriado|receso|vacaci/.test(text)) return 'holiday';
  if (ann.type === 'urgent') return 'special';
  return 'class';
}

const CalendarSection: React.FC<CalendarSectionProps> = ({
  announcements,
  isTeacher,
  studentYearLevel,
  onRefresh,
}) => {
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.CALENDAR];
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [yearFilter, setYearFilter] = useState<'all' | 'my_level' | 'general' | number>(() =>
    !isTeacher && studentYearLevel ? 'my_level' : 'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | CalendarEventCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [serverEvents, setServerEvents] = useState<CalendarEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [showSqlBox, setShowSqlBox] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [showPushDrawer, setShowPushDrawer] = useState(false);

  // Modales
  const [viewingEvent, setViewingEvent] = useState<CalendarEvent | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDate, setFormDate] = useState(toIsoDateStr(new Date()));
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formCategory, setFormCategory] = useState<CalendarEventCategory>('class');
  const [formTargetYear, setFormTargetYear] = useState<string>('all');
  const [formModuleName, setFormModuleName] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formIsUrgent, setFormIsUrgent] = useState(false);
  const [formSendPush, setFormSendPush] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const loadEvents = useCallback(async () => {
    setIsLoadingEvents(true);
    try {
      const res = await calendarService.getEvents();
      setServerEvents(res.events);
      setMigrationPending(res.migrationPending);
    } catch (err: any) {
      console.warn('Error cargando agenda:', err);
    } finally {
      setIsLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (!viewingEvent && !editorOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewingEvent && !isDeleting) {
          setViewingEvent(null);
          setConfirmDeleteId(null);
        } else if (editorOpen && !isSubmitting) {
          setEditorOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [viewingEvent, editorOpen, isSubmitting, isDeleting]);

  // Combinar eventos estructurados + recordatorios heredados de announcements (para compatibilidad retroactiva)
  const allCombinedEvents = useMemo<CalendarEvent[]>(() => {
    const legacyConverted: CalendarEvent[] = (announcements || [])
      .filter((a) => a.type === 'reminder' || a.type === 'urgent')
      .map((a) => ({
        id: `ann-${a.id}`,
        title: a.title,
        description: a.content,
        event_date: toIsoDateStr(new Date(a.created_at)),
        start_time: null,
        end_time: null,
        category: inferLegacyCategory(a),
        target_year_level: null,
        module_name: null,
        location_or_link: null,
        is_urgent: a.type === 'urgent',
        created_by: null,
        author_name: a.author || 'Docente',
        created_at: a.created_at,
        source: 'legacy_announcement',
      }));

    return [...serverEvents, ...legacyConverted].sort((a, b) => {
      if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
      return (a.start_time || '99:99').localeCompare(b.start_time || '99:99');
    });
  }, [serverEvents, announcements]);

  // Aplicar filtros de nivel, categoría y búsqueda
  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCombinedEvents.filter((ev) => {
      if (yearFilter === 'general') {
        if (ev.target_year_level !== null) return false;
      } else if (yearFilter === 'my_level' && studentYearLevel) {
        if (ev.target_year_level !== null && ev.target_year_level !== studentYearLevel) return false;
      } else if (typeof yearFilter === 'number') {
        if (ev.target_year_level !== yearFilter) return false;
      }

      if (categoryFilter !== 'all' && ev.category !== categoryFilter) {
        return false;
      }

      if (q) {
        const hay = `${ev.title} ${ev.description} ${ev.module_name || ''} ${ev.location_or_link || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCombinedEvents, yearFilter, categoryFilter, searchQuery, studentYearLevel]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const startingSlot = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
  const now = new Date();
  const todayIso = toIsoDateStr(now);
  const isCurrentMonthView = now.getMonth() === month && now.getFullYear() === year;

  const eventsInCurrentMonth = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    return filteredEvents.filter((ev) => ev.event_date.startsWith(prefix));
  }, [filteredEvents, year, month]);

  const upcomingEvents = useMemo(() => {
    const limitDate = new Date();
    limitDate.setDate(limitDate.getDate() + 14);
    const limitIso = toIsoDateStr(limitDate);
    return filteredEvents
      .filter((ev) => ev.event_date >= todayIso && ev.event_date <= limitIso)
      .slice(0, 4);
  }, [filteredEvents, todayIso]);

  const upcomingAllFiltered = useMemo(() => {
    return filteredEvents.filter((ev) => ev.event_date >= todayIso);
  }, [filteredEvents, todayIso]);

  const nextUpcomingEvent = upcomingAllFiltered[0] || null;

  const agendaGroupedEvents = useMemo(() => {
    const groups = new Map<string, CalendarEvent[]>();
    const source = viewMode === 'agenda' ? eventsInCurrentMonth : [];
    for (const ev of source) {
      const arr = groups.get(ev.event_date) || [];
      arr.push(ev);
      groups.set(ev.event_date, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [eventsInCurrentMonth, viewMode]);

  const getEventsForDay = (day: number): CalendarEvent[] => {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return eventsInCurrentMonth.filter((ev) => ev.event_date === iso);
  };

  const openCreateModal = (dayNum?: number) => {
    if (!isTeacher) return;
    const defaultDate = dayNum
      ? `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
      : todayIso;
    setEditingEvent(null);
    setFormTitle('');
    setFormDescription('');
    setFormDate(defaultDate);
    setFormStartTime('');
    setFormEndTime('');
    setFormCategory('class');
    setFormTargetYear(typeof yearFilter === 'number' ? String(yearFilter) : 'all');
    setFormModuleName('');
    setFormLocation('');
    setFormIsUrgent(false);
    setFormSendPush(true);
    setFeedback(null);
    setEditorOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    if (!isTeacher || ev.source === 'legacy_announcement') return;
    setViewingEvent(null);
    setEditingEvent(ev);
    setFormTitle(ev.title);
    setFormDescription(ev.description || '');
    setFormDate(ev.event_date);
    setFormStartTime(ev.start_time || '');
    setFormEndTime(ev.end_time || '');
    setFormCategory(ev.category);
    setFormTargetYear(ev.target_year_level ? String(ev.target_year_level) : 'all');
    setFormModuleName(ev.module_name || '');
    setFormLocation(ev.location_or_link || '');
    setFormIsUrgent(Boolean(ev.is_urgent));
    setFormSendPush(false);
    setFeedback(null);
    setEditorOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTeacher || !formTitle.trim()) return;
    setIsSubmitting(true);
    setFeedback(null);

    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim(),
      event_date: formDate,
      start_time: formStartTime.trim() || null,
      end_time: formEndTime.trim() || null,
      category: formCategory,
      target_year_level: formTargetYear === 'all' ? null : Number(formTargetYear),
      module_name: formModuleName.trim() || null,
      location_or_link: formLocation.trim() || null,
      is_urgent: formIsUrgent,
      sendPush: formSendPush,
    };

    try {
      const res = editingEvent
        ? await calendarService.updateEvent(editingEvent.id, payload)
        : await calendarService.createEvent(payload);
      setMigrationPending((prev) => prev || res.migrationPending);
      setEditorOpen(false);
      await loadEvents();
      onRefresh();

      const pushInfo =
        formSendPush && res.pushResult
          ? res.pushResult.sent > 0
            ? ` Se envió alerta Push a ${res.pushResult.sent} dispositivo(s).`
            : ' Ningún dispositivo suscrito en ese nivel aún.'
          : '';

      setFeedback({
        type: res.migrationPending ? 'warning' : 'success',
        text: `${editingEvent ? 'Evento actualizado' : 'Evento publicado'} correctamente.${pushInfo}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar el evento.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEvent = async (ev: CalendarEvent) => {
    if (!isTeacher || ev.source === 'legacy_announcement') return;
    if (confirmDeleteId !== ev.id) {
      setConfirmDeleteId(ev.id);
      return;
    }
    setIsDeleting(true);
    try {
      const res = await calendarService.deleteEvent(ev.id);
      setMigrationPending((prev) => prev || res.migrationPending);
      setViewingEvent(null);
      setConfirmDeleteId(null);
      await loadEvents();
      setFeedback({ type: 'success', text: `Evento "${ev.title}" eliminado.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo eliminar el evento.' });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(CALENDAR_PUSH_SQL);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      // ignorar
    }
  };

  const suggestedModules = useMemo(() => {
    if (formTargetYear !== 'all') {
      const yrNum = Number(formTargetYear);
      return MODULES_BY_YEAR[`${yrNum}° Año`] || [];
    }
    return Object.values(MODULES_BY_YEAR).flat();
  }, [formTargetYear]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            {sectionHdr?.eyebrow || 'Agenda Real por Nivel'}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {sectionHdr?.title || 'Calendario Académico'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
            {sectionHdr?.subtitle || 'Clases, evaluaciones, entregas y fechas clave filtradas por año curricular (1°–6°).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPushDrawer((prev) => !prev)}
            className="px-3.5 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-800 dark:text-cyan-200 hover:border-cyan-500/45 flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
          >
            <BellRing className="w-3.5 h-3.5 text-[#0a3352] dark:text-[#fad02c]" />
            <span>Alertas Push</span>
            {showPushDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            disabled={upcomingAllFiltered.length === 0}
            onClick={() =>
              addToMobileCalendar(
                upcomingAllFiltered,
                `proximas-clases-sbl-${studentYearLevel ? `${studentYearLevel}anio` : 'general'}.ics`
              )
            }
            className="px-3.5 py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-xs font-extrabold text-sky-900 dark:text-cyan-200 hover:bg-cyan-500/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 sbl-focus-ring"
            title="Agregar todas tus próximas clases y eventos filtrados al calendario del celular (.ics con recordatorio de 30 min)"
          >
            <Smartphone className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
            <span className="hidden sm:inline">Agregar próximas al celular (.ics)</span>
            <span className="sm:hidden">Al celular (.ics)</span>
          </button>

          <button
            type="button"
            disabled={eventsInCurrentMonth.length === 0}
            onClick={() =>
              downloadCalendarIcs(
                eventsInCurrentMonth,
                `agenda-sbl-${MONTHS_ES[month].toLowerCase()}-${year}.ics`
              )
            }
            className="px-3.5 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:border-cyan-500/45 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 sbl-focus-ring"
            title="Descargar eventos visibles de este mes para Google/Apple/Outlook Calendar"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exportar Mes (.ics)</span>
            <span className="sm:hidden">Mes</span>
          </button>

          {isTeacher && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider shadow-md hover:opacity-95 transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Evento</span>
            </button>
          )}
        </div>
      </div>

      {/* Configuración rápida de Alertas Push PWA */}
      {showPushDrawer && <PushNotificationSettings />}

      {/* Aviso de migración SQL pendiente (solo staff) */}
      {migrationPending && isTeacher && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <Database className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">Base de datos pendiente para Agenda y Push</p>
                <p className="opacity-90">
                  Todo funciona ahora en el servidor; ejecuta este script en Supabase SQL Editor para hacerlo permanente tras reinicios.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopySql}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {sqlCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{sqlCopied ? 'SQL Copiado' : 'Copiar SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSqlBox((v) => !v)}
                className="px-3 py-1.5 rounded-xl sbl-card-inner text-xs font-bold cursor-pointer"
              >
                {showSqlBox ? 'Ocultar' : 'Ver SQL'}
              </button>
            </div>
          </div>
          {showSqlBox && (
            <pre className="p-3 rounded-xl bg-slate-950/85 text-cyan-200 text-[10px] overflow-x-auto max-h-48">
              {CALENDAR_PUSH_SQL}
            </pre>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold ${
            feedback.type === 'error'
              ? 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Próxima Clase / Evento destacado con exportación directa al celular */}
      {nextUpcomingEvent && (
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 border border-cyan-500/30 bg-gradient-to-r from-cyan-500/10 via-sky-500/5 to-transparent flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-cyan-500/20 text-sky-900 dark:text-cyan-200">
                Próximo en tu agenda
              </span>
              <span className="text-xs font-extrabold text-sky-700 dark:text-[#fad02c] capitalize">
                {formatReadableDate(nextUpcomingEvent.event_date)}
                {nextUpcomingEvent.start_time ? ` · ${nextUpcomingEvent.start_time} hrs` : ''}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {nextUpcomingEvent.title}
            </h3>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
              {CALENDAR_CATEGORY_META[nextUpcomingEvent.category].label}
              {nextUpcomingEvent.module_name ? ` · ${nextUpcomingEvent.module_name}` : ''}
              {nextUpcomingEvent.target_year_level ? ` · ${nextUpcomingEvent.target_year_level}° Año` : ' · Todos los niveles'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                addToMobileCalendar(
                  [nextUpcomingEvent],
                  `clase-sbl-${nextUpcomingEvent.event_date}.ics`
                )
              }
              className="px-3.5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center gap-1.5 shadow-sm hover:opacity-95 cursor-pointer sbl-focus-ring"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>Agregar al celular (.ics)</span>
            </button>
            <a
              href={buildGoogleCalendarUrl(nextUpcomingEvent)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-800 dark:text-cyan-200 hover:border-cyan-500/45 flex items-center gap-1.5 sbl-focus-ring"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Google Calendar</span>
            </a>
          </div>
        </div>
      )}

      {/* Próximos eventos (Resumen 14 días) */}
      {upcomingEvents.length > 0 && (
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Próximos eventos destacados (14 días)</span>
            </p>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {upcomingEvents.length} en agenda
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {upcomingEvents.map((ev) => {
              const meta = CALENDAR_CATEGORY_META[ev.category];
              return (
                <div
                  key={ev.id}
                  onClick={() => setViewingEvent(ev)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setViewingEvent(ev);
                    }
                  }}
                  className={`text-left p-3 rounded-xl sbl-card-inner border-l-4 ${meta.borderClass} hover:border-cyan-500/45 transition-all cursor-pointer sbl-focus-ring space-y-1.5 flex flex-col justify-between`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase">
                      <span className="text-sky-700 dark:text-cyan-300 sbl-tabular">
                        {ev.event_date.split('-').reverse().join('/')}
                        {ev.start_time ? ` · ${ev.start_time}` : ''}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {ev.target_year_level ? `${ev.target_year_level}° Año` : 'General'}
                      </span>
                    </div>
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">{ev.title}</p>
                    <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 truncate">
                      {meta.shortLabel}
                      {ev.module_name ? ` · ${ev.module_name}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/60 dark:border-white/10">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addToMobileCalendar([ev], `evento-sbl-${ev.event_date}.ics`);
                      }}
                      className="flex-1 py-1 px-2 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/20 text-[10px] font-black text-sky-800 dark:text-cyan-200 flex items-center justify-center gap-1 cursor-pointer"
                      title="Agregar al calendario del celular"
                    >
                      <CalendarPlus className="w-3 h-3" />
                      <span>Al celular</span>
                    </button>
                    <a
                      href={buildGoogleCalendarUrl(ev)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="py-1 px-2 rounded-lg bg-slate-500/10 hover:bg-slate-500/20 text-[10px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1"
                      title="Abrir en Google Calendar"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Google</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Barra de filtros por Nivel, Categoría y Vista */}
      <div className="sbl-panel rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Filtro por Nivel */}
          <div className="flex flex-wrap items-center gap-1.5">
            {!isTeacher && studentYearLevel && (
              <button
                type="button"
                onClick={() => setYearFilter('my_level')}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  yearFilter === 'my_level'
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                    : 'sbl-card-inner text-slate-700 dark:text-slate-300'
                }`}
              >
                Mi Nivel ({studentYearLevel}° + General)
              </button>
            )}

            <button
              type="button"
              onClick={() => setYearFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                yearFilter === 'all'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300'
              }`}
            >
              Todos
            </button>

            <button
              type="button"
              onClick={() => setYearFilter('general')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                yearFilter === 'general'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300'
              }`}
            >
              General
            </button>

            {(isTeacher ? [1, 2, 3, 4, 5, 6] : studentYearLevel ? [studentYearLevel] : []).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setYearFilter(yr)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold sbl-tabular transition-all cursor-pointer ${
                  yearFilter === yr
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs'
                    : 'sbl-card-inner text-slate-700 dark:text-slate-300'
                }`}
              >
                {yr}° Año
              </button>
            ))}
          </div>

          {/* Toggle Vista Mes / Agenda */}
          <div className="flex items-center gap-1 p-1 rounded-xl sbl-glass-subtle">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === 'month'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Mes</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === 'agenda'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
          </div>
        </div>

        {/* Categorías + Búsqueda */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-sky-500/20 text-sky-900 dark:text-cyan-200 border border-sky-500/40'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-white/40 dark:hover:bg-white/5'
              }`}
            >
              Todas las categorías
            </button>
            {CATEGORY_KEYS.map((cat) => {
              const meta = CALENDAR_CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                    categoryFilter === cat
                      ? meta.pillClass
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar evento o módulo..."
              className="w-full pl-8 pr-3 py-1.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
            />
          </div>
        </div>
      </div>

      {/* Contenedor Principal del Calendario */}
      <div className="sbl-panel rounded-3xl overflow-hidden">
        {/* Cabecera Navegación Mes */}
        <div className="sbl-hero-card rounded-none border-0 border-b border-white/15 p-4 sm:p-6 text-white flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
            aria-label="Mes anterior"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition-colors cursor-pointer sbl-focus-ring"
          >
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>

          <div className="text-center flex flex-col items-center">
            <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              {MONTHS_ES[month]} {year}
            </h3>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs font-bold text-cyan-300 dark:text-[#fad02c] sbl-tabular">
                {eventsInCurrentMonth.length} evento{eventsInCurrentMonth.length === 1 ? '' : 's'}
              </span>
              {!isCurrentMonthView && (
                <button
                  type="button"
                  onClick={() => setCurrentDate(new Date())}
                  className="text-[11px] font-black px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  Ir a Hoy
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
            aria-label="Mes siguiente"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition-colors cursor-pointer sbl-focus-ring"
          >
            <ChevronRight className="w-5 h-5 text-white" />
          </button>
        </div>

        {isLoadingEvents && serverEvents.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            Cargando agenda académica...
          </div>
        ) : viewMode === 'month' ? (
          <>
            <div className="grid grid-cols-7 sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10">
              {WEEKDAYS_ES.map((d) => (
                <div
                  key={d}
                  className="py-2.5 sm:py-3 text-center text-[10px] sm:text-xs font-black uppercase text-slate-600 dark:text-slate-300 tracking-wider"
                >
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 auto-rows-fr bg-slate-200/50 dark:bg-sky-950/40 gap-[1px]">
              {Array.from({ length: startingSlot }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="bg-white/35 dark:bg-[#051424]/45 min-h-[90px] sm:min-h-[120px]"
                />
              ))}

              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const events = getEventsForDay(day);
                const isToday =
                  now.getDate() === day && now.getMonth() === month && now.getFullYear() === year;

                return (
                  <div
                    key={day}
                    onClick={() => {
                      if (isTeacher) openCreateModal(day);
                    }}
                    onKeyDown={(e) => {
                      if (isTeacher && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        openCreateModal(day);
                      }
                    }}
                    role={isTeacher ? 'button' : undefined}
                    tabIndex={isTeacher ? 0 : undefined}
                    aria-label={isTeacher ? `Programar evento el ${day} de ${MONTHS_ES[month]}` : undefined}
                    className={`min-h-[90px] sm:min-h-[120px] p-1.5 sm:p-2.5 relative transition-all group ${
                      isTeacher
                        ? 'cursor-pointer hover:bg-sky-50/90 dark:hover:bg-cyan-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-500'
                        : ''
                    } ${
                      isToday
                        ? 'bg-amber-500/12 dark:bg-[#fad02c]/12'
                        : 'bg-white/68 dark:bg-[#071c32]/65'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div
                        className={`w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-xs font-black sbl-tabular ${
                          isToday
                            ? 'bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] shadow-xs'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {day}
                      </div>

                      {isTeacher && (
                        <div className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                          <div className="w-5 h-5 rounded bg-cyan-500/15 dark:bg-white/10 flex items-center justify-center text-sky-700 dark:text-cyan-300">
                            <Plus className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 overflow-y-auto max-h-[68px] sm:max-h-[82px]">
                      {events.map((ev) => {
                        const meta = CALENDAR_CATEGORY_META[ev.category];
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                              setViewingEvent(ev);
                            }}
                            className={`w-full text-left text-[9px] sm:text-[10px] px-1.5 py-0.5 sm:py-1 rounded-md border truncate font-bold cursor-pointer transition-opacity hover:opacity-85 flex items-center gap-1 ${meta.pillClass}`}
                            title={`${ev.title}${ev.target_year_level ? ` (${ev.target_year_level}° Año)` : ''}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
                            <span className="truncate">
                              {ev.start_time ? `${ev.start_time} ` : ''}
                              {ev.title}
                            </span>
                            {ev.target_year_level && (
                              <span className="ml-auto text-[8px] opacity-80 shrink-0">
                                {ev.target_year_level}°
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Vista Cronológica (Agenda) */
          <div className="p-4 sm:p-6 space-y-4">
            {agendaGroupedEvents.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <CalendarIcon className="w-10 h-10 mx-auto text-slate-400" />
                <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                  No hay eventos para los filtros actuales en {MONTHS_ES[month]} {year}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cambia de mes, ajusta el nivel curricular o crea un nuevo evento.
                </p>
              </div>
            ) : (
              agendaGroupedEvents.map(([dateIso, dayEvents]) => (
                <div key={dateIso} className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-slate-200/70 dark:border-white/10 pb-1.5">
                    <span className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c]">
                      {formatReadableDate(dateIso)}
                    </span>
                    {dateIso === todayIso && (
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        Hoy
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {dayEvents.map((ev) => {
                      const meta = CALENDAR_CATEGORY_META[ev.category];
                      return (
                        <div
                          key={ev.id}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setViewingEvent(ev);
                          }}
                          className={`p-4 rounded-2xl sbl-card-inner border-l-4 ${meta.borderClass} hover:border-cyan-500/45 transition-all cursor-pointer space-y-2`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${meta.pillClass}`}>
                              {meta.label}
                            </span>
                            <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                              {ev.target_year_level ? `${ev.target_year_level}° Año` : 'Todos los niveles'}
                            </span>
                          </div>

                          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
                            {ev.title}
                          </h4>

                          {ev.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                              {ev.description}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {ev.start_time && (
                                <span className="inline-flex items-center gap-1 sbl-tabular">
                                  <Clock className="w-3.5 h-3.5" />
                                  {ev.start_time}
                                  {ev.end_time ? ` – ${ev.end_time}` : ''} hrs
                                </span>
                              )}
                              {ev.module_name && (
                                <span className="inline-flex items-center gap-1">
                                  <BookOpen className="w-3.5 h-3.5" />
                                  {ev.module_name}
                                </span>
                              )}
                              {ev.location_or_link && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5" />
                                  {ev.location_or_link}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addToMobileCalendar([ev], `evento-sbl-${ev.event_date}.ics`);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/20 text-[11px] font-extrabold text-sky-800 dark:text-cyan-200 flex items-center gap-1 cursor-pointer"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                <span>Al celular</span>
                              </button>
                              <a
                                href={buildGoogleCalendarUrl(ev)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="px-2.5 py-1 rounded-lg sbl-glass-subtle hover:border-cyan-500/40 text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Google</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Modal Detalle de Evento */}
      {viewingEvent &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
            onClick={() => !isDeleting && setViewingEvent(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-event-detail-title"
          >
            <div
              className="sbl-glass-strong rounded-3xl p-6 sm:p-7 max-w-lg w-full space-y-4 animate-scale-up max-h-[90dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                        CALENDAR_CATEGORY_META[viewingEvent.category].pillClass
                      }`}
                    >
                      {CALENDAR_CATEGORY_META[viewingEvent.category].label}
                    </span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-slate-500/12 text-slate-700 dark:text-slate-200">
                      {viewingEvent.target_year_level
                        ? `${viewingEvent.target_year_level}° Año`
                        : 'Todos los niveles'}
                    </span>
                    {viewingEvent.is_urgent && (
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300">
                        Urgente
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-sky-700 dark:text-cyan-300 capitalize">
                    {formatReadableDate(viewingEvent.event_date)}
                    {viewingEvent.start_time
                      ? ` · ${viewingEvent.start_time}${viewingEvent.end_time ? ` – ${viewingEvent.end_time}` : ''} hrs`
                      : ''}
                  </p>
                  <h3
                    id="calendar-event-detail-title"
                    className="text-lg sm:text-xl font-black text-slate-900 dark:text-white"
                  >
                    {viewingEvent.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingEvent(null)}
                  className="w-9 h-9 rounded-full sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer shrink-0 sbl-focus-ring"
                  aria-label="Cerrar detalle del evento"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {(viewingEvent.module_name || viewingEvent.location_or_link) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {viewingEvent.module_name && (
                    <div className="p-2.5 rounded-xl sbl-card-inner flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                      <BookOpen className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0" />
                      <span className="truncate">{viewingEvent.module_name}</span>
                    </div>
                  )}
                  {viewingEvent.location_or_link && (
                    <div className="p-2.5 rounded-xl sbl-card-inner flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                      <MapPin className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
                      <span className="truncate">{viewingEvent.location_or_link}</span>
                    </div>
                  )}
                </div>
              )}

              {viewingEvent.description && (
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                  {viewingEvent.description}
                </p>
              )}

              {/* Acciones para exportar al calendario personal */}
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <a
                  href={buildGoogleCalendarUrl(viewingEvent)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-800 dark:text-cyan-200 hover:border-cyan-500/45 flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Google Calendar</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    addToMobileCalendar([viewingEvent], `evento-sbl-${viewingEvent.event_date}.ics`)
                  }
                  className="flex-1 min-w-[155px] py-2.5 px-3.5 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-xs font-extrabold text-sky-900 dark:text-cyan-200 hover:bg-cyan-500/25 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Agregar al celular (.ics)</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                <span>
                  Publicado por: <strong className="text-slate-800 dark:text-slate-200">{viewingEvent.author_name}</strong>
                </span>

                <div className="flex items-center gap-2">
                  {isTeacher && viewingEvent.source !== 'legacy_announcement' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(viewingEvent)}
                        className="px-3 py-2 rounded-xl sbl-card-inner text-sky-700 dark:text-cyan-300 font-black text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteEvent(viewingEvent)}
                        className={`px-3 py-2 rounded-xl font-black text-xs flex items-center gap-1 cursor-pointer ${
                          confirmDeleteId === viewingEvent.id
                            ? 'bg-rose-600 text-white'
                            : 'sbl-card-inner text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{confirmDeleteId === viewingEvent.id ? 'Confirmar' : 'Eliminar'}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingEvent(null)}
                    className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase cursor-pointer sbl-focus-ring"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Crear / Editar Evento (Docentes / Admin) */}
      {editorOpen &&
        isTeacher &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
            onClick={() => !isSubmitting && setEditorOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-editor-title"
          >
            <form
              onSubmit={handleSaveEvent}
              onClick={(e) => e.stopPropagation()}
              className="sbl-glass-strong rounded-3xl p-6 sm:p-7 max-w-lg w-full space-y-4 animate-scale-up max-h-[92dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-cyan-300">
                    Agenda Real por Nivel
                  </p>
                  <h3 id="calendar-editor-title" className="text-xl font-black text-slate-900 dark:text-white">
                    {editingEvent ? 'Editar Evento Académico' : 'Programar Nuevo Evento'}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setEditorOpen(false)}
                  className="w-9 h-9 rounded-full sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer disabled:opacity-50 sbl-focus-ring"
                  aria-label="Cerrar modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                  Título del Evento / Evaluación *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ej: Examen Final — Hermenéutica Bíblica"
                  className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-sm outline-none sbl-focus-ring"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 sbl-input-glass rounded-xl font-bold text-xs sbl-tabular outline-none sbl-focus-ring"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Hora Inicio
                  </label>
                  <input
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2 sbl-input-glass rounded-xl font-bold text-xs sbl-tabular outline-none sbl-focus-ring"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Hora Término
                  </label>
                  <input
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2 sbl-input-glass rounded-xl font-bold text-xs sbl-tabular outline-none sbl-focus-ring"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Categoría
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as CalendarEventCategory)}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
                  >
                    {CATEGORY_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {CALENDAR_CATEGORY_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Nivel Destinatario
                  </label>
                  <select
                    value={formTargetYear}
                    onChange={(e) => setFormTargetYear(e.target.value)}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
                  >
                    <option value="all">General (Todos 1°–6° Año)</option>
                    {[1, 2, 3, 4, 5, 6].map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Solo {yr}° Año
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Módulo / Ramo (Opcional)
                  </label>
                  <input
                    type="text"
                    list="sbl-calendar-modules-list"
                    value={formModuleName}
                    onChange={(e) => setFormModuleName(e.target.value)}
                    placeholder="Ej: Hermenéutica"
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
                  />
                  <datalist id="sbl-calendar-modules-list">
                    {suggestedModules.map((mod) => (
                      <option key={mod} value={mod} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Lugar o Modalidad (Opcional)
                  </label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="Ej: Sede Central / Aula Virtual"
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                  Descripción o Instrucciones
                </label>
                <textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  rows={3}
                  placeholder="Temario, lecturas previas o instrucciones para los estudiantes..."
                  className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-medium text-xs outline-none sbl-focus-ring resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="p-3 rounded-xl sbl-card-inner flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsUrgent}
                    onChange={(e) => setFormIsUrgent(e.target.checked)}
                    className="accent-rose-600 w-4 h-4 rounded cursor-pointer"
                  />
                  <span>Marcar como prioritario</span>
                </label>

                <label className="p-3 rounded-xl sbl-card-inner flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSendPush}
                    onChange={(e) => setFormSendPush(e.target.checked)}
                    className="accent-[#0a3352] dark:accent-[#fad02c] w-4 h-4 rounded cursor-pointer"
                  />
                  <span>Enviar alerta Push PWA</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !formTitle.trim()}
                className="w-full min-h-[44px] py-3 bg-[#0a3352] dark:bg-[#fad02c] hover:opacity-95 text-white dark:text-[#041423] rounded-xl font-black text-xs uppercase tracking-wider shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
              >
                {isSubmitting ? 'Guardando...' : editingEvent ? 'Guardar Cambios' : 'Publicar en Agenda'}
              </button>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

export default CalendarSection;
