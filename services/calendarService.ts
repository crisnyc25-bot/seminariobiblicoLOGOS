import { authFetch } from './authFetch';
import { CalendarEvent, CalendarEventCategory } from '../types';

export interface SaveCalendarEventInput {
  title: string;
  description: string;
  event_date: string; // YYYY-MM-DD
  start_time?: string | null;
  end_time?: string | null;
  category: CalendarEventCategory;
  target_year_level: number | null;
  module_name?: string | null;
  location_or_link?: string | null;
  is_urgent?: boolean;
  sendPush?: boolean;
}

export const CALENDAR_CATEGORY_META: Record<
  CalendarEventCategory,
  {
    label: string;
    shortLabel: string;
    pillClass: string;
    dotClass: string;
    borderClass: string;
  }
> = {
  class: {
    label: 'Clase / Cátedra',
    shortLabel: 'Clase',
    pillClass:
      'bg-cyan-500/12 text-sky-800 dark:text-cyan-200 border-cyan-500/30',
    dotClass: 'bg-cyan-500',
    borderClass: 'border-l-cyan-500',
  },
  exam: {
    label: 'Evaluación / Examen',
    shortLabel: 'Evaluación',
    pillClass:
      'bg-amber-500/15 text-amber-900 dark:text-[#fad02c] border-amber-500/35',
    dotClass: 'bg-amber-500',
    borderClass: 'border-l-amber-500',
  },
  assignment: {
    label: 'Entrega de Trabajo',
    shortLabel: 'Trabajo',
    pillClass:
      'bg-indigo-500/12 text-indigo-800 dark:text-indigo-200 border-indigo-500/30',
    dotClass: 'bg-indigo-500',
    borderClass: 'border-l-indigo-500',
  },
  payment: {
    label: 'Mensualidad / Tesorería',
    shortLabel: 'Tesorería',
    pillClass:
      'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 border-emerald-500/30',
    dotClass: 'bg-emerald-500',
    borderClass: 'border-l-emerald-500',
  },
  special: {
    label: 'Evento Especial / Jornada',
    shortLabel: 'Especial',
    pillClass:
      'bg-rose-500/12 text-rose-800 dark:text-rose-200 border-rose-500/30',
    dotClass: 'bg-rose-500',
    borderClass: 'border-l-rose-500',
  },
  holiday: {
    label: 'Receso / Feriado',
    shortLabel: 'Receso',
    pillClass:
      'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
    dotClass: 'bg-slate-400',
    borderClass: 'border-l-slate-400',
  },
};

function escapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsDateRange(ev: CalendarEvent): { dtStart: string; dtEnd: string; isAllDay: boolean } {
  const compactDate = ev.event_date.replace(/-/g, '');
  if (ev.start_time && /^\d{2}:\d{2}$/.test(ev.start_time)) {
    const startCompact = `${compactDate}T${ev.start_time.replace(':', '')}00`;
    let endTimeStr = ev.end_time && /^\d{2}:\d{2}$/.test(ev.end_time) ? ev.end_time : '';
    if (!endTimeStr) {
      const [hh, mm] = ev.start_time.split(':').map(Number);
      const nextH = (hh + 1) % 24;
      endTimeStr = `${String(nextH).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    const endCompact = `${compactDate}T${endTimeStr.replace(':', '')}00`;
    return { dtStart: startCompact, dtEnd: endCompact, isAllDay: false };
  }
  const d = new Date(`${ev.event_date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const nextDay = d.toISOString().slice(0, 10).replace(/-/g, '');
  return { dtStart: compactDate, dtEnd: nextDay, isAllDay: true };
}

export function buildGoogleCalendarUrl(ev: CalendarEvent): string {
  const { dtStart, dtEnd } = toIcsDateRange(ev);
  const yearTag = ev.target_year_level ? `${ev.target_year_level}° Año` : 'Todos los niveles';
  const detailsParts = [
    ev.description || '',
    ev.module_name ? `Módulo: ${ev.module_name}` : '',
    `Nivel: ${yearTag}`,
    `Seminario Bíblico Logos`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[SBL] ${ev.title}`,
    dates: `${dtStart}/${dtEnd}`,
    details: detailsParts.join('\n'),
  });
  if (ev.location_or_link) {
    params.set('location', ev.location_or_link);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildCalendarIcsContent(events: CalendarEvent[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Seminario Biblico Logos//Agenda Academica//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Seminario Biblico Logos',
    'X-WR-TIMEZONE:America/Santiago',
  ];

  for (const ev of events) {
    const { dtStart, dtEnd, isAllDay } = toIcsDateRange(ev);
    const catLabel = CALENDAR_CATEGORY_META[ev.category]?.label || 'Evento';
    const yearTag = ev.target_year_level ? `${ev.target_year_level}° Año` : 'Todos los niveles';
    const desc = [
      ev.description || '',
      `Categoría: ${catLabel}`,
      `Nivel: ${yearTag}`,
      ev.module_name ? `Módulo: ${ev.module_name}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@seminariologos.cl`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(isAllDay ? `DTSTART;VALUE=DATE:${dtStart}` : `DTSTART;TZID=America/Santiago:${dtStart}`);
    lines.push(isAllDay ? `DTEND;VALUE=DATE:${dtEnd}` : `DTEND;TZID=America/Santiago:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (desc) lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    if (ev.location_or_link) lines.push(`LOCATION:${escapeIcsText(ev.location_or_link)}`);
    lines.push(`CATEGORIES:${escapeIcsText(catLabel)}`);
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-PT30M');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(`Recordatorio SBL: ${ev.title}`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadCalendarIcs(events: CalendarEvent[], filename = 'agenda-sbl.ics'): void {
  if (!events || events.length === 0) return;
  const icsContent = buildCalendarIcsContent(events);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function addToMobileCalendar(
  events: CalendarEvent[],
  filename = 'agenda-sbl.ics'
): Promise<'shared' | 'downloaded'> {
  if (!events || events.length === 0) return 'downloaded';
  const isCoarsePointer =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

  if (isCoarsePointer && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const icsContent = buildCalendarIcsContent(events);
      const file = new File([icsContent], filename, { type: 'text/calendar' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: events.length === 1 ? `[SBL] ${events[0].title}` : 'Clases Seminario Bíblico Logos',
        });
        return 'shared';
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'downloaded';
      }
    }
  }

  downloadCalendarIcs(events, filename);
  return 'downloaded';
}

export const calendarService = {
  async getEvents(): Promise<{ events: CalendarEvent[]; migrationPending: boolean }> {
    const response = await authFetch('/api/calendar/events');
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.error || 'No se pudo cargar la agenda académica.');
    }
    const data = await response.json();
    return {
      events: Array.isArray(data?.events) ? data.events : [],
      migrationPending: Boolean(data?.migrationPending),
    };
  },

  async createEvent(
    input: SaveCalendarEventInput
  ): Promise<{
    event: CalendarEvent;
    migrationPending: boolean;
    pushResult?: { sent: number; failed: number };
  }> {
    const response = await authFetch('/api/calendar/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || 'No se pudo crear el evento.');
    }
    return {
      event: data.event,
      migrationPending: Boolean(data?.migrationPending),
      pushResult: data?.pushResult,
    };
  },

  async updateEvent(
    id: string,
    input: SaveCalendarEventInput
  ): Promise<{
    event: CalendarEvent;
    migrationPending: boolean;
    pushResult?: { sent: number; failed: number };
  }> {
    const response = await authFetch(`/api/calendar/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || 'No se pudo actualizar el evento.');
    }
    return {
      event: data.event,
      migrationPending: Boolean(data?.migrationPending),
      pushResult: data?.pushResult,
    };
  },

  async deleteEvent(id: string): Promise<{ migrationPending: boolean }> {
    const response = await authFetch(`/api/calendar/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || 'No se pudo eliminar el evento.');
    }
    return { migrationPending: Boolean(data?.migrationPending) };
  },
};
