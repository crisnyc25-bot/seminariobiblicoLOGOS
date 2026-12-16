import React from 'react';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { useSiteCmsConfig } from '../services/settingsService';

export const SBL_CREST_LOGO_PATH = '/assets/aistudio/Logo_icono_2_89414cb9.png';
export const SBL_TRIPLE_LOGO_PATH = '/assets/aistudio/Logo_icono_8161888f.png';

interface InstitutionalBannerProps {
  variant?: 'header' | 'hero' | 'modal';
  subtitle?: string;
  currentYear?: number;
  className?: string;
}

/**
 * Filigrana monumental fija del Escudo SBL detrás de toda la web.
 * En Estilo Tecnológico flota suavemente bajo las tarjetas Aurora Glass;
 * en Estilo Editorial permanece como marca de agua tipográfica sutil sobre el papel marfil.
 */
export const SblWatermarkBackground: React.FC = () => {
  const { isEditorial } = useVisualIdentity();

  if (isEditorial) {
    return (
      <div
        className="fixed inset-0 pointer-events-none overflow-hidden z-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <img
          src={SBL_CREST_LOGO_PATH}
          alt=""
          className="w-[min(110vw,640px)] sm:w-[min(76vw,740px)] lg:w-[min(48vw,740px)] h-auto object-contain select-none opacity-[0.024] invert"
          style={{
            maskImage: 'radial-gradient(ellipse 68% 68% at 50% 50%, black 26%, transparent 84%)',
            WebkitMaskImage: 'radial-gradient(ellipse 68% 68% at 50% 50%, black 26%, transparent 84%)',
          }}
          loading="eager"
        />
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 flex items-center justify-center"
      aria-hidden="true"
    >
      <img
        src={SBL_CREST_LOGO_PATH}
        alt=""
        className="w-[min(128vw,720px)] sm:w-[min(86vw,840px)] lg:w-[min(56vw,860px)] h-auto object-contain select-none opacity-[0.032] dark:opacity-[0.048] invert dark:invert-0 transition-opacity duration-500"
        style={{
          maskImage: 'radial-gradient(ellipse 70% 70% at 50% 50%, black 32%, transparent 88%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 70% at 50% 50%, black 32%, transparent 88%)',
        }}
        loading="eager"
      />
    </div>
  );
};

/**
 * Emblema compacto del Escudo SBL para barras y pies de página.
 */
export const SblCrestBadge: React.FC<{ sizeClass?: string; alt?: string }> = ({
  sizeClass = 'w-9 h-10 sm:w-11 sm:h-12',
  alt = 'Escudo Seminario Bíblico Logos',
}) => {
  const { isEditorial } = useVisualIdentity();

  if (isEditorial) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-[#182B3A] border border-[#A98B51]/65 p-1.5 flex items-center justify-center shrink-0 relative overflow-hidden`}
      >
        <img
          src={SBL_CREST_LOGO_PATH}
          alt={alt}
          className="relative z-10 w-full h-full object-contain select-none"
          loading="eager"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-gradient-to-br from-[#072238] via-[#0b385a] to-[#041426] border border-cyan-400/25 dark:border-sky-300/20 p-1.5 flex items-center justify-center shrink-0 shadow-[0_6px_18px_-6px_rgba(6,182,212,0.3)] relative overflow-hidden`}
    >
      <div
        className="absolute inset-0 pointer-events-none opacity-65"
        style={{
          background:
            'radial-gradient(circle at 25% 20%, rgba(56, 189, 248, 0.25), transparent 65%), radial-gradient(circle at 80% 85%, rgba(250, 208, 44, 0.16), transparent 60%)',
        }}
        aria-hidden="true"
      />
      <img
        src={SBL_CREST_LOGO_PATH}
        alt={alt}
        className="relative z-10 w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] select-none"
        loading="eager"
      />
    </div>
  );
};

/**
 * Composición Institucional dual: Aurora Glassmorphism (Tecnológico) y Sello Académico (Editorial).
 */
const InstitutionalBanner: React.FC<InstitutionalBannerProps> = ({
  variant = 'header',
  subtitle,
  currentYear = new Date().getFullYear(),
  className = '',
}) => {
  const { isEditorial } = useVisualIdentity();
  const cms = useSiteCmsConfig();
  const brand = cms.brand;
  const fullName = brand.institutionName || 'Seminario Bíblico Logos';
  const sloganText = brand.slogan || 'La Palabra a las personas, las personas al mundo';
  const foundedYear = brand.foundedYearLabel || '2020';
  const badgeLabel = brand.headerBadgeLabel || 'Misión SBL';
  const campusLabel = brand.heroCampusLabel || 'Comunidad SBL';
  const campusSubLabel = brand.heroCampusSubLabel || 'Campus Virtual';
  const splitMatch = fullName.match(/^(.*)\s+(Logos)$/i);
  const renderStyledTitle = () =>
    splitMatch ? (
      <>
        {splitMatch[1]}{' '}
        <span className="bg-gradient-to-r from-[#fad02c] via-amber-200 to-cyan-300 bg-clip-text text-transparent">
          {splitMatch[2]}
        </span>
      </>
    ) : (
      fullName
    );
  const renderModalStyledTitle = () =>
    splitMatch ? (
      <>
        {splitMatch[1]}{' '}
        <span className="bg-gradient-to-r from-[#fad02c] to-cyan-300 bg-clip-text text-transparent">
          {splitMatch[2]}
        </span>
      </>
    ) : (
      fullName
    );

  if (isEditorial) {
    if (variant === 'hero') {
      return (
        <div className={`relative z-10 flex flex-col justify-between h-full ${className}`}>
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#182B3A]/92 border border-[#A98B51]/50">
              <img
                src={SBL_CREST_LOGO_PATH}
                alt={`Escudo Oficial ${fullName}`}
                className="h-7 sm:h-8 w-auto object-contain shrink-0 select-none"
                loading="eager"
              />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A98B51] leading-tight">
                  {campusLabel}
                </p>
                <p className="text-[11px] font-medium text-[#F5F1E8] leading-tight">
                  {campusSubLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[160px] sm:min-h-[210px]" aria-hidden="true" />

          <div className="relative z-10 p-4 rounded-lg bg-[#182B3A]/95 border border-[#A98B51]/45">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="sbl-editorial-serif text-sm sm:text-base font-bold text-[#F5F1E8] tracking-tight">
                  {fullName}
                </p>
                <p className="sbl-editorial-serif italic text-xs sm:text-[13px] text-[#DEC798] leading-snug">
                  “{sloganText}”
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 sm:border-l border-[#A98B51]/35 sm:pl-3.5">
                <img
                  src={SBL_TRIPLE_LOGO_PATH}
                  alt="Insignia triple: La Palabra, Las Personas, El Mundo"
                  className="h-6 w-auto object-contain select-none"
                  loading="eager"
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (variant === 'modal') {
      return (
        <div className={`relative overflow-hidden ${className}`}>
          <div className="relative z-10 space-y-5">
            <div className="flex items-center gap-4">
              <img
                src={SBL_CREST_LOGO_PATH}
                alt={`Escudo ${fullName}`}
                className="h-16 sm:h-20 w-auto object-contain shrink-0 select-none"
                loading="eager"
              />

              <div className="min-w-0 space-y-1.5">
                <img
                  src={SBL_TRIPLE_LOGO_PATH}
                  alt="Insignia triple SBL"
                  className="h-5 w-auto object-contain select-none opacity-90"
                  loading="eager"
                />
                <div>
                  <p className="text-[10px] font-bold text-[#A98B51] tracking-[0.2em] uppercase">
                    {subtitle || brand.loginModalSubtitle || 'Portal Académico'}
                  </p>
                  <h2 className="sbl-editorial-serif text-xl sm:text-2xl font-bold text-[#F5F1E8] tracking-tight leading-tight mt-0.5">
                    {fullName}
                  </h2>
                </div>
              </div>
            </div>

            <p className="sbl-editorial-serif text-xs sm:text-sm text-[#DEC798] italic leading-snug pt-3.5 border-t border-[#A98B51]/35">
              “{sloganText}”
            </p>
          </div>
        </div>
      );
    }

    // Editorial variant: 'header'
    return (
      <div className={`w-full relative overflow-hidden bg-[#182B3A] border-b border-[#A98B51]/45 ${className}`}>
        <div className="w-full max-w-7xl mx-auto relative z-10 px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
          {/* Móvil (< md) */}
          <div className="md:hidden space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={SBL_CREST_LOGO_PATH}
                  alt={`Escudo ${fullName}`}
                  className="h-11 w-auto object-contain select-none shrink-0"
                  loading="eager"
                />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A98B51] leading-tight">
                    {subtitle || brand.headerTopSubtitle || `Portal Académico · ${foundedYear}`}
                  </p>
                  <h1 className="sbl-editorial-serif text-[18px] font-bold text-[#F5F1E8] tracking-tight leading-snug mt-0.5">
                    {fullName}
                  </h1>
                </div>
              </div>
              <img
                src={SBL_TRIPLE_LOGO_PATH}
                alt="Insignia triple: La Palabra, Las Personas, El Mundo"
                className="h-5 w-auto object-contain shrink-0 select-none"
                loading="eager"
              />
            </div>

            <p className="sbl-editorial-serif italic text-[13px] text-[#DEC798] leading-snug pt-2 border-t border-[#A98B51]/25">
              “{sloganText}”
            </p>
          </div>

          {/* Tablet y Desktop (md+) */}
          <div className="hidden md:flex items-center justify-between gap-6">
            <div className="flex items-center gap-5 min-w-0">
              <img
                src={SBL_CREST_LOGO_PATH}
                alt={`Escudo ${fullName}`}
                className="h-16 lg:h-[70px] w-auto object-contain select-none shrink-0"
                loading="eager"
              />

              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#A98B51]">
                  {subtitle || brand.headerTopSubtitle || `Fundado en ${foundedYear} · Formación Bíblica Online`}
                </p>
                <h1 className="sbl-editorial-serif text-2xl lg:text-3xl font-bold text-[#F5F1E8] tracking-tight leading-tight">
                  {fullName}
                </h1>
                <p className="sbl-editorial-serif italic text-sm lg:text-[15px] text-[#DEC798] leading-snug">
                  “{sloganText}”
                </p>
              </div>
            </div>

            <div className="flex items-center gap-5 shrink-0">
              <img
                src={SBL_TRIPLE_LOGO_PATH}
                alt="Insignia triple: La Palabra, Las Personas, El Mundo"
                className="h-8 lg:h-9 w-auto object-contain select-none"
                loading="eager"
              />
              <div className="hidden lg:block border-l border-[#A98B51]/35 pl-5 text-left">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#A98B51]">
                  {badgeLabel}
                </p>
                <p className="font-mono text-xs font-bold text-[#F5F1E8] whitespace-nowrap sbl-tabular mt-0.5">
                  {foundedYear} — {currentYear}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ESTILO TECNOLÓGICO ORIGINAL (AURORA GLASSMORPHISM — INTACTO)
  // ============================================================================

  if (variant === 'hero') {
    return (
      <div className={`relative z-10 flex flex-col justify-between h-full ${className}`}>
        {/* Filigrana sutil del Escudo impregnada sobre la escena */}
        <div
          className="absolute -right-10 sm:-right-14 -bottom-14 sm:-bottom-18 w-[76%] sm:w-[70%] max-w-[380px] pointer-events-none select-none z-0"
          aria-hidden="true"
        >
          <img
            src={SBL_CREST_LOGO_PATH}
            alt=""
            className="w-full h-auto object-contain opacity-[0.08] mix-blend-screen"
            style={{
              maskImage: 'radial-gradient(ellipse 75% 75% at 58% 58%, black 22%, transparent 86%)',
              WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 58% 58%, black 22%, transparent 86%)',
            }}
            loading="eager"
          />
        </div>

        {/* Cabecera sutil superior dentro del escenario Hero */}
        <div className="relative z-10 flex items-center justify-start gap-3">
          <div className="flex items-center gap-2.5 min-w-0 px-3 py-1.5 rounded-xl bg-[#041120]/55 backdrop-blur-md border border-white/12">
            <img
              src={SBL_CREST_LOGO_PATH}
              alt="Escudo Oficial Seminario Bíblico Logos"
              className="h-8 sm:h-9 w-auto object-contain shrink-0 drop-shadow-[0_4px_12px_rgba(56,189,248,0.4)] select-none"
              loading="eager"
            />
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#fad02c] leading-tight">
                {campusLabel}
              </p>
              <p className="text-[11px] font-semibold text-sky-100/90 truncate leading-tight">
                {campusSubLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Espacio visual para lucir la fotografía de estudio bíblico */}
        <div className="flex-1 min-h-[160px] sm:min-h-[210px]" aria-hidden="true" />

        {/* Franja inferior de cristal esmerilado con Logo Triple + Lema completo */}
        <div className="relative z-10 p-3.5 sm:p-4 rounded-2xl bg-[#041120]/72 backdrop-blur-md border border-white/18 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-white tracking-tight">
                {renderStyledTitle()}
              </p>
              <p className="font-serif italic text-xs sm:text-[13px] font-medium text-[#fad02c] leading-snug">
                “{sloganText}”
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 sm:border-l border-white/15 sm:pl-3.5">
              <img
                src={SBL_TRIPLE_LOGO_PATH}
                alt="Insignia triple: La Palabra, Las Personas, El Mundo"
                className="h-6 sm:h-7 w-auto object-contain select-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
                loading="eager"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'modal') {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        {/* Escudo cortado e impregnado en el fondo de la tarjeta Aurora del login */}
        <div
          className="absolute -right-10 -bottom-10 w-48 sm:w-56 pointer-events-none select-none z-0"
          aria-hidden="true"
        >
          <img
            src={SBL_CREST_LOGO_PATH}
            alt=""
            className="w-full h-auto object-contain opacity-[0.09] mix-blend-screen"
            style={{
              maskImage: 'radial-gradient(ellipse 75% 75% at 55% 55%, black 25%, transparent 85%)',
              WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 55% 55%, black 25%, transparent 85%)',
            }}
          />
        </div>

        <div className="relative z-10 space-y-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            <img
              src={SBL_CREST_LOGO_PATH}
              alt={`Escudo ${fullName}`}
              className="h-16 sm:h-20 w-auto object-contain shrink-0 drop-shadow-[0_6px_18px_rgba(56,189,248,0.35)] select-none"
              loading="eager"
            />

            <div className="min-w-0 space-y-1.5">
              <img
                src={SBL_TRIPLE_LOGO_PATH}
                alt="Insignia triple SBL"
                className="h-5 sm:h-6 w-auto object-contain select-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]"
                loading="eager"
              />
              <div>
                <p className="text-[10px] sm:text-[11px] font-bold text-[#fad02c] tracking-[0.2em] uppercase">
                  {subtitle || brand.loginModalSubtitle || 'Portal Académico'}
                </p>
                <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-tight mt-0.5">
                  {renderModalStyledTitle()}
                </h2>
              </div>
            </div>
          </div>

          <p className="font-serif text-xs sm:text-sm text-[#fad02c] italic leading-snug pt-3 border-t border-white/12">
            “{sloganText}”
          </p>
        </div>
      </div>
    );
  }

  // Variant: 'header' — Banner superior principal del portal (Header.tsx)
  return (
    <div
      className={`w-full relative overflow-hidden bg-gradient-to-b from-[#051628] via-[#082945] to-[#041323] dark:from-[#030b17] dark:via-[#061a31] dark:to-[#040e1c] shadow-lg border-b border-sky-300/15 ${className}`}
    >
      {/* Malla sutil de luz Aurora boreal */}
      <div
        className="absolute inset-0 pointer-events-none opacity-85"
        style={{
          background:
            'radial-gradient(ellipse 52% 90% at 12% 20%, rgba(6, 182, 212, 0.22) 0%, transparent 66%), radial-gradient(ellipse 44% 85% at 88% 20%, rgba(250, 208, 44, 0.13) 0%, transparent 64%), radial-gradient(ellipse 40% 60% at 50% 100%, rgba(14, 165, 233, 0.12) 0%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Filigrana gigante del Escudo SBL cortada a la mitad e impregnada en el fondo */}
      <div
        className="absolute -right-8 sm:right-2 md:right-8 -top-10 sm:-top-14 w-56 sm:w-72 md:w-80 pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <img
          src={SBL_CREST_LOGO_PATH}
          alt=""
          className="w-full h-auto object-contain opacity-[0.07] mix-blend-screen"
          style={{
            maskImage: 'radial-gradient(ellipse 75% 75% at 55% 48%, black 25%, transparent 86%)',
            WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 55% 48%, black 25%, transparent 86%)',
          }}
          loading="eager"
        />
      </div>

      {/* Composición Principal Responsive (sin recortes en móvil) */}
      <div className="w-full max-w-7xl mx-auto relative z-10 px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4">
        {/* Diseño Móvil (< md): Escudo + Nombre + Triple arriba, y lema completo a todo lo ancho debajo */}
        <div className="md:hidden space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0 flex items-center justify-center">
                <div
                  className="absolute -inset-1.5 rounded-full bg-cyan-400/20 blur-md pointer-events-none"
                  aria-hidden="true"
                />
                <img
                  src={SBL_CREST_LOGO_PATH}
                  alt="Escudo Seminario Bíblico Logos"
                  className="relative h-12 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)] select-none"
                  loading="eager"
                />
              </div>

              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-300/95 leading-tight">
                  {subtitle || brand.headerTopSubtitle || `Portal Académico · ${foundedYear}`}
                </p>
                <h1 className="text-[17px] sm:text-xl font-extrabold text-white tracking-tight leading-snug mt-0.5">
                  {renderStyledTitle()}
                </h1>
              </div>
            </div>

            <img
              src={SBL_TRIPLE_LOGO_PATH}
              alt="Insignia triple: La Palabra, Las Personas, El Mundo"
              className="h-5 w-auto object-contain shrink-0 select-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]"
              loading="eager"
            />
          </div>

          <p className="font-serif italic text-[13px] text-[#fad02c] leading-snug pt-1.5 border-t border-white/10">
            “{sloganText}”
          </p>
        </div>

        {/* Diseño Tablet & Desktop (md+) */}
        <div className="hidden md:flex items-center justify-between gap-6">
          {/* Izquierda: Escudo SBL nítido sin caja + Identidad Tipográfica completa */}
          <div className="flex items-center gap-5 min-w-0">
            <div className="relative shrink-0 flex items-center justify-center">
              <div
                className="absolute -inset-2 rounded-full bg-gradient-to-tr from-cyan-400/20 via-sky-400/10 to-[#fad02c]/15 blur-lg pointer-events-none"
                aria-hidden="true"
              />
              <img
                src={SBL_CREST_LOGO_PATH}
                alt={`Escudo ${fullName}`}
                className="relative h-16 lg:h-[74px] w-auto object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.5)] select-none"
                loading="eager"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300/95">
                {subtitle || brand.headerTopSubtitle || `Fundado en ${foundedYear} · Formación Bíblica Online`}
              </p>
              <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight leading-tight">
                {renderStyledTitle()}
              </h1>
              <p className="font-serif italic text-sm lg:text-[15px] text-[#fad02c] leading-snug">
                “{sloganText}”
              </p>
            </div>
          </div>

          {/* Derecha: Emblema Triple integrado directamente al diseño */}
          <div className="flex items-center gap-4 shrink-0">
            <img
              src={SBL_TRIPLE_LOGO_PATH}
              alt="Insignia triple: La Palabra, Las Personas, El Mundo"
              className="h-9 lg:h-10 w-auto object-contain select-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.4)]"
              loading="eager"
            />
            <div className="hidden lg:block border-l border-white/15 pl-4 text-left">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-sky-200/80">
                {badgeLabel}
              </p>
              <p className="text-xs font-bold text-white whitespace-nowrap sbl-tabular">
                {foundedYear} — {currentYear}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Línea Aurora Dorada */}
      <div className="sbl-gold-divider" aria-hidden="true"></div>
    </div>
  );
};

export default InstitutionalBanner;
