import { SiteCmsConfig, TabType } from '../types';
import { DOCUMENTS, TOOLS } from '../constants';

export const DEFAULT_SITE_CMS_CONFIG: SiteCmsConfig = {
  version: 1,
  brand: {
    institutionName: 'Seminario Bíblico Logos',
    institutionShortName: 'SBL',
    headerTopSubtitle: 'Portal Académico · Fundado en 2020',
    headerBadgeLabel: 'Misión SBL',
    slogan: 'La Palabra a las personas, las personas al mundo',
    latinSlogan: 'Verbum Hominibus, Homines Mundo',
    foundedYearLabel: '2020',
    heroCampusLabel: 'Comunidad SBL',
    heroCampusSubLabel: 'Campus Virtual',
    loginModalSubtitle: 'Portal Académico',
    loginModalDescription:
      'Accede a tus clases en vivo, grabaciones, calificaciones, biblioteca digital, asistencia y certificados oficiales.',
    portalFooterTitle: 'Seminario Bíblico Logos · Portal Académico',
    publicFooterCopyright: 'Seminario Bíblico Logos · Portal Académico. Todos los derechos reservados.',
    footerNavLinks: [
      { id: 'nav-historia', label: 'Historia', href: '#historia', visible: true },
      { id: 'nav-identidad', label: 'Identidad', href: '#quienes-somos', visible: true },
      { id: 'nav-campus', label: 'Campus', href: '#campus-virtual', visible: true },
      { id: 'nav-malla', label: 'Malla', href: '#formacion', visible: true },
      { id: 'nav-metodologia', label: 'Metodología', href: '#metodologia', visible: true },
      { id: 'nav-aranceles', label: 'Horarios y Arancel', href: '#horarios-aranceles', visible: true },
      { id: 'nav-fundadores', label: 'Fundadores', href: '#comunidad-docente', visible: true },
      { id: 'nav-faq', label: 'Preguntas', href: '#faq', visible: true },
      { id: 'nav-inscripcion', label: 'Inscripción', href: '#inscripcion', visible: true },
    ],
  },
  landing: {
    sectionVisibility: {
      historia: true,
      identidad: true,
      bandaContraste: true,
      campus: true,
      formacion: true,
      metodologia: true,
      horariosAranceles: true,
      comunidadDocente: true,
      testimonios: true,
      faq: true,
      inscripcion: true,
    },
    hero: {
      eyebrow: 'Formación Bíblica y Teológica · Fundado en 2020',
      titlePrefix: 'Seminario Bíblico',
      titleHighlight: 'Logos',
      slogan: 'La Palabra a las personas, las personas al mundo',
      description:
        'Una comunidad de formación cristocéntrica que prepara a creyentes y líderes para servir fielmente en sus iglesias locales, mediante enseñanza bíblica ordenada, contacto directo con sus profesores y acompañamiento pastoral cercano.',
      ctaApplyLabel: 'Postular en Línea',
      ctaLoginLabel: 'Ingresar al Portal',
      ctaReturnLabel: 'Volver a mi Portal',
      imageUrl: '/assets/aistudio/1796500173940_cfee6714.jpg',
      metrics: [
        { id: 'hm-1', label: 'Plan Curricular', value: '6 Años · 3 Ciclos' },
        { id: 'hm-2', label: 'Malla Completa', value: '24 Módulos' },
        { id: 'hm-3', label: 'Clases en Vivo', value: 'Lunes · 20:00 hrs' },
        { id: 'hm-4', label: 'Modalidad', value: '100% Online · Zoom' },
      ],
    },
    history: {
      eyebrow: 'Nuestra Historia',
      title: 'Una obra iniciada en mayo de 2020 para servir a las iglesias',
      leadText: 'En medio de la pandemia, el Seminario Bíblico Logos fue',
      leadHighlightText:
        'fundado en mayo de 2020 por la Dra. Estrella Solorza, Marco Montero y el Pastor Cristóbal Yévenes',
      leadTailText:
        'Desde su primera clase reunió a miembros de distintas iglesias con una convicción sencilla y firme: capacitar creyentes y líderes para servir mejor en sus propias comunidades locales.',
      sideSummary:
        'Nacido en tiempos de pandemia para sostener a hermanos de distintas congregaciones en el estudio profundo y ordenado de la Palabra.',
      photoCaptionEyebrow: 'Emblema Institucional · Mayo 2020',
      photoCaptionText: 'Verbum Hominibus, Homines Mundo',
      photoUrl: '/assets/aistudio/1796491287650_5c089af5.jpg',
      milestones: [
        {
          id: 'hist-2020',
          year: 'Mayo de 2020',
          title: 'Origen y lanzamiento del seminario',
          detail:
            'En medio de la pandemia, la Dra. Estrella Solorza, Marco Montero y el pastor Cristóbal Yévenes lanzaron el seminario en mayo de 2020, comenzando con miembros de distintas iglesias para preparar creyentes y líderes en sus comunidades locales.',
        },
        {
          id: 'hist-2022',
          year: '2022',
          title: 'Primera graduación en Estudios Bíblicos',
          detail:
            'Egresó la primera generación del ciclo de Estudios Bíblicos, consolidando al seminario como una instancia de enseñanza bíblica cercana, ordenada y confiable.',
        },
        {
          id: 'hist-2024',
          year: '2024',
          title: 'Segunda graduación en La Araucanía',
          detail:
            'Se celebró la segunda graduación, correspondiente a Estudios Teológicos, en la región de La Araucanía, incorporando también a nuevos estudiantes a la comunidad.',
        },
        {
          id: 'hist-2026',
          year: '2026',
          title: 'Inauguración de la plataforma digital',
          detail:
            'Se inauguró el Campus Virtual propio del seminario para acompañar las clases, resguardar las grabaciones y ordenar el recorrido académico de cada estudiante.',
        },
        {
          id: 'hist-2027',
          year: 'Principios de 2027',
          badge: 'Próximo hito previsto',
          title: 'Primera generación de Bachiller en Biblia y Teología',
          detail:
            'A principios de 2027 se llevará a cabo la graduación de la primera generación que obtiene este ciclo superior tras completar los seis años de formación.',
          isFuture: true,
        },
      ],
    },
    identity: {
      eyebrow: 'Identidad y Vocación',
      title: 'Formación para servir a Dios y al prójimo',
      intro:
        'Existimos para acompañar a creyentes, servidores y líderes de habla hispana que desean profundizar en las Sagradas Escrituras sin desconectarse de la vida diaria y ministerial de su iglesia local.',
      visionTitle: 'Nuestra Visión',
      visionBadge: 'Horizonte',
      visionText:
        'Ser una institución cristocéntrica, abierta a toda la Iglesia de Cristo, que entregue una enseñanza bíblica accesible, contínua, integral y de excelencia.',
      missionTitle: 'Nuestra Misión',
      missionBadge: 'Propósito',
      missionText:
        'Ofrecer un espacio de aprendizaje y formación cristiana que favorezca el desarrollo personal, espiritual y ministerial, mediante una relación cercana entre docentes y estudiantes para edificar el servicio en la iglesia local.',
      pillars: [
        {
          id: 'pil-1',
          num: '01',
          icon: 'fa-book-bible',
          title: 'Cristo y las Escrituras',
          text: 'Enseñanza arraigada en la fidelidad al texto bíblico y centrada en la persona y obra de Jesucristo.',
        },
        {
          id: 'pil-2',
          num: '02',
          icon: 'fa-seedling',
          title: 'Formación Integral',
          text: 'Crecimiento armónico que une el estudio bíblico serio con la madurez espiritual, el carácter y el servicio.',
        },
        {
          id: 'pil-3',
          num: '03',
          icon: 'fa-people-roof',
          title: 'Comunidad Cercana',
          text: 'Relación humana directa entre docentes y alumnos para aprender, preguntar y edificarse mutuamente.',
        },
        {
          id: 'pil-4',
          num: '04',
          icon: 'fa-laptop-code',
          title: 'Servicio en la Iglesia Local',
          text: 'Preparación práctica y accesible pensada para fortalecer la labor en cada congregación.',
        },
      ],
      contrastBand: {
        eyebrow: 'Compromiso Formativo',
        quote: 'La Palabra a las personas, las personas al mundo',
        metrics: [
          { id: 'cb-1', label: 'Alcance', value: 'Toda la Iglesia' },
          { id: 'cb-2', label: 'Enseñanza', value: 'Bíblica y Cristocéntrica' },
          { id: 'cb-3', label: 'Acompañamiento', value: 'Docente y Pastoral' },
          { id: 'cb-4', label: 'Acceso', value: 'Portal Web y App' },
        ],
      },
    },
    campus: {
      eyebrow: 'Plataforma Académica SBL',
      title: 'Conoce tu Campus Virtual por dentro',
      description:
        'Estudia desde el computador o desde tu teléfono con herramientas integradas para la lectura bíblica, el seguimiento de clases y la vida comunitaria.',
      photoKicker: 'Aplicación Web Instalable (PWA)',
      photoCaption: 'Tu seminario siempre a mano en computador y móvil',
      photoUrl: '/assets/aistudio/1796491626382_4bf78c64.jpg',
      footerNote: 'Disponible para todos los alumnos matriculados desde su primer día de clases.',
      footerLinkLabel: 'Explorar malla y módulos',
      tabs: [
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
      ],
    },
    curriculum: {
      eyebrow: 'Programa Académico Oficial',
      title: 'Malla Curricular: 6 Años · 3 Ciclos · 24 Módulos',
      description:
        'Una trayectoria progresiva en tres ciclos bianuales, diseñada para avanzar paso a paso desde los fundamentos de la interpretación bíblica hasta la síntesis doctrinal y ministerial.',
      summaryMetrics: [
        { id: 'cm-1', label: 'Duración Total', value: '6 Años' },
        { id: 'cm-2', label: 'Ciclos Formativos', value: '3 Ciclos Bianuales' },
        { id: 'cm-3', label: 'Plan Completo', value: '24 Módulos' },
        { id: 'cm-4', label: 'Extensión por Módulo', value: '8 Semanas c/u' },
      ],
      cycles: [
        {
          id: 'ciclo-1',
          step: '01',
          name: 'Estudios Bíblicos',
          years: 'Años 1 y 2',
          yearRange: [1, 2],
          focus: 'Bases doctrinales e interpretación',
          description:
            'Fundamentos sólidos en interpretación bíblica, teología sistemática inicial y panorama completo del Antiguo y Nuevo Testamento.',
          certificateNote: 'Certificado interno de ciclo completado.',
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
          certificateNote: 'Certificado interno de ciclo completado.',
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
          certificateNote: 'Culminación de 6 años · Primera generación prevista a principios de 2027.',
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
      ],
      certifications: {
        eyebrow: 'Certificaciones y Respaldo en Chile',
        title: 'Títulos progresivos con transparencia institucional',
        description:
          'Los certificados y títulos que otorga el Seminario Bíblico Logos cuentan con respaldo ministerial interno e institucional. En Chile no existe una normativa estatal que regule los estudios bíblicos, por lo que no corresponden a grados universitarios ni poseen reconocimiento del Ministerio de Educación.',
      },
      ctaBlock: {
        title: '¿Deseas iniciar tu recorrido bíblico este año?',
        description: 'Postula en línea en pocos minutos o consulta el estado de tu inscripción vigente.',
        applyLabel: 'Postular en Línea',
        statusLabel: 'Consultar Estado',
      },
    },
    methodology: {
      eyebrow: 'Dinámica de Estudio y Cuidado',
      title: '¿Cómo estudiamos y acompañamos en SBL?',
      description:
        'Un ritmo pedagógico claro y sostenible para quienes sirven en su congregación, trabajan o estudian, respaldado por contacto humano directo con docentes y pastores.',
      photoKicker: 'En Vivo por Zoom · Lunes 20:00 hrs',
      photoCaption: 'Estudia con orden desde casa, acompañado por tus profesores y pastores',
      photoUrl: '/assets/aistudio/1796492632177_f6799433.jpg',
      humanSealLabel: 'Sello Humano del Seminario',
      steps: [
        {
          id: 'meth-1',
          step: '01',
          icon: 'fa-video',
          title: 'Clases semanales en vivo por Zoom',
          detail:
            'Cada lunes, de 20:00 a 21:30 horas, nos reunimos en vivo mediante Zoom con exposición bíblica clara, diálogo y espacio para consultas.',
          highlight: false,
        },
        {
          id: 'meth-2',
          step: '02',
          icon: 'fa-circle-play',
          title: 'Grabaciones disponibles para repasar',
          detail:
            'Todas las clases quedan grabadas en el Campus Virtual para que cada estudiante pueda revisarlas cuantas veces desee o ponerse al día.',
          highlight: false,
        },
        {
          id: 'meth-3',
          step: '03',
          icon: 'fa-clipboard-check',
          title: 'Evaluaciones según la naturaleza de cada módulo',
          detail:
            'Algunos módulos contemplan trabajos o evaluaciones específicas, y en otros el desarrollo y la evaluación ocurren directamente durante las clases. Al concluir cada módulo se realiza su cierre evaluativo según el avance vigente del programa.',
          highlight: false,
        },
        {
          id: 'meth-4',
          step: '04',
          icon: 'fa-chalkboard-user',
          title: 'Contacto directo con los profesores',
          detail:
            'Comunicación cercana y accesible con cada docente para resolver dudas bíblicas, orientar lecturas y acompañar el aprendizaje personal.',
          highlight: true,
        },
        {
          id: 'meth-5',
          step: '05',
          icon: 'fa-hands-holding-child',
          title: 'Acompañamiento pastoral constante',
          detail:
            'Cuidado espiritual cercano más allá de lo académico: oración, escucha y guía pastoral para sostener tu vida cristiana y ministerio local.',
          highlight: true,
        },
      ],
    },
    practical: {
      eyebrow: 'Información Práctica · Ciclo {{academic_year}}',
      title: 'Horarios, Requisitos y Aranceles',
      description:
        'Todo lo esencial con total claridad antes de postular: horario en vivo por Zoom, requisitos de ingreso y valores vigentes sin costos adicionales.',
      scheduleCard: {
        badge: 'En Vivo · Zoom',
        title: 'Horario de Clases',
        headline: 'Lunes · 20:00 a 21:30 hrs',
        items: [
          'Sesión semanal en directo de 90 minutos vía Zoom.',
          '4 módulos por año, de 8 semanas cada uno.',
          'Grabaciones disponibles en el Portal para repasar cada clase.',
        ],
      },
      requirementsCard: {
        badge: 'Edad Mínima · 16 años',
        title: 'Requisitos y Convalidación',
        intro: 'Acceso sencillo sin barreras académicas previas para quienes desean estudiar la Palabra.',
        items: [
          {
            id: 'req-1',
            icon: 'fa-cake-candles',
            boldPrefix: 'Edad mínima:',
            text: '16 años cumplidos al momento de postular.',
          },
          {
            id: 'req-2',
            icon: 'fa-wifi',
            boldPrefix: 'Requisito técnico:',
            text: 'únicamente contar con conexión a internet.',
          },
          {
            id: 'req-3',
            icon: 'fa-file-certificate',
            boldPrefix: 'Convalidación:',
            text: 'válida presentando certificado oficial de ramos cursados en otro instituto o seminario.',
          },
          {
            id: 'req-4',
            icon: 'fa-scale-balanced',
            boldPrefix: 'Respaldo institucional:',
            text: 'títulos internos (en Chile no existe norma estatal que regule estudios bíblicos).',
          },
        ],
      },
      feesCard: {
        badge: 'Sin costos adicionales',
        titlePrefix: 'Aranceles {{academic_year}}',
        enrollmentLabel: 'Matrícula Anual',
        monthlyLabel: 'Mensualidad',
        note: 'No existen costos adicionales fuera de los publicados. El medio de pago es transferencia bancaria y no se otorgan becas, ya que mantenemos un valor accesible para que todos puedan estudiar. También existe modalidad Oyente / Libre.',
        linkLabel: 'Ir a Inscripción y Secretaría',
      },
    },
    team: {
      eyebrow: 'Fundadores y Cuerpo Docente',
      title: 'Quienes dieron inicio y enseñan en SBL',
      description:
        'Cada ciclo es acompañado con vocación ministerial, cercanía pastoral y compromiso con la enseñanza bíblica fiel a las Escrituras.',
      members: [
        {
          id: 'team-1',
          name: 'Dra. Estrella Solorza',
          role: 'Cofundadora · Profesora del Seminario',
          bio: 'Pastora en la región de La Araucanía, Chile. Cursó estudios en el IBN de Chile y en FATELA. Posee un doctorado de la Universidad de Dallas, Estados Unidos. Tiene un fuerte énfasis en el evangelismo y en el ministerio con niños.',
          photo: '/assets/aistudio/file_0000000026dc820eb12b99154c64c19b_491e1b5b.png',
        },
        {
          id: 'team-2',
          name: 'Pastor Cristóbal Yévenes',
          role: 'Cofundador · Profesor y Director',
          bio: 'Pastor en la Región Metropolitana de Santiago, Chile. Profesor y fundador del Seminario Bíblico Logos. Escritor y compositor.',
          photo: '/assets/aistudio/file_00000000ec10820eb601c852e16eae47_356ac2bb.png',
        },
        {
          id: 'team-3',
          name: 'Marco Montero',
          role: 'Cofundador · Profesor del Seminario',
          bio: 'Fundador del Seminario Bíblico Logos. Fiel servidor del evangelio de Jesucristo. Profesor del seminario.',
          photo: '/assets/aistudio/file_000000005dc0820e94b2fae7dbf59ca5_c97b0e3f.png',
        },
      ],
      testimonialsTitle: 'Testimonios de Nuestra Comunidad',
      testimonials: [],
    },
    faq: {
      eyebrow: 'Preguntas Frecuentes',
      title: 'Resuelve tus dudas antes de postular',
      description:
        'Información práctica sobre modalidad en vivo por Zoom, evaluaciones, aranceles y acceso al Campus Virtual.',
      items: [
        {
          id: 'faq-1',
          question: '¿Cómo funcionan las clases en línea y qué horario tienen?',
          answer:
            'Las clases se imparten 100% en vivo mediante Zoom los días lunes, de 20:00 a 21:30 horas. Cada módulo dura 8 semanas contínuas para profundizar en una asignatura con orden, y las grabaciones quedan disponibles en el Portal de Alumnos.',
        },
        {
          id: 'faq-2',
          question: '¿Qué edad mínima y requisitos necesito para postular?',
          answer:
            'La edad mínima para ingresar es de 16 años y solo se requiere contar con conexión a internet. No es necesaria formación teológica previa para comenzar desde 1° Año; puedes postular desde «Postular en Línea» y consultar tu estado con tu RUT y correo.',
        },
        {
          id: 'faq-3',
          question: '¿Cómo es la evaluación y el acompañamiento de los profesores?',
          answer:
            'Según la naturaleza de cada módulo, se realizan trabajos o evaluaciones específicas, o bien el desarrollo y la evaluación tienen lugar durante las clases. Además, contamos con contacto directo con los profesores y acompañamiento pastoral cercano a lo largo del proceso.',
        },
        {
          id: 'faq-4',
          question: '¿Qué ocurre si falto a una clase en vivo?',
          answer:
            'Los alumnos pueden justificar sus inasistencias directamente desde el Portal de Alumnos y revisar la grabación completa de la sesión para mantenerse al día con la asignatura.',
        },
        {
          id: 'faq-5',
          question: '¿Se pueden convalidar ramos de otro instituto o seminario?',
          answer:
            'Sí. Un alumno que provenga de otro instituto o seminario puede convalidar ramos presentando un certificado oficial que acredite las materias cursadas.',
        },
        {
          id: 'faq-6',
          question: '¿Cuáles son los aranceles vigentes, el medio de pago y si existen becas?',
          answer:
            'Para el ciclo académico {{academic_year}}, la matrícula anual vigente es de {{enrollment_fee}} y la mensualidad regular es de {{monthly_fee}} ({{billing_months}}). No existen costos adicionales fuera de los publicados. El medio de pago es transferencia electrónica y no existen becas, ya que el valor es accesible para que todos puedan estudiar.',
        },
        {
          id: 'faq-7',
          question: '¿Cuánto dura el programa y qué validez tienen los títulos o certificados?',
          answer:
            'El plan de estudios completo comprende 6 años en 3 ciclos bianuales (24 módulos): Ciclo 1 Estudios Bíblicos (Años 1 y 2), Ciclo 2 Estudios Teológicos (Años 3 y 4) y Ciclo 3 Bachiller en Biblia y Teología (Años 5 y 6). Los títulos otorgados tienen validez interna ministerial, ya que en Chile no existe normativa estatal que regule los estudios bíblicos.',
        },
        {
          id: 'faq-8',
          question: '¿Cuál es la diferencia entre Alumno Regular y Alumno Oyente / Libre?',
          answer:
            'El Alumno Regular cursa el programa con evaluaciones, registro de asistencia, calificaciones y certificación interna progresiva. El Alumno Oyente / Libre participa de las clases y recursos sin evaluaciones calificadas ni obligaciones arancelarias.',
        },
      ],
    },
    enrollmentCta: {
      title: '¿Quieres comenzar tu formación bíblica?',
      description: 'Postula en línea, consulta el estado de tu matrícula o escribe directamente a secretaría académica.',
      applyLabel: 'Postular en Línea',
      statusLabel: 'Estado / Certificado Matrícula',
      loggedText: 'Ya tienes tu sesión iniciada en el portal académico',
      guestText: '¿Ya eres estudiante o docente del seminario?',
      loginButtonLabel: 'Ya soy alumno · Ingresar al Portal',
      returnButtonLabel: 'Volver a mi Portal',
    },
  },
  portal: {
    hubTitle: 'Explorar Portal',
    hubSubtitle: 'Acceso directo a todas las herramientas del portal',
    hubStaffSectionTitle: 'Gestión Docente y Administrativa',
    dockLabels: {
      dashboard: 'Inicio',
      classes: 'Clases',
      chat: 'Chat',
      attendance: 'Asistencia',
      grades: 'Perfil',
      teacher: 'Gestión',
      admin: 'Admin',
      bible: 'Biblia',
    },
    tabLabels: {
      [TabType.DASHBOARD]: 'Inicio',
      [TabType.MY_GRADES]: 'Perfil y Notas',
      [TabType.RECORDED_CLASSES]: 'Clases Grabadas',
      [TabType.LIBRARY]: 'Biblioteca',
      [TabType.TRANSFER]: 'Pagos y Tesorería',
      [TabType.ACADEMIC_PROGRESS]: 'Malla Curricular',
      [TabType.ATTENDANCE]: 'Asistencia',
      [TabType.CERTIFICATES]: 'Certificados',
      [TabType.CALENDAR]: 'Calendario',
      [TabType.ANNOUNCEMENTS]: 'Anuncios',
      [TabType.REQUESTS]: 'Solicitudes',
      [TabType.COMMUNITY]: 'Chat Grupal',
      [TabType.PRAYER_WALL]: 'Muro de Oración',
      [TabType.BIBLE]: 'Biblia Online',
      [TabType.DOCUMENTS]: 'Documentos',
      [TabType.TOOLS]: 'Herramientas de estudio',
      [TabType.TEACHER_PANEL]: 'Gestión Docente',
      [TabType.ADMINISTRATION]: 'Administración',
    },
    dashboard: {
      panelLabel: 'Panel Principal',
      staffBadge: 'Perfil Docente / Administrativo',
      greetingPrefix: 'Bienvenido',
      studentSubtitle: 'Resumen de tu estado financiero, progreso curricular y avisos del ciclo.',
      teacherSubtitle: 'Gestión académica, registro de notas, asistencias y tesorería estudiantil.',
      digitalCardButton: 'Ver mi Carnet Digital',
      quickAccessFinancesTitle: 'Finanzas',
      quickAccessGradesTitle: 'Promedio Global',
      quickAccessAttendanceTitle: 'Asistencia',
      quickAccessClassesTitle: 'Clases Grabadas',
    },
    sectionHeaders: {
      [TabType.MY_GRADES]: {
        eyebrow: 'Ficha del Estudiante',
        title: 'Perfil y Notas · Hoja de Vida',
        subtitle: 'Expediente individual con carnet estudiantil, métricas, notas e historial financiero.',
      },
      [TabType.RECORDED_CLASSES]: {
        eyebrow: 'Videoteca Institucional',
        title: 'Clases Grabadas',
        subtitle: 'Catálogo completo por nivel y módulo para repasar cada sesión.',
      },
      [TabType.LIBRARY]: {
        eyebrow: 'Colección SBL',
        title: 'Biblioteca Digital',
        subtitle: 'Material bibliográfico, módulos de estudio y documentos académicos clasificados.',
      },
      [TabType.TRANSFER]: {
        eyebrow: 'Tesorería Institucional',
        title: 'Datos de Transferencia',
        subtitle: 'Información oficial de cuenta bancaria para pago de matrícula y aranceles mensuales.',
      },
      [TabType.ACADEMIC_PROGRESS]: {
        eyebrow: 'Malla Curricular',
        title: 'Avance Curricular',
        subtitle: 'Progreso integral a través de los 6 años del programa formativo del Seminario Bíblico Logos.',
      },
      [TabType.ATTENDANCE]: {
        eyebrow: 'Control Académico',
        title: 'Asistencia',
        subtitle: 'Registra tus cátedras cursadas y verifica tu historial convalidado en la nube.',
      },
      [TabType.CERTIFICATES]: {
        eyebrow: 'Secretaría y Registro Digital',
        title: 'Certificados Verificables',
        subtitle: 'Emisión oficial con código QR y verificación pública en tiempo real.',
      },
      [TabType.CALENDAR]: {
        eyebrow: 'Agenda Real por Nivel',
        title: 'Calendario Académico',
        subtitle: 'Clases, evaluaciones, entregas y fechas clave filtradas por año curricular (1°–6°).',
      },
      [TabType.ANNOUNCEMENTS]: {
        eyebrow: 'Comunicaciones Oficiales',
        title: 'Tablón de Anuncios',
        subtitle: 'Avisos pastorales, académicos y comunicados directos de la facultad.',
      },
      [TabType.REQUESTS]: {
        eyebrow: 'Trámites Estudiantiles en Línea',
        title: 'Centro de Solicitudes y Justificativos',
        subtitle: 'Canal formal para justificativos de asistencia, certificados y consultas.',
      },
      [TabType.COMMUNITY]: {
        eyebrow: 'Comunidad SBL',
        title: 'Chat Grupal en Vivo',
        subtitle: 'Conversación en tiempo real por cohorte, menciones y recursos compartidos.',
      },
      [TabType.PRAYER_WALL]: {
        eyebrow: 'Comunión e Intercesión SBL',
        title: 'Muro Vivo de Oración',
        subtitle:
          'Un espacio sereno, separado del flujo rápido del chat, para compartir cargas, elevar intercesión por nuestros hermanos y celebrar juntos las oraciones respondidas.',
      },
      [TabType.BIBLE]: {
        eyebrow: 'Cuaderno Exegético en la Nube',
        title: 'Biblia Online de Estudio',
        subtitle: 'Lectura paralela, apuntes exegéticos por módulo en la nube y plan de lectura guiado.',
      },
      [TabType.DOCUMENTS]: {
        eyebrow: 'Recursos Académicos',
        title: 'Documentos y Materiales',
        subtitle: 'Materiales oficiales, guías de estudio y fichas institucionales para descarga y consulta.',
      },
      [TabType.TOOLS]: {
        eyebrow: 'Recursos Externos',
        title: 'Herramientas de Estudio',
        subtitle: 'Plataformas seleccionadas para investigación exegética, teológica y bíblica.',
      },
      [TabType.ADMINISTRATION]: {
        eyebrow: 'Gestión y Autoadministración',
        title: 'Panel Administrativo General',
        subtitle: 'Control integral de textos web, alumnos, trayectorias curriculares, finanzas y sistema.',
      },
    },
    documents: DOCUMENTS.map((d) => ({ ...d })),
    tools: TOOLS.map((t) => ({ ...t })),
    transfer: {
      cardKicker: 'Cuenta Oficial',
      proofTitle: 'Envío Obligatorio de Comprobante',
      proofInstructions:
        'Una vez realizada la transferencia, envía el comprobante al correo oficial para validar y registrar tu pago en el sistema:',
      suggestedSubjectsTitle: 'Asuntos sugeridos para agilizar la validación:',
      suggestedSubjects: ['MATRICULA SEMINARIO', 'MENSUALIDAD SEMINARIO'],
      contactCardTitle: 'Contacto de Tesorería',
    },
    customBlocks: [],
  },
};

export function sanitizeSafeHref(raw: unknown, fallback = '#'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://') || lower.startsWith('mailto:')) {
    return trimmed;
  }
  return fallback;
}

