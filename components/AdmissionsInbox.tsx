import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AdmissionApplication, AdmissionStatus } from '../types';
import { authFetch } from '../services/authFetch';
import { downloadAdmissionEnrollmentCertificate } from '../services/admissionCertificateService';
import { useInstitutionalSettings, formatClp } from '../services/settingsService';
import {
  UserPlus,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  X,
  KeyRound,
  CreditCard,
  ShieldCheck,
  PenTool,
  Download,
  FileCheck2,
  AlertTriangle,
  MessageSquareWarning,
  Send
} from 'lucide-react';

interface AdmissionsInboxProps {
  onRefreshUsers: () => void;
  onPrefillNewUser?: (application: AdmissionApplication) => void;
}

const STATUS_LABELS: Record<AdmissionStatus, { label: string; toneClass: string }> = {
  pending: { label: 'Pendiente', toneClass: 'text-amber-700 dark:text-amber-300' },
  in_review: { label: 'En Proceso (Etapa 1/2)', toneClass: 'text-sky-700 dark:text-cyan-300' },
  needs_correction: { label: 'Pendiente de corrección', toneClass: 'text-orange-700 dark:text-orange-300' },
  approved: { label: 'Aprobado (2/2)', toneClass: 'text-emerald-700 dark:text-emerald-400' },
  rejected: { label: 'Rechazado', toneClass: 'text-rose-700 dark:text-rose-400' }
};

const CORRECTION_QUICK_CHIPS = [
  'RUT o documento faltante o inválido',
  'Teléfono / WhatsApp de contacto incorrecto',
  'Completar iglesia local y pastor de referencia',
  'Ampliar motivación y experiencia ministerial'
];

