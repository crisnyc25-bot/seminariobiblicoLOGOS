
import React, { useEffect, useRef } from 'react';

interface PDFViewerModalProps {
  url: string;
  title: string;
  onClose: () => void;
}

const PDFViewerModal: React.FC<PDFViewerModalProps> = ({ url, title, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);

  // Store previously focused element and focus the close button on mount
  useEffect(() => {
    previouslyFocusedElementRef.current = document.activeElement as HTMLElement | null;
    
    // Focus the close button for accessibility
    const timer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);

    return () => {
      clearTimeout(timer);
      if (previouslyFocusedElementRef.current && typeof previouslyFocusedElementRef.current.focus === 'function') {
        previouslyFocusedElementRef.current.focus();
      }
    };
  }, []);

  // Prevent body scroll and handle keyboard events (Escape and focus trap)
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      // Focus trap within modal
      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length > 0) {
          const firstElement = focusableElements[0];
          const lastElement = focusableElements[focusableElements.length - 1];

          if (e.shiftKey && document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          } else if (!e.shiftKey && document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Format Drive URL to preview
  const getEmbedUrl = (rawUrl: string) => {
    const fileIdMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)\//);
    if (fileIdMatch && fileIdMatch[1]) {
      return `https://drive.google.com/file/d/${fileIdMatch[1]}/preview`;
    }
    return rawUrl;
  };

  return (
    <div 
      ref={modalRef}
      className="fixed inset-0 z-[99999] bg-slate-950/85 dark:bg-[#020813]/90 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 md:p-8 animate-fade-in touch-none sm:touch-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-viewer-title"
    >
      <div 
        className="sbl-glass-strong w-full h-[100dvh] max-h-[100dvh] sm:h-[90vh] sm:max-h-[90vh] sm:max-w-6xl rounded-none sm:rounded-3xl overflow-hidden flex flex-col animate-scale-up touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex justify-between items-center px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3 sm:pb-4 border-b border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-[#06182c]/80 backdrop-blur-md shrink-0">
          <div className="min-w-0 flex-1 pr-3">
            <h3 id="pdf-viewer-title" className="text-base sm:text-lg md:text-2xl font-black sbl-section-heading truncate">
              {title}
            </h3>
            <p className="text-[10px] sm:text-xs font-bold text-sky-700 dark:text-cyan-300 uppercase tracking-wider truncate">
              Visor Oficial de Documentos SBL
            </p>
          </div>
          <button 
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor de documento"
            title="Cerrar visor (Esc)"
            className="min-w-[44px] min-h-[44px] w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center rounded-full sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-all shrink-0 sbl-focus-ring cursor-pointer active:scale-95"
          >
            <i className="fa-solid fa-xmark text-lg sm:text-xl" aria-hidden="true"></i>
          </button>
        </div>
        
        {/* Document Frame */}
        <div className="flex-1 min-h-0 w-full relative bg-[#040c18]">
          <iframe 
            src={getEmbedUrl(url)} 
            className="w-full h-full border-none"
            title={title}
            allow="autoplay; encrypted-media; fullscreen"
          />
        </div>
        
        {/* Safe-Area Bottom Bar */}
        <div className="px-4 sm:px-6 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] bg-white/60 dark:bg-[#06182c]/80 border-t border-slate-200/70 dark:border-white/10 text-center flex items-center justify-center gap-2.5 shrink-0">
          <i className="fa-solid fa-circle-info text-sky-700 dark:text-cyan-300 text-sm" aria-hidden="true"></i>
          <p className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 truncate">
            Puedes navegar entre las páginas, hacer zoom y descargar desde las opciones internas del visor.
          </p>
        </div>
      </div>
    </div>
  );
};

export default PDFViewerModal;
