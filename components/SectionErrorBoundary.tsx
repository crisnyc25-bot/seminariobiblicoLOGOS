import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, Home, AlertTriangle } from 'lucide-react';

export interface SectionErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  onGoHome?: () => void;
}

export interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryCount: number;
}

export class SectionErrorBoundary extends Component<SectionErrorBoundaryProps, SectionErrorBoundaryState> {
  public override state: SectionErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    retryCount: 0
  };

  constructor(props: SectionErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): Partial<SectionErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error de renderizado'
    };
  }

  override componentDidCatch(error: Error, _errorInfo: ErrorInfo): void {
    // Sanitized logging: no PII, no secrets, no props
    const sanitizedName = error?.name || 'RenderError';
    const sanitizedMsg = error?.message 
      ? error.message.replace(/(key=[^&\s]+|token=[^&\s]+|[a-zA-Z0-9_-]{24,})/gi, '***')
      : 'Error inesperado en componente';

    console.error(`[SBL SectionErrorBoundary] ${sanitizedName}: ${sanitizedMsg}`);
  }

  override componentDidUpdate(prevProps: SectionErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        hasError: false,
        errorMessage: '',
        retryCount: 0
      });
    }
  }

  handleRetry = (): void => {
    const isDynamicImportError = /dynamically imported module|importing a module script|chunkloaderror|loading chunk/i.test(
      this.state.errorMessage
    );

    if (isDynamicImportError && this.state.retryCount >= 1 && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }

    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryCount: prev.retryCount + 1
    }));
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div 
          role="alert" 
          aria-live="assertive"
          className="sbl-panel rounded-3xl p-8 sm:p-12 text-center max-w-2xl mx-auto my-8 space-y-6 animate-fade-in"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-500/12 text-amber-600 dark:text-[#fad02c] border border-amber-500/25 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
              Módulo Temporalmente no Disponible
            </p>
            <h3 className="text-2xl font-black sbl-section-heading">
              Error al cargar la sección
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 font-medium max-w-md mx-auto">
              Ocurrió un problema inesperado al inicializar este módulo. Puedes intentar recargarlo o volver a la vista principal.
            </p>
          </div>

          <div className="sbl-gold-divider max-w-xs mx-auto opacity-60"></div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-6 py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all shadow-md active:scale-95 cursor-pointer sbl-focus-ring"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>REINTENTAR</span>
            </button>

            {this.props.onGoHome && (
              <button
                type="button"
                onClick={this.props.onGoHome}
                className="sbl-card-inner text-slate-700 dark:text-slate-200 px-6 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 hover:border-cyan-500/40 transition-all cursor-pointer sbl-focus-ring"
              >
                <Home className="w-4 h-4 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span>VOLVER A INICIO</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default SectionErrorBoundary;
