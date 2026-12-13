import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Accessibility, RotateCcw, Eye, Type, AlignJustify, Sparkles, Check, X } from 'lucide-react';
import { useAccessibility, FontScale } from '../contexts/AccessibilityContext';

interface AccessibilityControlsProps {
  compact?: boolean;
  align?: 'left' | 'right';
}

const FONT_OPTIONS: Array<{ id: FontScale; label: string; sample: string }> = [
  { id: 'xsmall', label: 'Mínima', sample: 'A--' },
  { id: 'small', label: 'Chica', sample: 'A-' },
  { id: 'normal', label: 'Normal', sample: 'A' },
  { id: 'large', label: 'Grande', sample: 'A+' },
  { id: 'xlarge', label: 'Máxima', sample: 'A++' },
];

export const AccessibilitySettingsContent: React.FC = () => {
  const { prefs, setFontScale, togglePref } = useAccessibility();

  return (
    <div className="space-y-3.5">
      {/* Tamaño de texto (5 niveles desde Mínima hasta Máxima) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <Type className="w-3.5 h-3.5" />
          <span>Tamaño de letra</span>
        </p>
        <div className="grid grid-cols-5 gap-1 p-1 sbl-glass-subtle rounded-xl">
          {FONT_OPTIONS.map((opt) => {
            const active = prefs.fontScale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFontScale(opt.id)}
                className={`py-2 px-1 rounded-lg text-xs font-black transition-all cursor-pointer sbl-focus-ring flex flex-col items-center leading-tight ${
                  active
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <span className="text-[11px]">{opt.sample}</span>
                <span className="text-[9px] font-bold opacity-85 mt-0.5 truncate max-w-full">
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Toggles de comodidad */}
      <div className="space-y-2">
        <button
          type="button"
          role="switch"
          aria-checked={prefs.readingComfort}
          onClick={() => togglePref('readingComfort')}
          className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Eye className="w-4 h-4 text-amber-700 dark:text-[#fad02c] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Modo lectura cómoda</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">Fondo cálido suave para descansar la vista</p>
            </div>
          </div>
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
              prefs.readingComfort
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {prefs.readingComfort && <Check className="w-3.5 h-3.5" />}
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={prefs.highContrast}
          onClick={() => togglePref('highContrast')}
          className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Eye className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Alto contraste</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">Bordes definidos y texto más nítido</p>
            </div>
          </div>
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
              prefs.highContrast
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {prefs.highContrast && <Check className="w-3.5 h-3.5" />}
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={prefs.wideSpacing}
          onClick={() => togglePref('wideSpacing')}
          className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlignJustify className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Espaciado amplio</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">Mayor interlineado en textos y Biblia</p>
            </div>
          </div>
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
              prefs.wideSpacing
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {prefs.wideSpacing && <Check className="w-3.5 h-3.5" />}
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={prefs.reduceMotion}
          onClick={() => togglePref('reduceMotion')}
          className="w-full p-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3 text-left hover:border-cyan-500/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Reducir animaciones</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">Menos movimiento visual al navegar</p>
            </div>
          </div>
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
              prefs.reduceMotion
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {prefs.reduceMotion && <Check className="w-3.5 h-3.5" />}
          </span>
        </button>
      </div>
    </div>
  );
};

interface FloatingPos {
  isMobile: boolean;
  top: number;
  left: number;
  width: number;
}

const AccessibilityControls: React.FC<AccessibilityControlsProps> = ({
  compact = false,
  align = 'right',
}) => {
  const { resetPrefs, hasActiveCustomizations } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const [floatingPos, setFloatingPos] = useState<FloatingPos>({
    isMobile: false,
    top: 80,
    left: 16,
    width: 340,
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
        width: Math.min(380, vw - 24),
      });
      return;
    }

    const panelWidth = 340;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const rawLeft = align === 'right' ? rect.right - panelWidth : rect.left;
    const clampedLeft = Math.max(12, Math.min(rawLeft, vw - panelWidth - 12));
    const maxTop = Math.max(16, vh - 440);
    const top = Math.min(rect.bottom + 8, maxTop);

    setFloatingPos({
      isMobile: false,
      top,
      left: clampedLeft,
      width: panelWidth,
    });
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = buttonRef.current?.contains(target);
      const inPanel = panelRef.current?.contains(target);
      if (!inTrigger && !inPanel) {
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

  const panelContent = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={floatingPos.isMobile ? 'true' : undefined}
      aria-label="Ajustes de lectura y accesibilidad"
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
      className="rounded-2xl sbl-glass-strong p-4 shadow-2xl z-[100001] space-y-4 animate-scale-up border border-slate-300/60 dark:border-sky-200/20 max-h-[85dvh] overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2.5 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Accessibility className="w-4 h-4 text-[#0a3352] dark:text-[#fad02c] shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white truncate">
            Lectura y Accesibilidad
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
            aria-label="Cerrar controles de lectura"
            className="w-7 h-7 rounded-lg sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <AccessibilitySettingsContent />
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
        aria-label="Controles de lectura y accesibilidad"
        title="Controles de lectura y accesibilidad"
        className={`whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition-all cursor-pointer sbl-focus-ring rounded-xl sbl-card-inner font-bold text-xs ${
          compact ? 'h-9 sm:h-10 px-2.5 sm:px-3' : 'px-3.5 py-2.5'
        } ${
          hasActiveCustomizations || isOpen
            ? 'border-cyan-500/50 text-[#0a3352] dark:text-[#fad02c]'
            : 'text-slate-800 dark:text-slate-100 hover:border-cyan-500/40'
        }`}
      >
        <Accessibility className="w-4 h-4 shrink-0" aria-hidden="true" />
        {!compact && <span className="hidden sm:inline">Lectura</span>}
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
              {panelContent}
            </div>
          ) : (
            panelContent
          ),
          document.body
        )}
    </div>
  );
};

export default AccessibilityControls;
