import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  UserProfile,
  StudentFinancialAgreement,
  FinancialAgreementType,
  FinancialAgreementScope,
} from '../types';
import {
  AGREEMENT_SCOPE_LABELS,
  AGREEMENT_TYPE_META,
  computeEffectiveFeeCLP,
  financialAgreementService,
} from '../services/financialAgreementService';
import { formatClp, useInstitutionalSettings } from '../services/settingsService';
import {
  BadgePercent,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Plus,
  Edit2,
  Trash2,
  X,
  Database,
  Users,
  Wallet,
  Calendar,
} from 'lucide-react';
import SqlScriptBox from './SqlScriptBox';
import { SQL_SCHOLARSHIPS_ONLY } from '../services/sqlMigrationsCatalog';

interface AdminScholarshipsManagerProps {
  allUsers: UserProfile[];
}

const QUICK_PRESETS: Array<{
  type: FinancialAgreementType;
  title: string;
  discount_percent: number;
  applies_to: FinancialAgreementScope;
}> = [
  { type: 'scholarship', title: 'Beca Pastoral 50%', discount_percent: 50, applies_to: 'both' },
  { type: 'scholarship', title: 'Beca Completa 100%', discount_percent: 100, applies_to: 'both' },
  { type: 'family_discount', title: 'Descuento Familiar 25%', discount_percent: 25, applies_to: 'monthly' },
  { type: 'payment_agreement', title: 'Convenio de Pago en Cuotas', discount_percent: 0, applies_to: 'both' },
];

