import React, { useState, useEffect } from 'react';
import { logUserActivity } from '../services/activityService';
import { useInstitutionalSettings, useSiteCmsConfig, formatClp, buildWhatsappHref } from '../services/settingsService';
import { TabType } from '../types';
import {
  AGREEMENT_SCOPE_LABELS,
  AGREEMENT_TYPE_META,
  computeEffectiveFeeCLP,
  useMyFinancialAgreement,
} from '../services/financialAgreementService';
import { Building2, Copy, Check, Mail, MessageSquare, AlertCircle, Sparkles, CreditCard, ShieldCheck, BadgePercent } from 'lucide-react';

interface TransferSectionProps {
  user: { id?: string; full_name?: string } | null;
}

const TransferSection: React.FC<TransferSectionProps> = ({ user }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const settings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const header = cms.portal.sectionHeaders?.[TabType.TRANSFER];
  const transferCopy = cms.portal.transfer;
  const { agreement } = useMyFinancialAgreement(user?.id);
  const effectiveEnrollment = computeEffectiveFeeCLP(
    settings.enrollment_fee_clp,
    agreement,
    'enrollment',
    settings.academic_year
  );
  const effectiveMonthly = computeEffectiveFeeCLP(
    settings.monthly_fee_clp,
    agreement,
    'monthly',
    settings.academic_year
  );

  useEffect(() => {
    if (user?.id && user?.full_name) {
      logUserActivity(user.id, user.full_name, 'tab_change', 'Visitó sección de Datos de Transferencia');
    }
  }, [user?.id, user?.full_name]);

  const copyToClipboard = (text: string, id: string, stripFormatting = true) => {
    const cleanText = stripFormatting ? text.replace(/[\s\.\-]/g, '') : text.trim();
    navigator.clipboard.writeText(cleanText);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado Institucional de Sección */}
      <div className="space-y-1">
        <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
          {header?.eyebrow || 'Tesorería Institucional'}
        </p>
        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
          {header?.title || 'Datos de Transferencia'}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
          {header?.subtitle || 'Información oficial de cuenta bancaria para pago de matrícula y aranceles mensuales.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
        {/* Columna Principal: Datos Bancarios + Envío de Comprobante */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tarjeta Principal de la Cuenta */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10 relative overflow-hidden">
            {/* Header del Bloque Bancario */}
            <div className="flex items-center gap-4 sm:gap-5 pb-6 border-b border-slate-200/70 dark:border-white/10">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-md shrink-0">
                <Building2 className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-sky-700 dark:text-cyan-300">
                  {transferCopy?.cardKicker || 'Cuenta Oficial'}
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white truncate">
                  {settings.account_type} — {settings.bank_name}
                </h3>
              </div>
            </div>
            
            {/* Detalles de la Cuenta */}
            <div className="mt-6 space-y-4 sm:space-y-5">
              {/* Titular */}
              <div className="p-4 sm:p-5 sbl-card-inner rounded-2xl">
                <p className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 uppercase tracking-widest font-black mb-1">
                  Titular de la Cuenta
                </p>
                <p className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                  {settings.account_holder}
                </p>
              </div>

              {/* Grid RUT y Número de Cuenta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* RUT */}
                <div className="p-4 sm:p-5 sbl-card-inner rounded-2xl flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 uppercase tracking-widest font-black mb-1">
                      RUT Institucional
                    </p>
                    <p className="text-xl sm:text-2xl font-mono font-black text-slate-900 dark:text-white tracking-wide sbl-tabular">
                      {settings.account_rut}
                    </p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => copyToClipboard(settings.account_rut, 'rut')}
                    className={`mt-4 w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer sbl-focus-ring ${
                      copiedId === 'rut' 
                        ? 'bg-emerald-600 text-white shadow-sm' 
                        : 'sbl-card-inner text-sky-800 dark:text-[#fad02c] hover:opacity-90'
                    }`}
                  >
                    {copiedId === 'rut' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedId === 'rut' ? 'RUT Copiado' : 'Copiar RUT'}
                  </button>
                </div>
                
                {/* Nro de Cuenta */}
                <div className="p-4 sm:p-5 sbl-card-inner rounded-2xl flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 uppercase tracking-widest font-black mb-1">
                      N° {settings.account_type}
                    </p>
                    <p className="text-xl sm:text-2xl font-mono font-black text-slate-900 dark:text-white tracking-wide sbl-tabular">
                      {settings.account_number}
                    </p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => copyToClipboard(settings.account_number, 'acc')}
                    className={`mt-4 w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer sbl-focus-ring ${
                      copiedId === 'acc' 
                        ? 'bg-emerald-600 text-white shadow-sm' 
                        : 'sbl-card-inner text-sky-800 dark:text-[#fad02c] hover:opacity-90'
                    }`}
                  >
                    {copiedId === 'acc' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedId === 'acc' ? 'Cuenta Copiada' : 'Copiar Cuenta'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bloque Informativo de Envío de Comprobantes */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 border-sky-400/25 space-y-4">
            <div className="flex items-center gap-3 text-slate-900 dark:text-cyan-300">
              <AlertCircle className="w-6 h-6 text-sky-700 dark:text-[#fad02c] shrink-0" />
              <h4 className="font-black text-base sm:text-lg">{transferCopy?.proofTitle || 'Envío Obligatorio de Comprobante'}</h4>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-sm sm:text-base">
              {transferCopy?.proofInstructions ||
                'Una vez realizada la transferencia, envía el comprobante al correo oficial para validar y registrar tu pago en el sistema:'}
            </p>
            
            <div className="p-3 sm:p-4 sbl-input-glass rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-sky-900 dark:text-[#fad02c] font-mono font-bold text-sm sm:text-base select-all break-all">
                {settings.treasury_email}
              </p>
              <button 
                type="button"
                onClick={() => copyToClipboard(settings.treasury_email, 'email', false)}
                className={`w-full sm:w-auto min-h-[44px] py-2 px-5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shrink-0 cursor-pointer sbl-focus-ring ${
                  copiedId === 'email' 
                    ? 'bg-emerald-600 text-white shadow-sm' 
                    : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] hover:bg-[#0d4168] dark:hover:bg-[#ffe066]'
                }`}
              >
                {copiedId === 'email' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedId === 'email' ? 'Copiado' : 'Copiar Correo'}
              </button>
            </div>

            {(transferCopy?.suggestedSubjects || []).length > 0 && (
              <div className="pt-2">
                <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 mb-2">
                  {transferCopy?.suggestedSubjectsTitle || 'Asuntos sugeridos para agilizar la validación:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(transferCopy?.suggestedSubjects || []).map((subj, idx) => {
                    const keyId = `subj-${idx}`;
                    return (
                      <button
                        key={keyId}
                        type="button"
                        onClick={() => copyToClipboard(subj, keyId, false)}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold sbl-card-inner text-slate-800 dark:text-slate-100 hover:opacity-90 transition-colors cursor-pointer flex items-center gap-1.5 sbl-focus-ring"
                      >
                        {copiedId === keyId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Columna Lateral: Valores y Contacto Oficial */}
        <div className="space-y-6">
          {agreement && agreement.is_active && (
            <div className="sbl-panel rounded-3xl p-5 border border-violet-500/35 bg-gradient-to-br from-violet-500/12 via-cyan-500/5 to-transparent space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase border ${AGREEMENT_TYPE_META[agreement.agreement_type].badgeClass}`}>
                  {AGREEMENT_TYPE_META[agreement.agreement_type].shortLabel}
                </span>
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 sbl-tabular">
                  Ciclo {agreement.academic_year}
                </span>
              </div>
              <p className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <BadgePercent className="w-4 h-4 text-violet-600 dark:text-[#fad02c] shrink-0" />
                <span>{agreement.title}</span>
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Aplica a: {AGREEMENT_SCOPE_LABELS[agreement.applies_to]}
                {agreement.discount_percent > 0 ? ` (${agreement.discount_percent}% descuento)` : ''}
              </p>
              {agreement.installments_note && (
                <p className="text-xs font-bold text-sky-800 dark:text-cyan-200">
                  Acuerdo: {agreement.installments_note}
                </p>
              )}
              {agreement.valid_until && (
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Vigente hasta: {agreement.valid_until}
                </p>
              )}
            </div>
          )}

          {/* Valor Matrícula */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-7 text-center transition-all">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-[#fad02c] flex items-center justify-center mx-auto mb-3">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <p className="text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] tracking-widest mb-1">
              {effectiveEnrollment.hasDiscount ? 'Tu Matrícula con Beneficio' : 'Valor Matrícula Anual'}
            </p>
            {effectiveEnrollment.hasDiscount && (
              <p className="text-xs font-bold text-slate-400 line-through sbl-tabular">
                {formatClp(settings.enrollment_fee_clp)}
              </p>
            )}
            <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight sbl-tabular">
              {formatClp(effectiveEnrollment.effectiveClp)}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">Pago único por ciclo lectivo {settings.academic_year}</p>
          </div>

          {/* Valor Mensualidad */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-7 text-center transition-all">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
              <CreditCard className="w-6 h-6" />
            </div>
            <p className="text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] tracking-widest mb-1">
              {effectiveMonthly.hasDiscount ? 'Tu Mensualidad con Beneficio' : 'Valor Mensualidad'}
            </p>
            {effectiveMonthly.hasDiscount && (
              <p className="text-xs font-bold text-slate-400 line-through sbl-tabular">
                {formatClp(settings.monthly_fee_clp)}
              </p>
            )}
            <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight sbl-tabular">
              {formatClp(effectiveMonthly.effectiveClp)}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 sbl-tabular">{settings.billing_months_label}</p>
          </div>

          {/* Contacto Oficial */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-7 space-y-4">
            <h4 className="text-center font-black text-slate-900 dark:text-white text-base flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-[#fad02c]" /> {transferCopy?.contactCardTitle || 'Contacto de Tesorería'}
            </h4>
            <div className="space-y-2.5">
              <a 
                href={buildWhatsappHref(settings.treasury_whatsapp)}
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center gap-3.5 p-3.5 rounded-2xl sbl-card-inner hover:border-emerald-400/50 transition-colors group min-h-[44px] sbl-focus-ring"
              >
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-emerald-600 text-white shrink-0 group-hover:scale-105 transition-transform">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">WhatsApp Oficial</p>
                  <p className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate sbl-tabular">{settings.treasury_whatsapp}</p>
                </div>
              </a>
              <a 
                href={`mailto:${settings.treasury_email}`}
                className="flex items-center gap-3.5 p-3.5 rounded-2xl sbl-card-inner hover:border-sky-400/50 transition-colors group min-h-[44px] sbl-focus-ring"
              >
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#0a3352] dark:bg-cyan-500 text-white dark:text-[#041423] shrink-0 group-hover:scale-105 transition-transform">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Correo Electrónico</p>
                  <p className="font-bold text-slate-900 dark:text-slate-100 text-xs truncate">{settings.treasury_email}</p>
                </div>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TransferSection;
