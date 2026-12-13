import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { TabType } from '../types';
import { SblCrestBadge } from './InstitutionalBanner';
import {
  ClipboardCheck,
  Video,
  CreditCard,
  MessageCircle,
  HeartHandshake,
  BookOpen,
  CheckCircle2,
  Compass,
  ArrowRight,
  ArrowLeft,
  X,
  QrCode,
  Play,
  Check,
  Send,
} from 'lucide-react';

interface StudentOnboardingGuideProps {
  userId?: string;
  studentType?: 'regular' | 'auditor' | 'graduate';
  yearLevel?: number;
  defaultCollapsed?: boolean;
  isStaffPreview?: boolean;
  onNavigate: (tab: TabType) => void;
}

interface GuideSlideItem {
  id: string;
  step: string;
  title: string;
  targetTab: TabType;
  ctaLabel: string;
  icon: React.ReactNode;
  lead: string;
  quickSteps: string[];
}

const STORAGE_KEY_PREFIX = 'sbl_student_onboarding_v2_';

const loadReviewedIds = (userId?: string): string[] => {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.reviewedIds) ? parsed.reviewedIds.map(String) : [];
  } catch {
    return [];
  }
};

const saveReviewedIds = (userId: string | undefined, reviewedIds: string[]) => {
  if (!userId) return;
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, JSON.stringify({ reviewedIds }));
  } catch {
    // Ignorar errores de almacenamiento local
  }
};