const AdmissionsInbox: React.FC<AdmissionsInboxProps> = ({
  onRefreshUsers,
  onPrefillNewUser
}) => {
  const settings = useInstitutionalSettings();
  const [applications, setApplications] = useState<AdmissionApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | AdmissionStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [updatingAppId, setUpdatingAppId] = useState<string | null>(null);
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});

  // Modal de Creación Rápida de Usuario
  const [approvingApp, setApprovingApp] = useState<AdmissionApplication | null>(null);
  const [approveForm, setApproveForm] = useState({
    password: '',
    year_level: 1,
    student_type: 'regular' as 'regular' | 'auditor',
    billing_start_date: new Date().toISOString().split('T')[0],
    admin_notes: '',
    academic_approved: true,
    enrollment_paid: true
  });
  const [isApproving, setIsApproving] = useState(false);
  const [serviceRoleMissing, setServiceRoleMissing] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    fullName: string;
    email: string;
    tempPassword: string;
    trackingCode?: string | null;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Modal de Solicitud de Corrección
  const [correctionTarget, setCorrectionTarget] = useState<AdmissionApplication | null>(null);
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [correctionModalError, setCorrectionModalError] = useState<string | null>(null);
  const [isRequestingCorrection, setIsRequestingCorrection] = useState(false);

  const fetchApplications = async () => {
    setIsLoading(true);
    try {
      const response = await authFetch('/api/admin/admissions');
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo cargar la bandeja de postulantes.');
      }
      setMigrationPending(Boolean(data.migrationPending));
      setApplications((data.applications as AdmissionApplication[]) || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al cargar postulantes.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApplications();
  }, []);

  const handleStageUpdate = async (
    app: AdmissionApplication,
    updates: {
      academic_approved?: boolean;
      enrollment_paid?: boolean;
      enrollment_payment_ref?: string;
      status?: AdmissionStatus;
      admin_notes?: string;
    }
  ) => {
    setUpdatingAppId(app.id);
    setFeedback(null);
    try {
      const response = await authFetch(`/api/admin/admissions/${encodeURIComponent(app.id)}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...updates,
          enrollment_payment_ref:
            updates.enrollment_payment_ref ?? paymentRefs[app.id] ?? app.enrollment_payment_ref ?? ''
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudo actualizar la etapa de admisión.');
      }
      setApplications((prev) =>
        prev.map((item) => (item.id === app.id ? (data.application as AdmissionApplication) : item))
      );
      setFeedback({ type: 'success', text: `Actualización guardada para ${app.full_name}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al actualizar etapa.' });
    } finally {
      setUpdatingAppId(null);
    }
  };

  const openCorrectionModal = (app: AdmissionApplication) => {
    setCorrectionTarget(app);
    setCorrectionNotes(app.status === 'needs_correction' && app.admin_notes ? app.admin_notes : '');
    setCorrectionModalError(null);
  };

  const handleRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionTarget || isRequestingCorrection) return;
    const cleanNote = correctionNotes.trim();
    if (cleanNote.length < 5) {
      setCorrectionModalError('Indica con claridad qué dato falta o debe corregir el postulante (mínimo 5 caracteres).');
      return;
    }

    setIsRequestingCorrection(true);
    setCorrectionModalError(null);
    setFeedback(null);

    try {
      const response = await authFetch(`/api/admin/admissions/${encodeURIComponent(correctionTarget.id)}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'needs_correction',
          academic_approved: false,
          admin_notes: cleanNote
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudo solicitar la corrección.');
      }
      setApplications((prev) =>
        prev.map((item) => (item.id === correctionTarget.id ? (data.application as AdmissionApplication) : item))
      );
      setFeedback({
        type: 'success',
        text: `Postulación de ${correctionTarget.full_name} marcada como "Pendiente de corrección".`
      });
      setCorrectionTarget(null);
      setCorrectionNotes('');
    } catch (err: any) {
      setCorrectionModalError(err?.message || 'Error al solicitar corrección.');
    } finally {
      setIsRequestingCorrection(false);
    }
  };

  const openQuickCreateModal = (app: AdmissionApplication) => {
    setApprovingApp(app);
    setServiceRoleMissing(false);
    setApproveForm({
      password: '',
      year_level: app.desired_year_level || 1,
      student_type: app.student_type === 'auditor' ? 'auditor' : 'regular',
      billing_start_date: new Date().toISOString().split('T')[0],
      admin_notes: app.admin_notes || '',
      academic_approved: Boolean(app.academic_approved),
      enrollment_paid: Boolean(app.enrollment_paid)
    });
  };

  const handleQuickCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingApp || isApproving) return;
    setIsApproving(true);
    setFeedback(null);
    setServiceRoleMissing(false);

    try {
      const response = await authFetch(`/api/admin/admissions/${encodeURIComponent(approvingApp.id)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(approveForm)
      });

      const data = await response.json().catch(() => ({}));
      if (response.status === 503 || String(data.error || '').includes('SUPABASE_SERVICE_ROLE_KEY')) {
        setServiceRoleMissing(true);
        throw new Error(data.error || 'Falta SUPABASE_SERVICE_ROLE_KEY en Settings > Secrets.');
      }
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudo crear el usuario.');
      }

      setCreatedCredentials({
        fullName: approvingApp.full_name,
        email: data.credentials.email,
        tempPassword: data.credentials.tempPassword,
        trackingCode: approvingApp.tracking_code
      });
      setApprovingApp(null);
      await fetchApplications();
      onRefreshUsers();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al crear acceso de estudiante.' });
    } finally {
      setIsApproving(false);
    }
  };

  const handleDownloadCertificate = async (app: AdmissionApplication) => {
    try {
      await downloadAdmissionEnrollmentCertificate(app);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo generar el certificado PDF.' });
    }
  };

  const filteredApplications = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.tracking_code || '').toLowerCase().includes(q) ||
        (a.church_name || '').toLowerCase().includes(q) ||
        (a.city || '').toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, searchTerm]);

  const copyCredentials = () => {
    if (!createdCredentials) return;
    const text = `¡Bienvenido(a) al Seminario Bíblico Logos!\nNombre: ${createdCredentials.fullName}\nUsuario/Email: ${createdCredentials.email}\nContraseña temporal: ${createdCredentials.tempPassword}${
      createdCredentials.trackingCode ? `\nCódigo de Postulación (para Certificado de Matrícula): ${createdCredentials.trackingCode}` : ''
    }`;
    navigator.clipboard.writeText(text);
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 2500);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {migrationPending && (
        <div className="sbl-panel rounded-3xl p-6 border-amber-500/35 text-amber-900 dark:text-amber-200 text-sm font-semibold">
          Ejecuta el script SQL de Admisión en Supabase para activar la bandeja de postulantes.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {createdCredentials && (
        <div className="sbl-panel rounded-3xl p-6 border-emerald-500/40 bg-emerald-500/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <KeyRound className="w-5 h-5" />
                <span>Usuario creado para {createdCredentials.fullName}</span>
              </h4>
              <p className="text-xs text-slate-700 dark:text-slate-200 font-medium mt-1">
                Email: <strong className="font-mono">{createdCredentials.email}</strong> · Contraseña temporal:{' '}
                <strong className="font-mono">{createdCredentials.tempPassword}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyCredentials}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCreds ? 'Copiado' : 'Copiar Acceso'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="p-2 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 p-1 sbl-glass-subtle rounded-xl">
          {[
            { id: 'all', label: `Todas (${applications.length})` },
            { id: 'pending', label: 'Pendientes' },
            { id: 'in_review', label: 'En Proceso' },
            {
              id: 'needs_correction',
              label: (() => {
                const count = applications.filter((a) => a.status === 'needs_correction').length;
                return count > 0 ? `Por corregir (${count})` : 'Por corregir';
              })()
            },
            { id: 'approved', label: 'Aprobadas' },
            { id: 'rejected', label: 'Rechazadas' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer sbl-focus-ring ${
                statusFilter === tab.id
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-1 lg:max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nombre, código, iglesia..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
            />
          </div>
          <button
            type="button"
            onClick={fetchApplications}
            disabled={isLoading}
            className="p-2.5 sbl-card-inner rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Actualizar postulantes"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Lista */}
      {isLoading ? (
        <div className="sbl-panel rounded-3xl p-12 text-center text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
          Cargando bandeja de postulantes...
        </div>
      ) : filteredApplications.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-2">
          <Clock className="w-8 h-8 mx-auto text-slate-400" />
          <p className="font-bold text-slate-900 dark:text-white text-sm">
            No hay postulaciones registradas en este filtro.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredApplications.map((app) => {
            const meta = STATUS_LABELS[app.status] || STATUS_LABELS.pending;
            const stage1Done = Boolean(app.academic_approved);
            const stage2Done = Boolean(app.enrollment_paid);
            const bothDone = stage1Done && stage2Done;
            const isBusy = updatingAppId === app.id;
            const hasDrawnPng = Boolean(app.signature_data?.startsWith('data:image/png;base64,'));
            const hasTypedSig = Boolean(app.signature_data?.startsWith('TYPED:'));

            return (
              <div key={app.id} className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-semibold">
                      {app.tracking_code && (
                        <>
                          <span className="font-mono font-black text-sky-800 dark:text-[#fad02c] sbl-tabular">
                            {app.tracking_code}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{app.desired_year_level}° Año</span>
                      <span aria-hidden="true">·</span>
                      <span>{app.student_type === 'auditor' ? 'Alumno Oyente' : 'Alumno Regular'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="sbl-tabular">
                        {new Date(app.created_at).toLocaleDateString('es-CL')}
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-slate-900 dark:text-white">
                      {app.full_name}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                      {app.email} · {app.phone}
                      {app.rut ? ` · RUT ${app.rut}` : ''}
                      {app.city ? ` · ${app.city}` : ''}
                    </p>
                  </div>

                  <span className={`font-black text-xs uppercase tracking-wider shrink-0 ${meta.toneClass}`}>
                    {meta.label}
                  </span>
                </div>

                {(app.church_name || app.pastor_reference) && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                    {app.church_name ? `Iglesia: ${app.church_name}` : ''}
                    {app.church_name && app.pastor_reference ? ' · ' : ''}
                    {app.pastor_reference ? `Referencia Pastoral: ${app.pastor_reference}` : ''}
                  </p>
                )}

                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {app.motivation}
                </p>

                {app.status === 'needs_correction' && app.admin_notes && (
                  <div className="p-3.5 rounded-2xl bg-orange-500/12 border border-orange-500/35 text-xs text-orange-950 dark:text-orange-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-orange-600 dark:text-orange-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-black uppercase tracking-wider text-[10px]">
                        Corrección solicitada al postulante
                        {app.correction_requested_at
                          ? ` · ${new Date(app.correction_requested_at).toLocaleDateString('es-CL')}`
                          : ''}
                      </p>
                      <p className="font-semibold leading-relaxed">{app.admin_notes}</p>
                    </div>
                  </div>
                )}

                {app.status !== 'needs_correction' && app.correction_submitted_at && (
                  <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-900 dark:text-cyan-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-cyan-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-black uppercase tracking-wider text-[10px]">
                        Corrección enviada por el postulante · {new Date(app.correction_submitted_at).toLocaleDateString('es-CL')}
                      </p>
                      {app.admin_notes && <p className="font-medium opacity-90">{app.admin_notes}</p>}
                    </div>
                  </div>
                )}

                {/* Cláusulas aceptadas + Vista previa Firma Electrónica */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  <div className="sbl-card-inner rounded-2xl p-3.5 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Cláusulas y Aranceles
                      </span>
                      <span
                        className={`text-[11px] font-black ${
                          app.terms_accepted ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {app.terms_accepted ? 'Aceptadas' : 'Sin registro'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 font-medium sbl-tabular">
                      {app.student_type === 'auditor'
                        ? 'Modalidad Oyente (Exento mensualidad)'
                        : `Matrícula: ${formatClp(app.enrollment_fee_clp || settings.enrollment_fee_clp)} · Mensualidad: ${formatClp(app.monthly_fee_clp || settings.monthly_fee_clp)}`}
                    </p>
                  </div>

                  <div className="sbl-card-inner rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <PenTool className="w-3 h-3" />
                        <span>Firma Electrónica</span>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {app.signed_at
                          ? `Firmado el ${new Date(app.signed_at).toLocaleDateString('es-CL')}`
                          : hasDrawnPng || hasTypedSig
                            ? 'Firma adjunta'
                            : 'Sin firma adjunta'}
                      </p>
                    </div>
                    {hasDrawnPng && (
                      <img
                        src={app.signature_data!}
                        alt={`Firma de ${app.full_name}`}
                        className="h-10 max-w-[140px] object-contain rounded-lg bg-white p-1 border border-slate-200 shrink-0"
                      />
                    )}
                    {hasTypedSig && (
                      <span className="text-sm italic font-serif text-[#0a3352] dark:text-[#fad02c] px-2.5 py-1 rounded-lg bg-white/70 dark:bg-white/10 shrink-0">
                        {app.signature_data!.slice(6)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Panel de Aprobación en Dos Etapas */}
                {app.status !== 'rejected' && (
                  <div className="sbl-glass-subtle rounded-2xl p-4 space-y-3 border border-slate-200/70 dark:border-white/10">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Flujo de Aprobación en 2 Etapas
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Etapa 1 */}
                      <div className="sbl-card-inner rounded-xl p-3 flex items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
                            1. Revisión Administración
                          </p>
                          <p
                            className={`text-xs font-black flex items-center gap-1.5 ${
                              stage1Done
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>{stage1Done ? 'Aprobada' : 'Pendiente'}</span>
                          </p>
                        </div>

                        {!app.created_user_id && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStageUpdate(app, { academic_approved: !stage1Done })}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0 transition-all ${
                              stage1Done
                                ? 'sbl-card-inner text-slate-700 dark:text-slate-200'
                                : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                            }`}
                          >
                            {stage1Done ? 'Revertir' : 'Aprobar Revisión'}
                          </button>
                        )}
                      </div>

                      {/* Etapa 2 */}
                      <div className="sbl-card-inner rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <p className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
                            2. Pago Matrícula {app.student_type === 'auditor' ? '(Oyente)' : `(${formatClp(app.enrollment_fee_clp || settings.enrollment_fee_clp)})`}
                          </p>
                          <p
                            className={`text-xs font-black flex items-center gap-1.5 ${
                              stage2Done
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <CreditCard className="w-4 h-4 shrink-0" />
                            <span>
                              {stage2Done
                                ? `Confirmado${app.enrollment_payment_ref ? ` · ${app.enrollment_payment_ref}` : ''}`
                                : 'Pendiente de Pago'}
                            </span>
                          </p>
                        </div>

                        {!app.created_user_id && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!stage2Done && (
                              <input
                                type="text"
                                placeholder="Ref./Comprobante"
                                value={paymentRefs[app.id] ?? app.enrollment_payment_ref ?? ''}
                                onChange={(e) => setPaymentRefs({ ...paymentRefs, [app.id]: e.target.value })}
                                className="w-28 px-2.5 py-1.5 sbl-input-glass rounded-lg text-[11px] font-semibold outline-none"
                              />
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStageUpdate(app, { enrollment_paid: !stage2Done })}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0 transition-all ${
                                stage2Done
                                  ? 'sbl-card-inner text-slate-700 dark:text-slate-200'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              }`}
                            >
                              {stage2Done ? 'Revertir' : 'Confirmar Pago'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Botones de Acción */}
                <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
                  {bothDone && (
                    <button
                      type="button"
                      onClick={() => handleDownloadCertificate(app)}
                      className="px-3.5 py-2 rounded-xl sbl-card-inner text-sky-800 dark:text-cyan-300 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Certificado Matrícula PDF</span>
                    </button>
                  )}

                  {app.status !== 'rejected' && !app.created_user_id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openCorrectionModal(app)}
                      className="px-3.5 py-2 rounded-xl bg-orange-500/15 text-orange-800 dark:text-orange-200 border border-orange-500/35 hover:bg-orange-500/25 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-all"
                    >
                      <MessageSquareWarning className="w-3.5 h-3.5" />
                      <span>{app.status === 'needs_correction' ? 'Editar corrección' : 'Solicitar corrección'}</span>
                    </button>
                  )}

                  {app.status !== 'rejected' && !app.created_user_id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStageUpdate(app, { status: 'rejected', academic_approved: false })}
                      className="px-3.5 py-2 rounded-xl bg-rose-600/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>
                  )}

                  {app.status === 'rejected' && !app.created_user_id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStageUpdate(app, { status: 'pending', academic_approved: false })}
                      className="px-3.5 py-2 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Reabrir Postulación
                    </button>
                  )}

                  {!app.created_user_id && app.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => openQuickCreateModal(app)}
                      className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-sm transition-all ${
                        bothDone
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:text-[#041423] text-white'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{bothDone ? 'Crear Usuario Rápido' : 'Completar y Crear Usuario'}</span>
                    </button>
                  )}

                  {app.created_user_id && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4" /> Usuario Creado y Vinculado
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Creación Rápida de Usuario */}
      {approvingApp && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-applicant-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h4 id="approve-applicant-title" className="text-lg font-black text-slate-900 dark:text-white">
                  Creación Rápida de Usuario
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {approvingApp.full_name} · {approvingApp.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovingApp(null)}
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {serviceRoleMissing && onPrefillNewUser && (
              <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-bold">
                  Falta configurar <code>SUPABASE_SERVICE_ROLE_KEY</code> en Settings &gt; Secrets para crear cuentas automáticamente desde el servidor.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = approvingApp;
                    setApprovingApp(null);
                    onPrefillNewUser(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs cursor-pointer"
                >
                  Abrir Datos en &quot;Nuevo Usuario&quot;
                </button>
              </div>
            )}

            <form onSubmit={handleQuickCreateUser} className="space-y-4">
              {/* Confirmación explícita de las 2 etapas si alguna faltaba */}
              <div className="sbl-card-inner rounded-2xl p-3.5 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Verificación de Requisitos de Ingreso
                </p>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={approveForm.academic_approved}
                    onChange={(e) => setApproveForm({ ...approveForm, academic_approved: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <span>1. Revisión administrativa y antecedentes aprobados</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={approveForm.enrollment_paid}
                    onChange={(e) => setApproveForm({ ...approveForm, enrollment_paid: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <span>
                    2. Pago de matrícula confirmado ({approveForm.student_type === 'auditor' ? 'Oyente' : `${formatClp(approvingApp.enrollment_fee_clp || settings.enrollment_fee_clp)} CLP → registra pago automáticamente`})
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Nivel / Año Asignado
                  </label>
                  <select
                    value={approveForm.year_level}
                    onChange={(e) => setApproveForm({ ...approveForm, year_level: parseInt(e.target.value, 10) })}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5, 6].map((y) => (
                      <option key={y} value={y}>
                        {y}° Año
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Modalidad
                  </label>
                  <select
                    value={approveForm.student_type}
                    onChange={(e) => setApproveForm({ ...approveForm, student_type: e.target.value as 'regular' | 'auditor' })}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                  >
                    <option value="regular">Alumno Regular</option>
                    <option value="auditor">Alumno Oyente</option>
                  </select>
                </div>
              </div>

              {approveForm.student_type === 'regular' && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Fecha Inicio de Cobros (Mensualidad {formatClp(approvingApp.monthly_fee_clp || settings.monthly_fee_clp)})
                  </label>
                  <input
                    type="date"
                    value={approveForm.billing_start_date}
                    onChange={(e) => setApproveForm({ ...approveForm, billing_start_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-tabular"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Contraseña Inicial (opcional; vacía = generación segura)
                </label>
                <input
                  type="text"
                  placeholder="Mínimo 6 caracteres o dejar vacío para auto-generar"
                  value={approveForm.password}
                  onChange={(e) => setApproveForm({ ...approveForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Observaciones de Admisión
                </label>
                <textarea
                  rows={2}
                  value={approveForm.admin_notes}
                  onChange={(e) => setApproveForm({ ...approveForm, admin_notes: e.target.value })}
                  className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-medium outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setApprovingApp(null)}
                  className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isApproving || !approveForm.academic_approved || !approveForm.enrollment_paid}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isApproving ? 'Creando usuario...' : 'Crear Usuario y Matricular'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
      {/* Modal de Solicitud de Corrección al Postulante */}
      {correctionTarget && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-correction-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCorrectionTarget(null);
          }}
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-orange-700 dark:text-orange-300">
                  Pendiente de Corrección
                </p>
                <h4 id="request-correction-title" className="text-lg font-black text-slate-900 dark:text-white truncate">
                  Solicitar información a {correctionTarget.full_name}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                aria-label="Cerrar modal de corrección"
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {correctionModalError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold"
              >
                {correctionModalError}
              </div>
            )}

            <form onSubmit={handleRequestCorrection} className="space-y-4">
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Sugerencias rápidas (clic para agregar)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CORRECTION_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setCorrectionNotes((prev) =>
                          prev.trim() ? `${prev.trim()}. ${chip}.` : `${chip}.`
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg sbl-card-inner hover:border-orange-500/40 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer text-left"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Detalle de lo que falta o debe corregir el postulante *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={1000}
                  placeholder="Ej: Por favor corrige tu número de RUT e indica el nombre de tu pastor de referencia..."
                  value={correctionNotes}
                  onChange={(e) => setCorrectionNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-medium outline-none sbl-focus-ring"
                />
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  El postulante verá este mensaje al consultar con su código ({correctionTarget.tracking_code || 'código'}) y correo, y podrá editar su ficha en línea.
                </p>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrectionTarget(null)}
                  className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isRequestingCorrection}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isRequestingCorrection ? 'Enviando...' : 'Solicitar Corrección'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default AdmissionsInbox;
