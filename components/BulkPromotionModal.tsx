import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { UserProfile, Grade } from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { getStudentTypeLabel } from '../services/billingService';
import {
  X,
  GraduationCap,
  ArrowRight,
  Search,
  CheckSquare,
  Square,
  CheckCircle2,
  AlertCircle,
  Users,
  Award,
  Loader2,
  Sparkles,
} from 'lucide-react';

interface BulkPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  allUsers: UserProfile[];
  onPromoted: () => void;
}

export const BulkPromotionModal: React.FC<BulkPromotionModalProps> = ({
  isOpen,
  onClose,
  allUsers,
  onPromoted,
}) => {
  const [sourceYear, setSourceYear] = useState<number>(1);
  const [mode, setMode] = useState<'advance_year' | 'graduate'>('advance_year');
  const [searchTerm, setSearchTerm] = useState('');
  const [includeNonRegular, setIncludeNonRegular] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [grades, setGrades] = useState<Grade[]>([]);
  const [isLoadingGrades, setIsLoadingGrades] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSubmitting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadGrades = async () => {
      setIsLoadingGrades(true);
      try {
        const { data } = await supabase
          .from('grades')
          .select('id, user_id, subject, grade, date');
        if (active && Array.isArray(data)) {
          setGrades(data as Grade[]);
        }
      } catch {
        // Silencioso: la promoción sigue operando aunque no cargue resumen de notas
      } finally {
        if (active) setIsLoadingGrades(false);
      }
    };
    loadGrades();
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Ajustar modo automático cuando cambia el año de origen
  useEffect(() => {
    setMode(sourceYear >= 6 ? 'graduate' : 'advance_year');
    setFeedback(null);
  }, [sourceYear]);

  const studentsByYearCount = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const u of allUsers) {
      if (u.role !== 'student') continue;
      if (u.student_type === 'graduate' || u.academic_status === 'graduated') continue;
      const lvl = Math.min(6, Math.max(1, Number(u.current_group_level || u.year_level || 1)));
      counts[lvl] = (counts[lvl] || 0) + 1;
    }
    return counts;
  }, [allUsers]);

  const gradeStatsByUser = useMemo(() => {
    const map = new Map<string, { avg: number | null; count: number; approvedInYear: number }>();
    const grouped = new Map<string, Grade[]>();
    for (const g of grades) {
      const arr = grouped.get(g.user_id) || [];
      arr.push(g);
      grouped.set(g.user_id, arr);
    }
    const yearMarker = `(${sourceYear}° Año)`.toLowerCase();
    for (const [uid, list] of grouped.entries()) {
      const avg =
        list.length > 0
          ? Number((list.reduce((s, item) => s + Number(item.grade || 0), 0) / list.length).toFixed(1))
          : null;
      const yearGrades = list.filter((g) => (g.subject || '').toLowerCase().includes(yearMarker));
      const approvedInYear = yearGrades.filter((g) => Number(g.grade || 0) >= 4.0).length;
      map.set(uid, { avg, count: list.length, approvedInYear });
    }
    return map;
  }, [grades, sourceYear]);

  const cohortCandidates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allUsers
      .filter((u) => {
        if (u.role !== 'student') return false;
        const lvl = Math.min(6, Math.max(1, Number(u.current_group_level || u.year_level || 1)));
        if (lvl !== sourceYear) return false;
        if (!includeNonRegular) {
          if (u.student_type === 'auditor' || u.student_type === 'graduate') return false;
          if ((u.academic_status || 'active') !== 'active') return false;
        }
        if (q) {
          return (
            (u.full_name || '').toLowerCase().includes(q) ||
            (u.rut || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, sourceYear, includeNonRegular, searchTerm]);

  // Preseleccionar alumnos activos regulares del año al cambiar de año
  useEffect(() => {
    if (!isOpen) return;
    const defaults = new Set<string>();
    for (const u of cohortCandidates) {
      if ((u.academic_status || 'active') === 'active' && u.student_type !== 'auditor' && u.student_type !== 'graduate') {
        defaults.add(u.id);
      }
    }
    setSelectedIds(defaults);
  }, [sourceYear, isOpen, includeNonRegular]);

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(cohortCandidates.map((u) => u.id)));
  };

  const handleSelectNone = () => {
    setSelectedIds(new Set());
  };

  const handleSelectPassing = () => {
    const next = new Set<string>();
    for (const u of cohortCandidates) {
      const stats = gradeStatsByUser.get(u.id);
      if (stats && stats.avg !== null && stats.avg >= 4.0) {
        next.add(u.id);
      }
    }
    setSelectedIds(next);
  };

  const handleExecutePromotion = async () => {
    if (selectedIds.size === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await authFetch('/api/admin/bulk-promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceYear,
          mode,
          studentIds: Array.from(selectedIds),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo completar la promoción masiva.');
      }

      const destinationText =
        mode === 'graduate' ? 'perfil Graduado (6° Año finalizado)' : `${sourceYear + 1}° Año`;
      setFeedback({
        type: 'success',
        text: `${data.updatedCount || selectedIds.size} alumnos promovidos correctamente a ${destinationText}. Los no seleccionados permanecieron en ${sourceYear}° Año.`,
      });
      setSelectedIds(new Set());
      onPromoted();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error inesperado al ejecutar la promoción masiva.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const destinationLabel =
    mode === 'graduate' ? 'Perfil Graduado (Exento)' : `${Math.min(6, sourceYear + 1)}° Año`;
  const stayingCount = Math.max(0, cohortCandidates.length - selectedIds.size);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020812]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-promote-title"
    >
      <div className="sbl-glass-strong rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-4 sbl-glass-subtle shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="bulk-promote-title" className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                Promoción Masiva Selectiva de Fin de Año
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                Elige el año de origen y marca exactamente qué alumnos pasan al siguiente nivel y quiénes permanecen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !isSubmitting && onClose()}
            aria-label="Cerrar promoción masiva"
            className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 min-h-0">
          {/* Paso 1: Elegir año de origen */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-700 dark:text-cyan-300">
              1. Selecciona el grupo de origen (1° a 6° Año)
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[1, 2, 3, 4, 5, 6].map((yr) => {
                const isSelected = sourceYear === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSourceYear(yr)}
                    className={`p-3 rounded-2xl border text-center transition-all cursor-pointer sbl-focus-ring ${
                      isSelected
                        ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] border-transparent shadow-md'
                        : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-500/40'
                    }`}
                  >
                    <p className="font-black text-xs sm:text-sm sbl-tabular">{yr}° Año</p>
                    <p
                      className={`text-[10px] font-bold mt-0.5 sbl-tabular ${
                        isSelected ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {studentsByYearCount[yr] || 0} alum.
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Destino */}
          <div className="p-4 rounded-2xl sbl-glass-subtle border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
              <span className="px-3 py-1 rounded-xl sbl-card-inner font-black sbl-tabular">{sourceYear}° Año</span>
              <ArrowRight className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
              <span
                className={`px-3 py-1 rounded-xl font-black ${
                  mode === 'graduate'
                    ? 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-500/30'
                    : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30'
                }`}
              >
                {destinationLabel}
              </span>
            </div>

            {sourceYear === 6 ? (
              <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                <Award className="w-4 h-4 shrink-0" />
                Los seleccionados pasarán a Perfil «Graduado» (exentos de cobros y elegibles para Certificado de Egreso).
              </span>
            ) : (
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mode === 'graduate'}
                  onChange={(e) => setMode(e.target.checked ? 'graduate' : 'advance_year')}
                  className="w-4 h-4 accent-violet-600 cursor-pointer"
                />
                <span>Convertir directamente a Graduado (caso especial)</span>
              </label>
            )}
          </div>

          {feedback && (
            <div
              role="alert"
              className={`p-4 rounded-2xl border flex items-center gap-3 text-xs sm:text-sm font-bold ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Paso 2: Controles de selección */}
          <div className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={`Buscar alumno en ${sourceYear}° Año por nombre o RUT...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-3 py-2 rounded-xl sbl-card-inner text-[11px] font-black text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                >
                  Marcar todos
                </button>
                <button
                  type="button"
                  onClick={handleSelectPassing}
                  className="px-3 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-black text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                  title="Marca solo alumnos cuyo promedio general es >= 4.0"
                >
                  Solo aprobados (≥ 4.0)
                </button>
                <button
                  type="button"
                  onClick={handleSelectNone}
                  className="px-3 py-2 rounded-xl sbl-card-inner text-[11px] font-black text-slate-600 dark:text-slate-300 hover:border-rose-500/40 cursor-pointer"
                >
                  Desmarcar todos
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNonRegular}
                onChange={(e) => setIncludeNonRegular(e.target.checked)}
                className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] cursor-pointer"
              />
              <span>Incluir también oyentes, suspendidos o retirados de {sourceYear}° Año</span>
            </label>
          </div>

          {/* Lista de alumnos */}
          <div className="rounded-2xl sbl-card-inner overflow-hidden">
            {cohortCandidates.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 text-slate-500 dark:text-slate-400">
                <Users className="w-9 h-9 mx-auto opacity-45" />
                <p className="text-xs sm:text-sm font-bold">
                  No hay alumnos disponibles en {sourceYear}° Año con este filtro.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-white/10 max-h-[340px] overflow-y-auto">
                {cohortCandidates.map((student) => {
                  const checked = selectedIds.has(student.id);
                  const stats = gradeStatsByUser.get(student.id);
                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => toggleStudent(student.id)}
                      className={`w-full px-4 py-3 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors cursor-pointer ${
                        checked
                          ? 'bg-emerald-500/8 dark:bg-emerald-500/10 hover:bg-emerald-500/12'
                          : 'hover:bg-slate-500/5 dark:hover:bg-white/5 opacity-80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                            {student.full_name}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium sbl-tabular">
                            {student.rut || 'Sin RUT'} · {getStudentTypeLabel(student.student_type)} · Estado:{' '}
                            {student.academic_status === 'suspended'
                              ? 'Suspendido'
                              : student.academic_status === 'withdrawn'
                                ? 'Retirado'
                                : student.academic_status === 'graduated'
                                  ? 'Graduado'
                                  : 'Activo'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 pl-8 sm:pl-0 shrink-0">
                        {isLoadingGrades ? (
                          <span className="text-[10px] text-slate-400">Cargando notas...</span>
                        ) : stats && stats.count > 0 && stats.avg !== null ? (
                          <span
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black sbl-tabular border ${
                              stats.avg >= 4.0
                                ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
                            }`}
                          >
                            Prom: {stats.avg.toFixed(1)} ({stats.approvedInYear} aprob. {sourceYear}°)
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-500/10 text-slate-600 dark:text-slate-400">
                            Sin notas
                          </span>
                        )}

                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                            checked
                              ? mode === 'graduate'
                                ? 'bg-violet-600 text-white'
                                : 'bg-emerald-600 text-white'
                              : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {checked ? `Pasa → ${mode === 'graduate' ? 'Graduado' : `${sourceYear + 1}°`}` : `Se queda en ${sourceYear}°`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200/70 dark:border-white/10 sbl-glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200 sbl-tabular">
            <span className="text-emerald-700 dark:text-emerald-400 font-black">{selectedIds.size}</span>{' '}
            {selectedIds.size === 1 ? 'alumno pasará' : 'alumnos pasarán'} a{' '}
            <strong>{destinationLabel}</strong> ·{' '}
            <span className="text-slate-500 dark:text-slate-400">{stayingCount} permanecerán en {sourceYear}° Año</span>
          </div>

          <div className="flex items-center gap-2.5 justify-end">
            <button
              type="button"
              onClick={() => !isSubmitting && onClose()}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleExecutePromotion}
              disabled={selectedIds.size === 0 || isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider shadow-md hover:opacity-95 disabled:opacity-45 flex items-center gap-2 cursor-pointer"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>
                {mode === 'graduate'
                  ? `Graduar ${selectedIds.size} seleccionado${selectedIds.size === 1 ? '' : 's'}`
                  : `Promover ${selectedIds.size} seleccionado${selectedIds.size === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default BulkPromotionModal;
