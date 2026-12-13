import React, { useState, useEffect } from 'react';
import { InstitutionalSettings } from '../types';
import {
  DEFAULT_INSTITUTIONAL_SETTINGS,
  BILLING_END_MONTH_OPTIONS,
  formatBillingMonthsLabel,
  loadInstitutionalSettings,
  saveInstitutionalSettings,
  formatClp
} from '../services/settingsService';
import {
  Sliders,
  Save,
  RotateCcw,
  Building2,
  Calendar,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Lock
} from 'lucide-react';

interface AdminInstitutionalSettingsProps {
  currentUserRole?: 'student' | 'teacher' | 'admin';
}

const AdminInstitutionalSettings: React.FC<AdminInstitutionalSettingsProps> = ({
  currentUserRole = 'teacher'
}) => {
  const isAdmin = currentUserRole === 'admin';
  const [form, setForm] = useState<InstitutionalSettings>(DEFAULT_INSTITUTIONAL_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const res = await loadInstitutionalSettings(true);
      setForm(res.settings);
      setMigrationPending(res.migrationPending);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isSaving) return;

    setIsSaving(true);
    setFeedback(null);

    const res = await saveInstitutionalSettings(form);
    if (res.ok && res.settings) {
      setForm(res.settings);
      setMigrationPending(Boolean(res.migrationPending));
      setFeedback({
        type: 'success',
        text: 'Parámetros institucionales guardados y sincronizados en todo el portal sin republicar.'
      });
    } else {
      if (res.migrationPending) setMigrationPending(true);
      setFeedback({
        type: res.migrationPending ? 'warning' : 'error',
        text: res.error || 'No se pudieron guardar los parámetros.'
      });
    }

    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <div className="sbl-panel rounded-3xl p-10 text-center text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
        Cargando parámetros institucionales...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {migrationPending && (
        <div className="sbl-panel rounded-3xl p-5 border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-semibold flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-black">Migración SQL pendiente para guardar cambios</p>
            <p className="mt-0.5 opacity-90">
              Actualmente el portal usa los valores predeterminados de respaldo. Ejecuta el SQL de Parámetros Institucionales en Supabase para habilitar la edición persistente.
            </p>
          </div>
        </div>
      )}

      {!isAdmin && (
        <div className="sbl-panel rounded-3xl p-5 border-sky-500/35 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center gap-3">
          <Lock className="w-5 h-5 text-sky-700 dark:text-cyan-300 shrink-0" />
          <span>
            Estás viendo los parámetros en modo solo lectura. Solo un usuario con rol Administrador puede modificarlos.
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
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

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          {/* Bloque 1: Ciclo Académico y Carga Horaria */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Ciclo Académico y Carga Horaria
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Controla el año lectivo vigente en paneles, certificados, asistencias e informes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Ciclo Académico Vigente (Año)
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  disabled={!isAdmin}
                  value={form.academic_year}
                  onChange={(e) => {
                    const nextYear = parseInt(e.target.value, 10) || DEFAULT_INSTITUTIONAL_SETTINGS.academic_year;
                    setForm((prev) => {
                      const mappedMonth =
                        prev.billing_end_month_by_year?.[String(nextYear)] ??
                        (nextYear === 2026 ? 11 : 12);
                      return {
                        ...prev,
                        academic_year: nextYear,
                        billing_end_month: mappedMonth,
                        billing_months_label: formatBillingMonthsLabel(mappedMonth),
                      };
                    });
                  }}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Horas Académicas por Módulo
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  disabled={!isAdmin}
                  value={form.module_hours_default}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      module_hours_default: parseInt(e.target.value, 10) || 12
                    }))
                  }
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Bloque 2: Aranceles Oficiales */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Aranceles Oficiales (CLP)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Se aplican automáticamente en Transferencias, Admisión Online, Finanzas y Estadísticas.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Matrícula Anual ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!isAdmin}
                  value={form.enrollment_fee_clp}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      enrollment_fee_clp: Math.max(0, parseInt(e.target.value, 10) || 0)
                    }))
                  }
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Mensualidad Regular ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!isAdmin}
                  value={form.monthly_fee_clp}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      monthly_fee_clp: Math.max(0, parseInt(e.target.value, 10) || 0)
                    }))
                  }
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="billing-end-month-select"
                  className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  Último mes de cobro (Ciclo {form.academic_year})
                </label>
                <select
                  id="billing-end-month-select"
                  disabled={!isAdmin}
                  value={form.billing_end_month ?? (form.academic_year === 2026 ? 11 : 12)}
                  onChange={(e) => {
                    const nextEndMonth = Math.min(12, Math.max(3, parseInt(e.target.value, 10) || 12));
                    setForm((prev) => ({
                      ...prev,
                      billing_end_month: nextEndMonth,
                      billing_months_label: formatBillingMonthsLabel(nextEndMonth),
                      billing_end_month_by_year: {
                        ...(prev.billing_end_month_by_year || {}),
                        [String(prev.academic_year)]: nextEndMonth,
                      },
                    }));
                  }}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-focus-ring disabled:opacity-60 cursor-pointer"
                >
                  {BILLING_END_MONTH_OPTIONS.map((opt) => (
                    <option key={opt.month} value={opt.month} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {opt.name} ({opt.installments} {opt.installments === 1 ? 'cuota' : 'cuotas'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Texto Visible de Cuotas
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.billing_months_label}
                  onChange={(e) => setForm((prev) => ({ ...prev, billing_months_label: e.target.value }))}
                  placeholder="Ej: Marzo a Noviembre (9 cuotas)"
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring disabled:opacity-60"
                />
              </div>
            </div>
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-sky-500/8 border border-sky-500/20 rounded-2xl px-4 py-3">
              Al elegir el último mes de cobro para el ciclo <strong className="sbl-tabular">{form.academic_year}</strong>, todo el portal (Panel del Estudiante, Hoja de Vida, Tesorería, Radar de Retención, Recordatorios y Aranceles Públicos) solo cobrará hasta ese mes, conservando intactos los meses históricos de años anteriores.
            </p>
          </div>

          {/* Bloque 3: Datos Bancarios y Tesorería */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div className="w-10 h-10 rounded-xl bg-sky-700 dark:bg-cyan-500 text-white dark:text-[#041423] flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Cuenta Bancaria y Contacto de Tesorería
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Información visible en Datos de Transferencia para todos los estudiantes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Banco
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.bank_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, bank_name: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Tipo de Cuenta
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.account_type}
                  onChange={(e) => setForm((prev) => ({ ...prev, account_type: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Titular de la Cuenta
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.account_holder}
                  onChange={(e) => setForm((prev) => ({ ...prev, account_holder: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  RUT Institucional
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.account_rut}
                  onChange={(e) => setForm((prev) => ({ ...prev, account_rut: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-mono font-bold outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Número de Cuenta
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.account_number}
                  onChange={(e) => setForm((prev) => ({ ...prev, account_number: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-mono font-bold outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Correo para Comprobantes
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  value={form.treasury_email}
                  onChange={(e) => setForm((prev) => ({ ...prev, treasury_email: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  WhatsApp Oficial Tesorería
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.treasury_whatsapp}
                  onChange={(e) => setForm((prev) => ({ ...prev, treasury_whatsapp: e.target.value }))}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-tabular sbl-focus-ring disabled:opacity-60"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Columna Lateral: Vista previa y Guardar */}
        <div className="space-y-6">
          <div className="sbl-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#0a3352] dark:text-[#fad02c]">
              <Sliders className="w-5 h-5" />
              <h4 className="font-black text-sm uppercase tracking-wider">Vista Previa Activa</h4>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl sbl-card-inner space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Ciclo y Módulos
                </p>
                <p className="font-black text-slate-900 dark:text-white sbl-tabular">
                  Ciclo {form.academic_year} · {form.module_hours_default} hrs por módulo
                </p>
              </div>

              <div className="p-3.5 rounded-2xl sbl-card-inner space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Valores Vigentes
                </p>
                <p className="font-black text-slate-900 dark:text-white sbl-tabular">
                  Matrícula: {formatClp(form.enrollment_fee_clp)} · Mensualidad: {formatClp(form.monthly_fee_clp)}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {form.billing_months_label} · Cierre en{' '}
                  {BILLING_END_MONTH_OPTIONS.find(
                    (o) => o.month === (form.billing_end_month ?? (form.academic_year === 2026 ? 11 : 12))
                  )?.name || 'Diciembre'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl sbl-card-inner space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Cuenta Transferencia
                </p>
                <p className="font-black text-slate-900 dark:text-white">
                  {form.account_type} · {form.bank_name}
                </p>
                <p className="font-mono text-slate-700 dark:text-slate-200 sbl-tabular">
                  N° {form.account_number} · RUT {form.account_rut}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{form.treasury_email}</p>
              </div>
            </div>

            {isAdmin && (
              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60 sbl-focus-ring"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Guardando...' : 'Guardar Parámetros'}</span>
                </button>
                <button
                  type="button"
                  onClick={loadData}
                  className="w-full py-2.5 px-4 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Recargar desde servidor</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default AdminInstitutionalSettings;
