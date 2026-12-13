import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../supabase';
import auroraHeroImg from '../src/assets/images/sbl_aurora_sanctuary_1795895756216.jpg';
import InstitutionalBanner, { SblCrestBadge, SblWatermarkBackground, SBL_CREST_LOGO_PATH, SBL_TRIPLE_LOGO_PATH } from './InstitutionalBanner';
import AdmissionModal from './AdmissionModal';
import { CookieConsentBanner, LegalDocumentsModal } from './CookieConsentAndLegal';
import { OfflineIndicator } from './PWAInstallButton';
import { loadInstitutionalSettings, useInstitutionalSettings } from '../services/settingsService';
import SettingsHubButton from './SettingsHubButton';
import { ThemeMode } from '../services/themeService';
import { PORTAL_VERSION } from '../config/academic';

interface PublicLandingProps {
  onLogin: (role: 'student' | 'teacher' | 'admin', name: string, id: string) => void;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  themeMode?: ThemeMode;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  isAuthenticatedPreview?: boolean;
  onReturnToPortal?: () => void;
  userDisplayName?: string;
}

interface CycleData {
  id: string;
  step: string;
  name: string;
  years: string;
  yearRange: [number, number];
  description: string;
  focus: string;
  subjectsByYear: {
    yearLabel: string;
    subjects: string[];
  }[];
}

const CURRICULUM_CYCLES: CycleData[] = [
  {
    id: 'ciclo-1',
    step: '01',
    name: 'Estudios Bíblicos',
    years: 'Años 1 y 2',
    yearRange: [1, 2],
    focus: 'Bases doctrinales e interpretación',
    description:
      'Fundamentos sólidos en interpretación bíblica, teología sistemática inicial y panorama completo del Antiguo y Nuevo Testamento.',
    subjectsByYear: [
      {
        yearLabel: '1° Año',
        subjects: ['Teología Sistemática', 'Hermenéutica', 'Pentateuco', 'Homilética'],
      },
      {
        yearLabel: '2° Año',
        subjects: ['Liderazgo Espiritual', 'Históricos', 'Evangelios Sinópticos', 'Ética Cristiana'],
      },
    ],
  },
  {
    id: 'ciclo-2',
    step: '02',
    name: 'Estudios Teológicos',
    years: 'Años 3 y 4',
    yearRange: [3, 4],
    focus: 'Profundización exegética y doctrinal',
    description:
      'Análisis exhaustivo de los escritos apostólicos, poéticos y proféticos junto a una comprensión contextual de las religiones comparadas.',
    subjectsByYear: [
      {
        yearLabel: '3° Año',
        subjects: ['Teología Juanina', 'Hechos', 'Libros Poéticos', 'Romanos y Gálatas'],
      },
      {
        yearLabel: '4° Año',
        subjects: ['1° y 2° Corintios', 'Libros Proféticos', 'Epístolas Paulinas I', 'Religiones Comparadas'],
      },
    ],
  },
  {
    id: 'ciclo-3',
    step: '03',
    name: 'Bachiller en Biblia y Teología',
    years: 'Años 5 y 6',
    yearRange: [5, 6],
    focus: 'Síntesis ministerial y apologética',
    description:
      'Madurez teológica y ministerial avanzada: predicación superior, escatología bíblica, historia eclesiástica y defensa de la fe.',
    subjectsByYear: [
      {
        yearLabel: '5° Año',
        subjects: ['Epístolas Paulinas II', 'Dinámicas de Grupos Pequeños', 'Hermenéutica II', 'Epístolas Universales'],
      },
      {
        yearLabel: '6° Año',
        subjects: ['Homilética II', 'Apocalipsis y Daniel', 'Historia de la Iglesia', 'Apologética'],
      },
    ],
  },
];

interface FounderProfile {
  name: string;
  role: string;
  bio: string;
  photo: string;
}

const FOUNDERS: FounderProfile[] = [
  {
    name: 'Dra. Estrella Solorza',
    role: 'Cofundadora · Profesora del Seminario',
    bio: 'Pastora en la región de La Araucanía, Chile. Cursó estudios en el IBN de Chile y en FATELA. Posee un doctorado de la Universidad de Dallas, Estados Unidos. Tiene un fuerte énfasis en el evangelismo y en el ministerio con niños.',
    photo: '/assets/aistudio/file_0000000026dc820eb12b99154c64c19b_491e1b5b.png',
  },
  {
    name: 'Pastor Cristóbal Yévenes',
    role: 'Cofundador · Profesor y Director',
    bio: 'Pastor en la Región Metropolitana de Santiago, Chile. Profesor y fundador del Seminario Bíblico Logos. Escritor y compositor.',
    photo: '/assets/aistudio/file_00000000ec10820eb601c852e16eae47_356ac2bb.png',
  },
  {
    name: 'Marco Montero',
    role: 'Cofundador · Profesor del Seminario',
    bio: 'Fundador del Seminario Bíblico Logos. Fiel servidor del evangelio de Jesucristo. Profesor del seminario.',
    photo: '/assets/aistudio/file_000000005dc0820e94b2fae7dbf59ca5_c97b0e3f.png',
  },
];

interface HistoryMilestone {
  year: string;
  badge?: string;
  title: string;
  detail: string;
  isFuture?: boolean;
}

const HISTORY_MILESTONES: HistoryMilestone[] = [
  {
    year: 'Mayo de 2020',
    title: 'Origen y lanzamiento del seminario',
    detail:
      'En medio de la pandemia, la Dra. Estrella Solorza, Marco Montero y el pastor Cristóbal Yévenes lanzaron el seminario en mayo de 2020, comenzando con miembros de distintas iglesias para preparar creyentes y líderes en sus comunidades locales.',
  },
  {
    year: '2022',
    title: 'Primera graduación en Estudios Bíblicos',
    detail:
      'Egresó la primera generación del ciclo de Estudios Bíblicos, consolidando al seminario como una instancia de enseñanza bíblica cercana, ordenada y confiable.',
  },
  {
    year: '2024',
    title: 'Segunda graduación en La Araucanía',
    detail:
      'Se celebró la segunda graduación, correspondiente a Estudios Teológicos, en la región de La Araucanía, incorporando también a nuevos estudiantes a la comunidad.',
  },
  {
    year: '2026',
    title: 'Inauguración de la plataforma digital',
    detail:
      'Se inauguró el Campus Virtual propio del seminario para acompañar las clases, resguardar las grabaciones y ordenar el recorrido académico de cada estudiante.',
  },
  {
    year: 'Principios de 2027',
    badge: 'Próximo hito previsto',
    title: 'Primera generación de Bachiller en Biblia y Teología',
    detail:
      'A principios de 2027 se llevará a cabo la graduación de la primera generación que obtiene este ciclo superior tras completar los seis años de formación.',
    isFuture: true,
  },
];

// Estructura interna preparada para incorporar testimonios verificados y autorizados en el futuro (no visible mientras permanezca vacía).
interface StudentTestimonial {
  id: string;
  studentName: string;
  cohortOrYear: string;
  quote: string;
  authorized: boolean;
}

const VERIFIED_TESTIMONIALS: StudentTestimonial[] = [];

interface CampusFeatureTab {
  id: 'classes' | 'bible' | 'card' | 'community';
  label: string;
  icon: string;
  kicker: string;
  title: string;
  description: string;
  highlights: string[];
}

const CAMPUS_PREVIEW_TABS: CampusFeatureTab[] = [
  {
    id: 'classes',
    label: 'Clases Grabadas',
    icon: 'fa-circle-play',
    kicker: 'Videoteca por Año y Módulo',
    title: 'Repasa cada sesión en vivo sin perder el ritmo',
    description:
      'Accede al catálogo ordenado por ciclo y asignatura, continúa donde quedaste y revisa tus sesiones anteriores en cualquier horario.',
    highlights: [
      'Acceso 24/7 ordenado por año académico (1° a 6° Año)',
      'Registro de clases vistas y reanudación de la última lección',
      'Disponibilidad continua tras cada sesión semanal en vivo',
    ],
  },
  {
    id: 'bible',
    label: 'Biblia de Estudio',
    icon: 'fa-book-bible',
    kicker: 'Lectura Exegética Integrada',
    title: 'Comparación paralela y búsqueda textual en línea',
    description:
      'Consulta múltiples versiones bíblicas lado a lado, guarda marcadores por estudio y toma notas personales sin salir del portal.',
    highlights: [
      'Modo lectura contínua y vista paralela entre traducciones',
      'Búsqueda rápida de pasajes, libros y palabras clave',
      'Cuaderno de apuntes y marcadores personales en la nube',
    ],
  },
  {
    id: 'card',
    label: 'Carnet y Notas',
    icon: 'fa-id-card',
    kicker: 'Identidad Estudiantil Digital',
    title: 'Carnet oficial con QR y Hoja de Vida Académica',
    description:
      'Descarga tu credencial digital verificable, revisa tus calificaciones por módulo, asistencia y avance curricular.',
    highlights: [
      'Credencial estudiantil descargable con código QR verificable',
      'Desglose claro de notas por módulo (escala 1.0 a 7.0)',
      'Registro de asistencia y envío directo de justificativos',
    ],
  },
  {
    id: 'community',
    label: 'Agenda y Chat',
    icon: 'fa-calendar-days',
    kicker: 'Comunidad y Notificaciones',
    title: 'Agenda real por nivel, chat fraterno y oración',
    description:
      'Visualiza fechas de clases y avisos de tu año, exporta eventos al calendario de tu celular y participa en el chat y muro de oración.',
    highlights: [
      'Calendario académico filtrable por nivel (1° a 6° Año)',
      'Exportación directa de eventos y alertas en dispositivo',
      'Muro vivo de oración y chat comunitario por curso',
    ],
  },
];

const PILLARS = [
  {
    num: '01',
    icon: 'fa-book-bible',
    title: 'Cristo y las Escrituras',
    text: 'Enseñanza arraigada en la fidelidad al texto bíblico y centrada en la persona y obra de Jesucristo.',
  },
  {
    num: '02',
    icon: 'fa-seedling',
    title: 'Formación Integral',
    text: 'Crecimiento armónico que une el estudio bíblico serio con la madurez espiritual, el carácter y el servicio.',
  },
  {
    num: '03',
    icon: 'fa-people-roof',
    title: 'Comunidad Cercana',
    text: 'Relación humana directa entre docentes y alumnos para aprender, preguntar y edificarse mutuamente.',
  },
  {
    num: '04',
    icon: 'fa-laptop-code',
    title: 'Servicio en la Iglesia Local',
    text: 'Preparación práctica y accesible pensada para fortalecer la labor en cada congregación.',
  },
];

interface MethodologyStep {
  step: string;
  icon: string;
  title: string;
  detail: string;
  highlight?: boolean;
}

