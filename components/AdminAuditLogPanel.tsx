import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Search,
  RotateCcw,
  FileDown,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Target,
  Clock,
  ChevronLeft,
  ChevronRight,
  Lock,
} from 'lucide-react';
import { authFetch } from '../services/authFetch';
import { exportJsonToExcel } from '../services/excelExportService';
import SqlScriptBox from './SqlScriptBox';
import { SQL_AUDIT_LOGS_ONLY } from '../services/sqlMigrationsCatalog';
import {
  AUDIT_CATEGORY_META,
  VALID_AUDIT_CATEGORIES,
  buildAuditExportRows,
  formatAuditActionLabel,
  formatAuditActorRole,
  type AuditCategory,
  type AuditLogRecord,
} from '../services/auditLogService';

const PAGE_SIZE = 30;

const AdminAuditLogPanel: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState<AuditCategory | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [memoryFallbackActive, setMemoryFallbackActive] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const fetchLogs = useCallback(
    async (nextOffset = offset, nextCategory = category, nextSearch = appliedSearch) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams();
        params.set('limit', String(PAGE_SIZE));
        params.set('offset', String(nextOffset));
        if (nextCategory !== 'all') params.set('category', nextCategory);
        if (nextSearch.trim()) params.set('search', nextSearch.trim());

        const res = await authFetch(`/api/admin/audit-logs?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'No se pudo consultar el historial de auditoría.');
        }

        setLogs(Array.isArray(data.logs) ? data.logs : []);
        setTotal(typeof data.total === 'number' ? data.total : 0);
        setMigrationPending(Boolean(data.migrationPending));
        setMemoryFallbackActive(Boolean(data.memoryFallbackActive));
      } catch (err: any) {
        setErrorMsg(err?.message || 'Error consultando registros de auditoría.');
      } finally {
        setIsLoading(false);
      }
    },
    [offset, category, appliedSearch]
  );

  useEffect(() => {
    fetchLogs(offset, category, appliedSearch);
  }, [offset, category, appliedSearch, fetchLogs]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setAppliedSearch(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setOffset(0);
    setAppliedSearch('');
  };

  const handleCategoryChange = (nextCat: AuditCategory | 'all') => {
    setCategory(nextCat);
    setOffset(0);
  };

  const toggleDetails = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportExcel = async () => {
    if (logs.length === 0) return;
    setIsExporting(true);
    try {
      const rows = buildAuditExportRows(logs);
      const dateStamp = new Date().toISOString().split('T')[0];
      await exportJsonToExcel(rows, `Auditoria_SBL_${dateStamp}`, 'Auditoría Sensible');
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo exportar el archivo Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200/70 dark:border-white/10">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-[#fad02c] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                  Trazabilidad Inmutable · Administrador General
                </p>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[10px] font-black text-emerald-800 dark:text-emerald-300">
                  <Lock className="w-3 h-3" /> Solo Lectura
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">
                Historial de Auditoría de Cambios Sensibles
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Registro automático en servidor de modificaciones de notas, asistencias, pagos, becas, matrículas, convalidaciones, usuarios y parámetros institucionales.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchLogs(offset, category, appliedSearch)}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-xl sbl-card-inner hover:opacity-90 font-black text-xs text-slate-800 dark:text-slate-200 flex items-center gap-2 cursor-pointer disabled:opacity-50 sbl-focus-ring"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || logs.length === 0}
              className="px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-45 sbl-focus-ring"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Exportando...' : 'Exportar Excel'}</span>
            </button>
          </div>
        </div>

        {migrationPending && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/35 text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200">
              {memoryFallbackActive
                ? 'La tabla audit_logs aún no ha sido creada en Supabase. Estás viendo eventos temporales de la sesión actual en memoria; ejecuta este script SQL para conservar el historial de forma permanente:'
                : 'Para activar el almacenamiento permanente del historial de auditoría en Supabase, copia y ejecuta el siguiente script SQL en SQL Editor:'}
            </div>
            <SqlScriptBox
              title="Activar tabla public.audit_logs en Supabase"
              description="Crea la tabla de auditoría con índices y acceso exclusivo para Administrador General."
              sql={SQL_AUDIT_LOGS_ONLY}
              tone="amber"
            />
          </div>
        )}

        {/* Controles de filtrado */}
        <div className="space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por responsable, alumno afectado, resumen o acción..."
                className="w-full pl-10 pr-24 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-semibold outline-none sbl-focus-ring"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  Limpiar
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-cyan-500/20 dark:border dark:border-cyan-400/40 text-white dark:text-cyan-200 font-black text-xs cursor-pointer sbl-focus-ring shrink-0"
            >
              Buscar
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCategoryChange('all')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all cursor-pointer sbl-focus-ring ${
                category === 'all'
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] border-transparent shadow-xs'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300 border-slate-300/40 dark:border-white/10 hover:opacity-90'
              }`}
            >
              Todas ({total})
            </button>
            {VALID_AUDIT_CATEGORIES.map((cat) => {
              const meta = AUDIT_CATEGORY_META[cat];
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all cursor-pointer sbl-focus-ring ${
                    active
                      ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] border-transparent shadow-xs'
                      : 'sbl-card-inner text-slate-700 dark:text-slate-300 border-slate-300/40 dark:border-white/10 hover:opacity-90'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-rose-800 dark:text-rose-200 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        {/* Listado de eventos */}
        {isLoading && logs.length === 0 ? (
          <div className="py-12 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            Cargando historial de auditoría...
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 px-4 rounded-2xl sbl-card-inner text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-black text-slate-800 dark:text-slate-200">
              No hay registros de cambios sensibles para los filtros seleccionados
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Cada vez que un docente o administrador registre una nota, apruebe una matrícula, modifique pagos, cree becas o cambie parámetros, el evento aparecerá automáticamente aquí.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {logs.map((entry) => {
              const catMeta = AUDIT_CATEGORY_META[entry.category] || AUDIT_CATEGORY_META.system;
              const detailEntries = entry.details
                ? Object.entries(entry.details).filter(([, val]) => val !== undefined && val !== null && val !== '')
                : [];
              const isExpanded = Boolean(expandedIds[entry.id]);

              return (
                <div
                  key={entry.id}
                  className="sbl-card-inner rounded-2xl p-4 sm:p-5 border border-slate-200/70 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${catMeta.badgeClass}`}
                      >
                        {catMeta.label}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        {formatAuditActionLabel(entry.action)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 sbl-tabular shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(entry.created_at).toLocaleString('es-CL')}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
                    {entry.summary}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <UserCheck className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400" />
                        <span>{entry.actor_name}</span>
                        <span className="opacity-75 font-semibold">
                          ({formatAuditActorRole(entry.actor_role)})
                        </span>
                      </span>
                      {entry.target_label && (
                        <span className="inline-flex items-center gap-1.5 font-bold">
                          <Target className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
                          <span>Afectado: {entry.target_label}</span>
                        </span>
                      )}
                    </div>

                    {detailEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleDetails(entry.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg sbl-glass-subtle text-[11px] font-black text-sky-700 dark:text-cyan-300 hover:opacity-90 cursor-pointer sbl-focus-ring"
                      >
                        <span>{isExpanded ? 'Ocultar detalle' : 'Ver detalle'}</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>

                  {isExpanded && detailEntries.length > 0 && (
                    <div className="pt-2.5 mt-1 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {detailEntries.map(([k, v]) => (
                        <div
                          key={k}
                          className="px-3 py-2 rounded-xl bg-slate-900/5 dark:bg-black/25 border border-slate-200/60 dark:border-white/10"
                        >
                          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                            {k.replace(/_/g, ' ')}
                          </p>
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 break-words mt-0.5 sbl-tabular">
                            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Paginación */}
        {total > PAGE_SIZE && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-white/10">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 sbl-tabular">
              Mostrando {offset + 1}–{Math.min(offset + logs.length, total)} de {total} registros (Página {currentPage} de {totalPages})
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0 || isLoading}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="px-3.5 py-2 rounded-xl sbl-card-inner text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40 sbl-focus-ring"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total || isLoading}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="px-3.5 py-2 rounded-xl sbl-card-inner text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40 sbl-focus-ring"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminAuditLogPanel;
