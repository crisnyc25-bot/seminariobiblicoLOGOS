
import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabase';
import { UserProfile, AttendanceRecord } from '../types';
import { Search, Download, Calendar, BookOpen, Filter, RefreshCw, User, Trash2 } from 'lucide-react';

import AttendanceQRSession from './AttendanceQRSession';

interface AttendanceMasterProps {
  allUsers: UserProfile[];
}

const AttendanceMaster: React.FC<AttendanceMasterProps> = ({ allUsers }) => {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState('all');
  const [selectedModule, setSelectedModule] = useState('all');
  const [selectedSource, setSelectedSource] = useState('all');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<AttendanceRecord | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!pendingDeleteRecord) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setPendingDeleteRecord(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteRecord, isDeleting]);

  const fetchAllAttendance = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .order('timestamp', { ascending: false });

      if (error) throw error;
      setRecords(data || []);
    } catch (err: any) {
      console.error("Error fetching attendance:", err);
      setActionFeedback({ type: 'error', text: `Error al cargar registros: ${err?.message || 'Error de conexión'}` });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllAttendance();
  }, []);

  const handleDelete = (id: string) => {
    const record = records.find(r => r.id === id);
    if (record) {
      setPendingDeleteRecord(record);
    }
  };

  const confirmDeleteRecord = async () => {
    if (!pendingDeleteRecord) return;
    const id = pendingDeleteRecord.id;
    setIsDeleting(id);
    setActionFeedback(null);
    try {
      const { error } = await supabase
        .from('attendance')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setRecords(prev => prev.filter(r => r.id !== id));
      setPendingDeleteRecord(null);
      setActionFeedback({ type: 'success', text: 'Registro de asistencia eliminado correctamente.' });
    } catch (err: any) {
      console.error("Error deleting attendance:", err);
      setPendingDeleteRecord(null);
      setActionFeedback({ type: 'error', text: `No se pudo eliminar el registro de asistencia: ${err?.message || 'Error desconocido'}` });
    } finally {
      setIsDeleting(null);
    }
  };

  const studentsMap = useMemo(() => {
    const map: Record<string, string> = {};
    allUsers.forEach(u => {
      map[u.id] = u.full_name;
    });
    return map;
  }, [allUsers]);

  const uniqueYears = useMemo(() => Array.from(new Set(records.map(r => r.year))).sort(), [records]);
  const uniqueModules = useMemo(() => Array.from(new Set(records.map(r => r.module))).sort(), [records]);

  const filteredRecords = records.filter(r => {
    const studentName = studentsMap[r.user_id] || 'Usuario Desconocido';
    const matchesSearch = studentName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesYear = selectedYear === 'all' || r.year === selectedYear;
    const matchesModule = selectedModule === 'all' || r.module === selectedModule;
    const matchesSource = selectedSource === 'all' || (r.source || 'Manual') === selectedSource;
    
    let matchesDate = true;
    if (dateStart || dateEnd) {
      const recordDate = r.class_date ? new Date(r.class_date + 'T12:00:00') : new Date(r.timestamp);
      if (dateStart) {
        const start = new Date(dateStart + 'T00:00:00');
        if (recordDate < start) matchesDate = false;
      }
      if (dateEnd) {
        const end = new Date(dateEnd + 'T23:59:59');
        if (recordDate > end) matchesDate = false;
      }
    }

    return matchesSearch && matchesYear && matchesModule && matchesDate && matchesSource;
  });

  const exportToExcel = async () => {
    try {
      const { exportJsonToExcel } = await import('../services/excelExportService');
      const dataToExport = filteredRecords.map(r => ({
        'Fecha de Clase': r.class_date ? new Date(r.class_date + 'T12:00:00').toLocaleDateString('es-CL') : new Date(r.timestamp).toLocaleDateString('es-CL'),
        'Fecha Registro': new Date(r.timestamp).toLocaleDateString('es-CL'),
        'Hora Registro': new Date(r.timestamp).toLocaleTimeString('es-CL'),
        'Alumno': studentsMap[r.user_id] || 'Desconocido',
        'Año Ciclo': r.year,
        'Módulo/Materia': r.module,
        'Origen': r.source || 'Manual'
      }));

      await exportJsonToExcel(
        dataToExport,
        `Asistencia_SBL_${new Date().toISOString().split('T')[0]}`,
        'Asistencia'
      );
    } catch (error) {
      console.error("Error al exportar asistencia a Excel:", error);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <AttendanceQRSession />
      
      {/* Panel Principal */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10">
        {/* Encabezado Editorial */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8 pb-6 border-b border-slate-200/70 dark:border-white/10">
          <div className="space-y-1">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
              Registro y Control Académico
            </p>
            <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </span>
              Control Maestro de Asistencia
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
              Visualización y auditoría centralizada de asistencia de alumnos por materia y fecha.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <button 
              type="button"
              onClick={fetchAllAttendance}
              disabled={isLoading}
              aria-label="Refrescar registros de asistencia"
              className="p-3 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring disabled:opacity-50"
              title="Refrescar datos"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button 
              type="button"
              onClick={exportToExcel}
              aria-label="Exportar registros a archivo Excel"
              className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-5 py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] shadow-md transition-all cursor-pointer sbl-focus-ring"
            >
              <Download className="w-4 h-4 shrink-0" /> 
              <span>EXPORTAR EXCEL</span>
            </button>
          </div>
        </div>

        {actionFeedback && (
          <div
            role="alert"
            className={`mb-6 p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold ${
              actionFeedback.type === 'success'
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
            }`}
          >
            <span>{actionFeedback.text}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-xs underline cursor-pointer shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Barra de Filtros Glass */}
        <div className="sbl-glass-subtle rounded-2xl p-4 sm:p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Rango de Fechas */}
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
            <label htmlFor="master-date-start" className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1">Rango de Fecha</label>
            <div className="grid grid-cols-2 gap-2">
              <input 
                id="master-date-start"
                type="date" 
                aria-label="Fecha inicio de filtro"
                className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                value={dateStart}
                onChange={(e) => setDateStart(e.target.value)}
                placeholder="Inicio"
                title="Fecha inicio"
              />
              <input 
                id="master-date-end"
                type="date" 
                aria-label="Fecha fin de filtro"
                className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                value={dateEnd}
                onChange={(e) => setDateEnd(e.target.value)}
                placeholder="Fin"
                title="Fecha fin"
              />
            </div>
          </div>

          {/* Búsqueda Alumno */}
          <div className="space-y-1.5">
            <label htmlFor="master-search-student" className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1">Alumno</label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
              <input 
                id="master-search-student"
                type="text" 
                placeholder="Filtrar por nombre..." 
                className="w-full pl-10 pr-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {/* Año */}
          <div className="space-y-1.5">
            <label htmlFor="master-year-select" className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1">Año Académico</label>
            <select 
              id="master-year-select"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              <option value="all">Todos los Años</option>
              {uniqueYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          {/* Materia */}
          <div className="space-y-1.5">
            <label htmlFor="master-module-select" className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1">Materia / Módulo</label>
            <select 
              id="master-module-select"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
            >
              <option value="all">Todas las Materias</option>
              {uniqueModules.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          {/* Origen */}
          <div className="space-y-1.5">
            <label htmlFor="master-source-select" className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1">Origen</label>
            <select 
              id="master-source-select"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
            >
              <option value="all">Todos los orígenes</option>
              <option value="QR/Enlace">QR / Enlace</option>
              <option value="Manual">Manual</option>
            </select>
          </div>
        </div>

        {/* Tabla o Estado de Carga */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4" role="status" aria-live="polite">
            <RefreshCw className="w-10 h-10 text-sky-700 dark:text-cyan-300 animate-spin" />
            <p className="font-black text-sky-700 dark:text-cyan-300 text-sm uppercase tracking-widest">Cargando registros de asistencia...</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl sbl-card-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">
                  <th scope="col" className="px-6 py-4">Fecha de Clase</th>
                  <th scope="col" className="px-6 py-4">Fecha/Hora Registro</th>
                  <th scope="col" className="px-6 py-4">Alumno</th>
                  <th scope="col" className="px-6 py-4">Año</th>
                  <th scope="col" className="px-6 py-4">Materia / Módulo</th>
                  <th scope="col" className="px-6 py-4 text-center">Origen</th>
                  <th scope="col" className="px-6 py-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                {filteredRecords.map((record) => (
                  <tr key={record.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors group">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm font-black text-slate-900 dark:text-white sbl-tabular">
                        {record.class_date ? new Date(record.class_date + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : new Date(record.timestamp).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex flex-col sbl-tabular">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          {new Date(record.timestamp).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 font-mono">
                          {new Date(record.timestamp).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })} hrs
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center font-black text-xs shadow-2xs shrink-0">
                          {(studentsMap[record.user_id] || '?')[0]}
                        </div>
                        <span className="font-black text-slate-900 dark:text-white text-sm">
                          {studentsMap[record.user_id] || 'Usuario Desconocido'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="sbl-glass-subtle text-slate-800 dark:text-slate-200 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider sbl-tabular">
                        {record.year}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{record.module}</span>
                    </td>
                    <td className="px-6 py-4 text-center whitespace-nowrap">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${(record.source || 'Manual') === 'QR/Enlace' ? 'bg-cyan-500/15 text-sky-800 dark:text-cyan-300 border border-cyan-500/25' : 'sbl-glass-subtle text-slate-700 dark:text-slate-300'}`}>
                        {record.source || 'Manual'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <button 
                        type="button"
                        onClick={() => handleDelete(record.id)}
                        disabled={isDeleting === record.id}
                        className="p-2 text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors disabled:opacity-50 cursor-pointer sbl-focus-ring"
                        title="Eliminar registro"
                      >
                        {isDeleting === record.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRecords.length === 0 && (
              <div className="text-center py-16">
                <Calendar className="w-10 h-10 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
                <p className="text-slate-600 dark:text-slate-400 font-bold text-sm">No se encontraron registros de asistencia con los filtros seleccionados.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {pendingDeleteRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => !isDeleting && setPendingDeleteRecord(null)}
        >
          <div
            className="sbl-glass-strong rounded-3xl w-full max-w-sm p-6 sm:p-8 shadow-2xl space-y-5 text-center animate-scale-up border border-rose-500/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto border border-rose-500/25">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h4 className="text-lg font-black text-slate-900 dark:text-white">¿Eliminar asistencia?</h4>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Eliminar registro de <strong className="text-slate-900 dark:text-white">{studentsMap[pendingDeleteRecord.user_id] || 'Estudiante'}</strong> en <strong className="text-slate-900 dark:text-white">"{pendingDeleteRecord.module}"</strong> ({pendingDeleteRecord.class_date || 'sin fecha'}). Esta acción no se puede deshacer.
              </p>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={Boolean(isDeleting)}
                onClick={() => setPendingDeleteRecord(null)}
                className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-colors cursor-pointer sbl-focus-ring"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(isDeleting)}
                onClick={confirmDeleteRecord}
                className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-colors shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
              >
                {isDeleting ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceMaster;
