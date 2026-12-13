import React, { useState, useEffect } from 'react';
import { ClassModule } from '../types';
import { logUserActivity } from '../services/activityService';
import { youtubeCacheService } from '../services/youtubeCacheService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import {
  getWatchedVideosMap,
  setVideoWatchedState,
  saveLastWatchedClass,
} from '../services/videoProgressService';
import { GraduationCap, ChevronDown, ChevronUp, Check, Play, ExternalLink, Copy, RefreshCw, ListVideo, Lock, EyeOff } from 'lucide-react';

interface YouTubeVideo {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  publishedAt: string;
}

interface ClassSectionProps {
  title: string;
  classes: ClassModule[];
  progress: Record<string, boolean>;
  toggleProgress: (id: string) => void;
  user: { id?: string; full_name?: string } | null;
  isStaff?: boolean;
}

const ClassSection: React.FC<ClassSectionProps> = ({ title, classes, progress, toggleProgress, user, isStaff = false }) => {
  const { isEditorial } = useVisualIdentity();
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);
  const [videosByModule, setVideosByModule] = useState<Record<string, YouTubeVideo[]>>(() => {
    const initial: Record<string, YouTubeVideo[]> = {};
    for (const cls of classes) {
      if (!cls.playlistUrl) continue;
      const cached = youtubeCacheService.getCachedVideosSync(cls.id);
      if (cached && cached.length > 0) {
        initial[cls.id] = cached.map((item) => ({
          id: item.youtube_video_id,
          title: item.title,
          description: item.description_excerpt || '',
          thumbnail: item.thumbnail_url || '',
          publishedAt: item.published_at,
        }));
      }
    }
    return initial;
  });
  const [loadingModuleId, setLoadingModuleId] = useState<string | null>(null);
  const [moduleErrors, setModuleErrors] = useState<Record<string, string>>({});
  const [isYearExpanded, setIsYearExpanded] = useState(true);
  const [copiedModuleId, setCopiedModuleId] = useState<string | null>(null);
  const [watchedVideos, setWatchedVideos] = useState<Record<string, boolean>>(() => getWatchedVideosMap(user?.id));

  useEffect(() => {
    setWatchedVideos(getWatchedVideosMap(user?.id));
  }, [user?.id]);

  // Hidratar desde caché local si cambian las clases sin hacer peticiones de red
  useEffect(() => {
    setVideosByModule((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const cls of classes) {
        if (!cls.playlistUrl || next[cls.id]) continue;
        const cached = youtubeCacheService.getCachedVideosSync(cls.id);
        if (cached && cached.length > 0) {
          next[cls.id] = cached.map((item) => ({
            id: item.youtube_video_id,
            title: item.title,
            description: item.description_excerpt || '',
            thumbnail: item.thumbnail_url || '',
            publishedAt: item.published_at,
          }));
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [classes]);

  const fetchModuleVideos = async (module: ClassModule, forceRefresh = false) => {
    setLoadingModuleId(module.id);
    setModuleErrors((prev) => {
      if (!prev[module.id]) return prev;
      const copy = { ...prev };
      delete copy[module.id];
      return copy;
    });

    const result = await youtubeCacheService.getVideosForModuleDetailed(module.id, forceRefresh);

    setLoadingModuleId((current) => (current === module.id ? null : current));

    if (result.ok) {
      const mapped: YouTubeVideo[] = result.videos.map((item) => ({
        id: item.youtube_video_id,
        title: item.title,
        description: item.description_excerpt || '',
        thumbnail: item.thumbnail_url || '',
        publishedAt: item.published_at,
      }));
      setVideosByModule((prev) => ({ ...prev, [module.id]: mapped }));
      if (mapped.length === 0) {
        setModuleErrors((prev) => ({
          ...prev,
          [module.id]: 'No hay videos individuales listados en caché para esta asignatura. Usa el enlace directo de YouTube.',
        }));
      }
    } else {
      // No borramos videos previos si existieran; mostramos aviso claro con el enlace directo siempre arriba
      setModuleErrors((prev) => ({
        ...prev,
        [module.id]: result.errorMessage || 'No fue posible cargar el detalle de clases. Usa el enlace directo a YouTube.',
      }));
    }
  };

  const toggleModule = async (module: ClassModule) => {
    if (module.accessible === false || !module.playlistUrl) return;

    if (expandedModuleId === module.id) {
      setExpandedModuleId(null);
      return;
    }

    setExpandedModuleId(module.id);

    // Solo consultamos el detalle si aún no está cargado en estado
    if (!videosByModule[module.id]) {
      await fetchModuleVideos(module);
    }
  };

  const handleCopyPlaylistLink = async (e: React.MouseEvent, module: ClassModule) => {
    e.stopPropagation();
    if (!module.playlistUrl) return;
    try {
      await navigator.clipboard.writeText(module.playlistUrl);
      setCopiedModuleId(module.id);
      setTimeout(() => {
        setCopiedModuleId((curr) => (curr === module.id ? null : curr));
      }, 2000);
    } catch {
      // Ignorar si el navegador restringe el portapapeles
    }
  };

  const trackPlaylistClick = (module: ClassModule) => {
    if (user?.id && user?.full_name) {
      logUserActivity(user.id, user.full_name, 'tab_change', `Abrió lista de clases: ${module.title}`);
    }
  };

  const handleToggleVideoWatched = (module: ClassModule, video: YouTubeVideo) => {
    const nextWatched = !watchedVideos[video.id];
    const updatedMap = setVideoWatchedState(user?.id, video.id, nextWatched);
    setWatchedVideos(updatedMap);
    if (nextWatched) {
      saveLastWatchedClass(user?.id, {
        videoId: video.id,
        videoTitle: video.title,
        moduleId: module.id,
        moduleTitle: module.title,
        thumbnailUrl: video.thumbnail,
        playlistUrl: module.playlistUrl,
        yearLabel: title,
        lastUpdated: new Date().toISOString(),
      });
    }
  };

  return (
    <div className="space-y-3 mb-6 animate-fade-in">
      {/* Botón / Header del Nivel Académico */}
      <button
        type="button"
        className="w-full flex items-center justify-between p-4 sm:p-5 rounded-2xl sbl-panel transition-all text-left group cursor-pointer sbl-focus-ring"
        onClick={() => setIsYearExpanded(!isYearExpanded)}
        aria-expanded={isYearExpanded}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isEditorial
                ? 'bg-[#EDE7DA] border border-[#DCD7CD] text-[#182B3A]'
                : 'bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300'
            }`}
          >
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <span
              className={
                isEditorial
                  ? 'sbl-editorial-kicker block'
                  : 'text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300'
              }
            >
              Nivel Curricular
            </span>
            <h2
              className={`text-lg sm:text-xl leading-tight ${
                isEditorial
                  ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                  : 'font-black text-slate-900 dark:text-white'
              }`}
            >
              {title}
            </h2>
          </div>
        </div>
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
            isEditorial
              ? isYearExpanded
                ? 'bg-[#182B3A] text-[#F5F1E8]'
                : 'bg-[#EDE7DA] border border-[#DCD7CD] text-[#182B3A]'
              : isYearExpanded
                ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                : 'sbl-card-inner text-slate-600 dark:text-slate-300'
          }`}
        >
          {isYearExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {/* Lista Desplegable de Asignaturas del Año */}
      {isYearExpanded && (
        <div className="space-y-3 sm:pl-3">
          {classes.map((module) => {
            const isLocked = module.accessible === false;
            const canOpen = !isLocked && Boolean(module.playlistUrl);
            const isExpanded = expandedModuleId === module.id && canOpen;
            const cachedVideos = videosByModule[module.id];
            const isLoadingThis = loadingModuleId === module.id;
            const moduleError = moduleErrors[module.id];

            return (
              <div
                key={module.id}
                className={`sbl-glass rounded-2xl overflow-hidden transition-all ${isLocked ? 'opacity-80' : ''}`}
              >
                {/* Encabezado del Módulo */}
                <div
                  className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 transition-colors ${
                    canOpen
                      ? isEditorial
                        ? 'cursor-pointer hover:bg-[#F5F1E8]'
                        : 'cursor-pointer hover:bg-white/40 dark:hover:bg-white/5'
                      : ''
                  }`}
                  onClick={() => canOpen && toggleModule(module)}
                >
                  <div className="flex items-center gap-3.5 flex-grow min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 sbl-card-inner ${
                        isEditorial ? 'text-[#182B3A]' : 'text-sky-800 dark:text-[#fad02c]'
                      }`}
                    >
                      <i className={`fa-solid ${module.icon} text-base`}></i>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3
                          className={`text-base sm:text-lg truncate ${
                            isEditorial
                              ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                              : 'font-black text-slate-900 dark:text-white'
                          }`}
                        >
                          {module.title}
                        </h3>
                        {isStaff && module.isReleased === false && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                              isEditorial
                                ? 'text-[#8F7441] bg-[#FAF5E9] border-[#A98B51]/45'
                                : 'text-amber-800 dark:text-amber-300 bg-amber-500/15 border-amber-400/30'
                            }`}
                          >
                            <EyeOff className="w-3 h-3" /> Oculto a alumnos
                          </span>
                        )}
                      </div>
                      <p className={`text-xs truncate ${isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'}`}>
                        {module.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-2 sm:gap-2.5 shrink-0 flex-wrap">
                    {isLocked ? (
                      <span className="bg-slate-500/15 text-slate-700 dark:text-slate-300 text-[10px] font-bold px-2.5 py-1.5 rounded-lg uppercase tracking-wider flex items-center gap-1.5 border border-slate-400/30">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {module.lockReason === 'not_released'
                            ? 'Pendiente de liberación'
                            : 'No habilitado para tu perfil'}
                        </span>
                      </span>
                    ) : !module.playlistUrl ? (
                      <span className="bg-amber-500/15 text-amber-900 dark:text-amber-300 text-[10px] font-bold px-2.5 py-1 rounded-lg uppercase tracking-wider flex items-center gap-1 border border-amber-400/30">
                        En desarrollo
                      </span>
                    ) : (
                      <>
                        {cachedVideos && cachedVideos.length > 0 && (() => {
                          const watchedCount = cachedVideos.filter((v) => watchedVideos[v.id]).length;
                          return (
                            <span className="sbl-card-inner text-slate-800 dark:text-slate-200 text-[11px] font-bold px-2.5 py-1 rounded-lg sbl-tabular">
                              {watchedCount > 0
                                ? `${watchedCount}/${cachedVideos.length} vistas`
                                : cachedVideos.length === 1
                                  ? '1 Clase'
                                  : `${cachedVideos.length} Clases`}
                            </span>
                          );
                        })()}

                        {progress[module.id] && (
                          <span className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold px-2.5 py-1 rounded-lg uppercase tracking-wider flex items-center gap-1 border border-emerald-400/30">
                            <Check className="w-3.5 h-3.5" /> Visto
                          </span>
                        )}

                        {/* Acceso directo permanente al enlace de YouTube */}
                        <a
                          href={module.playlistUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            e.stopPropagation();
                            trackPlaylistClick(module);
                          }}
                          className={`inline-flex items-center gap-1.5 text-white text-[11px] font-bold px-3 py-1.5 rounded-xl transition-colors shadow-xs sbl-focus-ring whitespace-nowrap shrink-0 ${
                            isEditorial ? 'bg-[#8E3B46] hover:bg-[#7A303A]' : 'bg-rose-600 hover:bg-rose-700'
                          }`}
                          title="Abrir lista completa de clases en YouTube"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Ir a YouTube</span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleModule(module);
                          }}
                          aria-expanded={isExpanded}
                          className={`h-8 px-2.5 rounded-xl flex items-center gap-1.5 text-[11px] font-bold transition-all cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0 ${
                            isEditorial
                              ? isExpanded
                                ? 'bg-[#182B3A] text-[#F5F1E8]'
                                : 'sbl-card-inner text-[#182B3A] hover:border-[#A98B51]'
                              : isExpanded
                                ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                                : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90'
                          }`}
                          title={isExpanded ? 'Ocultar clases' : 'Ver listado de clases'}
                        >
                          <ListVideo className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{isExpanded ? 'Ocultar' : 'Clases'}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Contenido Expandido */}
                {isExpanded && canOpen && (
                  <div
                    className={`p-4 sm:p-6 border-t animate-fade-in space-y-4 ${
                      isEditorial
                        ? 'bg-[#EDE7DA]/60 border-[#DCD7CD]'
                        : 'bg-sky-50/40 dark:bg-[#04101e]/60 border-slate-200/70 dark:border-white/10'
                    }`}
                  >
                    {/* Barra fija de enlace directo + Progreso */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl sbl-card-inner">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={module.playlistUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackPlaylistClick(module)}
                          className={`inline-flex items-center gap-2 text-white font-bold py-2 px-4 rounded-xl text-xs transition-colors shadow-xs sbl-focus-ring ${
                            isEditorial ? 'bg-[#8E3B46] hover:bg-[#7A303A]' : 'bg-rose-600 hover:bg-rose-700'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Abrir Lista Completa en YouTube</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        <button
                          type="button"
                          onClick={(e) => handleCopyPlaylistLink(e, module)}
                          className="inline-flex items-center gap-1.5 sbl-card-inner hover:opacity-90 text-slate-800 dark:text-slate-200 font-bold py-2 px-3 rounded-xl text-xs transition-colors cursor-pointer sbl-focus-ring"
                        >
                          {copiedModuleId === module.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span className="text-emerald-700 dark:text-emerald-400">¡Enlace copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar enlace</span>
                            </>
                          )}
                        </button>
                      </div>

                      <label className="flex items-center cursor-pointer select-none group self-start sm:self-center">
                        <input
                          type="checkbox"
                          checked={progress[module.id] || false}
                          onChange={() => toggleProgress(module.id)}
                          className="sr-only"
                        />
                        <div className={`w-5 h-5 border-2 rounded-lg flex items-center justify-center transition-all ${progress[module.id] ? 'bg-emerald-500 border-emerald-500' : 'border-slate-400 dark:border-slate-600 bg-white/80 dark:bg-slate-800 group-hover:border-emerald-500'}`}>
                          {progress[module.id] && <Check className="w-3 h-3 text-white" />}
                        </div>
                        <span className={`ml-2 text-xs font-bold uppercase tracking-wider ${progress[module.id] ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>
                          {progress[module.id] ? 'Módulo Completado' : 'Marcar como visto'}
                        </span>
                      </label>
                    </div>

                    {/* Barra de progreso de videos del módulo */}
                    {!isLoadingThis && cachedVideos && cachedVideos.length > 0 && (() => {
                      const watchedCount = cachedVideos.filter((v) => watchedVideos[v.id]).length;
                      const pct = Math.round((watchedCount / cachedVideos.length) * 100);
                      return (
                        <div className="p-3.5 rounded-xl sbl-card-inner space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-700 dark:text-slate-200">
                              Avance de clases vistas en este módulo
                            </span>
                            <span className="text-sky-800 dark:text-[#fad02c] sbl-tabular font-black">
                              {watchedCount} de {cachedVideos.length} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Lista de Videos Individuales */}
                    {isLoadingThis ? (
                      <div className="flex flex-col items-center justify-center py-8 gap-2">
                        <div className={`w-7 h-7 border-2 border-t-transparent rounded-full animate-spin ${isEditorial ? 'border-[#182B3A]' : 'border-sky-700 dark:border-[#fad02c]'}`}></div>
                        <p className={`text-xs font-bold ${isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'}`}>Cargando clases individuales...</p>
                      </div>
                    ) : cachedVideos && cachedVideos.length > 0 ? (
                      <div className="grid gap-3">
                        {cachedVideos.map((video) => {
                          const isWatched = Boolean(watchedVideos[video.id]);
                          return (
                            <div
                              key={video.id}
                              className={`flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 sm:p-4 sbl-card-inner rounded-xl transition-all group ${
                                isEditorial
                                  ? isWatched
                                    ? 'border-[#697565] bg-[#F2F5F1]'
                                    : ''
                                  : isWatched
                                    ? 'border-emerald-400/40 bg-emerald-500/[0.04]'
                                    : ''
                              }`}
                            >
                              <div className="w-full sm:w-36 aspect-video rounded-lg overflow-hidden relative shrink-0 bg-black shadow-2xs">
                                {video.thumbnail ? (
                                  <img src={video.thumbnail} alt={video.title} className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity" referrerPolicy="no-referrer" />
                                ) : (
                                  <div className="w-full h-full bg-slate-900 flex items-center justify-center text-rose-500">
                                    <Play className="w-6 h-6 fill-current" />
                                  </div>
                                )}
                                <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/10 transition-colors">
                                  <div className={`w-8 h-8 rounded-full text-white flex items-center justify-center shadow-md ${isEditorial ? 'bg-[#8E3B46]' : 'bg-rose-600'}`}>
                                    <Play className="w-4 h-4 fill-current ml-0.5" />
                                  </div>
                                </div>
                              </div>
                              <div className="flex-grow min-w-0 w-full">
                                <h5 className={`text-sm mb-1 line-clamp-2 ${isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-black text-slate-900 dark:text-white'}`}>
                                  {video.title}
                                </h5>
                                <p className={`text-[11px] line-clamp-1 mb-3 ${isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'}`}>
                                  {video.description || 'Clase grabada oficial del módulo'}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <a
                                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => {
                                      saveLastWatchedClass(user?.id, {
                                        videoId: video.id,
                                        videoTitle: video.title,
                                        moduleId: module.id,
                                        moduleTitle: module.title,
                                        thumbnailUrl: video.thumbnail,
                                        playlistUrl: module.playlistUrl,
                                        yearLabel: title,
                                        lastUpdated: new Date().toISOString(),
                                      });
                                      if (user?.id && user?.full_name) {
                                        logUserActivity(user.id, user.full_name, 'tab_change', `Viendo clase: ${video.title} (${module.title})`);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1.5 font-bold py-1.5 px-3.5 rounded-xl text-xs transition-colors min-h-[36px] whitespace-nowrap shrink-0 sbl-focus-ring ${
                                      isEditorial
                                        ? 'bg-[#182B3A] hover:bg-[#213A4E] text-[#F5F1E8]'
                                        : 'bg-[#0a3352] dark:bg-[#fad02c] hover:bg-[#0f4a75] dark:hover:bg-[#ffe066] text-white dark:text-[#041423]'
                                    }`}
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" /> Ver Clase
                                  </a>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleVideoWatched(module, video)}
                                    aria-pressed={isWatched}
                                    className={`inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-bold min-h-[36px] border transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring ${
                                      isEditorial
                                        ? isWatched
                                          ? 'bg-[#F2F5F1] border-[#697565] text-[#182B3A]'
                                          : 'sbl-card-inner border-[#DCD7CD] text-[#5A5F64] hover:border-[#697565]'
                                        : isWatched
                                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-800 dark:text-emerald-300'
                                          : 'sbl-card-inner border-slate-300/70 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:border-emerald-400/60'
                                    }`}
                                  >
                                    <Check className={`w-3.5 h-3.5 ${isEditorial ? (isWatched ? 'text-[#697565]' : 'opacity-60') : isWatched ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-60'}`} />
                                    <span>{isWatched ? 'Clase vista' : 'Marcar vista'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl sbl-card-inner flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                          {moduleError || 'Usa el botón "Abrir Lista Completa en YouTube" arriba para ver todas las clases de esta asignatura.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => fetchModuleVideos(module, true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-800 dark:text-slate-200 hover:opacity-90 shrink-0 transition-colors cursor-pointer sbl-focus-ring"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Recargar lista</span>
                        </button>
                      </div>
                    )}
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

export default ClassSection;
