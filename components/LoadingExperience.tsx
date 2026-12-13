import React, { useEffect, useState } from 'react';
import { SblCrestBadge, SblWatermarkBackground } from './InstitutionalBanner';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';

const WAITING_PHRASES = [
  'Preparando el salón...',
  'Abriendo las Escrituras y apuntes...',
  'Alistando tu mesa de estudio...',
  'Organizando tus módulos y calificaciones...',
];

interface BookLoaderProps {
  phrases?: string[];
  compact?: boolean;
  subtitle?: string;
}

/**
 * Animación táctil de un libro abierto pasando páginas suavemente,
 * acompañada de mensajes de espera cálidos para el estudiante.
 */
export const BookPageTurnLoader: React.FC<BookLoaderProps> = ({
  phrases = WAITING_PHRASES,
  compact = false,
  subtitle,
}) => {
  const { isEditorial } = useVisualIdentity();
  const [phraseIdx, setPhraseIdx] = useState(0);

  useEffect(() => {
    if (phrases.length <= 1) return;
    const interval = setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % phrases.length);
    }, 3200);
    return () => clearInterval(interval);
  }, [phrases]);

  const currentPhrase = phrases[phraseIdx] || phrases[0];

  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 gap-4' : 'py-10 gap-5'
      }`}
      role="status"
      aria-live="polite"
    >
      {/* Libro abierto con páginas girando suavemente */}
      <div className={`sbl-book-stage ${compact ? 'scale-90' : ''}`} aria-hidden="true">
        <div className="sbl-book-cover">
          <div className="sbl-book-spine" />
          <div className="sbl-book-ribbon" />
          <div className="sbl-book-page sbl-book-page-left" />
          <div className="sbl-book-page sbl-book-page-right" />
          <div className="sbl-book-turning-page sbl-book-turn-1" />
          <div className="sbl-book-turning-page sbl-book-turn-2" />
          <div className="sbl-book-turning-page sbl-book-turn-3" />
        </div>
      </div>

      <div className="space-y-1.5 max-w-sm px-4">
        <p
          key={currentPhrase}
          className={`font-serif italic text-base sm:text-lg font-semibold animate-fade-in ${
            isEditorial ? 'text-[#182B3A]' : 'text-[#0a3352] dark:text-[#fad02c]'
          }`}
        >
          {currentPhrase}
        </p>
        {subtitle && (
          <p
            className={`text-xs font-bold uppercase tracking-[0.16em] ${
              isEditorial ? 'text-[#A98B51]' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};

/**
 * Pantalla completa inicial al autenticar o cargar la sesión del portal.
 */
export const FullscreenBookLoader: React.FC = () => {
  const { isEditorial } = useVisualIdentity();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center sbl-page-shell relative overflow-hidden px-6">
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        {!isEditorial && (
          <>
            <div className="sbl-aurora-ribbon-a absolute -top-32 -left-24 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-cyan-400/20 via-sky-500/12 to-transparent blur-3xl" />
            <div className="sbl-aurora-ribbon-b absolute bottom-0 -right-24 w-[30rem] h-[30rem] rounded-full bg-gradient-to-bl from-blue-500/16 via-teal-400/12 to-transparent blur-3xl" />
          </>
        )}
        <SblWatermarkBackground />
      </div>

      <div
        className={`relative z-10 px-8 py-10 sm:px-12 sm:py-12 max-w-md w-full flex flex-col items-center gap-4 ${
          isEditorial
            ? 'bg-[#FAF7F0] border border-[#DCD7CD] rounded-2xl shadow-[0_14px_34px_-10px_rgba(24,43,58,0.12)]'
            : 'sbl-glass-strong rounded-3xl shadow-2xl'
        }`}
      >
        <div className="flex items-center gap-3 mb-1">
          <SblCrestBadge sizeClass="w-10 h-11" alt="Escudo Seminario Bíblico Logos" />
          <div className="text-left">
            <p
              className={`text-xs font-extrabold uppercase tracking-[0.18em] ${
                isEditorial ? 'text-[#182B3A]' : 'text-cyan-800 dark:text-[#fad02c]'
              }`}
            >
              Seminario Bíblico Logos
            </p>
            <p
              className={`text-xs font-semibold ${
                isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Portal Académico
            </p>
          </div>
        </div>

        <BookPageTurnLoader subtitle="Iniciando tu sesión" />
      </div>
    </div>
  );
};

/**
 * Maquetado esqueleto (Skeleton) para carga de módulos o sincronización de datos académicos,
 * combinado con el indicador del libro preparando el salón.
 */
export const PortalSectionSkeleton: React.FC<{ label?: string }> = ({
  label = 'Preparando el salón...',
}) => (
  <div className="space-y-6 animate-fade-in" role="status" aria-live="polite">
    <div className="sbl-panel rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center">
      <BookPageTurnLoader compact phrases={[label, 'Acomodando las lecturas del módulo...']} />
    </div>

    {/* Esqueleto de tarjetas KPI */}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-hidden="true">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="sbl-panel rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded-md sbl-skeleton-bar" />
            <div className="h-9 w-9 rounded-xl sbl-skeleton-bar" />
          </div>
          <div className="h-8 w-16 rounded-lg sbl-skeleton-bar" />
          <div className="h-2.5 w-32 rounded-md sbl-skeleton-bar" />
        </div>
      ))}
    </div>

    {/* Esqueleto de contenido principal en dos columnas */}
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-hidden="true">
      <div className="lg:col-span-2 sbl-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/50 dark:border-white/10">
          <div className="h-5 w-44 rounded-lg sbl-skeleton-bar" />
          <div className="h-8 w-24 rounded-xl sbl-skeleton-bar" />
        </div>
        {[0, 1, 2].map((row) => (
          <div key={row} className="p-4 rounded-2xl sbl-card-inner flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-11 h-11 rounded-xl sbl-skeleton-bar shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-3.5 w-3/5 rounded-md sbl-skeleton-bar" />
                <div className="h-2.5 w-2/5 rounded-md sbl-skeleton-bar" />
              </div>
            </div>
            <div className="h-8 w-20 rounded-xl sbl-skeleton-bar shrink-0" />
          </div>
        ))}
      </div>

      <div className="sbl-panel rounded-3xl p-6 space-y-4">
        <div className="h-5 w-36 rounded-lg sbl-skeleton-bar" />
        <div className="h-28 w-full rounded-2xl sbl-skeleton-bar" />
        <div className="space-y-2.5 pt-2">
          <div className="h-3 w-full rounded-md sbl-skeleton-bar" />
          <div className="h-3 w-4/5 rounded-md sbl-skeleton-bar" />
          <div className="h-3 w-3/5 rounded-md sbl-skeleton-bar" />
        </div>
      </div>
    </div>
  </div>
);