export function interpolateCmsTokens(
  text: string | undefined | null,
  vars: {
    academicYear?: number;
    enrollmentFee?: string;
    monthlyFee?: string;
    billingMonths?: string;
  }
): string {
  const source = typeof text === 'string' ? text : '';
  if (!source.includes('{{')) return source;
  return source
    .replace(/\{\{\s*academic_year\s*\}\}/gi, String(vars.academicYear ?? new Date().getFullYear()))
    .replace(/\{\{\s*enrollment_fee\s*\}\}/gi, vars.enrollmentFee || '$10.000')
    .replace(/\{\{\s*monthly_fee\s*\}\}/gi, vars.monthlyFee || '$8.000')
    .replace(/\{\{\s*billing_months\s*\}\}/gi, vars.billingMonths || 'Marzo a Noviembre');
}

function mergeArray<T>(incoming: unknown, fallback: T[]): T[] {
  return Array.isArray(incoming) ? (incoming as T[]) : fallback.map((item) => ({ ...item }));
}

export function mergeSiteCmsConfig(raw: unknown): SiteCmsConfig {
  const d = DEFAULT_SITE_CMS_CONFIG;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return JSON.parse(JSON.stringify(d)) as SiteCmsConfig;
  }
  const r = raw as Partial<SiteCmsConfig>;
  const rBrand = (r.brand || {}) as Partial<SiteCmsConfig['brand']>;
  const rLanding = (r.landing || {}) as Partial<SiteCmsConfig['landing']>;
  const rPortal = (r.portal || {}) as Partial<SiteCmsConfig['portal']>;

  const mergedSectionHeaders: Record<string, { eyebrow: string; title: string; subtitle: string }> = {};
  for (const [key, defVal] of Object.entries(d.portal.sectionHeaders)) {
    const incVal = rPortal.sectionHeaders?.[key];
    mergedSectionHeaders[key] = {
      eyebrow: typeof incVal?.eyebrow === 'string' ? incVal.eyebrow : defVal.eyebrow,
      title: typeof incVal?.title === 'string' ? incVal.title : defVal.title,
      subtitle: typeof incVal?.subtitle === 'string' ? incVal.subtitle : defVal.subtitle,
    };
  }
  if (rPortal.sectionHeaders && typeof rPortal.sectionHeaders === 'object') {
    for (const [k, v] of Object.entries(rPortal.sectionHeaders)) {
      if (!mergedSectionHeaders[k] && v && typeof v === 'object') {
        mergedSectionHeaders[k] = {
          eyebrow: typeof v.eyebrow === 'string' ? v.eyebrow : '',
          title: typeof v.title === 'string' ? v.title : '',
          subtitle: typeof v.subtitle === 'string' ? v.subtitle : '',
        };
      }
    }
  }

  return {
    version: typeof r.version === 'number' ? r.version : d.version,
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : undefined,
    updated_by_name: typeof r.updated_by_name === 'string' ? r.updated_by_name : undefined,
    brand: {
      ...d.brand,
      ...rBrand,
      footerNavLinks: mergeArray(rBrand.footerNavLinks, d.brand.footerNavLinks),
    },
    landing: {
      sectionVisibility: {
        ...d.landing.sectionVisibility,
        ...(rLanding.sectionVisibility || {}),
      },
      hero: {
        ...d.landing.hero,
        ...(rLanding.hero || {}),
        metrics: mergeArray(rLanding.hero?.metrics, d.landing.hero.metrics),
      },
      history: {
        ...d.landing.history,
        ...(rLanding.history || {}),
        milestones: mergeArray(rLanding.history?.milestones, d.landing.history.milestones),
      },
      identity: {
        ...d.landing.identity,
        ...(rLanding.identity || {}),
        pillars: mergeArray(rLanding.identity?.pillars, d.landing.identity.pillars),
        contrastBand: {
          ...d.landing.identity.contrastBand,
          ...(rLanding.identity?.contrastBand || {}),
          metrics: mergeArray(
            rLanding.identity?.contrastBand?.metrics,
            d.landing.identity.contrastBand.metrics
          ),
        },
      },
      campus: {
        ...d.landing.campus,
        ...(rLanding.campus || {}),
        tabs: mergeArray(rLanding.campus?.tabs, d.landing.campus.tabs),
      },
      curriculum: {
        ...d.landing.curriculum,
        ...(rLanding.curriculum || {}),
        summaryMetrics: mergeArray(
          rLanding.curriculum?.summaryMetrics,
          d.landing.curriculum.summaryMetrics
        ),
        cycles: mergeArray(rLanding.curriculum?.cycles, d.landing.curriculum.cycles),
        certifications: {
          ...d.landing.curriculum.certifications,
          ...(rLanding.curriculum?.certifications || {}),
        },
        ctaBlock: {
          ...d.landing.curriculum.ctaBlock,
          ...(rLanding.curriculum?.ctaBlock || {}),
        },
      },
      methodology: {
        ...d.landing.methodology,
        ...(rLanding.methodology || {}),
        steps: mergeArray(rLanding.methodology?.steps, d.landing.methodology.steps),
      },
      practical: {
        ...d.landing.practical,
        ...(rLanding.practical || {}),
        scheduleCard: {
          ...d.landing.practical.scheduleCard,
          ...(rLanding.practical?.scheduleCard || {}),
          items: Array.isArray(rLanding.practical?.scheduleCard?.items)
            ? rLanding.practical!.scheduleCard!.items
            : [...d.landing.practical.scheduleCard.items],
        },
        requirementsCard: {
          ...d.landing.practical.requirementsCard,
          ...(rLanding.practical?.requirementsCard || {}),
          items: mergeArray(
            rLanding.practical?.requirementsCard?.items,
            d.landing.practical.requirementsCard.items
          ),
        },
        feesCard: {
          ...d.landing.practical.feesCard,
          ...(rLanding.practical?.feesCard || {}),
        },
      },
      team: {
        ...d.landing.team,
        ...(rLanding.team || {}),
        members: mergeArray(rLanding.team?.members, d.landing.team.members),
        testimonials: mergeArray(rLanding.team?.testimonials, d.landing.team.testimonials),
      },
      faq: {
        ...d.landing.faq,
        ...(rLanding.faq || {}),
        items: mergeArray(rLanding.faq?.items, d.landing.faq.items),
      },
      enrollmentCta: {
        ...d.landing.enrollmentCta,
        ...(rLanding.enrollmentCta || {}),
      },
    },
    portal: {
      hubTitle: typeof rPortal.hubTitle === 'string' ? rPortal.hubTitle : d.portal.hubTitle,
      hubSubtitle: typeof rPortal.hubSubtitle === 'string' ? rPortal.hubSubtitle : d.portal.hubSubtitle,
      hubStaffSectionTitle:
        typeof rPortal.hubStaffSectionTitle === 'string'
          ? rPortal.hubStaffSectionTitle
          : d.portal.hubStaffSectionTitle,
      dockLabels: {
        ...d.portal.dockLabels,
        ...(rPortal.dockLabels || {}),
      },
      tabLabels: {
        ...d.portal.tabLabels,
        ...(rPortal.tabLabels || {}),
      },
      dashboard: {
        ...d.portal.dashboard,
        ...(rPortal.dashboard || {}),
      },
      sectionHeaders: mergedSectionHeaders,
      documents: mergeArray(rPortal.documents, d.portal.documents),
      tools: mergeArray(rPortal.tools, d.portal.tools),
      transfer: {
        ...d.portal.transfer,
        ...(rPortal.transfer || {}),
        suggestedSubjects: Array.isArray(rPortal.transfer?.suggestedSubjects)
          ? rPortal.transfer!.suggestedSubjects
          : [...d.portal.transfer.suggestedSubjects],
      },
      customBlocks: mergeArray(rPortal.customBlocks, d.portal.customBlocks),
    },
  };
}