const METHODOLOGY_STEPS: MethodologyStep[] = [
  {
    step: '01',
    icon: 'fa-video',
    title: 'Clases semanales en vivo por Zoom',
    detail:
      'Cada lunes, de 20:00 a 21:30 horas, nos reunimos en vivo mediante Zoom con exposición bíblica clara, diálogo y espacio para consultas.',
  },
  {
    step: '02',
    icon: 'fa-circle-play',
    title: 'Grabaciones disponibles para repasar',
    detail:
      'Todas las clases quedan grabadas en el Campus Virtual para que cada estudiante pueda revisarlas cuantas veces desee o ponerse al día.',
  },
  {
    step: '03',
    icon: 'fa-clipboard-check',
    title: 'Evaluaciones según la naturaleza de cada módulo',
    detail:
      'Algunos módulos contemplan trabajos o evaluaciones específicas, y en otros el desarrollo y la evaluación ocurren directamente durante las clases. Al concluir cada módulo se realiza su cierre evaluativo según el avance vigente del programa.',
  },
  {
    step: '04',
    icon: 'fa-chalkboard-user',
    title: 'Contacto directo con los profesores',
    detail:
      'Comunicación cercana y accesible con cada docente para resolver dudas bíblicas, orientar lecturas y acompañar el aprendizaje personal.',
    highlight: true,
  },
  {
    step: '05',
    icon: 'fa-hands-holding-child',
    title: 'Acompañamiento pastoral constante',
    detail:
      'Cuidado espiritual cercano más allá de lo académico: oración, escucha y guía pastoral para sostener tu vida cristiana y ministerio local.',
    highlight: true,
  },
];

