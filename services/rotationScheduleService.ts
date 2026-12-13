import {
  AnnualRotationCell,
  AnnualRotationPeriod,
  AnnualRotationSchedule,
  RotationPeriodStatus,
} from '../types';
import { MODULES_BY_YEAR } from '../constants';
import { authFetch } from './authFetch';

const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export const ROTATION_STATUS_META: Record<
  RotationPeriodStatus,
  { label: string; pillClass: string; cellAccent: string }
> = {
  completed: {
    label: 'Completado',
    pillClass:
      'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
    cellAccent: 'border-emerald-500/20 bg-emerald-500/[0.04]',
  },
  active: {
    label: 'En curso',
    pillClass:
      'bg-amber-400/20 text-amber-900 dark:text-[#fad02c] border-amber-400/45',
    cellAccent:
      'border-cyan-500/40 dark:border-[#fad02c]/45 bg-cyan-500/[0.07] dark:bg-[#fad02c]/[0.06]',
  },
  upcoming: {
    label: 'Próximo',
    pillClass:
      'bg-sky-500/12 text-sky-800 dark:text-cyan-300 border-sky-500/25',
    cellAccent: 'border-slate-300/40 dark:border-white/10',
  },
};

export function getDefaultRotationSchedule(academicYear = 2026): AnnualRotationSchedule {
  const y =
    Number.isInteger(academicYear) && academicYear >= 2000 && academicYear <= 2100
      ? academicYear
      : 2026;
  const nowMonth = new Date().getMonth() + 1;
  const activePeriod = nowMonth >= 10 ? 4 : nowMonth >= 8 ? 3 : nowMonth >= 6 ? 2 : 1;

  const periods: AnnualRotationPeriod[] = [
    {
      period_index: 1,
      label: 'Ciclo 1',
      start_date: `${y}-03-01`,
      end_date: `${y}-05-15`,
      status: activePeriod > 1 ? 'completed' : activePeriod === 1 ? 'active' : 'upcoming',
    },
    {
      period_index: 2,
      label: 'Ciclo 2',
      start_date: `${y}-05-18`,
      end_date: `${y}-07-25`,
      status: activePeriod > 2 ? 'completed' : activePeriod === 2 ? 'active' : 'upcoming',
    },
    {
      period_index: 3,
      label: 'Ciclo 3',
      start_date: `${y}-08-03`,
      end_date: `${y}-10-10`,
      status: activePeriod > 3 ? 'completed' : activePeriod === 3 ? 'active' : 'upcoming',
    },
    {
      period_index: 4,
      label: 'Ciclo 4',
      start_date: `${y}-10-12`,
      end_date: `${y}-11-30`,
      status: activePeriod > 4 ? 'completed' : activePeriod === 4 ? 'active' : 'upcoming',
    },
  ];

  const cells: AnnualRotationCell[] = [];
  for (let yearLevel = 1; yearLevel <= 6; yearLevel++) {
    const mods = MODULES_BY_YEAR[`${yearLevel}° Año`] || [];
    for (let p = 1; p <= 4; p++) {
      cells.push({
        year_level: yearLevel,
        period_index: p,
        module_name: mods[p - 1] || `Módulo ${p}`,
        professor_name: null,
        notes: null,
      });
    }
  }

  return {
    academic_year: y,
    periods,
    cells,
    general_notes: null,
  };
}

export function formatRotationDateShort(dateStr?: string | null): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return 'Por definir';
  const [, mStr, dStr] = dateStr.trim().split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const day = Number(dStr);
  return `${String(day).padStart(2, '0')} ${MONTH_SHORT_ES[mIdx]}`;
}

export function formatRotationDateRange(startDate?: string | null, endDate?: string | null): string {
  return `${formatRotationDateShort(startDate)} – ${formatRotationDateShort(endDate)}`;
}

export async function fetchRotationSchedule(): Promise<{
  schedule: AnnualRotationSchedule;
  academic_year: number;
  migrationPending?: boolean;
}> {
  const res = await authFetch('/api/rotation-schedule');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo cargar el cronograma de rotación anual.');
  }
  const academicYear = Number(data?.academic_year || data?.schedule?.academic_year || 2026);
  return {
    schedule: (data?.schedule as AnnualRotationSchedule) || getDefaultRotationSchedule(academicYear),
    academic_year: academicYear,
    migrationPending: Boolean(data?.migrationPending),
  };
}

export async function saveRotationSchedule(schedule: AnnualRotationSchedule): Promise<{
  schedule: AnnualRotationSchedule;
  migrationPending?: boolean;
}> {
  const res = await authFetch('/api/admin/rotation-schedule', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ schedule }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo guardar el cronograma anual.');
  }
  return {
    schedule: data.schedule as AnnualRotationSchedule,
    migrationPending: Boolean(data?.migrationPending),
  };
}
