import React from 'react';
import { ArrowLeft, Home, BookOpen } from 'lucide-react';
import { SblCrestBadge, SblWatermarkBackground } from './InstitutionalBanner';

interface NotFoundPageProps {
  requestedPath: string;
  isAuthenticated?: boolean;
  onGoHome: () => void;
}

const NotFoundPage: React.FC<NotFoundPageProps> = ({
  requestedPath,
  isAuthenticated = false,
  onGoHome,
}) => {
  const handleGoBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      onGoHome();
    }
  };

  return (
    <div className="min-h-screen sbl-page-shell flex flex-col justify-between relative overflow-hidden px-4 py-8 sm:py-12">
      {/* Cortinas Aurora + Filigrana SBL */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div className="sbl-aurora-ribbon-a absolute -top-36 -left-24 w-[36rem] h-[36rem] rounded-full bg-gradient-to-br from-cyan-400/22 via-sky-500/14 to-transparent blur-3xl" />
        <div className="sbl-aurora-ribbon-b absolute bottom-0 -right-24 w-[34rem] h-[34rem] rounded-full bg-gradient-to-bl from-blue-500/18 via-teal-400/12 to-transparent blur-3xl" />
        <SblWatermarkBackground />
      </div>

      {/* Cabecera simple */}
      <header className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-3 text-left rounded-xl p-1 sbl-focus-ring cursor-pointer group"
        >
          <SblCrestBadge
            sizeClass="w-10 h-11 group-hover:scale-105 transition-transform"
            alt="Escudo Seminario Bíblico Logos"
          />
          <div>
            <span className="block font-extrabold text-sm sm:text-base text-slate-900 dark:text-white tracking-tight">
              Seminario Bíblico Logos
            </span>
            <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Portal Académico Institucional
            </span>
          </div>
        </button>
      </header>

      {/* Tarjeta Central 404 */}
      <main className="relative z-10 max-w-xl w-full mx-auto my-auto py-8">
        <div className="sbl-glass-strong rounded-3xl p-7 sm:p-10 text-center space-y-6 shadow-2xl animate-scale-up">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-lg">
            <BookOpen className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <p className="font-mono text-5xl sm:text-6xl font-bold tracking-tight text-[#0a3352] dark:text-[#fad02c] sbl-tabular">
              404
            </p>
            <h1
              className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Salón no encontrado
            </h1>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
              La dirección que intentaste abrir no existe o fue trasladada dentro del Seminario Bíblico Logos.
            </p>
          </div>

          <div className="sbl-card-inner rounded-2xl px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-300 break-all">
            Ruta solicitada: <span className="font-bold text-slate-900 dark:text-white">{requestedPath}</span>
          </div>

          <blockquote className="font-serif italic text-sm sm:text-base text-slate-700 dark:text-amber-200/90 px-2">
            “Lámpara es a mis pies tu palabra, y lumbrera a mi camino.”
            <span className="block not-italic text-xs font-sans font-bold text-slate-500 dark:text-slate-400 mt-1">
              Salmos 119:105
            </span>
          </blockquote>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoHome}
              className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-extrabold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>{isAuthenticated ? 'Volver a mi Portal' : 'Volver al Inicio'}</span>
            </button>

            <button
              type="button"
              onClick={handleGoBack}
              className="w-full sm:w-auto min-h-[46px] px-5 py-3 rounded-xl sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-500/40 font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Página anterior</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center text-xs font-semibold text-slate-600 dark:text-slate-400">
        Seminario Bíblico Logos · Formación Bíblica y Teológica
      </footer>
    </div>
  );
};

export default NotFoundPage;
