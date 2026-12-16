import React, { useState, useEffect, useMemo } from 'react';
import {
  UserProfile,
  StudentRequest,
  RequestCategory,
  RequestStatus,
  TabType
} from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { dispatchStaffEventEmail } from '../services/emailService';
import { MODULES_BY_YEAR } from '../constants';
import { useInstitutionalSettings, useSiteCmsConfig } from '../services/settingsService';
import {
  FileCheck2,
  Plus,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Paperclip,
  Send,
  Calendar,
  ExternalLink,
  Upload,
  Check,
  X
} from 'lucide-react';

export interface AbsenceJustificationDraft {
  date?: string;
  moduleName?: string;
}

interface RequestsSectionProps {
  user: UserProfile | null;
  initialDraft?: AbsenceJustificationDraft | null;
  onClearDraft?: () => void;
}

const CATEGORY_LABELS: Record<RequestCategory, string> = {
  absence_justification: 'Justificativo de Inasistencia',
  regular_certificate: 'Certificado de Alumno Regular',
  payment_extension: 'Prórroga / Convenio de Pago',
  academic_inquiry: 'Consulta Académica o Secretaría'
};

const STATUS_META: Record<RequestStatus, { label: string; colorClass: string }> = {
  pending: {
    label: 'Pendiente',
    colorClass: 'text-amber-700 dark:text-amber-300'
  },
  in_review: {
    label: 'En Revisión',
    colorClass: 'text-sky-700 dark:text-cyan-300'
  },
  approved: {
    label: 'Aprobada',
    colorClass: 'text-emerald-700 dark:text-emerald-400'
  },
  rejected: {
    label: 'Rechazada',
    colorClass: 'text-rose-700 dark:text-rose-400'
  }
};

