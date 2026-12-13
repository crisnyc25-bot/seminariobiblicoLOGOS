import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Send,
  X,
  PenTool,
  RotateCcw,
  FileCheck2,
  Search,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  GraduationCap,
  BookOpen,
  Download,
  AlertTriangle,
  Edit3
} from 'lucide-react';
import { AdmissionApplication } from '../types';
import { downloadAdmissionEnrollmentCertificate } from '../services/admissionCertificateService';
import { useInstitutionalSettings, formatClp } from '../services/settingsService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';

interface AdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'apply' | 'status';
}

const AdmissionModal: React.FC<AdmissionModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'apply'
}) => {
  const settings = useInstitutionalSettings();
  const { isEditorial } = useVisualIdentity();
  const [mode, setMode] = useState<'apply' | 'status'>(initialMode);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    rut: '',
    city: '',
    church_name: '',
    pastor_reference: '',
    student_type: 'regular' as 'regular' | 'auditor',
    desired_year_level: 1,
    motivation: '',
    terms_accepted: false
  });

  // Firma electrónica (canvas o escrita)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [signatureMode, setSignatureMode] = useState<'draw' | 'type'>('draw');
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);
  const [typedSignature, setTypedSignature] = useState('');

  // Envío
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<{
    fullName: string;
    email: string;
    trackingCode: string | null;
    schemaWarning?: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Consulta de estado y descarga de certificado
  const [lookupCode, setLookupCode] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<AdmissionApplication | null>(null);
  const [isDownloadingCert, setIsDownloadingCert] = useState(false);

  // Corrección en línea por el postulante
  const [correctionForm, setCorrectionForm] = useState({
    full_name: '',
    phone: '',
    rut: '',
    city: '',
    church_name: '',
    pastor_reference: '',
    student_type: 'regular' as 'regular' | 'auditor',
    desired_year_level: 1,
    motivation: ''
  });
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionFeedback, setCorrectionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!lookupResult) return;
    setCorrectionForm({
      full_name: lookupResult.full_name || '',
      phone: lookupResult.phone || '',
      rut: lookupResult.rut || '',
      city: lookupResult.city || '',
      church_name: lookupResult.church_name || '',
      pastor_reference: lookupResult.pastor_reference || '',
      student_type: lookupResult.student_type === 'auditor' ? 'auditor' : 'regular',
      desired_year_level: lookupResult.desired_year_level || 1,
      motivation: lookupResult.motivation || ''
    });
  }, [lookupResult]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || mode !== 'apply' || signatureMode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = isEditorial ? '#182B3A' : '#0a3352';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [isOpen, mode, signatureMode, isEditorial]);

  if (!isOpen) return null;

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
  };

  const drawStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasDrawnSignature) setHasDrawnSignature(true);
  };

  const stopDrawing = () => {
    isDrawingRef.current = false;
  };

  const clearCanvasSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSignature(false);
  };

  const getSignaturePayload = (): string | null => {
    if (signatureMode === 'type') {
      const clean = typedSignature.trim();
      return clean.length >= 3 ? `TYPED:${clean}` : null;
    }
    if (!hasDrawnSignature || !canvasRef.current) return null;
    return canvasRef.current.toDataURL('image/png');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    if (!form.terms_accepted) {
      setErrorMsg(`Debes aceptar las cláusulas de valores (${formatClp(settings.enrollment_fee_clp)} matrícula / ${formatClp(settings.monthly_fee_clp)} mensualidad) y reglamento del seminario.`);
      return;
    }

    const sig = getSignaturePayload();
    if (!sig) {
      setErrorMsg('Registra tu firma electrónica en el recuadro antes de enviar la postulación.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/admissions/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          signature_data: sig
        })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudo enviar tu postulación.');
      }

      setSuccessResult({
        fullName: form.full_name,
        email: form.email,
        trackingCode: data.tracking_code || null,
        schemaWarning: data.schemaWarning
      });
      if (data.tracking_code) {
        setLookupCode(data.tracking_code);
        setLookupEmail(form.email);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al registrar tu postulación.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLookingUp) return;
    setIsLookingUp(true);
    setLookupError(null);
    setLookupResult(null);

    try {
      setCorrectionFeedback(null);
      const response = await fetch('/api/admissions/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracking_code: lookupCode.trim().toUpperCase(),
          email: lookupEmail.trim().toLowerCase()
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudo consultar el estado.');
      }
      setLookupResult(data.application as AdmissionApplication);
    } catch (err: any) {
      setLookupError(err?.message || 'Error al consultar la postulación.');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupResult || isSubmittingCorrection) return;
    setIsSubmittingCorrection(true);
    setCorrectionFeedback(null);

    try {
      const response = await fetch('/api/admissions/correct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracking_code: (lookupResult.tracking_code || lookupCode).trim().toUpperCase(),
          email: (lookupResult.email || lookupEmail).trim().toLowerCase(),
          ...correctionForm
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'No se pudieron enviar las correcciones.');
      }
      setLookupResult(data.application as AdmissionApplication);
      setCorrectionFeedback({
        type: 'success',
        text: data.message || 'Tus datos corregidos fueron enviados para una nueva revisión.'
      });
    } catch (err: any) {
      setCorrectionFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar la corrección.'
      });
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  const handleDownloadCertificate = async () => {
    if (!lookupResult || isDownloadingCert) return;
    setIsDownloadingCert(true);
    setLookupError(null);
    try {
      await downloadAdmissionEnrollmentCertificate(lookupResult);
    } catch (err: any) {
      setLookupError(err?.message || 'No se pudo generar el certificado de matrícula.');
    } finally {
      setIsDownloadingCert(false);
    }
  };

  const handleCopyTracking = () => {
    if (!successResult?.trackingCode) return;
    navigator.clipboard.writeText(successResult.trackingCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const resetAndClose = () => {
    setSuccessResult(null);
    setErrorMsg(null);
    setLookupError(null);
    setLookupResult(null);
    setHasDrawnSignature(false);
    setTypedSignature('');
    setForm({
      full_name: '',
      email: '',
      phone: '',
      rut: '',
      city: '',
      church_name: '',
      pastor_reference: '',
      student_type: 'regular',
      desired_year_level: 1,
      motivation: '',
      terms_accepted: false
    });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] bg-slate-950/75 dark:bg-[#020812]/88 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admission-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="sbl-glass-strong rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
        {/* Cabecera */}
        <div className="px-6 py-5 border-b border-slate-300/60 dark:border-sky-200/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-cyan-800 dark:text-[#fad02c]">
              Admisión Seminario Bíblico Logos
            </p>
            <h3 id="admission-modal-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {mode === 'apply' ? 'Postulación en Línea' : 'Estado de Postulación y Matrícula'}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="sbl-glass-subtle p-1 rounded-xl flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMode('apply');
                  setSuccessResult(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  mode === 'apply'
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Postular
              </button>
              <button
                type="button"
                onClick={() => setMode('status')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  mode === 'status'
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Estado / Certificado
              </button>
            </div>

            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Cerrar ventana de admisión"
              className="w-10 h-10 rounded-xl sbl-card-inner flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-rose-600 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cuerpo */}
        <div className="p-6 sm:p-8 overflow-y-auto flex-1 min-h-0">
          {mode === 'status' ? (
            <div className="space-y-6">
              <div className="sbl-card-inner rounded-2xl p-4 sm:p-5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                <p className="font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
                  <span>Consulta el avance de tu admisión en 2 etapas</span>
                </p>
                <p>
                  Una vez que Administración apruebe tus antecedentes <strong>y</strong> confirme el pago de tu matrícula, podrás descargar aquí tu <strong>Certificado de Matrícula con Firma Electrónica</strong>.
                </p>
              </div>

              <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Código de Postulación *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="SBL-2026-A1B2C3"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-black uppercase outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Correo Electrónico *
                  </label>
                  <input
                    required
                    type="email"
                    placeholder="tu@correo.cl"
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLookingUp}
                  className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 h-[40px] disabled:opacity-50"
                >
                  <Search className="w-4 h-4" />
                  <span>{isLookingUp ? 'Buscando...' : 'Consultar'}</span>
                </button>
              </form>

              {lookupError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold"
                >
                  {lookupError}
                </div>
              )}

              {lookupResult && (
                <div className="sbl-card-inner rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/10">
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-wider text-cyan-800 dark:text-cyan-300 sbl-tabular">
                        {lookupResult.tracking_code} · {lookupResult.desired_year_level}° Año ·{' '}
                        {lookupResult.student_type === 'auditor' ? 'Alumno Oyente' : 'Alumno Regular'}
                      </p>
                      <h4 className="text-lg font-black text-slate-900 dark:text-white">
                        {lookupResult.full_name}
                      </h4>
                    </div>
                    <span
                      className={`text-xs font-black uppercase tracking-wider ${
                        lookupResult.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : lookupResult.status === 'rejected'
                            ? 'text-rose-700 dark:text-rose-400'
                            : lookupResult.status === 'needs_correction'
                              ? 'text-orange-700 dark:text-orange-300'
                              : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {lookupResult.status === 'approved'
                        ? 'Aprobación Completa'
                        : lookupResult.status === 'rejected'
                          ? 'No Aprobada'
                          : lookupResult.status === 'needs_correction'
                            ? 'Pendiente de Corrección'
                            : 'En Proceso de Revisión'}
                    </span>
                  </div>

                  {/* Progreso en 2 etapas + creación de cuenta */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl sbl-glass-subtle space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Etapa 1 · Administración
                      </p>
                      <p
                        className={`text-xs font-black flex items-center gap-1.5 ${
                          lookupResult.academic_approved
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {lookupResult.academic_approved ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 shrink-0" />
                        )}
                        <span>{lookupResult.academic_approved ? 'Revisión Aprobada' : 'Pendiente de Revisión'}</span>
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl sbl-glass-subtle space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Etapa 2 · Matrícula
                      </p>
                      <p
                        className={`text-xs font-black flex items-center gap-1.5 ${
                          lookupResult.enrollment_paid
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {lookupResult.enrollment_paid ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {lookupResult.enrollment_paid
                            ? 'Pago Confirmado'
                            : lookupResult.student_type === 'auditor'
                              ? 'Pendiente Confirmación'
                              : `Pago Pendiente (${formatClp(settings.enrollment_fee_clp)})`}
                        </span>
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl sbl-glass-subtle space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Etapa 3 · Portal
                      </p>
                      <p
                        className={`text-xs font-black flex items-center gap-1.5 ${
                          lookupResult.created_user_id
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lookupResult.created_user_id ? (
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 shrink-0" />
                        )}
                        <span>{lookupResult.created_user_id ? 'Usuario Activo' : 'Por Habilitar'}</span>
                      </p>
                    </div>
                  </div>

                  {correctionFeedback && (
                    <div
                      role="status"
                      className={`p-3.5 rounded-xl text-xs font-bold border ${
                        correctionFeedback.type === 'success'
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {correctionFeedback.text}
                    </div>
                  )}

                  {lookupResult.status === 'needs_correction' && (
                    <div className="rounded-2xl border border-orange-500/40 bg-orange-500/10 p-4 sm:p-5 space-y-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-orange-600 dark:text-orange-300 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h5 className="text-xs sm:text-sm font-black uppercase tracking-wider text-orange-800 dark:text-orange-200">
                            Se requiere corregir o completar datos de tu postulación
                          </h5>
                          <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
                            {lookupResult.admin_notes || 'Por favor revisa y actualiza tus antecedentes antes de reenviar.'}
                          </p>
                        </div>
                      </div>

                      <form onSubmit={handleCorrectionSubmit} className="space-y-3 pt-2 border-t border-orange-500/25">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          <Edit3 className="w-3.5 h-3.5 text-orange-600 dark:text-orange-300" />
                          <span>Actualiza tus antecedentes y reenvía</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1 sm:col-span-2">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Nombre Completo *
                            </label>
                            <input
                              required
                              type="text"
                              value={correctionForm.full_name}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, full_name: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Teléfono / WhatsApp *
                            </label>
                            <input
                              required
                              type="tel"
                              value={correctionForm.phone}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, phone: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              RUT o Documento
                            </label>
                            <input
                              type="text"
                              value={correctionForm.rut}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, rut: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring sbl-tabular"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Ciudad / País
                            </label>
                            <input
                              type="text"
                              value={correctionForm.city}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, city: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Iglesia o Congregación
                            </label>
                            <input
                              type="text"
                              value={correctionForm.church_name}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, church_name: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Pastor / Líder de Referencia
                            </label>
                            <input
                              type="text"
                              value={correctionForm.pastor_reference}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, pastor_reference: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Modalidad y Nivel
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={correctionForm.student_type}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, student_type: e.target.value as 'regular' | 'auditor' })}
                                className="px-2.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none cursor-pointer"
                              >
                                <option value="regular">Regular</option>
                                <option value="auditor">Oyente</option>
                              </select>
                              <select
                                value={correctionForm.desired_year_level}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, desired_year_level: parseInt(e.target.value, 10) })}
                                className="px-2.5 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none cursor-pointer"
                              >
                                {[1, 2, 3, 4, 5, 6].map((y) => (
                                  <option key={y} value={y}>{y}° Año</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              Motivación y Experiencia Ministerial *
                            </label>
                            <textarea
                              required
                              rows={3}
                              value={correctionForm.motivation}
                              onChange={(e) => setCorrectionForm({ ...correctionForm, motivation: e.target.value })}
                              className="w-full px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-medium outline-none sbl-focus-ring"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end pt-1">
                          <button
                            type="submit"
                            disabled={isSubmittingCorrection}
                            className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{isSubmittingCorrection ? 'Reenviando...' : 'Guardar y Reenviar Postulación'}</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {lookupResult.academic_approved && lookupResult.enrollment_paid ? (
                    <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                        ¡Tu matrícula ha sido aprobada y confirmada! Ya puedes descargar tu Certificado de Matrícula oficial.
                      </div>
                      <button
                        type="button"
                        onClick={handleDownloadCertificate}
                        disabled={isDownloadingCert}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-sm"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isDownloadingCert ? 'Generando PDF...' : 'Descargar Certificado PDF'}</span>
                      </button>
                    </div>
                  ) : lookupResult.status !== 'needs_correction' ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                      La descarga del Certificado de Matrícula se habilitará automáticamente en cuanto Administración apruebe tu postulación y confirme tu pago de matrícula.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          ) : successResult ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h4 className="text-xl font-black text-slate-900 dark:text-white">
                  ¡Postulación Firmada y Recibida!
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Gracias, <strong>{successResult.fullName}</strong>. Tu solicitud y firma electrónica quedaron registradas.
                </p>
              </div>

              {successResult.trackingCode && (
                <div className="max-w-md mx-auto sbl-card-inner rounded-2xl p-4 space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Guarda tu código de seguimiento
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-lg font-black font-mono text-[#0a3352] dark:text-[#fad02c] sbl-tabular">
                      {successResult.trackingCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyTracking}
                      className="px-2.5 py-1.5 rounded-lg sbl-glass-subtle text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Con este código y tu correo ({successResult.email}) podrás revisar la aprobación en dos etapas y descargar tu Certificado de Matrícula.
                  </p>
                </div>
              )}

              {successResult.schemaWarning && (
                <p className="text-xs text-amber-700 dark:text-amber-300 max-w-md mx-auto">
                  {successResult.schemaWarning}
                </p>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {successResult.trackingCode && (
                  <button
                    type="button"
                    onClick={() => setMode('status')}
                    className="px-5 py-3 rounded-xl sbl-card-inner text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    Ver Estado de Mi Matrícula
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-7 py-3 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  Volver al Sitio
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold"
                >
                  {errorMsg}
                </div>
              )}

              {/* Selección clara de Perfil: Alumno Regular vs Oyente */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 block">
                  1. Selecciona tu Perfil de Ingreso *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, student_type: 'regular' })}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      form.student_type === 'regular'
                        ? 'border-[#0a3352] dark:border-[#fad02c] bg-cyan-500/10 dark:bg-[#fad02c]/12 shadow-sm'
                        : 'sbl-card-inner opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-sm text-slate-900 dark:text-white inline-flex items-center gap-2">
                        <GraduationCap className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                        <span>Alumno Regular</span>
                      </span>
                      {form.student_type === 'regular' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#fad02c]" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      Cursa el programa oficial con evaluaciones (notas 1.0 a 7.0), registro de asistencia (12 hrs/módulo) y acceso a <strong>Certificados Oficiales</strong> y título ministerial.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setForm({ ...form, student_type: 'auditor' })}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      form.student_type === 'auditor'
                        ? 'border-[#0a3352] dark:border-[#fad02c] bg-cyan-500/10 dark:bg-[#fad02c]/12 shadow-sm'
                        : 'sbl-card-inner opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-sm text-slate-900 dark:text-white inline-flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                        <span>Alumno Oyente</span>
                      </span>
                      {form.student_type === 'auditor' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#fad02c]" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      Asiste libremente a las clases para edificación espiritual y estudio bíblico, <strong>sin evaluaciones obligatorias</strong>, <strong>sin certificados oficiales</strong> y exento de mensualidades.
                    </p>
                  </button>
                </div>
              </div>

              {/* Datos Personales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Nombre Completo *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="Nombre y apellidos"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Correo Electrónico *
                  </label>
                  <input
                    required
                    type="email"
                    placeholder="tu@correo.cl"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    required
                    type="tel"
                    placeholder="+56 9 1234 5678"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    RUT o Documento
                  </label>
                  <input
                    type="text"
                    placeholder="12.345.678-9"
                    value={form.rut}
                    onChange={(e) => setForm({ ...form, rut: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Ciudad / País
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Santiago, Chile"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Iglesia o Congregación
                  </label>
                  <input
                    type="text"
                    placeholder="Nombre de tu iglesia local"
                    value={form.church_name}
                    onChange={(e) => setForm({ ...form, church_name: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Pastor o Líder de Referencia
                  </label>
                  <input
                    type="text"
                    placeholder="Nombre del pastor o guía"
                    value={form.pastor_reference}
                    onChange={(e) => setForm({ ...form, pastor_reference: e.target.value })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Nivel al que Postula
                  </label>
                  <select
                    value={form.desired_year_level}
                    onChange={(e) => setForm({ ...form, desired_year_level: parseInt(e.target.value, 10) })}
                    className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none cursor-pointer sbl-focus-ring"
                  >
                    <option value={1}>1° Año (Ingreso inicial)</option>
                    <option value={2}>2° Año (Convalidación / avance)</option>
                    <option value={3}>3° Año</option>
                    <option value={4}>4° Año</option>
                    <option value={5}>5° Año</option>
                    <option value={6}>6° Año</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Motivación y Experiencia Ministerial *
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Cuéntanos brevemente por qué deseas formarte en el Seminario Bíblico Logos..."
                  value={form.motivation}
                  onChange={(e) => setForm({ ...form, motivation: e.target.value })}
                  className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-medium outline-none sbl-focus-ring"
                />
              </div>

              {/* Cláusulas Económicas y Normas */}
              <div className="sbl-card-inner rounded-2xl p-4 sm:p-5 space-y-3 border border-amber-500/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black uppercase tracking-wider text-[#0a3352] dark:text-[#fad02c]">
                    Cláusulas Académicas y Valores SBL
                  </p>
                  <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 sbl-tabular">
                    Matrícula {formatClp(settings.enrollment_fee_clp)} · Mensualidad {formatClp(settings.monthly_fee_clp)}
                  </span>
                </div>
                <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>Aranceles Alumno Regular:</strong> Matrícula anual de <strong>{formatClp(settings.enrollment_fee_clp)} CLP</strong> y mensualidad de <strong>{formatClp(settings.monthly_fee_clp)} CLP</strong> ({settings.billing_months_label}). Cada módulo contempla <strong>{settings.module_hours_default} horas académicas</strong>.
                  </li>
                  <li>
                    <strong>Modalidad Alumno Oyente:</strong> Exento de mensualidades; participa en clases sin evaluaciones calificadas ni emisión de certificados oficiales.
                  </li>
                  <li>
                    <strong>Aprobación en Dos Etapas:</strong> La matrícula oficial y habilitación en la plataforma se concretan una vez aprobada la <em>Revisión de Administración</em> y confirmado el <em>Pago de Matrícula</em>.
                  </li>
                  <li>
                    El estudiante se compromete a respetar los principios bíblicos, la disciplina académica y los horarios del Seminario.
                  </li>
                </ul>

                <label className="flex items-start gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.terms_accepted}
                    onChange={(e) => setForm({ ...form, terms_accepted: e.target.checked })}
                    className="mt-0.5 w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                    Declaro haber leído y acepto íntegramente las cláusulas, valores ({formatClp(settings.enrollment_fee_clp)} matrícula / {formatClp(settings.monthly_fee_clp)} mensualidad) y reglamento del Seminario Bíblico Logos. *
                  </span>
                </label>
              </div>

              {/* Firma Electrónica */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <PenTool className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" />
                    <span>Firma Electrónica del Postulante *</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSignatureMode(signatureMode === 'draw' ? 'type' : 'draw')}
                      className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 underline cursor-pointer"
                    >
                      {signatureMode === 'draw' ? 'Prefiero escribir mi firma' : 'Prefiero dibujar mi firma'}
                    </button>
                    {signatureMode === 'draw' && (
                      <button
                        type="button"
                        onClick={clearCanvasSignature}
                        className="px-2.5 py-1 rounded-lg sbl-card-inner text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Limpiar</span>
                      </button>
                    )}
                  </div>
                </div>

                {signatureMode === 'draw' ? (
                  <div className="rounded-2xl overflow-hidden border border-slate-300 dark:border-white/20 bg-white">
                    <canvas
                      ref={canvasRef}
                      width={560}
                      height={140}
                      onPointerDown={startDrawing}
                      onPointerMove={drawStroke}
                      onPointerUp={stopDrawing}
                      onPointerCancel={stopDrawing}
                      className="w-full h-32 touch-none cursor-crosshair block"
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="Escribe tu nombre completo como firma electrónica"
                    value={typedSignature}
                    onChange={(e) => setTypedSignature(e.target.value)}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl text-base italic font-serif outline-none sbl-focus-ring"
                  />
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Esta firma electrónica se incluirá en tu Certificado de Matrícula una vez aprobada tu postulación.
                </p>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-5 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-3 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Enviando...' : 'Firmar y Enviar Postulación'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AdmissionModal;
