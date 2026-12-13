import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Settings,
  Sun,
  Sunset,
  Moon,
  Sparkles,
  HelpCircle,
  Download,
  RotateCcw,
  X,
  ChevronRight,
} from 'lucide-react';
import { AccessibilitySettingsContent } from './AccessibilityControls';
import { useAccessibility } from '../contexts/AccessibilityContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PushNotificationSettings } from './PushNotificationSettings';
import { ThemeMode, THEME_OPTIONS, getThemeMeta } from '../services/themeService';

interface SettingsHubButtonProps {
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  themeMode?: ThemeMode;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  showInstallApp?: boolean;
  onOpenUpdates?: () => void;
  onOpenHelp?: () => void;
  label?: string;
}

interface FloatingPos {
  isMobile: boolean;
  top: number;
  left: number;
  width: number;
}

const SettingsHubButton: React.FC<SettingsHubButtonProps> = ({
  isDarkMode,
  onToggleDarkMode,
  themeMode,
  onChangeThemeMode,
  showInstallApp = false,
  onOpenUpdates,
  onOpenHelp,
  label = 'Configuración',
}) => {
  const effectiveThemeMode: ThemeMode = themeMode || (isDarkMode === false ? 'light' : 'dark');
  const activeThemeMeta = getThemeMeta(effectiveThemeMode);
  const handleSelectTheme = (mode: ThemeMode) => {
    if (onChangeThemeMode) {
      onChangeThemeMode(mode);
    } else if (onToggleDarkMode) {
      if ((mode === 'light') !== (isDarkMode === false)) {
        onToggleDarkMode();
      }
    }
  };
  const { hasActiveCustomizations, resetPrefs } = useAccessibility();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [isOpen, setIsOpen] = useState(false);
  const [installHint, setInstallHint] = useState<string | null>(null);
  const [floatingPos, setFloatingPos] = useState<FloatingPos>({
    isMobile: false,
    top: 80,
    left: 16,
    width: 356,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640) {
      setFloatingPos({
        isMobile: true,
        top: 0,
        left: 0,
        width: Math.min(390, vw - 24),
      });
      return;
    }

    const panelWidth = 356;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const clampedLeft = Math.max(12, Math.min(rect.right - panelWidth, vw - panelWidth - 12));
    const maxTop = Math.max(16, vh - 560);
    const top = Math.min(rect.bottom + 8, maxTop);

    setFloatingPos({
      isMobile: false,
      top,
      left: clampedLeft,
      width: panelWidth,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  const handleInstallClick = async () => {
    setInstallHint(null);
    if (isInstallable) {
      try {
        const accepted = await install();
        if (accepted) {
          setIsOpen(false);
          return;
        }
      } catch {
        // Mostrar guía breve abajo
      }
    }
    setInstallHint(
      'En Chrome/Edge toca el menú del navegador y elige «Instalar aplicación». En iPhone Safari toca Compartir → «Agregar a inicio».'
    );
  };

  const panelBody = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={floatingPos.isMobile ? 'true' : undefined}
      aria-label="Configuración y herramientas visuales"
      style={
        floatingPos.isMobile
          ? { width: floatingPos.width }
          : {
              position: 'fixed',
              top: floatingPos.top,
              left: floatingPos.left,
              width: floatingPos.width,
            }
      }
      className="rounded-2xl sbl-glass-strong p-4 shadow-2xl z-[100001] space-y-4 animate-scale-up border border-slate-300/60 dark:border-sky-200/20 max-h-[86dvh] overflow-y-auto"
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2.5 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Settings className="w-4 h-4 text-[#0a3352] dark:text-[#fad02c] shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white truncate">
            Configuración y Lectura
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {hasActiveCustomizations && (
            <button
              type="button"
              onClick={resetPrefs}
              className="text-[11px] font-bold text-sky-700 dark:text-[#fad02c] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restablecer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Cerrar configuración"
            className="w-7 h-7 rounded-lg sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Apariencia y utilidades concentradas */}
      {(onChangeThemeMode || onToggleDarkMode || onOpenUpdates || onOpenHelp || (showInstallApp && !isInstalled)) && (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Apariencia y Utilidades
          </p>

          <div className="grid grid-cols-1 gap-1.5">
            {(onChangeThemeMode || onToggleDarkMode) && (
              <div className="w-full p-2.5 rounded-xl sbl-card-inner space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {effectiveThemeMode === 'light' ? (
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : effectiveThemeMode === 'sunset' ? (
                      <Sunset className="w-4 h-4 text-orange-400 shrink-0" />
                    ) : (
                      <Moon className="w-4 h-4 text-sky-300 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        Tema visual
                      </p>
                      <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                        {activeThemeMeta.subtitle}
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Seleccionar modo de color"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {THEME_OPTIONS.map((option) => {
                    const isActive = effectiveThemeMode === option.id;
                    const Icon =
                      option.id === 'light'
                        ? Sun
                        : option.id === 'sunset'
                          ? Sunset
                          : Moon;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleSelectTheme(option.id)}
                        className={`px-2 py-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0 border ${
                          isActive
                            ? option.id === 'sunset'
                              ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white border-amber-300/60 shadow-sm'
                              : option.id === 'light'
                                ? 'bg-[#0a3352] text-white border-[#0a3352] shadow-sm'
                                : 'bg-[#fad02c] text-[#040c18] border-amber-300/60 shadow-sm'
                            : 'sbl-glass-subtle text-slate-700 dark:text-slate-200 hover:border-amber-400/40'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{option.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showInstallApp && !isInstalled && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Download className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Instalar aplicación
                    </p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400">
                      Acceso directo en celular o computador
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            {installHint && (
              <p className="text-[11px] leading-snug text-sky-900 dark:text-cyan-100 bg-sky-500/10 border border-sky-500/25 rounded-xl p-2.5">
                {installHint}
              </p>
            )}

            {onOpenUpdates && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenUpdates();
                }}
                className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-emerald-500/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Novedades Portal 2.0
                    </p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400">
                      Recorrido guiado por las nuevas herramientas
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            {onOpenHelp && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenHelp();
                }}
                className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-amber-500/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <HelpCircle className="w-4 h-4 text-[#0a3352] dark:text-[#fad02c] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      ¿Cómo funciona?
                    </p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400">
                      Manual y guía rápida de herramientas
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Notificaciones Push PWA */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-white/10">
        <PushNotificationSettings compact />
      </div>

      {/* Opciones de lectura y accesibilidad */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-white/10">
        <AccessibilitySettingsContent />
      </div>
    </div>
  );

  return (
    <div className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Abrir configuración y controles de lectura"
        title="Configuración, tema y tamaño de letra"
        className={`relative h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-xl sbl-card-inner flex items-center justify-center gap-1.5 text-xs font-bold transition-all cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0 ${
          isOpen || hasActiveCustomizations
            ? 'border-cyan-500/50 text-[#0a3352] dark:text-[#fad02c]'
            : 'text-slate-800 dark:text-slate-100 hover:border-cyan-500/40'
        }`}
      >
        <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{label}</span>
        {hasActiveCustomizations && (
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-cyan-500 dark:bg-[#fad02c] shrink-0"
          />
        )}
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          floatingPos.isMobile ? (
            <div
              className="fixed inset-0 z-[100000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in"
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsOpen(false);
              }}
            >
              {panelBody}
            </div>
          ) : (
            panelBody
          ),
          document.body
        )}
    </div>
  );
};

export default SettingsHubButton;
