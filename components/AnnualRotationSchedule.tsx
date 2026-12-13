import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AnnualRotationCell,
  AnnualRotationPeriod,
  AnnualRotationSchedule,
  RotationPeriodStatus,
} from '../types';
import {
  ROTATION_STATUS_META,
  fetchRotationSchedule,
  formatRotationDateRange,
  getDefaultRotationSchedule,
  saveRotationSchedule,
} from '../services/rotationScheduleService';
import {
  CalendarRange,
  CheckCircle2,
  Edit3,
  Loader2,
  RotateCcw,
  Save,
  UserCheck,
  X,
  AlertCircle,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import SqlScriptBox from './SqlScriptBox';
import { SQL_ROTATION_ONLY } from '../services/sqlMigrationsCatalog';

interface AnnualRotationScheduleProps {
  editable?: boolean;
  highlightYearLevel?: number | null;
  compact?: boolean;
}

const YEAR_LEVELS = [1, 2, 3, 4, 5, 6];

const AnnualRotationScheduleComponent: React.FC<AnnualRotationScheduleProps> = ({
  editable = false,
  highlightYearLevel = null,
  compact = false,
}) => {
  const [schedule, setSchedule] = useState<AnnualRotationSchedule>(() =>
    getDefaultRotationSchedule(2026)
  );
  const [draft, setDraft] = useState<AnnualRotationSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedYearFilter, setSelectedYearFilter] = useState<number | 'all'>('all');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchRotationSchedule();
      setSchedule(res.schedule);
      setMigrationPending(Boolean(res.migrationPending));
    } catch (err: any) {
      setFeedback({
        type: 'warning',
        text: err?.message || 'Mostrando cronograma base mientras se sincroniza el servidor.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const activeData = isEditing && draft ? draft : schedule;

  const activePeriod = useMemo(
    () =>
      activeData.periods.find((p) => p.status === 'active') ||
      activeData.periods[0] ||
      null,
    [activeData.periods]
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, AnnualRotationCell>();
    for (const c of activeData.cells) {
      map.set(`${c.year_level}:${c.period_index}`, c);
    }
    return map;
  }, [activeData.cells]);

  const visibleYears = useMemo(() => {
    if (selectedYearFilter === 'all') return YEAR_LEVELS;
    return [selectedYearFilter];
  }, [selectedYearFilter]);

  const handleStartEdit = () => {
    setDraft(JSON.parse(JSON.stringify(schedule)));
    setIsEditing(true);
    setConfirmRestore(false);
    setFeedback(null);
  };

  const handleCancelEdit = () => {
    setDraft(null);
    setIsEditing(false);
    setConfirmRestore(false);
  };

  const handleUpdatePeriod = (
    periodIndex: number,
    patch: Partial<AnnualRotationPeriod>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        periods: prev.periods.map((p) =>
          p.period_index === periodIndex ? { ...p, ...patch } : p
        ),
      };
    });
  };

  const handleUpdateCell = (
    yearLevel: number,
    periodIndex: number,
    patch: Partial<AnnualRotationCell>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      let found = false;
      const nextCells = prev.cells.map((c) => {
        if (c.year_level === yearLevel && c.period_index === periodIndex) {
          found = true;
          return { ...c, ...patch };
        }
        return c;
      });
      if (!found) {
        nextCells.push({
          year_level: yearLevel,
          period_index: periodIndex,
          module_name: patch.module_name || `Módulo ${periodIndex}`,
          professor_name: patch.professor_name || null,
          notes: patch.notes || null,
        });
      }
      return { ...prev, cells: nextCells };
    });
  };

  const handleRestoreBase = () => {
    const base = getDefaultRotationSchedule(draft?.academic_year || schedule.academic_year || 2026);
    setDraft(base);
    setConfirmRestore(false);
    setFeedback({
      type: 'warning',
      text: 'Se cargó la malla base en el borrador. Presiona "Guardar Cronograma" para aplicar.',
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveRotationSchedule(draft);
      setSchedule(saved.schedule);
      setDraft(null);
      setIsEditing(false);
      setMigrationPending(Boolean(saved.migrationPending));
      setFeedback({
        type: saved.migrationPending ? 'warning' : 'success',
        text: saved.migrationPending
          ? 'Cronograma actualizado en el servidor. Ejecuta el SQL de abajo en Supabase para hacerlo permanente.'
          : 'Cronograma de rotación anual guardado correctamente.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar el cronograma.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider bg-sky-500/15 text-sky-800 dark:text-cyan-300 border border-sky-500/25">
              <CalendarRange className="w-3.5 h-3.5" />
              Año Académico {activeData.academic_year}
            </span>
            {activePeriod && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-900 dark:text-[#fad02c] border border-amber-400/40">
                <Sparkles className="w-3 h-3" />
                En curso: {activePeriod.label} ({formatRotationDateRange(activePeriod.start_date, activePeriod.end_date)})
              </span>
            )}
          </div>
          <h3 className="text-xl sm:text-2xl font-black sbl-section-heading tracking-tight">
            Cronograma de Rotación Anual (1° a 6° Año)
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Secuencia oficial de los 4 ciclos modulares del año en cada nivel formativo, con sus fechas estimadas y docente a cargo.
          </p>
        </div>

        {editable && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isEditing ? (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm hover:opacity-95 transition-all cursor-pointer sbl-focus-ring"
              >
                <Edit3 className="w-4 h-4" />
                Editar Cronograma
              </button>
            ) : (
              <>
                {!confirmRestore ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-bold sbl-card-inner text-slate-700 dark:text-slate-200 hover:bg-slate-500/10 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar base
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <span>¿Restaurar malla?</span>
                    <button
                      type="button"
                      onClick={handleRestoreBase}
                      className="px-2 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-black cursor-pointer"
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="px-2 py-0.5 rounded-lg bg-slate-500/20 cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl text-xs font-bold sbl-card-inner text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Guardar Cronograma
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-900 dark:text-emerald-300'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 border-amber-500/35 text-amber-900 dark:text-amber-300'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-900 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {editable && migrationPending && (
        <SqlScriptBox
          title="SQL pendiente para persistir el Cronograma Anual en Supabase"
          description="Todo funciona ahora en el servidor; ejecuta este script en Supabase SQL Editor para hacerlo permanente tras reinicios."
          sql={SQL_ROTATION_ONLY}
        />
      )}

      {/* Franja de los 4 Ciclos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {activeData.periods.map((period) => {
          const statusMeta = ROTATION_STATUS_META[period.status] || ROTATION_STATUS_META.upcoming;
          const isCurrent = period.status === 'active';
          return (
            <div
              key={period.period_index}
              className={`sbl-card-inner rounded-2xl p-3.5 border transition-all ${
                isCurrent
                  ? 'border-cyan-500/45 dark:border-[#fad02c]/50 bg-cyan-500/[0.08] dark:bg-[#fad02c]/[0.06] shadow-sm'
                  : 'border-slate-300/40 dark:border-white/10'
              }`}
            >
              {isEditing ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={period.label}
                      maxLength={40}
                      onChange={(e) =>
                        handleUpdatePeriod(period.period_index, { label: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl sbl-input text-xs font-black"
                      placeholder={`Ciclo ${period.period_index}`}
                    />
                    <select
                      value={period.status}
                      onChange={(e) =>
                        handleUpdatePeriod(period.period_index, {
                          status: e.target.value as RotationPeriodStatus,
                        })
                      }
                      className="px-2 py-1.5 rounded-xl sbl-input text-[11px] font-bold"
                    >
                      <option value="completed">Completado</option>
                      <option value="active">En curso</option>
                      <option value="upcoming">Próximo</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="date"
                      value={period.start_date}
                      onChange={(e) =>
                        handleUpdatePeriod(period.period_index, { start_date: e.target.value })
                      }
                      className="px-2 py-1 rounded-xl sbl-input text-[11px] font-semibold"
                    />
                    <input
                      type="date"
                      value={period.end_date}
                      onChange={(e) =>
                        handleUpdatePeriod(period.period_index, { end_date: e.target.value })
                      }
                      className="px-2 py-1 rounded-xl sbl-input text-[11px] font-semibold"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {period.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${statusMeta.pillClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 sbl-tabular">
                    {formatRotationDateRange(period.start_date, period.end_date)}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Filtro por Año */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedYearFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                selectedYearFilter === 'all'
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
              }`}
            >
              Todos (1°–6°)
            </button>
            {YEAR_LEVELS.map((yr) => {
              const isMyYear = highlightYearLevel === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYearFilter(yr)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer inline-flex items-center gap-1 ${
                    selectedYearFilter === yr
                      ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                      : isMyYear
                        ? 'bg-cyan-500/15 text-sky-900 dark:text-[#fad02c] border border-cyan-500/35 dark:border-[#fad02c]/35'
                        : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:bg-cyan-500/10'
                  }`}
                >
                  <span>{yr}° Año</span>
                  {isMyYear && <span className="text-[9px] uppercase opacity-80">• Tuyo</span>}
                </button>
              );
            })}
          </div>

          {isEditing && (
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Año lectivo:
              </label>
              <input
                type="number"
                min={2020}
                max={2040}
                value={activeData.academic_year}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          academic_year: Math.max(2020, Math.min(2040, Number(e.target.value) || 2026)),
                        }
                      : prev
                  )
                }
                className="w-24 px-2.5 py-1 rounded-xl sbl-input text-xs font-black sbl-tabular"
              />
            </div>
          )}
        </div>
      )}

      {/* Contenido de la Matriz */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-2xl sbl-card-inner animate-pulse bg-slate-200/40 dark:bg-white/5"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Vista Desktop: Tabla 6 Años x 4 Ciclos */}
          <div className="hidden lg:block overflow-x-auto rounded-2xl border border-slate-300/45 dark:border-white/10">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/[0.04] dark:bg-white/[0.04] border-b border-slate-300/45 dark:border-white/10">
                  <th className="py-3 px-4 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 w-32">
                    Nivel
                  </th>
                  {activeData.periods.map((period) => {
                    const isCurrent = period.status === 'active';
                    return (
                      <th
                        key={period.period_index}
                        className={`py-3 px-4 text-xs font-black uppercase tracking-wider ${
                          isCurrent
                            ? 'text-sky-900 dark:text-[#fad02c] bg-cyan-500/[0.08] dark:bg-[#fad02c]/[0.06]'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{period.label}</span>
                          <span className="text-[10px] font-semibold normal-case text-slate-500 dark:text-slate-400 sbl-tabular">
                            {formatRotationDateRange(period.start_date, period.end_date)}
                          </span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/35 dark:divide-white/10">
                {visibleYears.map((yr) => {
                  const isMyYear = highlightYearLevel === yr;
                  return (
                    <tr
                      key={yr}
                      className={
                        isMyYear
                          ? 'bg-cyan-500/[0.06] dark:bg-[#fad02c]/[0.05]'
                          : 'hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]'
                      }
                    >
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white sbl-tabular">
                            {yr}° Año
                          </span>
                          {isMyYear && (
                            <span className="inline-flex w-fit px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-cyan-600 text-white dark:bg-[#fad02c] dark:text-[#041423]">
                              Tu nivel
                            </span>
                          )}
                        </div>
                      </td>

                      {activeData.periods.map((period) => {
                        const cell = cellMap.get(`${yr}:${period.period_index}`) || {
                          year_level: yr,
                          period_index: period.period_index,
                          module_name: `Módulo ${period.period_index}`,
                          professor_name: null,
                          notes: null,
                        };
                        const isCurrent = period.status === 'active';
                        return (
                          <td
                            key={period.period_index}
                            className={`py-3 px-3.5 align-top border-l border-slate-300/30 dark:border-white/10 ${
                              isCurrent ? 'bg-cyan-500/[0.05] dark:bg-[#fad02c]/[0.04]' : ''
                            }`}
                          >
                            {isEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  value={cell.module_name}
                                  maxLength={120}
                                  onChange={(e) =>
                                    handleUpdateCell(yr, period.period_index, {
                                      module_name: e.target.value,
                                    })
                                  }
                                  placeholder="Nombre del módulo"
                                  className="w-full px-2.5 py-1.5 rounded-xl sbl-input text-xs font-bold"
                                />
                                <input
                                  type="text"
                                  value={cell.professor_name || ''}
                                  maxLength={120}
                                  onChange={(e) =>
                                    handleUpdateCell(yr, period.period_index, {
                                      professor_name: e.target.value || null,
                                    })
                                  }
                                  placeholder="Docente (opcional)"
                                  className="w-full px-2.5 py-1 rounded-xl sbl-input text-[11px] font-medium"
                                />
                                <input
                                  type="text"
                                  value={cell.notes || ''}
                                  maxLength={220}
                                  onChange={(e) =>
                                    handleUpdateCell(yr, period.period_index, {
                                      notes: e.target.value || null,
                                    })
                                  }
                                  placeholder="Nota breve (opcional)"
                                  className="w-full px-2.5 py-1 rounded-xl sbl-input text-[11px]"
                                />
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <p className="text-xs font-black text-slate-900 dark:text-slate-100 leading-snug">
                                  {cell.module_name}
                                </p>
                                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <UserCheck className="w-3 h-3 shrink-0 text-sky-700 dark:text-cyan-300" />
                                  <span className="truncate">
                                    {cell.professor_name || 'Docente por confirmar'}
                                  </span>
                                </p>
                                {cell.notes && (
                                  <p className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-lg px-2 py-0.5 w-fit">
                                    {cell.notes}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Vista Móvil y Tablet: Tarjetas por Año */}
          <div className="lg:hidden space-y-4">
            {visibleYears.map((yr) => {
              const isMyYear = highlightYearLevel === yr;
              return (
                <div
                  key={yr}
                  className={`sbl-card-inner rounded-2xl p-4 border space-y-3 ${
                    isMyYear
                      ? 'border-cyan-500/45 dark:border-[#fad02c]/50 bg-cyan-500/[0.06] dark:bg-[#fad02c]/[0.05]'
                      : 'border-slate-300/40 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        {yr}° Año
                      </h4>
                    </div>
                    {isMyYear && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-cyan-600 text-white dark:bg-[#fad02c] dark:text-[#041423]">
                        Tu nivel actual
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeData.periods.map((period) => {
                      const cell = cellMap.get(`${yr}:${period.period_index}`) || {
                        year_level: yr,
                        period_index: period.period_index,
                        module_name: `Módulo ${period.period_index}`,
                        professor_name: null,
                        notes: null,
                      };
                      const statusMeta =
                        ROTATION_STATUS_META[period.status] || ROTATION_STATUS_META.upcoming;

                      return (
                        <div
                          key={period.period_index}
                          className={`rounded-xl p-3 border ${statusMeta.cellAccent} space-y-1.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              {period.label} • {formatRotationDateRange(period.start_date, period.end_date)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase border ${statusMeta.pillClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="space-y-1.5 pt-1">
                              <input
                                type="text"
                                value={cell.module_name}
                                maxLength={120}
                                onChange={(e) =>
                                  handleUpdateCell(yr, period.period_index, {
                                    module_name: e.target.value,
                                  })
                                }
                                placeholder="Módulo"
                                className="w-full px-2.5 py-1.5 rounded-xl sbl-input text-xs font-bold"
                              />
                              <input
                                type="text"
                                value={cell.professor_name || ''}
                                maxLength={120}
                                onChange={(e) =>
                                  handleUpdateCell(yr, period.period_index, {
                                    professor_name: e.target.value || null,
                                  })
                                }
                                placeholder="Docente (opcional)"
                                className="w-full px-2.5 py-1 rounded-xl sbl-input text-[11px]"
                              />
                            </div>
                          ) : (
                            <>
                              <p className="text-xs font-black text-slate-900 dark:text-white leading-snug">
                                {cell.module_name}
                              </p>
                              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                <UserCheck className="w-3 h-3 shrink-0 text-sky-700 dark:text-cyan-300" />
                                <span>{cell.professor_name || 'Docente por confirmar'}</span>
                              </p>
                              {cell.notes && (
                                <p className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                  {cell.notes}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Observaciones generales */}
      {isEditing ? (
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Notas generales del cronograma anual (opcional)
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={activeData.general_notes || ''}
            onChange={(e) =>
              setDraft((prev) =>
                prev ? { ...prev, general_notes: e.target.value || null } : prev
              )
            }
            placeholder="Ej. Las fechas pueden ajustarse por feriados nacionales o actividades especiales del Seminario."
            className="w-full px-3.5 py-2.5 rounded-2xl sbl-input text-xs"
          />
        </div>
      ) : (
        (activeData.general_notes || activeData.updated_by_name) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-300/35 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-400">
            <p className="font-medium">
              {activeData.general_notes || 'Sujeto a confirmaciones del calendario académico oficial.'}
            </p>
            {activeData.updated_by_name && (
              <p className="font-semibold shrink-0">
                Actualizado por {activeData.updated_by_name}
              </p>
            )}
          </div>
        )
      )}
    </div>
  );
};

export default AnnualRotationScheduleComponent;
