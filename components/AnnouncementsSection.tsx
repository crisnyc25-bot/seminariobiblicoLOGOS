import React, { useState, useMemo } from 'react';
import { Announcement, UserProfile, TabType } from '../types';
import { useSiteCmsConfig } from '../services/settingsService';
import {
  BellOff,
  AlertTriangle,
  Clock,
  Mail,
  Info,
  Trash2,
  Search,
  X,
  BellRing,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { PushNotificationSettings, StaffPushBroadcastCard } from './PushNotificationSettings';

interface AnnouncementsSectionProps {
  announcements: Announcement[];
  isTeacher?: boolean;
  currentUserEmail?: string;
  currentUserName?: string;
  currentUserId?: string;
  allUsers?: UserProfile[];
  onDelete?: (id: string) => void;
}

type AnnouncementFilter = 'all' | 'urgent' | 'reminder' | 'direct' | 'info';

const AnnouncementsSection: React.FC<AnnouncementsSectionProps> = ({
  announcements,
  isTeacher,
  currentUserName,
  currentUserId,
  allUsers = [],
  onDelete
}) => {
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.ANNOUNCEMENTS];
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<AnnouncementFilter>('all');
  const [showPushPanel, setShowPushPanel] = useState(false);

  // Filtrar anuncios si es alumno
  const visibleAnnouncements = useMemo(() => {
    return isTeacher
      ? announcements
      : announcements.filter(ann => {
          if (ann.target_type === 'all') return true;
          // Check both ID and Name for backward compatibility
          if (ann.target_type === 'student' && (ann.target_id === currentUserId || ann.target_id === currentUserName)) return true;
          if (ann.target_type === 'module') return true;
          return false;
        });
  }, [announcements, isTeacher, currentUserId, currentUserName]);

  const filteredAnnouncements = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return visibleAnnouncements.filter((ann) => {
      const normalizedType = ann.type === 'urgent' || ann.type === 'reminder' || ann.type === 'direct' ? ann.type : 'info';
      const matchesType = typeFilter === 'all' || normalizedType === typeFilter;
      if (!matchesType) return false;
      if (!query) return true;
      return (
        ann.title.toLowerCase().includes(query) ||
        ann.content.toLowerCase().includes(query) ||
        ann.author.toLowerCase().includes(query)
      );
    });
  }, [visibleAnnouncements, searchTerm, typeFilter]);

  const getTypeConfig = (type: Announcement['type']) => {
    switch (type) {
      case 'urgent':
        return {
          bg: 'bg-rose-500/12 dark:bg-rose-500/15',
          border: 'border-rose-500/30',
          text: 'text-rose-700 dark:text-rose-300',
          icon: AlertTriangle,
          label: 'Urgente'
        };
      case 'reminder':
        return {
          bg: 'bg-amber-500/12 dark:bg-[#fad02c]/15',
          border: 'border-amber-500/30',
          text: 'text-amber-800 dark:text-[#fad02c]',
          icon: Clock,
          label: 'Recordatorio'
        };
      case 'direct':
        return {
          bg: 'bg-emerald-500/12 dark:bg-emerald-500/15',
          border: 'border-emerald-500/30',
          text: 'text-emerald-700 dark:text-emerald-300',
          icon: Mail,
          label: 'Mensaje Directo'
        };
      default:
        return {
          bg: 'bg-cyan-500/12 dark:bg-cyan-400/15',
          border: 'border-cyan-500/25',
          text: 'text-sky-800 dark:text-cyan-300',
          icon: Info,
          label: 'Informativo'
        };
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch {
      return dateStr;
    }
  };

  const filterOptions: Array<{ id: AnnouncementFilter; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'urgent', label: 'Urgentes' },
    { id: 'reminder', label: 'Recordatorios' },
    { id: 'direct', label: 'Directos' },
    { id: 'info', label: 'Informativos' }
  ];

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado Institucional */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            {isTeacher ? 'Centro de Comunicaciones' : (sectionHdr?.eyebrow || 'Comunicaciones Oficiales')}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {isTeacher ? 'Gestión de Comunicados' : (sectionHdr?.title || 'Tablón de Anuncios')}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
            {isTeacher
              ? 'Historial de circulares emitidas y notificaciones a estudiantes.'
              : (sectionHdr?.subtitle || 'Avisos pastorales, académicos y comunicados directos de la facultad.')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPushPanel((v) => !v)}
          className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-800 dark:text-[#fad02c] hover:border-cyan-500/45 flex items-center gap-2 cursor-pointer self-start sm:self-auto sbl-focus-ring"
        >
          <BellRing className="w-4 h-4 shrink-0" />
          <span>{isTeacher ? 'Alertas y Difusión Push' : 'Alertas Push (PWA)'}</span>
          {showPushPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {showPushPanel && (
        <div className="space-y-4 animate-fade-in">
          <PushNotificationSettings />
          {isTeacher && <StaffPushBroadcastCard />}
        </div>
      )}

      {/* Barra de Búsqueda y Filtros */}
      {visibleAnnouncements.length > 0 && (
        <div className="sbl-panel rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por título, contenido o emisor..."
              aria-label="Buscar comunicados"
              className="w-full pl-10 pr-9 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sbl-glass-subtle p-1 rounded-xl shrink-0" role="group" aria-label="Filtrar comunicados por categoría">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-all whitespace-nowrap cursor-pointer sbl-focus-ring ${
                  typeFilter === opt.id
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {visibleAnnouncements.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-16 text-center space-y-3">
          <div className="w-14 h-14 sbl-glass-subtle rounded-2xl flex items-center justify-center mx-auto text-slate-500 dark:text-slate-400">
            <BellOff className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">No hay comunicados pendientes</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">Todas tus notificaciones se encuentran al día.</p>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-12 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No se encontraron comunicados que coincidan con el filtro aplicado.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setTypeFilter('all');
            }}
            className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black cursor-pointer sbl-focus-ring"
          >
            Mostrar todos ({visibleAnnouncements.length})
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredAnnouncements.map((ann) => {
            const config = getTypeConfig(ann.type);
            const IconComp = config.icon;
            const isDirect = ann.target_type === 'student';

            return (
              <div
                key={ann.id}
                className="sbl-panel rounded-2xl sm:rounded-3xl p-4 sm:p-6 transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4 group"
              >
                <div className="flex items-start gap-3.5 sm:gap-4 flex-1 min-w-0">
                  {/* Ícono de Tipo de Aviso */}
                  <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl ${config.bg} ${config.text} flex items-center justify-center flex-shrink-0 mt-0.5 border ${config.border}`}>
                    <IconComp className="w-5 h-5" />
                  </div>

                  {/* Contenido */}
                  <div className="flex-1 min-w-0 space-y-2">
                    {/* Metadatos y Categoría */}
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md ${config.bg} ${config.text} border ${config.border}`}>
                        {config.label}
                      </span>

                      {ann.target_type === 'module' && (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md sbl-glass-subtle text-slate-700 dark:text-slate-200">
                          Módulo: {ann.target_id}
                        </span>
                      )}

                      {isTeacher && isDirect && (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423]">
                          Destinatario: {allUsers.find(u => u.id === ann.target_id)?.full_name || ann.target_id}
                        </span>
                      )}

                      {!isTeacher && isDirect && (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-600 text-white">
                          Exclusivo para ti
                        </span>
                      )}

                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider ml-auto sbl-tabular">
                        {formatDate(ann.created_at)}
                      </span>
                    </div>

                    <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                      {ann.title}
                    </h4>

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-normal whitespace-pre-line">
                      {ann.content}
                    </p>

                    <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-bold">
                      <span>Emisor: <strong className="text-slate-800 dark:text-slate-200">{ann.author}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Acción de eliminación para Docentes */}
                {isTeacher && (
                  <div className="flex justify-end self-end sm:self-start">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onDelete?.(ann.id);
                      }}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center sbl-card-inner text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:border-rose-500/40 rounded-xl transition-colors cursor-pointer sbl-focus-ring"
                      title="Eliminar comunicado"
                      aria-label="Eliminar comunicado"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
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

export default AnnouncementsSection;
