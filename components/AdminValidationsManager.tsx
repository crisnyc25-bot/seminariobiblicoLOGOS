import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { UserProfile, CourseValidationRecord } from '../types';
import { MODULES_BY_YEAR } from '../constants';
import { authFetch } from '../services/authFetch';
import {
  Award,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Building2,
  FileText,
  Calendar,
  Trash2,
  X,
  Plus,
  Check
} from 'lucide-react';

interface AdminValidationsManagerProps {
  allUsers: UserProfile[];
}

interface CatalogModuleItem {
  code: string;
  name: string;
  nominal_year: number;
  module_order: number;
}

const CURRICULUM_OPTIONS: CatalogModuleItem[] = [1, 2, 3, 4, 5, 6].flatMap((year) => {
  const mods = MODULES_BY_YEAR[`${year}° Año`] || [];
  return mods.map((name, idx) => ({
    code: `Y${year}-M${idx + 1}`,
    name,
    nominal_year: year,
    module_order: idx + 1
  }));
});

const AdminValidationsManager: React.FC<AdminValidationsManagerProps> = ({ allUsers }) => {
  const [validations, setValidations] = useState<CourseValidationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Selector de estudiante
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedModuleCodes, setSelectedModuleCodes] = useState<string[]>([]);

  // Datos de la resolución de convalidación
  const [form, setForm] = useState({
    source_institution: '',
    source_subject: '',
    document_ref: '',
    grade: '',
    validated_at: new Date().toISOString().split('T')[0],
    notes: ''
  });

  // Búsqueda en tabla de convalidaciones otorgadas
  const [recordsSearch, setRecordsSearch] = useState('');
  const [recordsStudentFilter, setRecordsStudentFilter] = useState('all');

  const students = useMemo(() => {
    return allUsers
      .filter((u) => u.role === 'student')
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
  }, [allUsers]);

  const filteredStudentsForSelect = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.rut || '').toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const fetchValidations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await authFetch('/api/admin/validations');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'No se pudo cargar el registro de convalidaciones.');
      }
      setValidations(Array.isArray(data.validations) ? data.validations : []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al cargar convalidaciones.' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchValidations();
  }, [fetchValidations]);

  const selectedStudentValidatedCodes = useMemo(() => {
    if (!selectedStudentId) return new Set<string>();
    return new Set(
      validations.filter((v) => v.user_id === selectedStudentId).map((v) => v.module_code)
    );
  }, [validations, selectedStudentId]);

  const toggleModuleCode = (code: string) => {
    setSelectedModuleCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleYearGroup = (year: number) => {
    const yearCodes = CURRICULUM_OPTIONS.filter((m) => m.nominal_year === year).map((m) => m.code);
    const allSelected = yearCodes.every((c) => selectedModuleCodes.includes(c));
    if (allSelected) {
      setSelectedModuleCodes((prev) => prev.filter((c) => !yearCodes.includes(c)));
    } else {
      setSelectedModuleCodes((prev) => Array.from(new Set([...prev, ...yearCodes])));
    }
  };

  const handleSubmitValidation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFeedback(null);

    if (!selectedStudentId) {
      setFeedback({ type: 'error', text: 'Selecciona primero al estudiante beneficiario.' });
      return;
    }
    if (selectedModuleCodes.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Marca al menos un módulo o asignatura de la malla SBL para convalidar.'
      });
      return;
    }
    if (form.source_institution.trim().length < 2 || form.source_subject.trim().length < 2) {
      setFeedback({
        type: 'error',
        text: 'Ingresa la institución de origen y el ramo equivalente cursado.'
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/admin/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: selectedStudentId,
          module_codes: selectedModuleCodes,
          source_institution: form.source_institution.trim(),
          source_subject: form.source_subject.trim(),
          document_ref: form.document_ref.trim() || null,
          grade: form.grade.trim() ? Number(form.grade) : null,
          validated_at: form.validated_at,
          notes: form.notes.trim() || null
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo registrar la convalidación.');
      }

      setFeedback({
        type: 'success',
        text: `Se convalidaron ${selectedModuleCodes.length} ${
          selectedModuleCodes.length === 1 ? 'asignatura' : 'asignaturas'
        } para ${selectedStudent?.full_name || 'el estudiante'}.`
      });
      setSelectedModuleCodes([]);
      setForm((prev) => ({
        ...prev,
        source_subject: '',
        document_ref: '',
        grade: '',
        notes: ''
      }));
      await fetchValidations();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al registrar la convalidación.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeValidation = async (record: CourseValidationRecord) => {
    const key = `${record.user_id}::${record.module_code}`;
    setRevokingKey(key);
    setFeedback(null);

    try {
      const res = await authFetch(
        `/api/admin/validations/${encodeURIComponent(record.user_id)}/${encodeURIComponent(record.module_code)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo revertir la convalidación.');
      }
      setConfirmRevokeKey(null);
      setValidations((prev) =>
        prev.filter((v) => !(v.user_id === record.user_id && v.module_code === record.module_code))
      );
      setFeedback({
        type: 'success',
        text: `Convalidación de ${record.module_name} (${record.student_name || 'estudiante'}) revertida.`
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al revertir la convalidación.' });
    } finally {
      setRevokingKey(null);
    }
  };

  const filteredValidations = useMemo(() => {
    const q = recordsSearch.trim().toLowerCase();
    return validations.filter((v) => {
      if (recordsStudentFilter !== 'all' && v.user_id !== recordsStudentFilter) return false;
      if (!q) return true;
      return (
        (v.student_name || '').toLowerCase().includes(q) ||
        (v.module_name || '').toLowerCase().includes(q) ||
        (v.module_code || '').toLowerCase().includes(q) ||
        (v.source_institution || '').toLowerCase().includes(q) ||
        (v.source_subject || '').toLowerCase().includes(q) ||
        (v.document_ref || '').toLowerCase().includes(q)
      );
    });
  }, [validations, recordsSearch, recordsStudentFilter]);

  const studentsWithValidations = useMemo(() => {
    const map = new Map<string, string>();
    validations.forEach((v) => {
      if (v.user_id && v.student_name) map.set(v.user_id, v.student_name);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [validations]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-700 dark:text-violet-300">
              Gestión Exclusiva de Administración
            </p>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Convalidaciones de Ramos
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 max-w-2xl">
              Registra asignaturas cursadas previamente en otros seminarios o instituciones. Los ramos convalidados se reflejan automáticamente en la <strong>Trayectoria Académica</strong>, <strong>Malla Curricular</strong> y <strong>Hoja de Vida</strong> del estudiante.
            </p>
          </div>
        </div>

        <div className="sbl-card-inner px-4 py-3 rounded-2xl text-right shrink-0">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Otorgadas
          </p>
          <p className="text-2xl font-black text-violet-700 dark:text-violet-300 sbl-tabular">
            {validations.length}
          </p>
        </div>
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
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Formulario de Nueva Convalidación */}
      <form onSubmit={handleSubmitValidation} className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200/70 dark:border-white/10">
          <Plus className="w-4 h-4 text-violet-700 dark:text-violet-300" />
          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-wider">
            Registrar Nueva Resolución de Convalidación
          </h4>
        </div>

        {/* Paso 1: Elegir Estudiante */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              1. Buscar Estudiante
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filtrar alumno por nombre, RUT o correo..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Estudiante Seleccionado *
            </label>
            <select
              required
              value={selectedStudentId}
              onChange={(e) => {
                setSelectedStudentId(e.target.value);
                setSelectedModuleCodes([]);
              }}
              className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
            >
              <option value="">— Selecciona un estudiante ({filteredStudentsForSelect.length}) —</option>
              {filteredStudentsForSelect.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} · {s.current_group_level || s.year_level || 1}° Año ({s.email})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Paso 2: Módulos de la Malla Curricular a Convalidar */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-violet-700 dark:text-violet-300" />
              <span>2. Selecciona los Módulos del Plan SBL a Convalidar *</span>
            </label>
            <span className="text-xs font-black text-violet-700 dark:text-violet-300 sbl-tabular">
              {selectedModuleCodes.length} seleccionado{selectedModuleCodes.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {[1, 2, 3, 4, 5, 6].map((year) => {
              const yearModules = CURRICULUM_OPTIONS.filter((m) => m.nominal_year === year);
              const yearSelectedCount = yearModules.filter((m) =>
                selectedModuleCodes.includes(m.code)
              ).length;

              return (
                <div key={year} className="sbl-card-inner rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-white/10">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white sbl-tabular">
                      {year}° Año
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleYearGroup(year)}
                      className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c] hover:underline cursor-pointer"
                    >
                      {yearSelectedCount === yearModules.length ? 'Desmarcar año' : 'Marcar todo el año'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {yearModules.map((mod) => {
                      const isChecked = selectedModuleCodes.includes(mod.code);
                      const alreadyValidated = selectedStudentValidatedCodes.has(mod.code);
                      return (
                        <button
                          key={mod.code}
                          type="button"
                          onClick={() => toggleModuleCode(mod.code)}
                          className={`w-full px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                            isChecked
                              ? 'bg-violet-600/15 border-violet-500/60 text-violet-950 dark:text-violet-100'
                              : alreadyValidated
                                ? 'bg-emerald-500/8 border-emerald-500/30 text-slate-800 dark:text-slate-200'
                                : 'sbl-glass-subtle border-transparent hover:border-violet-400/40 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-wider opacity-70 block sbl-tabular">
                              {mod.code}
                              {alreadyValidated ? ' · Ya convalidado' : ''}
                            </span>
                            <span className="text-xs font-bold block truncate">{mod.name}</span>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                              isChecked
                                ? 'bg-violet-600 border-violet-600 text-white'
                                : 'border-slate-300 dark:border-white/25'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Paso 3: Antecedentes de Origen */}
        <div className="space-y-4 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            3. Antecedentes de la Institución de Origen y Resolución
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                <span>Institución / Seminario de Origen *</span>
              </label>
              <input
                required
                type="text"
                maxLength={160}
                placeholder="Ej: Instituto Bíblico Nacional"
                value={form.source_institution}
                onChange={(e) => setForm({ ...form, source_institution: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <BookOpen className="w-3 h-3" />
                <span>Asignatura Equivalente Cursada *</span>
              </label>
              <input
                required
                type="text"
                maxLength={160}
                placeholder="Ej: Doctrina Bíblica I / Introducción AT"
                value={form.source_subject}
                onChange={(e) => setForm({ ...form, source_subject: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <FileText className="w-3 h-3" />
                <span>N° Certificado / Respaldo (Opcional)</span>
              </label>
              <input
                type="text"
                maxLength={140}
                placeholder="Ej: Cert. Notas 2023 · Folio #104"
                value={form.document_ref}
                onChange={(e) => setForm({ ...form, document_ref: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Nota Homologada (4.0 – 7.0 · Opcional)
              </label>
              <input
                type="number"
                step="0.1"
                min="4.0"
                max="7.0"
                placeholder="Vacío = Convalidado sin nota"
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring sbl-tabular"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                <span>Fecha de Resolución</span>
              </label>
              <input
                type="date"
                required
                value={form.validated_at}
                onChange={(e) => setForm({ ...form, validated_at: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring sbl-tabular"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Observaciones (Opcional)
              </label>
              <input
                type="text"
                maxLength={500}
                placeholder="Detalle de resolución académica"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !selectedStudentId || selectedModuleCodes.length === 0}
              className="px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-45 transition-all"
            >
              <Award className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Registrando Convalidación...'
                  : `Otorgar Convalidación (${selectedModuleCodes.length})`}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Registro Histórico de Convalidaciones */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              Registro de Convalidaciones Otorgadas
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Historial de asignaturas homologadas por Administración.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={recordsStudentFilter}
              onChange={(e) => setRecordsStudentFilter(e.target.value)}
              aria-label="Filtrar convalidaciones por alumno"
              className="px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="all">Todos los alumnos ({validations.length})</option>
              {studentsWithValidations.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar ramo o institución..."
                value={recordsSearch}
                onChange={(e) => setRecordsSearch(e.target.value)}
                className="pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none w-52"
              />
            </div>

            <button
              type="button"
              onClick={fetchValidations}
              disabled={isLoading}
              aria-label="Actualizar listado de convalidaciones"
              className="p-2 sbl-card-inner rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
            Cargando convalidaciones...
          </div>
        ) : filteredValidations.length === 0 ? (
          <div className="sbl-card-inner rounded-2xl p-10 text-center space-y-2">
            <Award className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              No hay convalidaciones registradas con estos filtros.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredValidations.map((rec) => {
              const rowKey = `${rec.user_id}::${rec.module_code}`;
              const isConfirming = confirmRevokeKey === rowKey;
              const isRevoking = revokingKey === rowKey;

              return (
                <div
                  key={rowKey}
                  className="sbl-card-inner rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-violet-800 dark:text-violet-300 text-[10px] font-black uppercase tracking-wider sbl-tabular">
                        {rec.module_code} · {rec.nominal_year}° Año
                      </span>
                      <span className="font-black text-sm text-slate-900 dark:text-white">
                        {rec.module_name}
                      </span>
                      <span className="text-xs font-bold text-sky-800 dark:text-[#fad02c]">
                        · {rec.student_name || 'Estudiante'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                      Origen: <strong>{rec.source_institution}</strong> — Ramo equivalente:{' '}
                      <strong>{rec.source_subject}</strong>
                      {rec.document_ref ? ` · Respaldo: ${rec.document_ref}` : ''}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="sbl-tabular">
                        Resolución: {rec.validated_at ? new Date(`${rec.validated_at}T12:00:00`).toLocaleDateString('es-CL') : 'Registrada'}
                      </span>
                      <span>
                        Calificación:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-400 sbl-tabular">
                          {rec.grade !== null && rec.grade !== undefined
                            ? Number(rec.grade).toFixed(1)
                            : 'Convalidado (sin nota)'}
                        </strong>
                      </span>
                      {rec.notes && <span className="italic">“{rec.notes}”</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          disabled={isRevoking}
                          onClick={() => handleRevokeValidation(rec)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                        >
                          {isRevoking ? 'Revirtiendo...' : 'Confirmar Reversión'}
                        </button>
                        <button
                          type="button"
                          disabled={isRevoking}
                          onClick={() => setConfirmRevokeKey(null)}
                          className="px-3 py-1.5 rounded-xl sbl-glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeKey(rowKey)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/25 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Revertir</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminValidationsManager;
