import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  X,
  WifiOff,
  MonitorDown,
  MoreVertical,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { usePWAInstall, useOnlineStatus, InstallPlatform } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'header' | 'bar' | 'hero';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant,
}) => {
  const { isInstallable, isInstalled, isInIframe, platform, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [selectedGuideTab, setSelectedGuideTab] = useState<InstallPlatform>(platform);
  const [isPrompting, setIsPrompting] = useState(false);

  const resolvedVariant = variant || (compact ? 'header' : 'bar');

  useEffect(() => {
    setSelectedGuideTab(platform);
  }, [platform]);

  useEffect(() => {
    if (!showGuideModal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuideModal(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showGuideModal]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setIsPrompting(true);
      try {
        const accepted = await install();
        if (!accepted) {
          setShowGuideModal(true);
        }
      } catch {
        setShowGuideModal(true);
      } finally {
        setIsPrompting(false);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const buttonClasses =
    resolvedVariant === 'hero'
      ? 'min-h-[48px] px-6 py-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 dark:bg-cyan-400/15 dark:hover:bg-cyan-400/25 text-[#0a3352] dark:text-[#fad02c] border border-sky-600/30 dark:border-cyan-300/35 font-extrabold text-sm shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0'
      : resolvedVariant === 'header'
        ? 'min-h-[40px] sm:min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl sbl-card-inner text-[#0a3352] dark:text-[#fad02c] hover:border-cyan-500/45 font-extrabold text-xs transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0'
        : 'flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-sky-500/12 dark:bg-cyan-400/15 text-[#0a3352] dark:text-cyan-200 border border-sky-500/25 hover:border-cyan-500/45 font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0';

  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isPrompting}
        title={
          isInstallable
            ? 'Instalar Seminario Bíblico Logos con un clic'
            : 'Instalar Seminario Bíblico Logos como aplicación en tu dispositivo'
        }
        className={buttonClasses}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={resolvedVariant === 'header' ? 'hidden md:inline' : ''}>
          Instalar App
        </span>
        {resolvedVariant === 'header' && <span className="md:hidden">App</span>}
      </button>

      {showGuideModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] bg-slate-950/75 dark:bg-[#020812]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuideModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-3xl sbl-glass-strong p-6 shadow-2xl space-y-5 animate-scale-up">
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3
                      id="pwa-install-guide-title"
                      className="text-base font-black text-slate-900 dark:text-white leading-tight"
                    >
                      Instalar Portal SBL
                    </h3>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Acceso directo como app en tu pantalla de inicio
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Cerrar guía de instalación"
                  className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer sbl-focus-ring"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="p-3.5 rounded-2xl bg-sky-500/12 border border-sky-500/30 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-sky-100 leading-relaxed">
                    Estás viendo el portal dentro de una vista previa embebida. Ábrelo en una pestaña propia para habilitar la instalación directa con un clic:
                  </p>
                  <a
                    href={currentHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center justify-center gap-2 hover:opacity-95 transition-opacity sbl-focus-ring"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Abrir en pestaña directa para instalar</span>
                  </a>
                </div>
              )}

              {/* Selector de Dispositivo */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl sbl-card-inner" role="tablist" aria-label="Tipo de dispositivo">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedGuideTab === 'android'}
                  onClick={() => setSelectedGuideTab('android')}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedGuideTab === 'android'
                      ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  Android
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedGuideTab === 'ios'}
                  onClick={() => setSelectedGuideTab('ios')}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedGuideTab === 'ios'
                      ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  iPhone / iPad
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedGuideTab === 'desktop'}
                  onClick={() => setSelectedGuideTab('desktop')}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedGuideTab === 'desktop'
                      ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  Computador
                </button>
              </div>

              {selectedGuideTab === 'android' && (
                <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <MoreVertical className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                    <span>
                      1. Abre este sitio en <strong>Google Chrome</strong> y toca el menú de tres puntos arriba a la derecha.
                    </span>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <Download className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0 mt-0.5" />
                    <span>
                      2. Selecciona <strong>Instalar aplicación</strong> (o <em>Agregar a la pantalla principal</em>) y confirma.
                    </span>
                  </div>
                </div>
              )}

              {selectedGuideTab === 'ios' && (
                <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <Share className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                    <span>
                      1. Abre este portal en <strong>Safari</strong> y toca el botón <strong>Compartir</strong> en la barra inferior.
                    </span>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <PlusSquare className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0 mt-0.5" />
                    <span>
                      2. Desliza hacia abajo y elige <strong>Agregar a inicio</strong>, luego toca <strong>Agregar</strong>.
                    </span>
                  </div>
                </div>
              )}

              {selectedGuideTab === 'desktop' && (
                <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <MonitorDown className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                    <span>
                      1. En <strong>Chrome</strong> o <strong>Edge</strong>, haz clic en el ícono de <strong>Instalar</strong> al final de la barra de direcciones.
                    </span>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-2xl sbl-card-inner">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      2. También puedes abrir el menú del navegador y elegir <strong>Guardar y compartir → Instalar Seminario Bíblico Logos</strong>.
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-3 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider cursor-pointer sbl-focus-ring"
              >
                Entendido
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 z-[9998] flex items-center gap-2 rounded-xl bg-amber-600/95 backdrop-blur-md px-3.5 py-2 text-xs font-bold text-white shadow-xl border border-amber-300/40 animate-fade-in"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Sin conexión — Mostrando datos en caché</span>
    </div>
  );
};
