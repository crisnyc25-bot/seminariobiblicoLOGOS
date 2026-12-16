import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { UserProfile, PrayerRequestItem, PrayerCategory, TabType } from '../types';
import { authFetch } from '../services/authFetch';
import { useSiteCmsConfig } from '../services/settingsService';
import {
  HeartHandshake,
  Plus,
  Sparkles,
  CheckCircle2,
  EyeOff,
  Trash2,
  Search,
  RefreshCw,
  X,
  Send,
  Heart,
  MessageSquareQuote,
} from 'lucide-react';

interface PrayerWallSectionProps {
  user: UserProfile | null;
}

const PRAYER_CATEGORY_META: Record<
  PrayerCategory,
  { label: string; accentClass: string }
> = {
  health: {
    label: 'Salud y Sanidad',
    accentClass: 'bg-rose-500/12 text-rose-800 dark:text-rose-200 border-rose-500/25',
  },
  family: {
    label: 'Familia',
    accentClass: 'bg-amber-500/12 text-amber-800 dark:text-amber-200 border-amber-500/25',
  },
  studies: {
    label: 'Estudios y Sabiduría',
    accentClass: 'bg-sky-500/12 text-sky-800 dark:text-cyan-200 border-cyan-500/25',
  },
  ministry: {
    label: 'Ministerio e Iglesia',
    accentClass: 'bg-indigo-500/12 text-indigo-800 dark:text-indigo-200 border-indigo-500/25',
  },
  gratitude: {
    label: 'Acción de Gracias',
    accentClass: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 border-emerald-500/25',
  },
  general: {
    label: 'General',
    accentClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-200 border-slate-400/25',
  },
};

function formatPrayerDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const PrayerWallSection: React.FC<PrayerWallSectionProps> = ({ user }) => {
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.PRAYER_WALL];
  const [prayers, setPrayers] = useState<PrayerRequestItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'answered' | 'mine'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal de nueva petición
  const [showComposer, setShowComposer] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<PrayerCategory>('general');
  const [draftContent, setDraftContent] = useState('');
  const [draftAnonymous, setDraftAnonymous] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modal de Oración Respondida / Testimonio
  const [answerTarget, setAnswerTarget] = useState<PrayerRequestItem | null>(null);
  const [testimonyDraft, setTestimonyDraft] = useState('');
  const [isSavingAnswer, setIsSavingAnswer] = useState(false);

  // Estado por tarjeta
  const [togglingPrayId, setTogglingPrayId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadPrayers = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/prayer-wall');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo cargar el Muro de Oración.');
      setPrayers(Array.isArray(data.prayers) ? (data.prayers as PrayerRequestItem[]) : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error cargando peticiones de oración.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPrayers();
  }, [loadPrayers]);

  const stats = useMemo(() => {
    const active = prayers.filter((p) => !p.is_answered).length;
    const answered = prayers.filter((p) => p.is_answered).length;
    const totalSupport = prayers.reduce((acc, p) => acc + Number(p.pray_count || 0), 0);
    return { active, answered, totalSupport };
  }, [prayers]);

  const filteredPrayers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return prayers.filter((p) => {
      if (statusFilter === 'active' && p.is_answered) return false;
      if (statusFilter === 'answered' && !p.is_answered) return false;
      if (statusFilter === 'mine' && !p.is_mine) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.author_name.toLowerCase().includes(q) ||
        (p.answered_testimony || '').toLowerCase().includes(q)
      );
    });
  }, [prayers, statusFilter, categoryFilter, searchTerm]);

  const handleCreatePrayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (draftTitle.trim().length < 3 || draftContent.trim().length < 5) {
      setErrorMsg('Escribe un título claro y describe tu motivo de oración o gratitud.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/prayer-wall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draftTitle.trim(),
          category: draftCategory,
          content: draftContent.trim(),
          is_anonymous: draftAnonymous,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo publicar tu petición.');
      if (data.prayer) {
        setPrayers((prev) => [data.prayer as PrayerRequestItem, ...prev]);
      }
      setDraftTitle('');
      setDraftContent('');
      setDraftCategory('general');
      setDraftAnonymous(false);
      setShowComposer(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al publicar petición.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTogglePraying = async (item: PrayerRequestItem) => {
    if (togglingPrayId) return;
    setTogglingPrayId(item.id);
    try {
      const res = await authFetch(`/api/prayer-wall/${encodeURIComponent(item.id)}/pray`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo registrar tu apoyo.');
      setPrayers((prev) =>
        prev.map((p) =>
          p.id === item.id
            ? {
                ...p,
                i_am_praying: Boolean(data.i_am_praying),
                pray_count: typeof data.pray_count === 'number' ? data.pray_count : p.pray_count,
              }
            : p
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo actualizar tu apoyo en oración.');
    } finally {
      setTogglingPrayId(null);
    }
  };

  const openAnswerModal = (item: PrayerRequestItem) => {
    setAnswerTarget(item);
    setTestimonyDraft(item.answered_testimony || '');
  };

  const handleSubmitAnswered = async (markAsAnswered: boolean) => {
    if (!answerTarget || isSavingAnswer) return;
    setIsSavingAnswer(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/prayer-wall/${encodeURIComponent(answerTarget.id)}/answer`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_answered: markAsAnswered,
          answered_testimony: markAsAnswered ? testimonyDraft.trim() || null : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el testimonio.');
      if (data.prayer) {
        setPrayers((prev) =>
          prev.map((p) => (p.id === answerTarget.id ? (data.prayer as PrayerRequestItem) : p))
        );
      }
      setAnswerTarget(null);
      setTestimonyDraft('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al actualizar el testimonio.');
    } finally {
      setIsSavingAnswer(false);
    }
  };

  const handleDeletePrayer = async (prayerId: string) => {
    if (deletingId) return;
    setDeletingId(prayerId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/prayer-wall/${encodeURIComponent(prayerId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la petición.');
      setPrayers((prev) => prev.filter((p) => p.id !== prayerId));
      setConfirmDeleteId(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo eliminar la petición.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="animate-fade-in max-w-6xl mx-auto pb-10 space-y-6">
      {/* Cabecera Serenade / Contemplativa */}
      <div className="sbl-hero-card rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-[#fad02c]">
              <HeartHandshake className="w-4 h-4" />
              <span>{sectionHdr?.eyebrow || 'Comunión e Intercesión SBL'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              {sectionHdr?.title || 'Muro Vivo de Oración'}
            </h2>
            <p className="text-xs sm:text-sm text-sky-100/90 font-medium leading-relaxed">
              {sectionHdr?.subtitle ||
                'Un espacio sereno, separado del flujo rápido del chat, para compartir cargas, elevar intercesión por nuestros hermanos y celebrar juntos las oraciones respondidas.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadPrayers}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
              aria-label="Actualizar peticiones"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
            <button
              type="button"
              onClick={() => setShowComposer(true)}
              className="px-5 py-3 rounded-xl bg-[#fad02c] hover:bg-[#ffe066] text-[#041423] font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-lg transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
            >
              <Plus className="w-4 h-4" />
              <span>Compartir Petición o Gratitud</span>
            </button>
          </div>
        </div>
      </div>

      {/* Indicadores Comunitarios */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sbl-panel rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Peticiones Vigentes
            </p>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 sbl-tabular">
              {stats.active}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/12 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
            <HeartHandshake className="w-5 h-5" />
          </div>
        </div>

        <div className="sbl-panel rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Oraciones Elevadas
            </p>
            <p className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-0.5 sbl-tabular">
              {stats.totalSupport}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
            <Heart className="w-5 h-5" />
          </div>
        </div>

        <div className="sbl-panel rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Testimonios Respondidos
            </p>
            <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-0.5 sbl-tabular">
              {stats.answered}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs sm:text-sm font-bold flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtros y Buscador */}
      <div className="sbl-panel rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 p-1 sbl-glass-subtle rounded-xl">
          {[
            { id: 'all', label: `Todas (${prayers.length})` },
            { id: 'active', label: `Activas (${stats.active})` },
            { id: 'answered', label: `Respondidas (${stats.answered})` },
            { id: 'mine', label: 'Mis Peticiones' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer sbl-focus-ring ${
                statusFilter === tab.id
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 flex-1 lg:max-w-lg">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar motivo, testimonio o hermano..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrar por categoría de oración"
            className="sbl-input-glass rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
          >
            <option value="all">Todas las Categorías</option>
            {Object.entries(PRAYER_CATEGORY_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Lista de Peticiones y Testimonios */}
      {isLoading ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-3">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto text-sky-700 dark:text-[#fad02c]" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">
            Cargando peticiones de la comunidad...
          </p>
        </div>
      ) : filteredPrayers.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-3">
          <HeartHandshake className="w-10 h-10 mx-auto text-sky-700 dark:text-[#fad02c]" />
          <p className="font-black text-slate-900 dark:text-white text-base">
            {prayers.length === 0
              ? 'Sé el primero en compartir un motivo de oración o acción de gracias.'
              : 'No hay peticiones que coincidan con los filtros seleccionados.'}
          </p>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Puedes publicar con tu nombre o de forma anónima; cada integrante podrá confirmar que está orando por ti.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredPrayers.map((item) => {
            const catMeta = PRAYER_CATEGORY_META[item.category] || PRAYER_CATEGORY_META.general;
            const isConfirmingDelete = confirmDeleteId === item.id;

            return (
              <article
                key={item.id}
                className={`sbl-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 border transition-all ${
                  item.is_answered
                    ? 'border-emerald-500/40 dark:border-emerald-400/35'
                    : 'border-slate-200/80 dark:border-white/10'
                }`}
              >
                <div className="space-y-3.5">
                  {/* Top metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${catMeta.accentClass}`}
                    >
                      {catMeta.label}
                    </span>

                    <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-400 sbl-tabular">
                      {item.is_answered && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-black">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Oración Respondida
                        </span>
                      )}
                      <span>{formatPrayerDate(item.created_at)}</span>
                    </div>
                  </div>

                  {/* Autor & Título */}
                  <div>
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      {item.is_anonymous && <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{item.author_name}</span>
                      {item.is_mine && (
                        <span className="text-sky-700 dark:text-[#fad02c] font-black">
                          · Tu petición
                        </span>
                      )}
                    </p>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white leading-snug mt-1">
                      {item.title}
                    </h3>
                  </div>

                  {/* Contenido */}
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {item.content}
                  </p>

                  {/* Testimonio de Respuesta */}
                  {item.is_answered && (
                    <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Testimonio de Fidelidad</span>
                      </div>
                      <p className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-100 whitespace-pre-wrap leading-relaxed font-medium">
                        {item.answered_testimony
                          ? item.answered_testimony
                          : 'El Señor respondió esta petición. ¡Damos gracias a Dios junto a nuestra comunidad!'}
                      </p>
                    </div>
                  )}
                </div>

                {/* Pie de acciones */}
                <div className="pt-3.5 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    disabled={togglingPrayId === item.id || !user}
                    onClick={() => handleTogglePraying(item)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring border ${
                      item.i_am_praying
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm hover:bg-rose-700'
                        : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-rose-500/40'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${item.i_am_praying ? 'fill-white text-white' : 'text-rose-500'}`}
                    />
                    <span>
                      {item.i_am_praying ? 'Estoy orando' : 'Orar por esto'} ({item.pray_count})
                    </span>
                  </button>

                  {item.can_manage && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openAnswerModal(item)}
                        className="px-3 py-2 rounded-xl sbl-card-inner text-emerald-800 dark:text-emerald-300 hover:border-emerald-500/45 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
                      >
                        <MessageSquareQuote className="w-3.5 h-3.5" />
                        <span>{item.is_answered ? 'Editar Testimonio' : 'Marcar Respondida'}</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDeletePrayer(item.id)}
                            className="px-2.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {deletingId === item.id ? 'Borrando...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-2 rounded-xl sbl-card-inner text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label="Eliminar petición"
                          title="Eliminar petición"
                          className="p-2 rounded-xl sbl-card-inner text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Compartir Nueva Petición / Gratitud */}
      {showComposer && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prayer-composer-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                  Muro Vivo de Oración
                </p>
                <h4 id="prayer-composer-title" className="text-lg font-black text-slate-900 dark:text-white">
                  Compartir Petición o Gratitud
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePrayer} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Título breve del motivo
                </label>
                <input
                  required
                  type="text"
                  maxLength={120}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Ej: Oración por sanidad familiar / Gratitud por examen aprobado"
                  className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-sm font-semibold outline-none sbl-focus-ring"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Categoría
                </label>
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value as PrayerCategory)}
                  className="w-full px-4 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none cursor-pointer sbl-focus-ring"
                >
                  {Object.entries(PRAYER_CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Descripción para que la comunidad ore contigo
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={1800}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder="Comparte con confianza cómo podemos interceder por ti..."
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-medium outline-none sbl-focus-ring"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl sbl-card-inner cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={draftAnonymous}
                  onChange={(e) => setDraftAnonymous(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0a3352] dark:accent-[#fad02c] rounded shrink-0"
                />
                <span>
                  Publicar de forma anónima (se mostrará públicamente como <strong>Hermano/a en Cristo</strong>)
                </span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || draftTitle.trim().length < 3 || draftContent.trim().length < 5}
                  className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Publicando...' : 'Publicar en el Muro'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Marcar Oración Respondida / Testimonio */}
      {answerTarget && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prayer-answer-title"
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <div className="min-w-0 pr-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-700 dark:text-emerald-400">
                  Celebrar Testimonio
                </p>
                <h4 id="prayer-answer-title" className="text-lg font-black text-slate-900 dark:text-white truncate">
                  {answerTarget.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setAnswerTarget(null)}
                className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Testimonio de respuesta (opcional)
                </label>
                <textarea
                  rows={4}
                  maxLength={1200}
                  value={testimonyDraft}
                  onChange={(e) => setTestimonyDraft(e.target.value)}
                  placeholder="Comparte cómo obró el Señor para animar la fe de todo el seminario..."
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl text-sm font-medium outline-none sbl-focus-ring"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                {answerTarget.is_answered ? (
                  <button
                    type="button"
                    disabled={isSavingAnswer}
                    onClick={() => handleSubmitAnswered(false)}
                    className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-amber-500/40 cursor-pointer"
                  >
                    Volver a estado activa
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnswerTarget(null)}
                    className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isSavingAnswer}
                    onClick={() => handleSubmitAnswered(true)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isSavingAnswer ? 'Guardando...' : 'Guardar como Respondida'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default PrayerWallSection;