const PublicLanding: React.FC<PublicLandingProps> = ({
  onLogin,
  isDarkMode,
  onToggleDarkMode,
  themeMode,
  onChangeThemeMode,
  isAuthenticatedPreview = false,
  onReturnToPortal,
  userDisplayName,
}) => {
  const effectiveThemeMode: ThemeMode = themeMode || (isDarkMode === false ? 'light' : 'dark');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isAdmissionModalOpen, setIsAdmissionModalOpen] = useState(false);
  const [admissionModalMode, setAdmissionModalMode] = useState<'apply' | 'status'>('apply');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('ciclo-1');
  const [showAllCurriculumCycles, setShowAllCurriculumCycles] = useState(false);
  const [activeCampusTab, setActiveCampusTab] = useState<CampusFeatureTab['id']>('classes');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<'cookies' | 'privacy' | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [isGeneratingCurriculumPdf, setIsGeneratingCurriculumPdf] = useState(false);
  const instSettings = useInstitutionalSettings();

  const modalContainerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const identifierInputRef = useRef<HTMLInputElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const currentYear = new Date().getFullYear();

  const formatCLP = (amount?: number | null) => {
    if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) return 'Consultar en secretaría';
    return new Intl.NumberFormat('es-CL', {
      style: 'currency',
      currency: 'CLP',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const faqItems = [
    {
      question: '¿Cómo funcionan las clases en línea y qué horario tienen?',
      answer:
        'Las clases se imparten 100% en vivo mediante Zoom los días lunes, de 20:00 a 21:30 horas. Cada módulo dura 8 semanas contínuas para profundizar en una asignatura con orden, y las grabaciones quedan disponibles en el Portal de Alumnos.',
    },
    {
      question: '¿Qué edad mínima y requisitos necesito para postular?',
      answer:
        'La edad mínima para ingresar es de 16 años y solo se requiere contar con conexión a internet. No es necesaria formación teológica previa para comenzar desde 1° Año; puedes postular desde «Postular en Línea» y consultar tu estado con tu RUT y correo.',
    },
    {
      question: '¿Cómo es la evaluación y el acompañamiento de los profesores?',
      answer:
        'Según la naturaleza de cada módulo, se realizan trabajos o evaluaciones específicas, o bien el desarrollo y la evaluación tienen lugar durante las clases. Además, contamos con contacto directo con los profesores y acompañamiento pastoral cercano a lo largo del proceso.',
    },
    {
      question: '¿Qué ocurre si falto a una clase en vivo?',
      answer:
        'Los alumnos pueden justificar sus inasistencias directamente desde el Portal de Alumnos y revisar la grabación completa de la sesión para mantenerse al día con la asignatura.',
    },
    {
      question: '¿Se pueden convalidar ramos de otro instituto o seminario?',
      answer:
        'Sí. Un alumno que provenga de otro instituto o seminario puede convalidar ramos presentando un certificado oficial que acredite las materias cursadas.',
    },
    {
      question: '¿Cuáles son los aranceles vigentes, el medio de pago y si existen becas?',
      answer: `Para el ciclo académico ${instSettings.academic_year || currentYear}, la matrícula anual vigente es de ${formatCLP(instSettings.enrollment_fee_clp)} y la mensualidad regular es de ${formatCLP(instSettings.monthly_fee_clp)} (${instSettings.billing_months_label || 'Marzo a Diciembre'}). No existen costos adicionales fuera de los publicados. El medio de pago es transferencia electrónica y no existen becas, ya que el valor es accesible para que todos puedan estudiar.`,
    },
    {
      question: '¿Cuánto dura el programa y qué validez tienen los títulos o certificados?',
      answer:
        'El plan de estudios completo comprende 6 años en 3 ciclos bianuales (24 módulos): Ciclo 1 Estudios Bíblicos (Años 1 y 2), Ciclo 2 Estudios Teológicos (Años 3 y 4) y Ciclo 3 Bachiller en Biblia y Teología (Años 5 y 6). Los títulos otorgados tienen validez interna ministerial, ya que en Chile no existe normativa estatal que regule los estudios bíblicos.',
    },
    {
      question: '¿Cuál es la diferencia entre Alumno Regular y Alumno Oyente / Libre?',
      answer:
        'El Alumno Regular cursa el programa con evaluaciones, registro de asistencia, calificaciones y certificación interna progresiva. El Alumno Oyente / Libre participa de las clases y recursos sin evaluaciones calificadas ni obligaciones arancelarias.',
    },
  ];

  const handleDownloadCurriculumPdf = async () => {
    if (isGeneratingCurriculumPdf) return;
    setIsGeneratingCurriculumPdf(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      // Banda superior institucional
      doc.setFillColor(10, 51, 82);
      doc.rect(0, 0, pageWidth, 38, 'F');
      doc.setFillColor(250, 208, 44);
      doc.rect(0, 38, pageWidth, 2, 'F');

      // Cargar escudo institucional
      try {
        const logoImg = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = SBL_CREST_LOGO_PATH;
        });
        if (logoImg) {
          doc.addImage(logoImg, 'PNG', 14, 6, 24, 26);
        }
      } catch {
        // Continuar sin imagen si falla carga
      }

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(17);
      doc.text('SEMINARIO BÍBLICO LOGOS', 44, 15);

      doc.setTextColor(250, 208, 44);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.text('“La Palabra a las personas, las personas al mundo”', 44, 22);

      doc.setTextColor(215, 232, 245);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Malla Curricular Oficial · 6 Años · 3 Ciclos · 24 Módulos · Ciclo ${instSettings.academic_year || currentYear}`,
        44,
        29
      );

      // Resumen metodológico
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Estructura Académica y Metodología', 14, 49);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(
        'Modalidad 100% Online en vivo vía Zoom · Lunes de 20:00 a 21:30 hrs · Módulos de 8 semanas contínuas.',
        14,
        55
      );
      doc.text(
        `Aranceles de referencia (${instSettings.academic_year || currentYear}): Matrícula ${formatCLP(instSettings.enrollment_fee_clp)} · Mensualidad ${formatCLP(instSettings.monthly_fee_clp)} (${instSettings.billing_months_label || 'Marzo a Diciembre'}).`,
        14,
        60
      );

      const tableRows: string[][] = [];
      for (const cycle of CURRICULUM_CYCLES) {
        for (const yg of cycle.subjectsByYear) {
          yg.subjects.forEach((subject, idx) => {
            tableRows.push([
              `${cycle.step}. ${cycle.name}`,
              yg.yearLabel,
              `Módulo 0${idx + 1}`,
              subject,
            ]);
          });
        }
      }

      autoTable(doc, {
        startY: 66,
        head: [['Ciclo Curricular', 'Nivel', 'Orden', 'Asignatura / Cátedra']],
        body: tableRows,
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2.8,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
        },
        headStyles: {
          fillColor: [10, 51, 82],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        alternateRowStyles: {
          fillColor: [241, 245, 249],
        },
        columnStyles: {
          0: { cellWidth: 54, fontStyle: 'bold' },
          1: { cellWidth: 24, halign: 'center' },
          2: { cellWidth: 24, halign: 'center' },
          3: { cellWidth: 'auto' },
        },
      });

      const finalY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : 265;
      if (finalY < 282) {
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(
          'Contacto Secretaría Académica: seminariobiblicop@gmail.com · WhatsApp +56 9 7176 5198 · Fundado en 2020',
          14,
          finalY
        );
      }

      doc.save('Malla_Curricular_Seminario_Biblico_Logos.pdf');
    } catch (err) {
      console.error('Error al generar PDF de Malla Curricular:', err);
    } finally {
      setIsGeneratingCurriculumPdf(false);
    }
  };

  useEffect(() => {
    loadInstitutionalSettings().catch(() => {});
    try {
      const savedEmail = localStorage.getItem('sbl_remember_email');
      if (savedEmail) {
        setIdentifier(savedEmail);
        setRememberMe(true);
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }, []);

  const openLoginModal = (triggerElement?: HTMLElement) => {
    if (isAuthenticatedPreview && onReturnToPortal) {
      onReturnToPortal();
      return;
    }
    lastTriggerRef.current = triggerElement || (document.activeElement as HTMLElement | null);
    setErrorMessage(null);
    setIsLoginModalOpen(true);
    setMobileMenuOpen(false);
  };

  const closeLoginModal = () => {
    setIsLoginModalOpen(false);
  };

  const identifierRef = useRef(identifier);
  identifierRef.current = identifier;
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isLoginModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const timer = setTimeout(() => {
        if (identifierRef.current) {
          passwordInputRef.current?.focus();
        } else {
          identifierInputRef.current?.focus();
        }
      }, 60);

      return () => {
        clearTimeout(timer);
        document.body.style.overflow = originalOverflow;
      };
    }

    const trigger = lastTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function' && document.body.contains(trigger)) {
      const restoreTimer = setTimeout(() => {
        trigger.focus({ preventScroll: true });
      }, 50);
      return () => clearTimeout(restoreTimer);
    }
    return undefined;
  }, [isLoginModalOpen]);

  useEffect(() => {
    if (!isLoginModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showHelpModal) {
          setShowHelpModal(false);
        } else {
          closeLoginModal();
        }
        return;
      }

      if (e.key === 'Tab' && modalContainerRef.current) {
        const focusableElements = modalContainerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLoginModalOpen, showHelpModal]);

  const handleCapsLockCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setIsCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setIsLoading(true);
    setErrorMessage(null);

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || !password) {
      setErrorMessage('Por favor, ingresa tu usuario y contraseña.');
      setIsLoading(false);
      return;
    }

    const email = cleanIdentifier.includes('@')
      ? cleanIdentifier.toLowerCase()
      : `${cleanIdentifier.toLowerCase()}@logos.cl`;

    try {
      if (rememberMe) {
        localStorage.setItem('sbl_remember_email', cleanIdentifier);
      } else {
        localStorage.removeItem('sbl_remember_email');
      }
    } catch {
      // Ignorar errores de almacenamiento
    }

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        const errStr = (authError.message || '').toLowerCase();
        if (
          errStr.includes('invalid login credentials') ||
          errStr.includes('invalid_grant') ||
          errStr.includes('invalid credentials')
        ) {
          setErrorMessage('No pudimos iniciar la sesión. Verifica tu usuario y contraseña e inténtalo nuevamente.');
        } else if (
          authError.name === 'AuthRetryableFetchError' ||
          authError.status === 503 ||
          errStr.includes('fetch') ||
          errStr.includes('network') ||
          errStr.includes('connection') ||
          errStr.includes('offline') ||
          errStr.includes('conexión') ||
          errStr.includes('unavailable')
        ) {
          setErrorMessage('No fue posible conectarse al portal. Revisa tu conexión e inténtalo nuevamente.');
        } else {
          setErrorMessage('No pudimos iniciar la sesión. Verifica tu usuario y contraseña e inténtalo nuevamente.');
        }
        setIsLoading(false);
        return;
      }

      if (authData.user) {
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id, role, full_name')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (profileError) {
          setErrorMessage('No fue posible conectarse al portal. Revisa tu conexión e inténtalo nuevamente.');
          await supabase.auth.signOut();
          setIsLoading(false);
          return;
        }

        if (!profile) {
          setErrorMessage('Acceso válido, pero no se encontró un perfil académico asignado. Contacta a secretaría.');
          await supabase.auth.signOut();
          setIsLoading(false);
          return;
        }

        const normalizedRole = ((profile.role || 'student').toLowerCase()) as 'student' | 'teacher' | 'admin';
        onLogin(normalizedRole, profile.full_name, authData.user.id);
      }
    } catch (err: any) {
      console.error('Error de autenticación:', err?.message || err);
      setErrorMessage('No fue posible conectarse al portal. Revisa tu conexión e inténtalo nuevamente.');
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignorar
      }
      setIsLoading(false);
    }
  };

  const currentCycle = CURRICULUM_CYCLES.find((c) => c.id === selectedCycleId) || CURRICULUM_CYCLES[0];

  return (
    <div className="min-h-screen sbl-page-shell flex flex-col justify-between antialiased selection:bg-[#fad02c] selection:text-[#040c18] relative overflow-x-clip">
      {/* Cortinas Aurora Ambientales + Filigrana Escudo SBL detrás de toda la web */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className={`sbl-aurora-ribbon-a absolute -top-40 -left-32 w-[42rem] h-[42rem] rounded-full blur-3xl ${
            effectiveThemeMode === 'sunset'
              ? 'bg-gradient-to-br from-orange-500/26 via-amber-400/16 to-transparent'
              : 'bg-gradient-to-br from-cyan-400/24 via-sky-500/14 to-transparent dark:from-cyan-400/26 dark:via-blue-600/18'
          }`}
        ></div>
        <div
          className={`sbl-aurora-ribbon-b absolute top-24 -right-32 w-[38rem] h-[38rem] rounded-full blur-3xl ${
            effectiveThemeMode === 'sunset'
              ? 'bg-gradient-to-bl from-rose-500/24 via-fuchsia-700/16 to-transparent'
              : 'bg-gradient-to-bl from-blue-500/18 via-teal-400/14 to-transparent dark:from-blue-600/24 dark:via-teal-400/16'
          }`}
        ></div>
        <div
          className={`absolute top-[55%] left-1/3 w-[32rem] h-[32rem] rounded-full blur-3xl ${
            effectiveThemeMode === 'sunset'
              ? 'bg-gradient-to-tr from-amber-400/16 via-rose-500/10 to-transparent'
              : 'bg-gradient-to-tr from-emerald-400/12 via-amber-400/8 to-transparent dark:from-emerald-500/12 dark:via-[#fad02c]/8'
          }`}
        ></div>
        <SblWatermarkBackground />
      </div>

      {/* ========================================================================= */}
      {/* 1. ENCABEZADO STICKY AURORA GLASS                                         */}
      {/* ========================================================================= */}
      <header className="sticky top-0 z-40 w-full sbl-glass-strong border-b border-slate-300/60 dark:border-sky-200/12 transition-colors overflow-x-clip">
        {isAuthenticatedPreview && onReturnToPortal && (
          <div className="bg-[#0a3352] dark:bg-[#071d33] border-b border-sky-300/20 px-3 sm:px-6 py-2">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 text-xs">
              <p className="text-sky-100 font-semibold truncate">
                <i className="fa-solid fa-eye text-[#fad02c] mr-1.5" aria-hidden="true"></i>
                Vista de presentación{userDisplayName ? ` · ${userDisplayName}` : ''}
              </p>
              <button
                type="button"
                onClick={onReturnToPortal}
                className="shrink-0 px-3 py-1 rounded-lg bg-[#fad02c] hover:bg-[#ffe066] text-[#040c18] font-black text-[11px] flex items-center gap-1.5 cursor-pointer sbl-focus-ring transition-all"
              >
                <i className="fa-solid fa-arrow-left text-[10px]" aria-hidden="true"></i>
                <span>Volver al Portal</span>
              </button>
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-[60px] sm:h-[74px] py-1.5 sm:py-0 flex items-center justify-between gap-2 sm:gap-4">
          {/* Identidad */}
          <a
            href="#"
            className="flex items-center gap-2 sm:gap-3 group rounded-xl p-0.5 sm:p-1 sbl-focus-ring min-w-0 flex-1 overflow-hidden lg:flex-none"
            aria-label="Seminario Bíblico Logos - Inicio"
          >
            <SblCrestBadge
              sizeClass="w-8 h-9 sm:w-10 sm:h-11 group-hover:scale-105 transition-transform shrink-0"
              alt="Insignia Seminario Bíblico Logos"
            />
            <div className="leading-tight min-w-0 flex-1">
              <span className="block font-extrabold text-[13px] sm:text-base text-slate-900 dark:text-white tracking-tight truncate">
                Seminario Bíblico Logos
              </span>
              <span className="hidden sm:block text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                Formación Bíblica y Teológica Online
              </span>
            </div>
          </a>

          {/* Navegación Desktop (una sola línea, concisa y sin cajas) */}
          <nav aria-label="Navegación principal institucional" className="hidden lg:flex items-center gap-1 xl:gap-2">
            <a
              href="#historia"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Historia
            </a>
            <a
              href="#quienes-somos"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Identidad
            </a>
            <a
              href="#campus-virtual"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Campus
            </a>
            <a
              href="#formacion"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Malla
            </a>
            <a
              href="#metodologia"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Metodología
            </a>
            <a
              href="#horarios-aranceles"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Aranceles
            </a>
            <a
              href="#comunidad-docente"
              className="whitespace-nowrap shrink-0 px-2.5 py-2 text-xs xl:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
            >
              Fundadores
            </a>
          </nav>

          {/* Acciones (limpias y concentradas) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SettingsHubButton
              isDarkMode={isDarkMode}
              onToggleDarkMode={onToggleDarkMode}
              themeMode={effectiveThemeMode}
              onChangeThemeMode={onChangeThemeMode}
              showInstallApp={false}
              label="Ajustes"
            />

            <button
              type="button"
              onClick={(e) => openLoginModal(e.currentTarget)}
              className="h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] font-extrabold text-xs sm:text-sm tracking-tight shadow-sm hover:shadow-md active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
            >
              <i
                className={`fa-solid ${isAuthenticatedPreview ? 'fa-arrow-left' : 'fa-right-to-bracket'} text-xs`}
                aria-hidden="true"
              ></i>
              {isAuthenticatedPreview ? (
                <>
                  <span className="sm:hidden">Portal</span>
                  <span className="hidden sm:inline">Volver al Portal</span>
                </>
              ) : (
                <>
                  <span className="sm:hidden">Ingresar</span>
                  <span className="hidden sm:inline">Ingresar al Portal</span>
                </>
              )}
            </button>

            <button
              type="button"
              id="mobile-menu-toggle-btn"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden h-9 w-9 sm:h-10 sm:w-10 rounded-xl sbl-card-inner text-slate-800 dark:text-slate-100 flex items-center justify-center transition-all sbl-focus-ring cursor-pointer shrink-0"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-menu"
              aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
              title={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            >
              <i className={`fa-solid ${mobileMenuOpen ? 'fa-xmark' : 'fa-bars'} text-base`} aria-hidden="true"></i>
            </button>
          </div>
        </div>

        {/* Menú Desplegable Móvil Aurora Glass */}
        {mobileMenuOpen && (
          <div
            id="mobile-navigation-menu"
            className="lg:hidden sbl-glass-strong border-t border-slate-300/60 dark:border-sky-200/12 px-4 py-4 space-y-1.5 animate-fade-in"
          >
            <a
              href="#historia"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-landmark text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Historia y Fundación
            </a>
            <a
              href="#quienes-somos"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-compass text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Identidad y Pilares
            </a>
            <a
              href="#campus-virtual"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-laptop text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Campus Virtual por dentro
            </a>
            <a
              href="#formacion"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-book-bible text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Malla Curricular
            </a>
            <a
              href="#metodologia"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-chalkboard-user text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Metodología
            </a>
            <a
              href="#horarios-aranceles"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-clock text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Horarios y Aranceles
            </a>
            <a
              href="#comunidad-docente"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-users text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Dirección y Comunidad
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-circle-question text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Preguntas Frecuentes
            </a>
            <a
              href="#inscripcion"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 rounded-xl font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-cyan-500/10 transition-colors"
            >
              <i className="fa-solid fa-envelope text-cyan-700 dark:text-[#fad02c] mr-2.5 w-5" aria-hidden="true"></i>
              Inscripción
            </a>
          </div>
        )}
      </header>

      {/* ========================================================================= */}
      {/* CUERPO PRINCIPAL DE LA PRESENTACIÓN                                       */}
      {/* ========================================================================= */}
      <main className="flex-grow relative z-10">
        {/* ======================================================================= */}
        {/* 2. HERO INSTITUCIONAL Y LLAMADO PRINCIPAL (CTA #1)                      */}
        {/* ======================================================================= */}
        <section
          aria-labelledby="hero-title"
          className="relative pt-8 sm:pt-14 pb-14 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
        >
          {/* Filigrana lateral cortada del Escudo integrada al fondo del Hero */}
          <div
            className="hidden sm:block absolute -right-14 lg:-right-20 top-2 w-[400px] lg:w-[540px] pointer-events-none select-none z-0"
            aria-hidden="true"
          >
            <img
              src={SBL_CREST_LOGO_PATH}
              alt=""
              className="w-full h-auto object-contain opacity-[0.03] dark:opacity-[0.048] invert dark:invert-0"
              style={{
                maskImage: 'radial-gradient(ellipse 72% 72% at 55% 50%, black 22%, transparent 86%)',
                WebkitMaskImage: 'radial-gradient(ellipse 72% 72% at 55% 50%, black 22%, transparent 86%)',
              }}
              loading="eager"
            />
          </div>

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Columna Izquierda: Tipografía Editorial + Lema + CTA #1 */}
            <div className="lg:col-span-6 space-y-6 text-left">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
                Formación Bíblica y Teológica · Fundado en 2020
              </p>

              <h1
                id="hero-title"
                className="text-4xl sm:text-5xl xl:text-[3.5rem] font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                Seminario Bíblico{' '}
                <span className="bg-gradient-to-r from-[#0a3352] via-cyan-700 to-blue-700 dark:from-[#fad02c] dark:via-sky-300 dark:to-cyan-300 bg-clip-text text-transparent">
                  Logos
                </span>
              </h1>

              {/* Bloque de Lema en Tipografía Serif sobre líneas editoriales */}
              <blockquote className="py-3.5 border-y border-cyan-600/25 dark:border-sky-300/20">
                <p className="font-serif text-lg sm:text-2xl font-semibold italic text-slate-900 dark:text-[#fad02c] leading-snug">
                  “La Palabra a las personas, las personas al mundo”
                </p>
              </blockquote>

              <p className="text-base sm:text-lg text-slate-700 dark:text-slate-200 leading-relaxed font-normal max-w-2xl">
                Una comunidad de formación cristocéntrica que prepara a creyentes y líderes para servir fielmente en sus iglesias locales, mediante enseñanza bíblica ordenada, contacto directo con sus profesores y acompañamiento pastoral cercano.
              </p>

              {/* CTAs principales (CTA #1 de la página) */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!isAuthenticatedPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdmissionModalMode('apply');
                      setIsAdmissionModalOpen(true);
                    }}
                    className="h-11 px-5 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] font-extrabold text-sm shadow-md hover:shadow-lg transition-all inline-flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-user-plus text-xs" aria-hidden="true"></i>
                    <span>Postular en Línea</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => openLoginModal(e.currentTarget)}
                  className={`h-11 px-5 rounded-xl font-extrabold text-sm transition-all inline-flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0 ${
                    isAuthenticatedPreview
                      ? 'bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] shadow-md'
                      : 'sbl-glass hover:border-cyan-600/45 dark:hover:border-sky-300/40 text-slate-900 dark:text-white'
                  }`}
                >
                  <i
                    className={`fa-solid ${isAuthenticatedPreview ? 'fa-arrow-left' : 'fa-right-to-bracket'} text-xs`}
                    aria-hidden="true"
                  ></i>
                  <span>{isAuthenticatedPreview ? 'Volver a mi Portal' : 'Ingresar al Portal'}</span>
                </button>
              </div>

              {/* Barra Tipográfica de Cifras Clave (sin pills) */}
              <dl className="pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 border-t border-slate-300/60 dark:border-sky-200/12">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Plan Curricular
                  </dt>
                  <dd className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                    6 Años · 3 Ciclos
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Malla Completa
                  </dt>
                  <dd className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                    24 Módulos
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Clases en Vivo
                  </dt>
                  <dd className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                    Lunes · 20:00 hrs
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Modalidad
                  </dt>
                  <dd className="text-lg sm:text-xl font-extrabold text-cyan-800 dark:text-[#fad02c] mt-0.5">
                    100% Online · Zoom
                  </dd>
                </div>
              </dl>
            </div>

            {/* Columna Derecha: Escena Real de Estudio Bíblico Online + Identidad SBL */}
            <div className="lg:col-span-6 sbl-rise-in">
              <div className="sbl-glass-strong rounded-3xl p-2 sm:p-3 relative overflow-hidden group shadow-2xl">
                <div className="rounded-2xl overflow-hidden relative min-h-[380px] sm:min-h-[450px] lg:h-[520px] bg-[#041020] flex flex-col justify-between p-5 sm:p-6">
                  <img
                    src="/assets/aistudio/1796500173940_cfee6714.jpg"
                    alt="Estudiante participando en clase bíblica en vivo de Seminario Bíblico Logos con Biblia y apuntes"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    loading="eager"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#040c18]/92 via-[#06182c]/22 to-[#040c18]/48 pointer-events-none"
                    aria-hidden="true"
                  />

                  <InstitutionalBanner
                    variant="hero"
                    currentYear={currentYear}
                    className="h-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 3. NUESTRA HISTORIA Y CAMINO (LIENZO ABIERTO EDITORIAL, 2020 — 2027)    */}
        {/* ======================================================================= */}
        <section
          id="historia"
          aria-labelledby="historia-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Fotografía Editorial de la Insignia Oficial SBL + Síntesis de Origen */}
            <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-5">
              <div className="sbl-photo-frame aspect-[4/5] max-h-[460px] w-full">
                <img
                  src="/assets/aistudio/1796491287650_5c089af5.jpg"
                  alt="Insignia oficial del Seminario Bíblico Logos con lema Verbum Hominibus, Homines Mundo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                  loading="lazy"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#040c18]/92 via-[#040c18]/20 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#fad02c]">
                    Emblema Institucional · Mayo 2020
                  </p>
                  <p className="font-serif italic text-sm sm:text-base text-white leading-snug">
                    Verbum Hominibus, Homines Mundo
                  </p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed pl-1">
                Nacido en tiempos de pandemia para sostener a hermanos de distintas congregaciones en el estudio profundo y ordenado de la Palabra.
              </p>
            </div>

            {/* Relato Histórico y Cronología Editorial Abierta sobre el Fondo */}
            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-4">
                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
                  Nuestra Historia
                </p>
                <h2
                  id="historia-title"
                  className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading leading-tight"
                >
                  Una obra iniciada en mayo de 2020 para servir a las iglesias
                </h2>
                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                  En medio de la pandemia, el Seminario Bíblico Logos fue{' '}
                  <strong className="text-slate-900 dark:text-white">
                    fundado en mayo de 2020 por la Dra. Estrella Solorza, Marco Montero y el Pastor Cristóbal Yévenes
                  </strong>
                  . Desde su primera clase reunió a miembros de distintas iglesias con una convicción sencilla y firme: capacitar creyentes y líderes para servir mejor en sus propias comunidades locales.
                </p>
              </div>

              {/* Línea de tiempo editorial abierta (sin cajas pesadas repetidas) */}
              <ol className="relative space-y-6 pl-7 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-gradient-to-b before:from-cyan-600/65 before:via-sky-500/45 to-[#fad02c]/70">
                {HISTORY_MILESTONES.map((milestone) => (
                  <li
                    key={milestone.year}
                    className="relative pb-6 border-b border-slate-300/45 dark:border-sky-200/10 last:border-b-0 last:pb-0"
                  >
                    <span
                      className={`absolute -left-[26px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#071a30] shadow-sm ${
                        milestone.isFuture
                          ? 'bg-[#fad02c]'
                          : 'bg-[#0a3352] dark:bg-cyan-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="font-mono text-xs sm:text-sm font-extrabold text-cyan-800 dark:text-[#fad02c] sbl-tabular">
                          {milestone.year}
                        </span>
                        {milestone.badge && (
                          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-800 dark:text-[#fad02c]">
                            · {milestone.badge}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                        {milestone.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {milestone.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 4. IDENTIDAD: POR QUÉ EXISTE SBL, SERVICIO, VISIÓN, MISIÓN Y PILARES    */}
        {/* ======================================================================= */}
        <section
          id="quienes-somos"
          aria-labelledby="quienes-somos-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          {/* Encabezado prominente centrado en el servicio cristiano */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end mb-12 sm:mb-14">
            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
                Identidad y Vocación
              </p>
              <h2
                id="quienes-somos-title"
                className="text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold sbl-section-heading leading-[1.12]"
              >
                Formación para servir a Dios y al prójimo
              </h2>
            </div>

            <div className="lg:col-span-5">
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                Existimos para acompañar a creyentes, servidores y líderes de habla hispana que desean profundizar en las Sagradas Escrituras sin desconectarse de la vida diaria y ministerial de su iglesia local.
              </p>
            </div>
          </div>

          {/* Visión & Misión en diálogo estructurado */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-14">
            <div className="lg:col-span-6 sbl-panel p-6 sm:p-8 rounded-3xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-300/50 dark:border-sky-200/10 pb-3.5">
                <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Nuestra Visión
                </h3>
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-cyan-800 dark:text-[#fad02c]">
                  Horizonte
                </span>
              </div>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                Ser una institución cristocéntrica, abierta a toda la Iglesia de Cristo, que entregue una enseñanza bíblica accesible, contínua, integral y de excelencia.
              </p>
            </div>

            <div className="lg:col-span-6 sbl-panel p-6 sm:p-8 rounded-3xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-300/50 dark:border-sky-200/10 pb-3.5">
                <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Nuestra Misión
                </h3>
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-cyan-800 dark:text-[#fad02c]">
                  Propósito
                </span>
              </div>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                Ofrecer un espacio de aprendizaje y formación cristiana que favorezca el desarrollo personal, espiritual y ministerial, mediante una relación cercana entre docentes y estudiantes para edificar el servicio en la iglesia local.
              </p>
            </div>
          </div>

          {/* 4 Pilares arquitectónicos abiertos (filete superior, sin tarjetas repetitivas) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-2">
            {PILLARS.map((pillar) => (
              <div
                key={pillar.num}
                className="border-t-2 border-slate-300/80 dark:border-sky-200/20 pt-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-extrabold text-cyan-800 dark:text-[#fad02c] sbl-tabular">
                    {pillar.num}
                  </span>
                  <i
                    className={`fa-solid ${pillar.icon} text-base text-[#0a3352] dark:text-[#fad02c]`}
                    aria-hidden="true"
                  ></i>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                  {pillar.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {pillar.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 4A. BANDA INSTITUCIONAL DE CONTRASTE (RUPTURA VISUAL DEL SCROLL)        */}
        {/* ======================================================================= */}
        <section aria-label="Propósito institucional" className="py-6 sm:py-8">
          <div className="sbl-band-dark relative overflow-hidden border-y border-sky-200/15">
            <img
              src={auroraHeroImg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen pointer-events-none select-none"
              loading="lazy"
            />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 flex items-start sm:items-center gap-5">
                <img
                  src={SBL_CREST_LOGO_PATH}
                  alt="Escudo Seminario Bíblico Logos"
                  className="h-16 sm:h-20 w-auto object-contain shrink-0 drop-shadow-[0_6px_18px_rgba(56,189,248,0.35)] select-none"
                  loading="lazy"
                />
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-cyan-300">
                    Compromiso Formativo
                  </p>
                  <p className="font-serif italic text-xl sm:text-2xl lg:text-3xl text-[#fad02c] leading-snug">
                    “La Palabra a las personas, las personas al mundo”
                  </p>
                </div>
              </div>

              <dl className="lg:col-span-5 grid grid-cols-2 gap-4 sm:gap-5 border-t lg:border-t-0 lg:border-l border-white/15 pt-6 lg:pt-0 lg:pl-8">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-sky-200/80">Alcance</dt>
                  <dd className="text-base sm:text-lg font-extrabold text-white mt-0.5">Toda la Iglesia</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-sky-200/80">Enseñanza</dt>
                  <dd className="text-base sm:text-lg font-extrabold text-white mt-0.5">Bíblica y Cristocéntrica</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-sky-200/80">Acompañamiento</dt>
                  <dd className="text-base sm:text-lg font-extrabold text-[#fad02c] mt-0.5">Docente y Pastoral</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-sky-200/80">Acceso</dt>
                  <dd className="text-base sm:text-lg font-extrabold text-cyan-300 mt-0.5">Portal Web y App</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 4B. CONOCE TU CAMPUS VIRTUAL POR DENTRO (SHOWCASE INTERACTIVO)          */}
        {/* ======================================================================= */}
        <section
          id="campus-virtual"
          aria-labelledby="campus-virtual-title"
          className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20"
        >
          <div className="max-w-3xl space-y-3 mb-10 sm:mb-12">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
              Plataforma Académica SBL
            </p>
            <h2
              id="campus-virtual-title"
              className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading"
            >
              Conoce tu Campus Virtual por dentro
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
              Estudia desde el computador o desde tu teléfono con herramientas integradas para la lectura bíblica, el seguimiento de clases y la vida comunitaria.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Columna Izquierda: Fotografía real del Portal SBL en teléfono */}
            <div className="lg:col-span-5">
              <div className="sbl-photo-frame h-full min-h-[420px] sm:min-h-[500px]">
                <img
                  src="/assets/aistudio/1796491626382_4bf78c64.jpg"
                  alt="Vista real del Portal Académico y Biblia Online de Estudio del Seminario Bíblico Logos en teléfono móvil"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                  loading="lazy"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#040c18]/92 via-transparent to-[#040c18]/25 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#fad02c]">
                    Aplicación Web Instalable (PWA)
                  </p>
                  <p className="text-sm sm:text-base font-extrabold text-white leading-snug">
                    Tu seminario siempre a mano en computador y móvil
                  </p>
                </div>
              </div>
            </div>

            {/* Columna Derecha: Selector Interactivo + Vista Previa de Herramienta */}
            <div className="lg:col-span-7 sbl-glass-strong rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-6">
                {/* Pestañas de herramientas reales */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist" aria-label="Herramientas del Campus Virtual">
                  {CAMPUS_PREVIEW_TABS.map((tab) => {
                    const isActive = activeCampusTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveCampusTab(tab.id)}
                        className={`px-3 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0 border ${
                          isActive
                            ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] border-[#0a3352] dark:border-[#fad02c] shadow-md'
                            : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-cyan-500/40'
                        }`}
                      >
                        <i className={`fa-solid ${tab.icon} text-xs`} aria-hidden="true"></i>
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Contenido dinámico de la herramienta seleccionada */}
                {(() => {
                  const selectedTool =
                    CAMPUS_PREVIEW_TABS.find((t) => t.id === activeCampusTab) || CAMPUS_PREVIEW_TABS[0];
                  return (
                    <div className="space-y-5 animate-fade-in">
                      <div className="space-y-2">
                        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-cyan-800 dark:text-[#fad02c]">
                          {selectedTool.kicker}
                        </p>
                        <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                          {selectedTool.title}
                        </h3>
                        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                          {selectedTool.description}
                        </p>
                      </div>

                      {/* Vista previa visual estructurada del módulo */}
                      <div className="sbl-hero-card rounded-2xl p-5 text-white space-y-4">
                        <div className="flex items-center justify-between gap-3 border-b border-white/12 pb-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[#fad02c] text-[#041423] flex items-center justify-center text-sm shrink-0">
                              <i className={`fa-solid ${selectedTool.icon}`} aria-hidden="true"></i>
                            </div>
                            <span className="text-xs sm:text-sm font-extrabold truncate">
                              Portal SBL · {selectedTool.label}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-sky-200/85 sbl-tabular shrink-0">
                            1° a 6° Año
                          </span>
                        </div>

                        <ul className="space-y-2.5">
                          {selectedTool.highlights.map((item) => (
                            <li key={item} className="flex items-start gap-2.5 text-xs sm:text-sm text-sky-50/95">
                              <i className="fa-solid fa-circle-check text-[#fad02c] mt-0.5 shrink-0" aria-hidden="true"></i>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="pt-4 border-t border-slate-300/60 dark:border-sky-200/12 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Disponible para todos los alumnos matriculados desde su primer día de clases.
                </p>
                <a
                  href="#formacion"
                  className="text-xs font-extrabold text-cyan-800 dark:text-[#fad02c] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 sbl-focus-ring"
                >
                  <span>Explorar malla y módulos</span>
                  <i className="fa-solid fa-arrow-down text-[11px]" aria-hidden="true"></i>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 5. RUTA FORMATIVA DIDÁCTICA (6 AÑOS · 3 CICLOS) + CERTIFICACIONES + CTA #2 */}
        {/* ======================================================================= */}
        <section
          id="formacion"
          aria-labelledby="formacion-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="max-w-3xl mb-10 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
              Programa Académico Oficial
            </p>
            <h2
              id="formacion-title"
              className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading"
            >
              Malla Curricular: 6 Años · 3 Ciclos · 24 Módulos
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
              Una trayectoria progresiva en tres ciclos bianuales, diseñada para avanzar paso a paso desde los fundamentos de la interpretación bíblica hasta la síntesis doctrinal y ministerial.
            </p>
          </div>

          {/* Resumen estructural abierto sobre filete */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 py-5 mb-10 border-y border-slate-300/60 dark:border-sky-200/12">
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Duración Total
              </dt>
              <dd className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                6 Años
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Ciclos Formativos
              </dt>
              <dd className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                3 Ciclos Bianuales
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Plan Completo
              </dt>
              <dd className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white sbl-tabular mt-0.5">
                24 Módulos
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Extensión por Módulo
              </dt>
              <dd className="text-xl sm:text-2xl font-extrabold text-cyan-800 dark:text-[#fad02c] sbl-tabular mt-0.5">
                8 Semanas c/u
              </dd>
            </div>
          </dl>

          {/* Controles de vista: Selector de Ciclo + Vista Completa */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
            <div className="flex flex-wrap items-center gap-2.5">
              {CURRICULUM_CYCLES.map((cycle) => {
                const isSelected = !showAllCurriculumCycles && cycle.id === selectedCycleId;
                return (
                  <button
                    key={cycle.id}
                    type="button"
                    onClick={() => {
                      setShowAllCurriculumCycles(false);
                      setSelectedCycleId(cycle.id);
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm transition-all flex items-center gap-2 border cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring ${
                      isSelected
                        ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] border-[#0a3352] dark:border-[#fad02c] shadow-md'
                        : 'sbl-glass text-slate-800 dark:text-slate-200 hover:border-cyan-600/35 dark:hover:border-sky-300/35'
                    }`}
                  >
                    <span className="font-mono text-xs opacity-75 sbl-tabular">{cycle.step}</span>
                    <span>{cycle.name}</span>
                    <span className="text-[11px] opacity-80 font-semibold hidden sm:inline">· {cycle.years}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowAllCurriculumCycles((prev) => !prev)}
                className={`min-h-[44px] px-4 py-2 rounded-xl font-extrabold text-xs transition-all inline-flex items-center gap-2 border cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring ${
                  showAllCurriculumCycles
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] border-[#0a3352] dark:border-[#fad02c] shadow-md'
                    : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-600/40'
                }`}
              >
                <i className={`fa-solid ${showAllCurriculumCycles ? 'fa-layer-group' : 'fa-table-cells'} text-xs`} aria-hidden="true"></i>
                <span>{showAllCurriculumCycles ? 'Volver a Vista por Ciclo' : 'Ver Malla Completa (1° a 6° Año)'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCurriculumPdf}
                disabled={isGeneratingCurriculumPdf}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] font-extrabold text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 sbl-focus-ring"
              >
                <i
                  className={`fa-solid ${isGeneratingCurriculumPdf ? 'fa-spinner fa-spin' : 'fa-file-pdf'} text-xs`}
                  aria-hidden="true"
                ></i>
                <span>{isGeneratingCurriculumPdf ? 'Generando PDF...' : 'Descargar Malla PDF'}</span>
              </button>
            </div>
          </div>

          {!showAllCurriculumCycles ? (
            /* Ficha Detallada del Ciclo Activo */
            <div className="sbl-glass-strong p-6 sm:p-9 rounded-3xl space-y-6 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-300/60 dark:border-sky-200/12">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold text-cyan-800 dark:text-[#fad02c] uppercase tracking-wider">
                    Ciclo {currentCycle.step} · {currentCycle.years} · {currentCycle.focus}
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                    {currentCycle.name}
                  </h3>
                </div>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 shrink-0">
                  <i className="fa-solid fa-award" aria-hidden="true"></i>
                  <span>Certificación Interna SBL</span>
                </p>
              </div>

              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                {currentCycle.description}
              </p>

              {/* Dos años del ciclo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {currentCycle.subjectsByYear.map((yearGroup) => (
                  <div
                    key={yearGroup.yearLabel}
                    className="sbl-card-inner p-5 rounded-2xl space-y-3.5"
                  >
                    <div className="flex items-center justify-between text-slate-900 dark:text-[#fad02c] font-extrabold text-sm pb-2 border-b border-slate-300/50 dark:border-sky-200/10">
                      <h4>{yearGroup.yearLabel}</h4>
                      <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300 sbl-tabular">
                        4 Módulos
                      </span>
                    </div>
                    <ul className="space-y-2">
                      {yearGroup.subjects.map((sub, i) => (
                        <li
                          key={sub}
                          className="flex items-center gap-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100 bg-white/75 dark:bg-[#06182c]/60 px-3.5 py-2.5 rounded-xl border border-slate-300/50 dark:border-sky-200/10 font-semibold"
                        >
                          <span className="font-mono text-[11px] font-bold text-cyan-700 dark:text-[#fad02c] sbl-tabular shrink-0">
                            0{i + 1}
                          </span>
                          <span>{sub}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Vista Completa 1° a 6° Año */
            <div className="space-y-8 animate-fade-in">
              {CURRICULUM_CYCLES.map((cycle) => (
                <div key={cycle.id} className="sbl-panel p-6 sm:p-7 rounded-3xl space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-300/50 dark:border-sky-200/10">
                    <div>
                      <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-cyan-800 dark:text-[#fad02c]">
                        Ciclo {cycle.step} · {cycle.years} · {cycle.focus}
                      </p>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                        {cycle.name}
                      </h3>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      8 módulos · Certificación interna
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {cycle.subjectsByYear.map((yg) => (
                      <div key={yg.yearLabel} className="sbl-card-inner p-4 sm:p-5 rounded-2xl space-y-3">
                        <h4 className="text-sm font-extrabold text-slate-900 dark:text-[#fad02c] pb-2 border-b border-slate-300/40 dark:border-sky-200/10">
                          {yg.yearLabel}
                        </h4>
                        <ol className="space-y-1.5">
                          {yg.subjects.map((sub, i) => (
                            <li
                              key={sub}
                              className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 font-medium py-1"
                            >
                              <span className="font-mono text-[11px] font-bold text-cyan-800 dark:text-[#fad02c] sbl-tabular">
                                0{i + 1}
                              </span>
                              <span>{sub}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Sub-bloque: Certificaciones y Respaldo Institucional en Chile */}
          <div className="mt-10 pt-10 border-t border-slate-300/60 dark:border-sky-200/12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-cyan-800 dark:text-[#fad02c]">
                Certificaciones y Respaldo en Chile
              </p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
                Títulos progresivos con transparencia institucional
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                Los certificados y títulos que otorga el Seminario Bíblico Logos cuentan con respaldo ministerial interno e institucional. En Chile no existe una normativa estatal que regule los estudios bíblicos, por lo que no corresponden a grados universitarios ni poseen reconocimiento del Ministerio de Educación.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {CURRICULUM_CYCLES.map((cycle) => (
                <div
                  key={cycle.id}
                  className="border-t-2 border-cyan-700/45 dark:border-[#fad02c]/45 pt-4 space-y-1.5"
                >
                  <span className="font-mono text-[11px] font-extrabold text-cyan-800 dark:text-[#fad02c] sbl-tabular">
                    {cycle.years}
                  </span>
                  <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                    {cycle.name}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {cycle.id === 'ciclo-3'
                      ? 'Culminación de 6 años · Primera generación prevista a principios de 2027.'
                      : 'Certificado interno de ciclo completado.'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* CTA #2 Estratégico: Posterior al programa académico y certificaciones */}
          {!isAuthenticatedPreview && (
            <div className="mt-10 sbl-panel rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-1">
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                  ¿Deseas iniciar tu recorrido bíblico este año?
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                  Postula en línea en pocos minutos o consulta el estado de tu inscripción vigente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAdmissionModalMode('apply');
                    setIsAdmissionModalOpen(true);
                  }}
                  className="h-11 px-5 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] font-extrabold text-xs sm:text-sm shadow-sm transition-all inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
                >
                  <i className="fa-solid fa-file-signature text-xs" aria-hidden="true"></i>
                  <span>Postular en Línea</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdmissionModalMode('status');
                    setIsAdmissionModalOpen(true);
                  }}
                  className="h-11 px-4 rounded-xl sbl-card-inner hover:border-cyan-600/40 text-slate-900 dark:text-white font-bold text-xs sm:text-sm transition-all inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
                >
                  <i className="fa-solid fa-magnifying-glass text-xs text-cyan-800 dark:text-[#fad02c]" aria-hidden="true"></i>
                  <span>Consultar Estado</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ======================================================================= */}
        {/* 6. METODOLOGÍA DIDÁCTICA — ZOOM, PROFESORES Y ACOMPAÑAMIENTO PASTORAL   */}
        {/* ======================================================================= */}
        <section
          id="metodologia"
          aria-labelledby="metodologia-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="max-w-3xl mb-10 sm:mb-12 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
              Dinámica de Estudio y Cuidado
            </p>
            <h2
              id="metodologia-title"
              className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading"
            >
              ¿Cómo estudiamos y acompañamos en SBL?
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
              Un ritmo pedagógico claro y sostenible para quienes sirven en su congregación, trabajan o estudian, respaldado por contacto humano directo con docentes y pastores.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Fotografía Editorial de Estudio Personal con Taza SBL y Biblia */}
            <div className="lg:col-span-5">
              <div className="sbl-photo-frame h-full min-h-[360px] sm:min-h-[440px]">
                <img
                  src="/assets/aistudio/1796492632177_f6799433.jpg"
                  alt="Alumna estudiando desde casa con Biblia, cuaderno de apuntes y taza del Seminario Bíblico Logos"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                  loading="lazy"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#040c18]/92 via-[#040c18]/20 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#fad02c]">
                    En Vivo por Zoom · Lunes 20:00 hrs
                  </p>
                  <p className="text-sm sm:text-base font-extrabold text-white leading-snug">
                    Estudia con orden desde casa, acompañado por tus profesores y pastores
                  </p>
                </div>
              </div>
            </div>

            {/* Columna Derecha: Dinámica Académica + Destacado Docente & Pastoral */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-6">
              {/* 3 Pasos Académicos en lista editorial abierta */}
              <div className="space-y-4">
                {METHODOLOGY_STEPS.filter((item) => !item.highlight).map((item) => (
                  <div
                    key={item.step}
                    className="flex items-start gap-4 pb-4 border-b border-slate-300/50 dark:border-sky-200/10 last:border-b-0 last:pb-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-800 dark:text-[#fad02c] flex items-center justify-center text-base shrink-0 mt-0.5">
                      <i className={`fa-solid ${item.icon}`} aria-hidden="true"></i>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-xs font-extrabold text-cyan-800 dark:text-[#fad02c] sbl-tabular">
                          {item.step}
                        </span>
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </h3>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bloque Prominente: Contacto con Profesores y Acompañamiento Pastoral */}
              <div className="sbl-glass-strong rounded-3xl p-5 sm:p-6 space-y-4 border border-cyan-600/25 dark:border-[#fad02c]/25">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-cyan-800 dark:text-[#fad02c]">
                  Sello Humano del Seminario
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {METHODOLOGY_STEPS.filter((item) => item.highlight).map((item) => (
                    <div key={item.step} className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] flex items-center justify-center text-sm shrink-0">
                          <i className={`fa-solid ${item.icon}`} aria-hidden="true"></i>
                        </div>
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                          {item.title}
                        </h3>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 6A. HORARIOS, REQUISITOS Y ARANCELES VIGENTES                           */}
        {/* ======================================================================= */}
        <section
          id="horarios-aranceles"
          aria-labelledby="horarios-aranceles-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="max-w-3xl mb-10 sm:mb-12 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
              Información Práctica · Ciclo {instSettings.academic_year || currentYear}
            </p>
            <h2
              id="horarios-aranceles-title"
              className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading"
            >
              Horarios, Requisitos y Aranceles
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300">
              Todo lo esencial con total claridad antes de postular: horario en vivo por Zoom, requisitos de ingreso y valores vigentes sin costos adicionales.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Tarjeta 1: Horario Oficial */}
            <article className="sbl-panel p-6 sm:p-7 rounded-3xl flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-700 dark:text-cyan-300 flex items-center justify-center text-lg shrink-0">
                    <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>
                  </div>
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-cyan-800 dark:text-cyan-300">
                    En Vivo · Zoom
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Horario de Clases
                  </h3>
                  <p className="mt-2 text-2xl sm:text-3xl font-black text-[#0a3352] dark:text-[#fad02c] tracking-tight sbl-tabular">
                    Lunes · 20:00 a 21:30 hrs
                  </p>
                </div>

                <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 pt-1">
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-check text-emerald-600 dark:text-emerald-400 mt-1 shrink-0" aria-hidden="true"></i>
                    <span>Sesión semanal en directo de 90 minutos vía Zoom.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-check text-emerald-600 dark:text-emerald-400 mt-1 shrink-0" aria-hidden="true"></i>
                    <span>4 módulos por año, de 8 semanas cada uno.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-check text-emerald-600 dark:text-emerald-400 mt-1 shrink-0" aria-hidden="true"></i>
                    <span>Grabaciones disponibles en el Portal para repasar cada clase.</span>
                  </li>
                </ul>
              </div>
            </article>

            {/* Tarjeta 2: Requisitos y Convalidación */}
            <article className="sbl-panel p-6 sm:p-7 rounded-3xl flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-lg shrink-0">
                    <i className="fa-solid fa-user-check" aria-hidden="true"></i>
                  </div>
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-emerald-800 dark:text-emerald-300">
                    Edad Mínima · 16 años
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Requisitos y Convalidación
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    Acceso sencillo sin barreras académicas previas para quienes desean estudiar la Palabra.
                  </p>
                </div>

                <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-cake-candles text-cyan-700 dark:text-[#fad02c] mt-1 shrink-0" aria-hidden="true"></i>
                    <span><strong>Edad mínima:</strong> 16 años cumplidos al momento de postular.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-wifi text-cyan-700 dark:text-[#fad02c] mt-1 shrink-0" aria-hidden="true"></i>
                    <span><strong>Requisito técnico:</strong> únicamente contar con conexión a internet.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-file-certificate text-cyan-700 dark:text-[#fad02c] mt-1 shrink-0" aria-hidden="true"></i>
                    <span><strong>Convalidación:</strong> válida presentando certificado oficial de ramos cursados en otro instituto o seminario.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <i className="fa-solid fa-scale-balanced text-cyan-700 dark:text-[#fad02c] mt-1 shrink-0" aria-hidden="true"></i>
                    <span><strong>Respaldo institucional:</strong> títulos internos (en Chile no existe norma estatal que regule estudios bíblicos).</span>
                  </li>
                </ul>
              </div>
            </article>

            {/* Tarjeta 3: Aranceles Vigentes y Transparencia Financiera */}
            <article className="sbl-hero-card p-6 sm:p-7 rounded-3xl text-white flex flex-col justify-between space-y-5 relative overflow-hidden">
              <div className="space-y-4 relative z-10">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#fad02c] text-[#041423] flex items-center justify-center text-lg shrink-0 shadow-md">
                    <i className="fa-solid fa-coins" aria-hidden="true"></i>
                  </div>
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#fad02c]">
                    Sin costos adicionales
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-extrabold text-white">
                    Aranceles {instSettings.academic_year || currentYear}
                  </h3>
                  <p className="text-xs text-sky-100/85 mt-1">
                    {instSettings.billing_months_label || 'Marzo a Diciembre'} · Transferencia electrónica
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200/85">
                      Matrícula Anual
                    </p>
                    <p className="text-lg sm:text-xl font-black text-[#fad02c] sbl-tabular mt-1">
                      {formatCLP(instSettings.enrollment_fee_clp)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200/85">
                      Mensualidad
                    </p>
                    <p className="text-lg sm:text-xl font-black text-white sbl-tabular mt-1">
                      {formatCLP(instSettings.monthly_fee_clp)}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-sky-100/90 leading-relaxed">
                  No existen costos adicionales fuera de los publicados. El medio de pago es transferencia bancaria y no se otorgan becas, ya que mantenemos un valor accesible para que todos puedan estudiar. También existe modalidad <strong>Oyente / Libre</strong>.
                </p>
              </div>

              <div className="relative z-10 pt-3 border-t border-white/15">
                <a
                  href="#inscripcion"
                  className="text-xs font-extrabold text-[#fad02c] hover:underline inline-flex items-center gap-1.5 sbl-focus-ring"
                >
                  <span>Ir a Inscripción y Secretaría</span>
                  <i className="fa-solid fa-arrow-down text-[11px]" aria-hidden="true"></i>
                </a>
              </div>
            </article>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 6B. FUNDADORES Y DOCENCIA — TRATAMIENTO SIMÉTRICO Y BIOGRAFÍAS REALES   */}
        {/* ======================================================================= */}
        <section
          id="comunidad-docente"
          aria-labelledby="comunidad-docente-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="space-y-10">
            <div className="max-w-3xl space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
                Fundadores y Cuerpo Docente
              </p>
              <h2
                id="comunidad-docente-title"
                className="text-2xl sm:text-3xl lg:text-4xl font-extrabold sbl-section-heading"
              >
                Quienes dieron inicio y enseñan en SBL
              </h2>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                Cada ciclo es acompañado con vocación ministerial, cercanía pastoral y compromiso con la enseñanza bíblica fiel a las Escrituras.
              </p>
            </div>

            {/* Tres fundadores con exactamente la misma jerarquía visual, encuadre y tratamiento */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {FOUNDERS.map((founder) => (
                <article
                  key={founder.name}
                  className="sbl-panel rounded-3xl overflow-hidden flex flex-col group"
                >
                  <div className="relative aspect-[4/5] bg-[#0a223d] overflow-hidden shrink-0">
                    <img
                      src={founder.photo}
                      alt={`${founder.name} — ${founder.role}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                      loading="lazy"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#040c18]/88 via-transparent to-transparent pointer-events-none"
                      aria-hidden="true"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-5 space-y-0.5">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#fad02c]">
                        {founder.role}
                      </p>
                      <h3 className="text-lg font-extrabold text-white leading-snug">
                        {founder.name}
                      </h3>
                    </div>
                  </div>
                  <div className="p-5 sm:p-6 flex-grow">
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {founder.bio}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {/* Testimonios reales: solo se renderiza si existen testimonios verificados y autorizados */}
            {VERIFIED_TESTIMONIALS.length > 0 && (
              <div className="pt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {VERIFIED_TESTIMONIALS.filter((t) => t.authorized).map((item) => (
                  <blockquote
                    key={item.id}
                    className="sbl-panel p-6 rounded-2xl space-y-3 flex flex-col justify-between"
                  >
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed italic">
                      “{item.quote}”
                    </p>
                    <footer className="pt-3 border-t border-slate-300/40 dark:border-sky-200/10 text-xs">
                      <strong className="text-slate-900 dark:text-white">{item.studentName}</strong>
                      <span className="block text-slate-600 dark:text-slate-400">{item.cohortOrYear}</span>
                    </footer>
                  </blockquote>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 6C. PREGUNTAS FRECUENTES (ACORDEÓN ABIERTO SOBRE LIENZO)                */}
        {/* ======================================================================= */}
        <section
          id="faq"
          aria-labelledby="faq-title"
          className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-800 dark:text-[#fad02c]">
                Preguntas Frecuentes
              </p>
              <h2
                id="faq-title"
                className="text-2xl sm:text-3xl font-extrabold sbl-section-heading leading-tight"
              >
                Resuelve tus dudas antes de postular
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                Información práctica sobre modalidad en vivo por Zoom, evaluaciones, aranceles y acceso al Campus Virtual.
              </p>
            </div>

            <div className="lg:col-span-8 border-y border-slate-300/70 dark:border-sky-200/15 divide-y divide-slate-300/60 dark:divide-sky-200/12">
              {faqItems.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full py-4 sm:py-5 text-left flex items-center justify-between gap-4 cursor-pointer hover:text-[#0a3352] dark:hover:text-[#fad02c] transition-colors sbl-focus-ring"
                    >
                      <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                        {item.question}
                      </span>
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                          isOpen
                            ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                            : 'sbl-card-inner text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <i className={`fa-solid ${isOpen ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`} aria-hidden="true"></i>
                      </span>
                    </button>
                    {isOpen && (
                      <div className="pb-5 pr-10 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* 7. INSCRIPCIÓN Y CONTACTO DIRECTO                                       */}
        {/* ======================================================================= */}
        <section
          id="inscripcion"
          aria-labelledby="inscripcion-title"
          className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20 border-t border-slate-300/60 dark:border-sky-200/10"
        >
          <div className="sbl-hero-card p-6 sm:p-10 lg:p-14 rounded-3xl max-w-4xl mx-auto text-center space-y-6 text-white relative overflow-hidden">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#fad02c] text-[#040c18] flex items-center justify-center text-xl sm:text-2xl mx-auto shadow-lg">
              <i className="fa-solid fa-paper-plane" aria-hidden="true"></i>
            </div>

            <div className="space-y-3 max-w-2xl mx-auto">
              <h2
                id="inscripcion-title"
                className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-white tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                ¿Quieres comenzar tu formación bíblica?
              </h2>
              <p className="text-sm sm:text-lg text-sky-100/90 leading-relaxed">
                Postula en línea, consulta el estado de tu matrícula o escribe directamente a secretaría académica.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 pt-2">
              {!isAuthenticatedPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setAdmissionModalMode('apply');
                    setIsAdmissionModalOpen(true);
                  }}
                  className="w-full sm:w-auto justify-center min-h-[46px] px-6 py-3 rounded-xl bg-[#fad02c] hover:bg-[#ffe066] text-[#040c18] font-extrabold text-sm shadow-lg transition-all flex items-center gap-2.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
                >
                  <i className="fa-solid fa-file-signature text-sm" aria-hidden="true"></i>
                  <span>Postular en Línea</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setAdmissionModalMode('status');
                  setIsAdmissionModalOpen(true);
                }}
                className="w-full sm:w-auto justify-center min-h-[46px] px-5 py-3 rounded-xl bg-white/12 hover:bg-white/20 text-white font-bold text-sm border border-white/25 backdrop-blur-md transition-all flex items-center gap-2.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                <i className="fa-solid fa-certificate text-[#fad02c] text-sm" aria-hidden="true"></i>
                <span>Estado / Certificado Matrícula</span>
              </button>

              <a
                href="mailto:seminariobiblicop@gmail.com"
                className="w-full sm:w-auto justify-center min-h-[46px] px-5 py-3 rounded-xl bg-white/12 hover:bg-white/20 text-white font-bold text-sm border border-white/25 backdrop-blur-md transition-all flex items-center gap-2.5 cursor-pointer sbl-focus-ring"
              >
                <i className="fa-solid fa-envelope text-[#fad02c] text-base shrink-0" aria-hidden="true"></i>
                <span className="truncate">seminariobiblicop@gmail.com</span>
              </a>

              <a
                href="https://wa.me/56971765198"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto justify-center min-h-[46px] px-5 py-3 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-extrabold text-sm shadow-lg transition-all flex items-center gap-2.5 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                <i className="fa-brands fa-whatsapp text-lg" aria-hidden="true"></i>
                <span>+56 9 7176 5198</span>
              </a>
            </div>

            <div className="pt-6 border-t border-white/15">
              <p className="text-xs font-semibold text-sky-200/80 mb-3">
                {isAuthenticatedPreview
                  ? 'Ya tienes tu sesión iniciada en el portal académico'
                  : '¿Ya eres estudiante o docente del seminario?'}
              </p>
              <button
                type="button"
                onClick={(e) => openLoginModal(e.currentTarget)}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#fad02c] hover:bg-[#ffe066] text-[#040c18] font-extrabold text-xs sm:text-sm shadow-md active:scale-[0.98] transition-all inline-flex items-center gap-2 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
              >
                <i
                  className={`fa-solid ${isAuthenticatedPreview ? 'fa-arrow-left' : 'fa-right-to-bracket'} text-xs`}
                  aria-hidden="true"
                ></i>
                <span>{isAuthenticatedPreview ? 'Volver a mi Portal' : 'Ya soy alumno · Ingresar al Portal'}</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ========================================================================= */}
      {/* 8. PIE DE PÁGINA                                                          */}
      {/* ========================================================================= */}
      <footer className="relative z-10 w-full py-10 px-4 sm:px-6 lg:px-8 border-t border-slate-300/60 dark:border-sky-200/12 sbl-glass-strong text-slate-700 dark:text-slate-300 text-xs">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-slate-300/50 dark:border-sky-200/10">
            <div className="flex flex-col sm:flex-row items-center gap-3.5 text-center sm:text-left">
              <div className="flex items-center gap-3 shrink-0">
                <SblCrestBadge sizeClass="w-10 h-12" alt="Escudo Seminario Bíblico Logos" />
                <img
                  src={SBL_TRIPLE_LOGO_PATH}
                  alt="Insignia triple SBL"
                  className="h-6 w-auto object-contain select-none drop-shadow-[0_2px_8px_rgba(4,12,24,0.28)]"
                />
              </div>
              <div>
                <p className="font-extrabold text-sm text-slate-900 dark:text-white">
                  Seminario Bíblico Logos
                </p>
                <p className="font-serif text-xs text-cyan-800 dark:text-[#fad02c] font-medium italic">
                  “La Palabra a las personas, las personas al mundo”
                </p>
              </div>
            </div>

            <nav aria-label="Navegación del pie de página" className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 text-xs font-bold">
              <a href="#historia" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Historia
              </a>
              <a href="#quienes-somos" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Identidad
              </a>
              <a href="#campus-virtual" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Campus
              </a>
              <a href="#formacion" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Malla
              </a>
              <a href="#metodologia" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Metodología
              </a>
              <a href="#horarios-aranceles" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Horarios y Arancel
              </a>
              <a href="#comunidad-docente" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Fundadores
              </a>
              <a href="#faq" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Preguntas
              </a>
              <a href="#inscripcion" className="hover:text-[#0a3352] dark:hover:text-white transition-colors">
                Inscripción
              </a>
              <button
                type="button"
                onClick={(e) => openLoginModal(e.currentTarget)}
                className="text-cyan-800 dark:text-[#fad02c] hover:underline font-extrabold cursor-pointer"
              >
                {isAuthenticatedPreview ? 'Volver al Portal →' : 'Portal de Alumnos →'}
              </button>
            </nav>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-[11px] text-slate-600 dark:text-slate-400">
            <p>
              &copy; {currentYear} Seminario Bíblico Logos · Portal Académico · Versión {PORTAL_VERSION}. Todos los derechos reservados.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => setLegalModalTab('cookies')}
                className="underline hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Declaración de Cookies
              </button>
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="underline hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Política de Privacidad
              </button>
              <a href="mailto:seminariobiblicop@gmail.com" className="underline hover:text-slate-900 dark:hover:text-white">
                seminariobiblicop@gmail.com
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* ========================================================================= */}
      {/* 9. MODAL DE ACCESO AL PORTAL (AURORA GLASSMORPHISM)                       */}
      {/* ========================================================================= */}
      {isLoginModalOpen && (
        <div
          ref={modalContainerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-dialog-title"
          className="fixed inset-0 z-[99999] bg-slate-950/75 dark:bg-[#020812]/88 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 md:p-6 animate-fade-in overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeLoginModal();
            }
          }}
        >
          <div className="sbl-glass-strong w-full h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-4xl md:max-w-5xl rounded-none sm:rounded-3xl shadow-2xl flex flex-col lg:grid lg:grid-cols-12 overflow-hidden animate-scale-up">
            {/* Lado izquierdo institucional Aurora */}
            <div className="lg:col-span-5 sbl-hero-card rounded-none text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden border-b lg:border-b-0 lg:border-r border-sky-200/15 shrink-0">
              <button
                ref={closeButtonRef}
                type="button"
                id="login-dialog-mobile-close-btn"
                onClick={closeLoginModal}
                className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-50 lg:hidden min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-black/50 text-white hover:bg-black/75 flex items-center justify-center transition-all border border-white/25 cursor-pointer sbl-focus-ring"
                aria-label="Cerrar ventana de acceso"
                title="Cerrar ventana de acceso (Esc)"
              >
                <i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i>
              </button>

              <div className="relative z-10 space-y-5">
                <InstitutionalBanner variant="modal" subtitle="Portal Académico" />

                <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 backdrop-blur-sm text-xs text-sky-100/90 leading-relaxed hidden sm:block">
                  Accede a tus clases en vivo, grabaciones, calificaciones, biblioteca digital, asistencia y certificados oficiales.
                </div>
              </div>

              <p className="relative z-10 text-[11px] text-sky-200/75 hidden lg:block pt-4">
                Acceso seguro al Portal SBL
              </p>
            </div>

            {/* Lado derecho formulario */}
            <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between flex-grow overflow-y-auto pt-[max(1.25rem,env(safe-area-inset-top,0px))] pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-800 dark:text-[#fad02c] flex items-center justify-center font-bold">
                      <i className="fa-solid fa-lock text-xs" aria-hidden="true"></i>
                    </div>
                    <div>
                      <h3
                        id="login-dialog-title"
                        className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight"
                      >
                        Acceso al Portal
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                        Ingresa tus credenciales institucionales
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    id="login-dialog-desktop-close-btn"
                    onClick={closeLoginModal}
                    className="hidden lg:flex min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 items-center justify-center transition-colors sbl-focus-ring cursor-pointer"
                    aria-label="Cerrar ventana de acceso"
                    title="Cerrar ventana de acceso (Esc)"
                  >
                    <i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i>
                  </button>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="bg-rose-500/12 text-rose-700 dark:text-rose-300 p-3 rounded-xl text-xs font-semibold border border-rose-500/30 flex items-start gap-2.5 animate-shake"
                  >
                    <i className="fa-solid fa-circle-exclamation text-rose-500 text-sm mt-0.5 shrink-0" aria-hidden="true"></i>
                    <p className="leading-snug">{errorMessage}</p>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-identifier-dialog"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider"
                    >
                      Usuario o correo electrónico
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute left-3.5 text-slate-500 dark:text-slate-400 pointer-events-none flex items-center justify-center">
                        <i className="fa-solid fa-user text-xs" aria-hidden="true"></i>
                      </div>
                      <input
                        ref={identifierInputRef}
                        id="login-identifier-dialog"
                        name="username"
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="ej: juan.perez o correo@logos.cl"
                        className="w-full pl-10 pr-4 py-3 sbl-input-glass rounded-xl outline-none transition-all font-medium text-base sm:text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 sbl-focus-ring"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password-dialog"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider"
                    >
                      Contraseña
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute left-3.5 text-slate-500 dark:text-slate-400 pointer-events-none flex items-center justify-center">
                        <i className="fa-solid fa-key text-xs" aria-hidden="true"></i>
                      </div>
                      <input
                        ref={passwordInputRef}
                        id="login-password-dialog"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        onKeyDown={handleCapsLockCheck}
                        onKeyUp={handleCapsLockCheck}
                        onBlur={() => setIsCapsLockOn(false)}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        className="w-full pl-10 pr-11 py-3 sbl-input-glass rounded-xl outline-none transition-all font-medium text-base sm:text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 sbl-focus-ring"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-lg sbl-focus-ring min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      >
                        <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`} aria-hidden="true"></i>
                      </button>
                    </div>

                    {isCapsLockOn && (
                      <div
                        className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-3 py-1.5 rounded-xl animate-fade-in"
                        role="status"
                        aria-live="polite"
                      >
                        <i className="fa-solid fa-arrow-up text-amber-500" aria-hidden="true"></i>
                        <span>Bloq Mayús está activado.</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <label htmlFor="rememberMe-dialog" className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        id="rememberMe-dialog"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] rounded cursor-pointer"
                      />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Recordar mi usuario en este equipo
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#040c18] font-extrabold py-3.5 px-6 rounded-xl shadow-md hover:shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed text-sm tracking-wide sbl-focus-ring cursor-pointer min-h-[46px]"
                  >
                    {isLoading ? (
                      <>
                        <i className="fa-solid fa-circle-notch animate-spin text-base" aria-hidden="true"></i>
                        <span>Ingresando…</span>
                      </>
                    ) : (
                      <>
                        <span>Entrar al portal</span>
                        <i className="fa-solid fa-arrow-right-to-bracket text-xs" aria-hidden="true"></i>
                      </>
                    )}
                  </button>
                </form>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => setShowHelpModal(true)}
                    className="text-xs font-bold text-cyan-800 dark:text-[#fad02c] hover:underline transition-colors inline-flex items-center gap-1.5 sbl-focus-ring rounded-md py-1 px-2 cursor-pointer"
                  >
                    <i className="fa-solid fa-circle-question text-xs" aria-hidden="true"></i>
                    ¿Tienes problemas para ingresar?
                  </button>
                </div>
              </div>

              <div className="pt-3 mt-4 border-t border-slate-300/60 dark:border-sky-200/10 flex items-center justify-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                <i className="fa-solid fa-shield-halved text-emerald-600 dark:text-emerald-400" aria-hidden="true"></i>
                <span>Conexión segura y acceso institucional</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 10. MODAL DE AYUDA PARA INGRESAR                                          */}
      {/* ========================================================================= */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-[100000] bg-slate-950/75 dark:bg-[#020812]/88 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title-public"
        >
          <div className="sbl-glass-strong rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl animate-scale-up space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-sky-200/12">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-[#fad02c] flex items-center justify-center">
                  <i className="fa-solid fa-circle-question text-lg" aria-hidden="true"></i>
                </div>
                <h3 id="help-modal-title-public" className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Ayuda para Ingresar
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="w-9 h-9 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center transition-colors sbl-focus-ring cursor-pointer"
                aria-label="Cerrar ventana de ayuda"
              >
                <i className="fa-solid fa-xmark text-sm" aria-hidden="true"></i>
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
              <div className="flex items-start gap-3 p-3 rounded-xl sbl-card-inner">
                <i className="fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400 text-sm mt-0.5" aria-hidden="true"></i>
                <span>Verifica que tu correo o nombre de usuario esté escrito correctamente.</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl sbl-card-inner">
                <i className="fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400 text-sm mt-0.5" aria-hidden="true"></i>
                <span>Comprueba que la tecla Bloq Mayús no esté activada en tu teclado.</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl sbl-card-inner">
                <i className="fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400 text-sm mt-0.5" aria-hidden="true"></i>
                <span>Si el problema continúa o no recuerdas tu clave, comunícate con secretaría académica para solicitar asistencia.</span>
              </div>

              <div className="mt-4 p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-900 dark:text-amber-200">
                <p className="font-bold text-xs uppercase tracking-wider mb-1">
                  <i className="fa-solid fa-envelope mr-1.5" aria-hidden="true"></i>
                  Correo de Soporte y Secretaría
                </p>
                <a
                  href="mailto:seminariobiblicop@gmail.com"
                  className="font-mono text-xs font-extrabold underline hover:text-amber-700 dark:hover:text-[#fad02c]"
                >
                  seminariobiblicop@gmail.com
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#040c18] font-extrabold py-3 rounded-xl hover:opacity-95 transition-all text-xs cursor-pointer sbl-focus-ring"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 11. MODAL DE POSTULACIÓN Y ADMISIÓN EN LÍNEA                              */}
      {/* ========================================================================= */}
      <AdmissionModal
        isOpen={isAdmissionModalOpen}
        onClose={() => setIsAdmissionModalOpen(false)}
        initialMode={admissionModalMode}
      />

      {/* ========================================================================= */}
      {/* 12. AVISO DE COOKIES Y DOCUMENTOS LEGALES                                 */}
      {/* ========================================================================= */}
      <CookieConsentBanner onOpenLegal={(tab) => setLegalModalTab(tab)} />
      <LegalDocumentsModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'cookies'}
        onClose={() => setLegalModalTab(null)}
      />
      <OfflineIndicator />
    </div>
  );
};

export default PublicLanding;