const AdminScholarshipsManager: React.FC<AdminScholarshipsManagerProps> = ({ allUsers }) => {
  const settings = useInstitutionalSettings();
  const [agreements, setAgreements] = useState<StudentFinancialAgreement[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [agreementType, setAgreementType] = useState<FinancialAgreementType>('scholarship');
  const [title, setTitle] = useState('');
  const [discountPercent, setDiscountPercent] = useState<string>('50');
  const [customEnrollment, setCustomEnrollment] = useState<string>('');
  const [customMonthly, setCustomMonthly] = useState<string>('');
  const [appliesTo, setAppliesTo] = useState<FinancialAgreementScope>('both');
  const [academicYear, setAcademicYear] = useState<number>(settings.academic_year || 2026);
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [installmentsNote, setInstallmentsNote] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [tableSearch, setTableSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | FinancialAgreementType>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setAcademicYear(settings.academic_year || 2026);
  }, [settings.academic_year]);

  const students = useMemo(
    () =>
      allUsers
        .filter((u) => u.role === 'student')
        .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es')),
    [allUsers]
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.rut || '').toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const loadAgreements = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await financialAgreementService.listAdmin();
      setAgreements(res.agreements);
      setMigrationPending(res.migrationPending);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al cargar becas y convenios.' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAgreements();
  }, [loadAgreements]);

  const resetForm = () => {
    setEditingId(null);
    setSelectedUserId('');
    setAgreementType('scholarship');
    setTitle('');
    setDiscountPercent('50');
    setCustomEnrollment('');
    setCustomMonthly('');
    setAppliesTo('both');
    setAcademicYear(settings.academic_year || 2026);
    setValidFrom('');
    setValidUntil('');
    setInstallmentsNote('');
    setNotes('');
    setIsActive(true);
  };

  const handleEditRecord = (rec: StudentFinancialAgreement) => {
    setEditingId(rec.id);
    setSelectedUserId(rec.user_id);
    setAgreementType(rec.agreement_type);
    setTitle(rec.title);
    setDiscountPercent(String(rec.discount_percent ?? 0));
    setCustomEnrollment(
      rec.custom_enrollment_clp !== null && rec.custom_enrollment_clp !== undefined
        ? String(rec.custom_enrollment_clp)
        : ''
    );
    setCustomMonthly(
      rec.custom_monthly_clp !== null && rec.custom_monthly_clp !== undefined
        ? String(rec.custom_monthly_clp)
        : ''
    );
    setAppliesTo(rec.applies_to);
    setAcademicYear(Number(rec.academic_year) || settings.academic_year || 2026);
    setValidFrom(rec.valid_from || '');
    setValidUntil(rec.valid_until || '');
    setInstallmentsNote(rec.installments_note || '');
    setNotes(rec.notes || '');
    setIsActive(Boolean(rec.is_active));
    setFeedback(null);
  };

  const previewAgreement: StudentFinancialAgreement = useMemo(
    () => ({
      id: editingId || 'preview',
      user_id: selectedUserId || 'preview',
      agreement_type: agreementType,
      title: title || 'Vista previa',
      discount_percent: Number(discountPercent) || 0,
      custom_enrollment_clp: customEnrollment.trim() !== '' ? Number(customEnrollment) : null,
      custom_monthly_clp: customMonthly.trim() !== '' ? Number(customMonthly) : null,
      applies_to: appliesTo,
      academic_year: academicYear,
      is_active: true,
    }),
    [
      editingId,
      selectedUserId,
      agreementType,
      title,
      discountPercent,
      customEnrollment,
      customMonthly,
      appliesTo,
      academicYear,
    ]
  );

  const previewEnrollment = computeEffectiveFeeCLP(
    settings.enrollment_fee_clp,
    previewAgreement,
    'enrollment',
    academicYear
  );
  const previewMonthly = computeEffectiveFeeCLP(
    settings.monthly_fee_clp,
    previewAgreement,
    'monthly',
    academicYear
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFeedback(null);

    if (!selectedUserId) {
      setFeedback({ type: 'error', text: 'Selecciona un estudiante para asignar el beneficio.' });
      return;
    }
    if (title.trim().length < 2) {
      setFeedback({ type: 'error', text: 'Ingresa un título descriptivo para el convenio o beca.' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await financialAgreementService.saveAdmin({
        id: editingId || undefined,
        user_id: selectedUserId,
        agreement_type: agreementType,
        title: title.trim(),
        discount_percent: Math.min(100, Math.max(0, Number(discountPercent) || 0)),
        custom_enrollment_clp: customEnrollment.trim() !== '' ? Number(customEnrollment) : null,
        custom_monthly_clp: customMonthly.trim() !== '' ? Number(customMonthly) : null,
        applies_to: appliesTo,
        academic_year: academicYear,
        valid_from: validFrom.trim() || null,
        valid_until: validUntil.trim() || null,
        installments_note: installmentsNote.trim() || null,
        notes: notes.trim() || null,
        is_active: isActive,
      });

      setMigrationPending((prev) => prev || res.migrationPending);
      await loadAgreements();
      setFeedback({
        type: 'success',
        text: editingId
          ? `Beneficio actualizado para ${res.agreement.student_name}.`
          : `Beneficio asignado a ${res.agreement.student_name}.`,
      });
      resetForm();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al guardar el convenio.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (rec: StudentFinancialAgreement) => {
    try {
      await financialAgreementService.saveAdmin({
        id: rec.id,
        user_id: rec.user_id,
        agreement_type: rec.agreement_type,
        title: rec.title,
        discount_percent: Number(rec.discount_percent) || 0,
        custom_enrollment_clp: rec.custom_enrollment_clp ?? null,
        custom_monthly_clp: rec.custom_monthly_clp ?? null,
        applies_to: rec.applies_to,
        academic_year: rec.academic_year,
        valid_from: rec.valid_from ?? null,
        valid_until: rec.valid_until ?? null,
        installments_note: rec.installments_note ?? null,
        notes: rec.notes ?? null,
        is_active: !rec.is_active,
      });
      await loadAgreements();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo cambiar el estado.' });
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await financialAgreementService.deleteAdmin(id);
      setConfirmDeleteId(null);
      await loadAgreements();
      setFeedback({ type: 'success', text: 'Convenio eliminado del registro.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo eliminar el registro.' });
    } finally {
      setDeletingId(null);
    }
  };

  const summaryStats = useMemo(() => {
    const active = agreements.filter((a) => a.is_active);
    return {
      activeCount: active.length,
      scholarships: active.filter((a) => a.agreement_type === 'scholarship').length,
      familyDiscounts: active.filter((a) => a.agreement_type === 'family_discount').length,
      agreementsCount: active.filter(
        (a) => a.agreement_type === 'payment_agreement' || a.agreement_type === 'fixed_fee'
      ).length,
    };
  }, [agreements]);

  const filteredAgreements = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return agreements.filter((a) => {
      if (typeFilter !== 'all' && a.agreement_type !== typeFilter) return false;
      if (!q) return true;
      const hay = `${a.student_name || ''} ${a.student_email || ''} ${a.title} ${a.notes || ''} ${a.installments_note || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [agreements, tableSearch, typeFilter]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado y KPIs */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0 shadow-md">
              <BadgePercent className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                Becas, Descuentos Familiares y Convenios de Pago
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                Asigna rebajas porcentuales, aranceles fijos especiales o acuerdos de cuotas por estudiante; se reflejan automáticamente en su ficha y Tesorería.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadAgreements}
            disabled={isLoading}
            className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:border-cyan-500/45 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sbl-card-inner rounded-2xl p-4">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Beneficios Activos
            </p>
            <p className="text-2xl font-black text-slate-900 dark:text-white sbl-tabular mt-1">
              {summaryStats.activeCount}
            </p>
          </div>
          <div className="sbl-card-inner rounded-2xl p-4">
            <p className="text-[10px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-300">
              Becas Otorgadas
            </p>
            <p className="text-2xl font-black text-violet-700 dark:text-violet-300 sbl-tabular mt-1">
              {summaryStats.scholarships}
            </p>
          </div>
          <div className="sbl-card-inner rounded-2xl p-4">
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Descuentos Familiares
            </p>
            <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 sbl-tabular mt-1">
              {summaryStats.familyDiscounts}
            </p>
          </div>
          <div className="sbl-card-inner rounded-2xl p-4">
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-[#fad02c]">
              Convenios / Fijos
            </p>
            <p className="text-2xl font-black text-amber-700 dark:text-[#fad02c] sbl-tabular mt-1">
              {summaryStats.agreementsCount}
            </p>
          </div>
        </div>
      </div>

      {migrationPending && (
        <SqlScriptBox
          title="SQL pendiente: Becas, Descuentos Familiares y Convenios"
          description="El respaldo en memoria está activo. Copia y ejecuta este script en Supabase SQL Editor para guardar los convenios permanentemente."
          sql={SQL_SCHOLARSHIPS_ONLY}
        />
      )}

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold ${
            feedback.type === 'error'
              ? 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-200'
              : 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:opacity-75 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Formulario Asignar / Editar */}
      <form onSubmit={handleSubmit} className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200/70 dark:border-white/10">
          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
            <span>{editingId ? 'Editar Beca o Convenio' : 'Asignar Nueva Beca, Descuento o Convenio'}</span>
          </h4>

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => {
                  setAgreementType(preset.type);
                  setTitle(preset.title);
                  setDiscountPercent(String(preset.discount_percent));
                  setAppliesTo(preset.applies_to);
                }}
                className="px-2.5 py-1 rounded-lg sbl-card-inner text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-cyan-500/45 cursor-pointer"
              >
                {preset.title}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Selección de Estudiante */}
          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Estudiante Beneficiario *
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="Filtrar estudiante por nombre, correo o RUT..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none mb-2"
              />
            </div>
            <select
              required
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none cursor-pointer sbl-focus-ring"
            >
              <option value="">-- Selecciona un estudiante --</option>
              {filteredStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.current_group_level || s.year_level || 1}° Año)
                  {s.rut ? ` · ${s.rut}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Tipo + Nombre */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Categoría del Beneficio *
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['scholarship', 'family_discount', 'fixed_fee', 'payment_agreement'] as FinancialAgreementType[]).map(
                  (t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setAgreementType(t)}
                      className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border text-left ${
                        agreementType === t
                          ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] border-transparent shadow-xs'
                          : 'sbl-card-inner text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-white/10'
                      }`}
                    >
                      {AGREEMENT_TYPE_META[t].shortLabel}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Nombre / Concepto *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Beca Pastoral 50%, Descuento Hermanos, Convenio 2 cuotas"
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Aplica a
            </label>
            <select
              value={appliesTo}
              onChange={(e) => setAppliesTo(e.target.value as FinancialAgreementScope)}
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="both">Matrícula y Mensualidad</option>
              <option value="monthly">Solo Mensualidad</option>
              <option value="enrollment">Solo Matrícula</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Descuento (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={discountPercent}
              onChange={(e) => setDiscountPercent(e.target.value)}
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-black sbl-tabular outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Matrícula Fija (CLP opcional)
            </label>
            <input
              type="number"
              min={0}
              max={2000000}
              value={customEnrollment}
              onChange={(e) => setCustomEnrollment(e.target.value)}
              placeholder="Ej: 0 o 5000"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-black sbl-tabular outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Mensualidad Fija (CLP opcional)
            </label>
            <input
              type="number"
              min={0}
              max={2000000}
              value={customMonthly}
              onChange={(e) => setCustomMonthly(e.target.value)}
              placeholder="Ej: 4000"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-black sbl-tabular outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Ciclo Académico
            </label>
            <input
              type="number"
              min={2020}
              max={2100}
              value={academicYear}
              onChange={(e) => setAcademicYear(Number(e.target.value) || 2026)}
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-black sbl-tabular outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Vigencia Desde / Hasta (Opcional)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="w-full px-2.5 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none"
              />
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full px-2.5 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Acuerdo de Cuotas / Fechas
            </label>
            <input
              type="text"
              maxLength={240}
              value={installmentsNote}
              onChange={(e) => setInstallmentsNote(e.target.value)}
              placeholder="Ej: Paga los días 15 de cada mes"
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Observaciones Internas
            </label>
            <input
              type="text"
              maxLength={600}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Motivo pastoral, familiar o respaldo..."
              className="w-full px-3 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none"
            />
          </div>
        </div>

        {/* Vista previa cálculo CLP */}
        <div className="p-4 rounded-2xl sbl-card-inner border border-cyan-500/25 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Matrícula Resultante
              </span>
              <div className="flex items-center gap-2 mt-0.5 sbl-tabular">
                {previewEnrollment.hasDiscount && (
                  <span className="line-through text-slate-400 font-bold">
                    {formatClp(settings.enrollment_fee_clp)}
                  </span>
                )}
                <span className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  {formatClp(previewEnrollment.effectiveClp)}
                </span>
              </div>
            </div>

            <div className="h-8 w-px bg-slate-200 dark:bg-white/10 hidden sm:block" />

            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Mensualidad Resultante
              </span>
              <div className="flex items-center gap-2 mt-0.5 sbl-tabular">
                {previewMonthly.hasDiscount && (
                  <span className="line-through text-slate-400 font-bold">
                    {formatClp(settings.monthly_fee_clp)}
                  </span>
                )}
                <span className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  {formatClp(previewMonthly.effectiveClp)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] rounded"
              />
              <span>Vigente / Activo</span>
            </label>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-black text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar edición
              </button>
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black uppercase tracking-wider shadow-md hover:opacity-95 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Guardando...' : editingId ? 'Actualizar Convenio' : 'Guardar Beneficio'}
            </button>
          </div>
        </div>
      </form>

      {/* Listado de Becas y Convenios */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
            <span>Registro de Beneficios Asignados ({filteredAgreements.length})</span>
          </h4>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="all">Todas las categorías</option>
              <option value="scholarship">Becas</option>
              <option value="family_discount">Descuento Familiar</option>
              <option value="fixed_fee">Arancel Fijo</option>
              <option value="payment_agreement">Convenio de Pago</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Buscar alumno o convenio..."
                className="pl-8 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none w-52"
              />
            </div>
          </div>
        </div>

        {isLoading && agreements.length === 0 ? (
          <div className="py-10 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            Cargando becas y convenios...
          </div>
        ) : filteredAgreements.length === 0 ? (
          <div className="py-10 text-center space-y-2 sbl-card-inner rounded-2xl">
            <Users className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-xs sm:text-sm font-black text-slate-700 dark:text-slate-200">
              No hay becas o convenios registrados con este filtro.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredAgreements.map((rec) => {
              const typeMeta = AGREEMENT_TYPE_META[rec.agreement_type];
              const effEnr = computeEffectiveFeeCLP(settings.enrollment_fee_clp, rec, 'enrollment', rec.academic_year);
              const effMon = computeEffectiveFeeCLP(settings.monthly_fee_clp, rec, 'monthly', rec.academic_year);
              return (
                <div
                  key={rec.id}
                  className={`p-4 rounded-2xl sbl-card-inner border space-y-3 ${
                    rec.is_active ? 'border-slate-200/80 dark:border-white/15' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase border ${typeMeta.badgeClass}`}>
                          {typeMeta.shortLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-500/12 text-slate-600 dark:text-slate-300 sbl-tabular">
                          Ciclo {rec.academic_year}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            rec.is_active
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {rec.is_active ? 'Activo' : 'Inactivo'}
                        </span>
                      </div>
                      <h5 className="text-sm font-black text-slate-900 dark:text-white truncate">
                        {rec.student_name || 'Estudiante'}
                        {rec.student_year ? ` · ${rec.student_year}° Año` : ''}
                      </h5>
                      <p className="text-xs font-extrabold text-sky-800 dark:text-[#fad02c]">
                        {rec.title} ({AGREEMENT_SCOPE_LABELS[rec.applies_to]})
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditRecord(rec)}
                        title="Editar"
                        className="p-2 rounded-lg sbl-glass-subtle text-sky-700 dark:text-cyan-300 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmDeleteId === rec.id ? handleDelete(rec.id) : setConfirmDeleteId(rec.id)
                        }
                        disabled={deletingId === rec.id}
                        title={confirmDeleteId === rec.id ? 'Confirmar eliminación' : 'Eliminar'}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-black cursor-pointer flex items-center gap-1 ${
                          confirmDeleteId === rec.id
                            ? 'bg-rose-600 text-white'
                            : 'sbl-glass-subtle text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirmDeleteId === rec.id && <span>Confirmar</span>}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs p-2.5 rounded-xl bg-white/50 dark:bg-white/5">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                        Matrícula asignada
                      </span>
                      <span className="font-black text-slate-900 dark:text-white sbl-tabular">
                        {formatClp(effEnr.effectiveClp)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                        Mensualidad asignada
                      </span>
                      <span className="font-black text-slate-900 dark:text-white sbl-tabular">
                        {formatClp(effMon.effectiveClp)}
                      </span>
                    </div>
                  </div>

                  {(rec.installments_note || rec.valid_until || rec.notes) && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                      {rec.installments_note && (
                        <p className="font-bold">Acuerdo: {rec.installments_note}</p>
                      )}
                      {rec.valid_until && (
                        <p className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <Calendar className="w-3 h-3" />
                          Vigente hasta: {rec.valid_until}
                        </p>
                      )}
                      {rec.notes && <p className="opacity-90">{rec.notes}</p>}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {rec.discount_percent > 0 ? `${rec.discount_percent}% dcto.` : 'Tarifa personalizada'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(rec)}
                      className="text-[11px] font-black text-sky-700 dark:text-cyan-300 hover:underline cursor-pointer"
                    >
                      {rec.is_active ? 'Pausar / Desactivar' : 'Reactivar'}
                    </button>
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

export default AdminScholarshipsManager;