const StudentOnboardingGuide: React.FC<StudentOnboardingGuideProps> = ({
  userId,
  studentType = 'regular',
  yearLevel = 1,
  isStaffPreview = false,
  onNavigate,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [reviewedIds, setReviewedIds] = useState<string[]>(() => loadReviewedIds(userId));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  useEffect(() => {
    setReviewedIds(loadReviewedIds(userId));
  }, [userId]);

  const isExempt = studentType === 'auditor' || studentType === 'graduate';

  const slides: GuideSlideItem[] = useMemo(
    () => [
      {
        id: 'attendance',
        step: '01',
        title: 'Asistencia y Justificativos',
        targetTab: TabType.ATTENDANCE,
        ctaLabel: 'Ir a Asistencia',
        icon: <ClipboardCheck className="w-4 h-4" />,
        lead: 'Registra tu asistencia semanal con un escaneo rápido.',
        quickSteps: [
          'Escanea el código QR o abre el enlace enviado en clase.',
          'Si faltaste, justifica desde Asistencia o Solicitudes.',
        ],
      },
      {
        id: 'classes',
        step: '02',
        title: 'Clases Grabadas',
        targetTab: TabType.RECORDED_CLASSES,
        ctaLabel: 'Ver Clases',
        icon: <Video className="w-4 h-4" />,
        lead: `Accede a los videos de ${yearLevel}° Año y marca tu avance.`,
        quickSteps: [
          'Abre el módulo vigente y marca cada sesión vista.',
          'Retoma luego desde «Continuar donde quedaste».',
        ],
      },
      {
        id: 'payments',
        step: '03',
        title: 'Mensualidades y Pagos',
        targetTab: TabType.TRANSFER,
        ctaLabel: 'Ir a Tesorería',
        icon: <CreditCard className="w-4 h-4" />,
        lead: isExempt
          ? 'Tu modalidad figura exenta de cobros mensuales.'
          : 'Revisa tu semáforo de pagos y datos de transferencia.',
        quickSteps: isExempt
          ? [
              'Consulta aquí tu perfil financiero cuando lo necesites.',
              'Usa Solicitudes ante cualquier cambio de modalidad.',
            ]
          : [
              'Copia los datos bancarios en Pagos y Tesorería.',
              'Envía tu comprobante con nombre completo y mes.',
            ],
      },
      {
        id: 'chat',
        step: '04',
        title: 'Chat Grupal del Curso',
        targetTab: TabType.COMMUNITY,
        ctaLabel: 'Abrir Chat',
        icon: <MessageCircle className="w-4 h-4" />,
        lead: 'Conversa en vivo con compañeros y docentes de tu año.',
        quickSteps: [
          'Toca «Chat» abajo y elige tu sala o el Muro General.',
          'Adjunta archivos, vota en encuestas y usa @Nombre.',
        ],
      },
      {
        id: 'prayer',
        step: '05',
        title: 'Muro Vivo de Oración',
        targetTab: TabType.PRAYER_WALL,
        ctaLabel: 'Ir al Muro',
        icon: <HeartHandshake className="w-4 h-4" />,
        lead: 'Un espacio sereno separado del chat para interceder juntos.',
        quickSteps: [
          'Publica una petición (pública o anónima) con un clic.',
          'Presiona «Orar por esto» para acompañar a tu curso.',
        ],
      },
      {
        id: 'bible',
        step: '06',
        title: 'Biblia y Plan de Lectura',
        targetTab: TabType.BIBLE,
        ctaLabel: 'Abrir Biblia',
        icon: <BookOpen className="w-4 h-4" />,
        lead: 'Lee, subraya versículos y avanza en el Plan de tu módulo.',
        quickSteps: [
          'Toca cualquier versículo para resaltar o guardar notas.',
          'Marca capítulos leídos sincronizados en tu cuenta.',
        ],
      },
    ],
    [isExempt, yearLevel]
  );

  const reviewedSet = useMemo(() => new Set(reviewedIds), [reviewedIds]);

  const markAsReviewed = useCallback(
    (id: string) => {
      setReviewedIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        saveReviewedIds(userId, next);
        return next;
      });
    },
    [userId]
  );

  const openCarouselAt = (index: number) => {
    setDirection(1);
    setActiveIndex(index);
    setIsModalOpen(true);
    const target = slides[index];
    if (target) markAsReviewed(target.id);
  };

  const safeIndex = Math.min(activeIndex, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === slides.length - 1;

  const goNext = useCallback(() => {
    if (isLast) {
      setIsModalOpen(false);
      return;
    }
    const nextIdx = Math.min(slides.length - 1, safeIndex + 1);
    setDirection(1);
    setActiveIndex(nextIdx);
    if (slides[nextIdx]) markAsReviewed(slides[nextIdx].id);
  }, [isLast, safeIndex, slides, markAsReviewed]);

  const goPrev = useCallback(() => {
    if (isFirst) return;
    const prevIdx = Math.max(0, safeIndex - 1);
    setDirection(-1);
    setActiveIndex(prevIdx);
  }, [isFirst, safeIndex]);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsModalOpen(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isModalOpen, goNext, goPrev]);

  const renderSlidePreview = (slideId: string) => {
    switch (slideId) {
      case 'attendance':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-4">
            <div className="rounded-2xl bg-white/[0.09] border border-emerald-400/35 p-5 flex items-center justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                  Clase Semanal en Vivo
                </p>
                <p className="text-base font-extrabold text-white">Escanea el QR de Asistencia</p>
                <p className="text-xs text-sky-100/80 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-300" /> Se guarda directo en tu historial
                </p>
              </div>
              <div className="w-16 h-16 rounded-2xl bg-white text-[#041423] flex items-center justify-center shrink-0 shadow-lg">
                <QrCode className="w-11 h-11" />
              </div>
            </div>
          </div>
        );

      case 'classes':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-4">
            <div className="rounded-2xl bg-white/[0.09] border border-[#fad02c]/35 p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#fad02c] text-[#041423] flex items-center justify-center shrink-0">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#fad02c]">
                      {yearLevel}° Año · Módulo Activo
                    </p>
                    <p className="text-sm sm:text-base font-extrabold text-white">
                      Tu progreso sincronizado
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-extrabold text-emerald-300 tabular-nums">3/4</span>
              </div>
              <div className="h-2.5 rounded-full bg-white/12 overflow-hidden">
                <div className="h-full w-3/4 rounded-full bg-[#fad02c]" />
              </div>
            </div>
          </div>
        );

      case 'payments':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-4">
            <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">Semáforo Financiero</span>
                <span className="text-[11px] font-extrabold text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isExempt ? 'Exento' : 'Al día'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] font-bold text-center">
                <div className="rounded-xl py-2.5 bg-emerald-500/20 border border-emerald-400/35 text-emerald-200">
                  Matrícula ✓
                </div>
                <div className="rounded-xl py-2.5 bg-emerald-500/20 border border-emerald-400/35 text-emerald-200">
                  Mensual ✓
                </div>
                <div className="rounded-xl py-2.5 bg-white/10 border border-white/15 text-sky-100">
                  Tesorería →
                </div>
              </div>
            </div>
          </div>
        );

      case 'chat':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-3">
            <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-3">
              <div className="rounded-xl bg-white/10 p-3 max-w-[85%]">
                <p className="text-[10px] font-bold text-[#fad02c]">Compañero · {yearLevel}° Año</p>
                <p className="text-xs text-white mt-0.5">¿Alguien tiene la lectura para el lunes?</p>
              </div>
              <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/30 p-3 max-w-[85%] ml-auto flex items-center justify-between gap-2">
                <p className="text-xs text-emerald-50 font-semibold">¡Aquí la comparto en el chat!</p>
                <Send className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              </div>
            </div>
          </div>
        );

      case 'prayer':
        return (
          <div className="w-full h-full flex flex-col justify-center">
            <div className="rounded-2xl bg-white/[0.09] border border-rose-300/30 p-5 space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-rose-300">
                Petición Compartida
              </p>
              <p className="font-serif italic text-base text-white">
                “Oremos por sabiduría en el estudio y por nuestras congregaciones locales.”
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-extrabold">
                <HeartHandshake className="w-3.5 h-3.5" />
                <span>Orando juntos</span>
              </div>
            </div>
          </div>
        );

      case 'bible':
      default:
        return (
          <div className="w-full h-full flex flex-col justify-center">
            <div className="rounded-2xl bg-white/[0.09] border border-cyan-300/30 p-5 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#fad02c]">
                <span>Plan de Lectura · Módulo Vigente</span>
                <BookOpen className="w-4 h-4" />
              </div>
              <p className="font-serif text-sm sm:text-base text-amber-50 bg-amber-400/20 border border-amber-300/40 rounded-xl p-3">
                “En el principio era el Verbo, y el Verbo era con Dios...”
              </p>
            </div>
          </div>
        );
    }
  };

  return (
    <>
      {/* Barra compacta en el Tablero (sin cajas largas ni texto aburrido) */}
      <section aria-label="Guía interactiva para conocer tu portal" className="order-0">
        <div className="sbl-panel rounded-2xl px-4 py-3.5 border border-cyan-500/25 dark:border-sky-300/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0 shadow-xs">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {isStaffPreview ? 'Guía Interactiva del Alumno' : '¿Nuevo en el Portal? Aprende en 1 minuto'}
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                Toca cualquier sección para abrir la tarjeta guiada ({reviewedSet.size}/{slides.length} vistas)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {slides.map((s, idx) => {
              const seen = reviewedSet.has(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openCarouselAt(idx)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer sbl-focus-ring border whitespace-nowrap ${
                    seen
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                      : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-cyan-500/45'
                  }`}
                >
                  {s.icon}
                  <span>{s.title.split(' ')[0]}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => openCarouselAt(0)}
              className="whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer sbl-focus-ring shadow-xs"
            >
              <span>Iniciar recorrido</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Modal de Tarjetas Grandes Didácticas (Pantalla Completa) */}
      {isModalOpen &&
        currentSlide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/85 dark:bg-[#020813]/92 backdrop-blur-xl flex items-center justify-center p-2 sm:p-5 lg:p-8 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-guide-carousel-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsModalOpen(false);
            }}
          >
            <div className="sbl-glass-strong rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-300/60 dark:border-sky-200/20">
              {/* Top Bar */}
              <header className="px-4 sm:px-7 py-3.5 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 shrink-0 sbl-glass-subtle">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SblCrestBadge sizeClass="w-7 h-8 shrink-0" alt="Escudo SBL" />
                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    Primeros Pasos en tu Portal
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                    {safeIndex + 1} / {slides.length}
                  </span>
                  {!isLast && (
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer sbl-focus-ring"
                    >
                      Saltar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    aria-label="Cerrar guía"
                    className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer sbl-focus-ring"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Contenido Animado */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-7 flex items-center">
                <AnimatePresence mode="wait" custom={direction}>
                  <motion.div
                    key={currentSlide.id}
                    custom={direction}
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: direction > 0 ? 28 : -28 }
                    }
                    animate={{ opacity: 1, x: 0 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: direction > 0 ? -28 : 28 }
                    }
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch"
                  >
                    <div className="md:col-span-6 sbl-band-dark rounded-2xl p-5 sm:p-6 text-white border border-white/12 shadow-lg min-h-[220px] flex flex-col justify-center">
                      {renderSlidePreview(currentSlide.id)}
                    </div>

                    <div className="md:col-span-6 flex flex-col justify-between gap-4 py-1">
                      <div className="space-y-3.5">
                        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-sky-700 dark:text-[#fad02c] font-mono tabular-nums">
                          Paso {currentSlide.step}
                        </p>
                        <h3
                          id="student-guide-carousel-title"
                          className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight"
                          style={{ textWrap: 'balance' }}
                        >
                          {currentSlide.title}
                        </h3>
                        <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                          {currentSlide.lead}
                        </p>

                        <ul className="space-y-2.5 pt-1">
                          {currentSlide.quickSteps.map((stepText, idx) => (
                            <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                              <span className="w-6 h-6 rounded-lg bg-sky-500/12 dark:bg-[#fad02c]/15 text-[#0a3352] dark:text-[#fad02c] flex items-center justify-center text-[11px] font-mono font-bold shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <span className="pt-0.5 leading-snug">{stepText}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate(currentSlide.targetTab);
                            setIsModalOpen(false);
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl sbl-card-inner hover:border-cyan-500/45 text-xs font-extrabold text-[#0a3352] dark:text-[#fad02c] cursor-pointer sbl-focus-ring"
                        >
                          <span>{currentSlide.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Footer con Atrás / Puntos / Siguiente */}
              <footer className="px-4 sm:px-7 py-3.5 border-t border-slate-200/70 dark:border-white/10 sbl-glass-subtle flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={isFirst}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 sbl-focus-ring ${
                    isFirst
                      ? 'opacity-35 cursor-not-allowed text-slate-500'
                      : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-500/40 cursor-pointer'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Atrás</span>
                </button>

                <div className="flex items-center gap-1.5">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Ir al paso ${idx + 1}`}
                      onClick={() => {
                        setDirection(idx > safeIndex ? 1 : -1);
                        setActiveIndex(idx);
                        markAsReviewed(s.id);
                      }}
                      className={`h-2.5 rounded-full transition-all cursor-pointer sbl-focus-ring ${
                        idx === safeIndex
                          ? 'w-7 bg-[#0a3352] dark:bg-[#fad02c]'
                          : 'w-2.5 bg-slate-300 dark:bg-white/25 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={goNext}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
                >
                  <span>{isLast ? 'Finalizar' : 'Siguiente'}</span>
                  {isLast ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
              </footer>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default StudentOnboardingGuide;