function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const RequestsSection: React.FC<RequestsSectionProps> = ({ user, initialDraft, onClearDraft }) => {
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.REQUESTS];
  const isStaff = user?.role === 'teacher' || user?.role === 'admin';

  const [requests, setRequests] = useState<StudentRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Filtros
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>(isStaff ? 'pending' : 'all');
  const [searchTerm, setSearchTerm] = useState('');

  // Formulario nueva solicitud (Alumno)
  const [showNewForm, setShowNewForm] = useState(false);
  const [category, setCategory] = useState<RequestCategory>('absence_justification');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [relatedModule, setRelatedModule] = useState('');
  const [relatedDate, setRelatedDate] = useState(new Date().toISOString().split('T')[0]);
  const [attachmentLink, setAttachmentLink] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Gestión Staff
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [staffNotesMap, setStaffNotesMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!initialDraft || isStaff) return;
    const todayStr = new Date().toISOString().split('T')[0];
    setCategory('absence_justification');
    setRelatedDate(initialDraft.date || todayStr);
    if (initialDraft.moduleName) {
      setRelatedModule(initialDraft.moduleName);
    }
    setSubject(
      initialDraft.date
        ? `Justificativo de inasistencia (${initialDraft.date})`
        : 'Justificativo de inasistencia'
    );
    setShowNewForm(true);
    setFeedback({
      type: 'info',
      text: 'Formulario preparado para justificar tu falta. Indica el motivo o adjunta un respaldo y presiona Enviar Solicitud.',
    });
    onClearDraft?.();
  }, [initialDraft, isStaff, onClearDraft]);

  const fetchRequests = async () => {
    if (!user?.id) return;
    setIsLoading(true);
    try {
      let query = supabase
        .from('student_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (!isStaff) {
        query = query.eq('user_id', user.id);
      }

      const { data, error } = await query;
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('student_requests') || msg.includes('does not exist') || (error as any).code === '42P01') {
          setMigrationPending(true);
          setRequests([]);
        } else {
          throw error;
        }
      } else {
        setMigrationPending(false);
        setRequests((data as StudentRequest[]) || []);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudieron cargar las solicitudes.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [user?.id, isStaff]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || isSubmitting) return;

    const cleanSubject = subject.trim();
    const cleanDesc = description.trim();
    const cleanLink = attachmentLink.trim();

    if (cleanSubject.length < 4 || cleanDesc.length < 10) {
      setFeedback({
        type: 'error',
        text: 'Completa el asunto (mínimo 4 caracteres) y detalla tu solicitud (mínimo 10 caracteres).'
      });
      return;
    }

    if (cleanLink && !isSafeHttpUrl(cleanLink)) {
      setFeedback({
        type: 'error',
        text: 'El enlace de respaldo debe comenzar con https:// o http://'
      });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      let finalAttachmentUrl: string | null = cleanLink || null;

      if (attachmentFile) {
        if (attachmentFile.size > 5 * 1024 * 1024) {
          throw new Error('El archivo adjunto no debe superar los 5 MB.');
        }
        const safeName = attachmentFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `${user.id}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('student-attachments')
          .upload(storagePath, attachmentFile, { upsert: false });

        if (!uploadErr) {
          finalAttachmentUrl = `storage://${storagePath}`;
        } else {
          console.warn('No se pudo subir al bucket student-attachments:', uploadErr.message);
        }
      }

      const reqRes = await authFetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          subject: cleanSubject,
          description: cleanDesc,
          related_module: category === 'absence_justification' ? relatedModule || null : null,
          related_date: category === 'absence_justification' || category === 'payment_extension' ? relatedDate || null : null,
          attachment_url: finalAttachmentUrl,
        }),
      });
      const reqJson = await reqRes.json().catch(() => ({}));
      if (!reqRes.ok || !reqJson.success) {
        throw new Error(reqJson.error || 'No se pudo enviar la solicitud.');
      }

      setSubject('');
      setDescription('');
      setRelatedModule('');
      setAttachmentLink('');
      setAttachmentFile(null);
      setShowNewForm(false);
      setFeedback({
        type: 'success',
        text: 'Tu solicitud fue enviada a Secretaría Académica y Docentes.'
      });
      await fetchRequests();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo enviar la solicitud.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAttachment = async (rawUrl: string) => {
    if (rawUrl.startsWith('storage://')) {
      const path = rawUrl.replace('storage://', '');
      const { data, error } = await supabase.storage
        .from('student-attachments')
        .createSignedUrl(path, 120);
      if (!error && data?.signedUrl) {
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        setFeedback({ type: 'error', text: 'No se pudo generar el enlace temporal del archivo.' });
      }
      return;
    }

    if (isSafeHttpUrl(rawUrl)) {
      window.open(rawUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleUpdateStatus = async (reqItem: StudentRequest, newStatus: RequestStatus, alsoCreditAttendance = false) => {
    if (!isStaff || reviewingId) return;
    setReviewingId(reqItem.id);
    setFeedback(null);

    try {
      const responseText = (staffNotesMap[reqItem.id] ?? reqItem.staff_response ?? '').trim();

      const reviewRes = await authFetch(`/api/staff/requests/${encodeURIComponent(reqItem.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          staff_response: responseText || null,
          alsoCreditAttendance,
        }),
      });
      const reviewJson = await reviewRes.json().catch(() => ({}));
      if (!reviewRes.ok || !reviewJson.success) {
        throw new Error(reviewJson.error || 'No se pudo actualizar la solicitud.');
      }

      // Notificar al alumno por correo (solo cuando staff cambia estado real de solicitud)
      void dispatchStaffEventEmail({
        targetUserId: reqItem.user_id,
        eventType: 'request_status',
        subject: `[SBL Secretaría] Solicitud ${STATUS_META[newStatus].label}: ${reqItem.subject}`,
        message: responseText
          ? `Hola ${reqItem.student_name},\n\nTu solicitud (${CATEGORY_LABELS[reqItem.category]}) cambió a estado: ${STATUS_META[newStatus].label}.\n\nRespuesta de Secretaría Académica:\n${responseText}\n\nPuedes revisar el detalle ingresando al Portal de Alumnos en la pestaña Solicitudes.`
          : `Hola ${reqItem.student_name},\n\nTu solicitud (${CATEGORY_LABELS[reqItem.category]}) cambió a estado: ${STATUS_META[newStatus].label}.\n\nPuedes revisar el detalle ingresando al Portal de Alumnos en la pestaña Solicitudes.`,
      });

      setFeedback({
        type: 'success',
        text: alsoCreditAttendance
          ? 'Solicitud aprobada y asistencia justificada registrada.'
          : `Solicitud actualizada a "${STATUS_META[newStatus].label}".`
      });
      await fetchRequests();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error al actualizar la solicitud.' });
    } finally {
      setReviewingId(null);
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.student_name.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        CATEGORY_LABELS[r.category].toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, searchTerm]);

  const pendingCount = requests.filter((r) => r.status === 'pending' || r.status === 'in_review').length;

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300">
            {isStaff ? 'Gestión de Secretaría y Docentes' : (sectionHdr?.eyebrow || 'Trámites Estudiantiles en Línea')}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {sectionHdr?.title || 'Centro de Solicitudes y Justificativos'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
            {isStaff
              ? `Revisa justificativos de asistencia, solicitudes de certificados y prórrogas (${pendingCount} por atender).`
              : (sectionHdr?.subtitle || 'Envía justificativos de inasistencia, solicita certificados de alumno regular o convenios de pago.')}
          </p>
        </div>

        {!isStaff && (
          <button
            type="button"
            onClick={() => setShowNewForm((prev) => !prev)}
            className="px-5 py-3 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-md hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
          >
            {showNewForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showNewForm ? 'Cerrar Formulario' : 'Nueva Solicitud'}</span>
          </button>
        )}
      </div>

      {migrationPending && (
        <div className="sbl-panel rounded-3xl p-6 border-amber-500/35 text-amber-900 dark:text-amber-200 text-sm font-semibold">
          Este módulo requiere ejecutar la migración SQL de Solicitudes, Comunidad y Admisión en Supabase para activarse.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : feedback.type === 'info'
                ? 'bg-sky-500/12 text-sky-800 dark:text-cyan-300 border-sky-500/30'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Formulario de Nueva Solicitud */}
      {showNewForm && !isStaff && (
        <form onSubmit={handleSubmitRequest} className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5 animate-scale-up">
          <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-sky-700 dark:text-[#fad02c]" />
            <span>Ingresar Nueva Solicitud</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Tipo de Trámite
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RequestCategory)}
                className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-semibold outline-none cursor-pointer sbl-focus-ring"
              >
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Asunto Resumido
              </label>
              <input
                required
                type="text"
                placeholder="Ej: Justificativo médico clase jueves..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
              />
            </div>

            {category === 'absence_justification' && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Módulo / Asignatura
                </label>
                <select
                  value={relatedModule}
                  onChange={(e) => setRelatedModule(e.target.value)}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-semibold outline-none cursor-pointer sbl-focus-ring"
                >
                  <option value="">Selecciona un módulo...</option>
                  {Object.entries(MODULES_BY_YEAR).map(([yearLabel, modules]) => (
                    <optgroup key={yearLabel} label={yearLabel}>
                      {modules.map((modName) => (
                        <option key={`${yearLabel}-${modName}`} value={modName}>
                          {yearLabel} · {modName}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}

            {(category === 'absence_justification' || category === 'payment_extension') && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {category === 'absence_justification' ? 'Fecha de la Clase' : `Fecha Compromiso de Pago (${instSettings.academic_year || 2026})`}
                </label>
                <input
                  type="date"
                  value={relatedDate}
                  onChange={(e) => setRelatedDate(e.target.value)}
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-tabular sbl-focus-ring"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Detalle / Fundamento
            </label>
            <textarea
              required
              rows={3}
              placeholder="Explica brevemente tu solicitud o motivo..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-medium outline-none sbl-focus-ring"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Adjuntar Respaldo (opcional, PDF o imagen máx. 5 MB)
              </label>
              <label className="flex items-center gap-2.5 px-4 py-3 sbl-input-glass rounded-xl text-xs font-semibold cursor-pointer hover:border-cyan-500/40">
                <Upload className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
                <span className="truncate">
                  {attachmentFile ? attachmentFile.name : 'Seleccionar archivo desde tu dispositivo'}
                </span>
                <input
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                O Enlace a Documento (Google Drive / URL opcional)
              </label>
              <input
                type="url"
                placeholder="https://..."
                value={attachmentLink}
                onChange={(e) => setAttachmentLink(e.target.value)}
                className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-5 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Enviando...' : 'Enviar Solicitud'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Barra de filtros */}
      <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 p-1 sbl-glass-subtle rounded-xl">
          {[
            { id: 'all', label: 'Todas' },
            { id: 'pending', label: 'Pendientes' },
            { id: 'in_review', label: 'En Revisión' },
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

        <div className="relative lg:w-72">
          <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar solicitud..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
          />
        </div>
      </div>

      {/* Lista de Solicitudes */}
      {isLoading ? (
        <div className="sbl-panel rounded-3xl p-12 text-center text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
          Cargando solicitudes...
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-3">
          <Clock className="w-8 h-8 mx-auto text-slate-400" />
          <p className="font-bold text-slate-900 dark:text-white text-sm">
            No hay solicitudes en esta vista.
          </p>
          {!isStaff && !showNewForm && (
            <button
              type="button"
              onClick={() => setShowNewForm(true)}
              className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs cursor-pointer"
            >
              Crear Primera Solicitud
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((item) => {
            const meta = STATUS_META[item.status] || STATUS_META.pending;
            const isBusy = reviewingId === item.id;

            return (
              <div key={item.id} className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-semibold">
                      <span className="text-sky-700 dark:text-cyan-300 font-bold">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      {isStaff && (
                        <>
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {item.student_name}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="sbl-tabular">
                        {new Date(item.created_at).toLocaleDateString('es-CL')}
                      </span>
                    </div>
                    <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      {item.subject}
                    </h4>
                  </div>

                  <span className={`font-black text-xs uppercase tracking-wider shrink-0 inline-flex items-center gap-1.5 ${meta.colorClass}`}>
                    {item.status === 'approved' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : item.status === 'rejected' ? (
                      <XCircle className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                    {meta.label}
                  </span>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {item.description}
                </p>

                {(item.related_module || item.related_date || item.attachment_url) && (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                    {item.related_module && (
                      <span>Módulo: <strong className="text-slate-900 dark:text-white">{item.related_module}</strong></span>
                    )}
                    {item.related_date && (
                      <span className="inline-flex items-center gap-1.5 sbl-tabular">
                        <Calendar className="w-3.5 h-3.5" />
                        Fecha: {item.related_date}
                      </span>
                    )}
                    {item.attachment_url && (
                      <button
                        type="button"
                        onClick={() => handleOpenAttachment(item.attachment_url!)}
                        className="inline-flex items-center gap-1.5 text-sky-700 dark:text-[#fad02c] font-bold hover:underline cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Ver Respaldo Adjunto</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                {item.staff_response && !isStaff && (
                  <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-cyan-300">
                      Respuesta de Secretaría / Docencia
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-100 font-medium">
                      {item.staff_response}
                    </p>
                  </div>
                )}

                {isStaff && (
                  <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-3">
                    <textarea
                      rows={2}
                      placeholder="Escribe una respuesta o resolución para el estudiante..."
                      value={staffNotesMap[item.id] ?? item.staff_response ?? ''}
                      onChange={(e) =>
                        setStaffNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-medium outline-none sbl-focus-ring"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {item.status !== 'in_review' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(item, 'in_review')}
                          className="px-3.5 py-2 rounded-xl sbl-card-inner text-xs font-bold text-sky-700 dark:text-cyan-300 hover:border-cyan-500/40 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Marcar en Revisión
                        </button>
                      )}
                      {item.category === 'absence_justification' && item.related_module && item.related_date && item.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(item, 'approved', true)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprobar y Sumar Asistencia</span>
                        </button>
                      )}
                      {item.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(item, 'approved', false)}
                          className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Aprobar</span>
                        </button>
                      )}
                      {item.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(item, 'rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Rechazar</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RequestsSection;
