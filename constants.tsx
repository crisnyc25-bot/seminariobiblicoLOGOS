
import { ClassModule, DocumentItem, ToolItem } from './types';

export const COLORS = {
  primary: '#0a3352',
  yellow: '#fad02c',
  green: '#10b981',
  orange: '#f97316',
  lightBlue: '#e0f2fe'
};

export const MODULES_BY_YEAR: Record<string, string[]> = {
  '1° Año': ['Teología Sistemática', 'Hermenéutica', 'Pentateuco', 'Homilética'],
  '2° Año': ['Liderazgo Espiritual', 'Libros Históricos', 'Evangelios Sinópticos', 'Ética Cristiana'],
  '3° Año': ['Teología Juanina', 'Hechos', 'Libros Poéticos', 'Romanos y Gálatas'],
  '4° Año': ['1° y 2° Corintios', 'Libros Proféticos', 'Epístolas Paulinas I', 'Religiones Comparadas'],
  '5° Año': ['Epístolas Paulinas II', 'Dinámicas de Grupos Pequeños', 'Apocalipsis y Daniel', 'Epístolas Universales'],
  '6° Año': ['Homilética II', 'Historia de la Iglesia', 'Hermenéutica II', 'Apologética']
};

export interface Subject {
  name: string;
  year: number;
  category: 'biblicos' | 'teologicos' | 'bachiller';
}

export const CURRICULUM: Subject[] = [
  // PRIMER AÑO - ESTUDIOS BÍBLICOS
  { name: 'Teología Sistemática', year: 1, category: 'biblicos' },
  { name: 'Hermenéutica', year: 1, category: 'biblicos' },
  { name: 'Pentateuco', year: 1, category: 'biblicos' },
  { name: 'Homilética', year: 1, category: 'biblicos' },

  // SEGUNDO AÑO - ESTUDIOS BÍBLICOS
  { name: 'Liderazgo Espiritual', year: 2, category: 'biblicos' },
  { name: 'Libros Históricos', year: 2, category: 'biblicos' },
  { name: 'Evangelios Sinópticos', year: 2, category: 'biblicos' },
  { name: 'Ética Cristiana', year: 2, category: 'biblicos' },

  // TERCER AÑO - ESTUDIOS TEOLÓGICOS
  { name: 'Teología Juanina', year: 3, category: 'teologicos' },
  { name: 'Hechos', year: 3, category: 'teologicos' },
  { name: 'Libros Poéticos', year: 3, category: 'teologicos' },
  { name: 'Romanos y Gálatas', year: 3, category: 'teologicos' },

  // CUARTO AÑO - ESTUDIOS TEOLÓGICOS
  { name: '1° y 2° Corintios', year: 4, category: 'teologicos' },
  { name: 'Libros Proféticos', year: 4, category: 'teologicos' },
  { name: 'Epístolas Paulinas I', year: 4, category: 'teologicos' },
  { name: 'Religiones Comparadas', year: 4, category: 'teologicos' },

  // QUINTO AÑO - BACHILLER EN BIBLIA Y TEOLOGÍA
  { name: 'Epístolas Paulinas II', year: 5, category: 'bachiller' },
  { name: 'Dinámicas de Grupos Pequeños', year: 5, category: 'bachiller' },
  { name: 'Apocalipsis y Daniel', year: 5, category: 'bachiller' },
  { name: 'Epístolas Universales', year: 5, category: 'bachiller' },

  // SEXTO AÑO - BACHILLER EN BIBLIA Y TEOLOGÍA
  { name: 'Homilética II', year: 6, category: 'bachiller' },
  { name: 'Historia de la Iglesia', year: 6, category: 'bachiller' },
  { name: 'Hermenéutica II', year: 6, category: 'bachiller' },
  { name: 'Apologética', year: 6, category: 'bachiller' },
];

export const YEAR1_CLASSES: ClassModule[] = [
  { id: 'y1-m1', title: 'Teología Sistemática', description: 'Estudio ordenado de las doctrinas bíblicas.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqhowjB6GStsshBwhq_r9mO', icon: 'fa-layer-group', headerClass: 'border-b-[#fad02c]' },
  { id: 'y1-m2', title: 'Hermenéutica', description: 'Principios básicos de interpretación bíblica.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoMAYaokRqhfOoQ2Uu350n4', icon: 'fa-search', headerClass: 'border-b-[#10b981]' },
  { id: 'y1-m3', title: 'Pentateuco', description: 'Estudio de los primeros cinco libros de la Biblia.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZr3j2su5jYUgx-D0amHyvMw', icon: 'fa-scroll', headerClass: 'border-b-[#f97316]' },
  { id: 'y1-m4', title: 'Homilética', description: 'Preparación y entrega de mensajes bíblicos.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpRAzduXRMiLVq2sncg1Ouk', icon: 'fa-microphone', headerClass: 'border-b-[#0a3352]' }
];

export const YEAR2_CLASSES: ClassModule[] = [
  { id: 'y2-m1', title: 'Liderazgo Espiritual', description: 'Principios bíblicos para el liderazgo cristiano.', playlistUrl: '', icon: 'fa-users', headerClass: 'border-b-[#fad02c]' },
  { id: 'y2-m2', title: 'Libros Históricos', description: 'Historia de Israel y contexto bíblico.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpKYVc6QXTSJyH_Wy72Z6hk', icon: 'fa-landmark', headerClass: 'border-b-[#10b981]' },
  { id: 'y2-m3', title: 'Evangelios Sinópticos', description: 'Vida y obra de Jesucristo según Mateo, Marcos y Lucas.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoKFHjf_HD0V_NxqS51-vgW', icon: 'fa-cross', headerClass: 'border-b-[#f97316]' },
  { id: 'y2-m4', title: 'Ética Cristiana', description: 'La conducta cristiana a la luz de las Escrituras.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqbPrxaTwWUv9PlvzxC_g6w', icon: 'fa-balance-scale-left', headerClass: 'border-b-[#0a3352]' }
];

export const YEAR3_CLASSES: ClassModule[] = [
  {
    id: 'y3-m1',
    title: 'Teología Juanina',
    description: 'Estudio profundo de los escritos del apóstol Juan: Evangelio, Epístolas y conceptos teológicos clave.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZruyjDUVjsjodoP562s4IWP',
    icon: 'fa-book-bible',
    headerClass: 'border-b-[#fad02c]'
  },
  {
    id: 'y3-m2',
    title: 'Hechos',
    description: 'Historia de la iglesia primitiva, los viajes misioneros y la expansión del evangelio.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZojs9wxnDLaNqXjwLjsCCzx',
    icon: 'fa-earth-americas',
    headerClass: 'border-b-[#10b981]'
  },
  {
    id: 'y3-m3',
    title: 'Libros Poéticos',
    description: 'Análisis literario y espiritual de Salmos, Proverbios, Job, Eclesiastés y Cantares.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqcFShdUPDp3BImSGxqKwD5',
    icon: 'fa-feather-pointed',
    headerClass: 'border-b-[#f97316]'
  },
  {
    id: 'y3-m4',
    title: 'Romanos y Gálatas',
    description: 'Exposición doctrinal fundamental sobre la justificación, la fe y la vida cristiana.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZodLZEnIy0zGZvna1RhHjvZ',
    icon: 'fa-scroll',
    headerClass: 'border-b-[#0a3352]'
  }
];

export const YEAR4_CLASSES: ClassModule[] = [
  {
    id: 'y4-m1',
    title: '1° y 2° Corintios',
    description: 'Estudio exegético de las cartas de Pablo a la iglesia en Corinto, abordando problemas eclesiales y soluciones doctrinales.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZrNec9-o32NA_NTCj2Gw63T',
    icon: 'fa-envelope-open-text',
    headerClass: 'border-b-[#fad02c]'
  },
  {
    id: 'y4-m2',
    title: 'Libros Proféticos',
    description: 'Análisis de los profetas mayores y menores, su contexto histórico y su mensaje mesiánico.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZq5ynNVsXtiFIEEu-AjqjqC',
    icon: 'fa-fire-alt',
    headerClass: 'border-b-[#10b981]'
  },
  {
    id: 'y4-m3',
    title: 'Epístolas Paulinas I',
    description: 'Primer grupo de cartas del apóstol Pablo, analizando su estructura y propósito teológico.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLOK3nRoFcMe8',
    icon: 'fa-pen-nib',
    headerClass: 'border-b-[#f97316]'
  },
  {
    id: 'y4-m4',
    title: 'Religiones Comparadas',
    description: 'Estudio de las principales religiones del mundo y sectas desde una perspectiva bíblica y apologética.',
    playlistUrl: '',
    icon: 'fa-balance-scale',
    headerClass: 'border-b-[#0a3352]'
  }
];

export const YEAR5_CLASSES: ClassModule[] = [
  { id: 'y5-m1', title: 'Epístolas Paulinas II', description: 'Estudio continuado de las epístolas del apóstol Pablo y su aplicación eclesial.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoykWRcE4cp0IWqpzGSXkPP', icon: 'fa-envelope-open-text', headerClass: 'border-b-[#fad02c]' },
  { id: 'y5-m2', title: 'Dinámicas de Grupos Pequeños', description: 'Herramientas prácticas para la formación de creyentes y liderazgo efectivo.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZoWJDwZDjrFQkXo2o9CrCxl', icon: 'fa-people-arrows', headerClass: 'border-b-[#10b981]' },
  { id: 'y5-m3', title: 'Apocalipsis y Daniel', description: 'Doctrina de las últimas cosas, profecía bíblica y el plan final de Dios.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZrNZV1m5ga66lO8gjC5jgx7', icon: 'fa-hourglass-half', headerClass: 'border-b-[#f97316]' },
  { id: 'y5-m4', title: 'Epístolas Universales', description: 'Santiago, Pedro, Juan y Judas: Exhortaciones a la iglesia general.', playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZpg_W3L6NG-6NYehfSd76Zf', icon: 'fa-globe', headerClass: 'border-b-[#0a3352]' }
];

export const YEAR6_CLASSES: ClassModule[] = [
  {
    id: 'y6-m1',
    title: 'Homilética II',
    description: 'Perfeccionamiento en la preparación y entrega de sermones, con énfasis en la exposición bíblica avanzada.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqZ_vJnHZpOhWG1Pe8n6LpC',
    icon: 'fa-microphone-alt',
    headerClass: 'border-b-[#fad02c]'
  },
  {
    id: 'y6-m2',
    title: 'Historia de la Iglesia',
    description: 'Estudio del desarrollo de la iglesia cristiana desde los apóstoles hasta la actualidad.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLWDUq3zNJXFg',
    icon: 'fa-monument',
    headerClass: 'border-b-[#10b981]'
  },
  {
    id: 'y6-m3',
    title: 'Hermenéutica II',
    description: 'Reglas y métodos avanzados de interpretación bíblica aplicados a géneros literarios complejos.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLWg_ID6b5ShA',
    icon: 'fa-search',
    headerClass: 'border-b-[#f97316]'
  },
  {
    id: 'y6-m4',
    title: 'Apologética',
    description: 'Defensa racional y bíblica de la fe cristiana ante los desafíos contemporáneos.',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLuSCiEP67LZqA_qBxVJ7XeHqtw9pD9ZZE',
    icon: 'fa-shield-alt',
    headerClass: 'border-b-[#0a3352]'
  }
];

export const CLASSES_BY_YEAR: Record<string, ClassModule[]> = {
  '1° Año': YEAR1_CLASSES,
  '2° Año': YEAR2_CLASSES,
  '3° Año': YEAR3_CLASSES,
  '4° Año': YEAR4_CLASSES,
  '5° Año': YEAR5_CLASSES,
  '6° Año': YEAR6_CLASSES,
};

export const ALL_CLASSES_LIST: ClassModule[] = [
  ...YEAR1_CLASSES,
  ...YEAR2_CLASSES,
  ...YEAR3_CLASSES,
  ...YEAR4_CLASSES,
  ...YEAR5_CLASSES,
  ...YEAR6_CLASSES,
];

export const ALL_MODULES_FLAT = ALL_CLASSES_LIST.map(c => c.title).sort();

export const DOCUMENTS: DocumentItem[] = [
  {
    id: 'doc1',
    title: 'Presentación SBL',
    description: 'Documento informativo general sobre el seminario.',
    url: 'https://drive.google.com/file/d/1V_-0a-twN2D32Vyyt3sd43-dOg3KJqsr/view?usp=sharing',
    icon: 'fa-file-powerpoint',
    accentClass: 'text-[#fad02c]'
  },
  {
    id: 'doc2',
    title: 'Ficha de Inscripción SBL',
    description: 'Formulario oficial para nuevos alumnos.',
    url: 'https://drive.google.com/file/d/1Hcz4WPzfrLrpiwri8uWWz-GgyHdau-Y5/view?usp=sharing',
    icon: 'fa-user-plus',
    accentClass: 'text-[#10b981]'
  },
  {
    id: 'doc3',
    title: 'Guía de Estudio',
    description: 'Material de apoyo para estudios bíblicos y devocionales personales.',
    url: 'https://drive.google.com/file/d/1nyZAGF437N5uzoM8x0H8uv9UKblAkgwX/view?usp=sharing',
    icon: 'fa-map-marked-alt',
    accentClass: 'text-[#f97316]'
  },
  {
    id: 'doc4',
    title: 'Meditaciones de Hechos',
    description: 'Material de apoyo para la materia de Hechos de los Apóstoles.',
    url: 'https://drive.google.com/file/d/1CrTlbPfMyY-w-qMvk6qHNYaT4dI40eBk/view?usp=sharing',
    icon: 'fa-lightbulb',
    accentClass: 'text-[#0a3352]'
  }
];

export const TOOLS: ToolItem[] = [
  {
    id: 'tool1',
    name: 'BibleGateway',
    description: 'Plataforma líder para la lectura y estudio de la Biblia en múltiples versiones e idiomas.',
    url: 'https://www.biblegateway.com/',
    icon: 'fa-book',
    colorClass: 'border-t-[#fad02c]'
  },
  {
    id: 'tool2',
    name: 'Enduring Word',
    description: 'Comentario bíblico exhaustivo, verso por verso, en línea y gratuito.',
    url: 'https://es.enduringword.com/',
    icon: 'fa-comment-dots',
    colorClass: 'border-t-[#10b981]'
  },
  {
    id: 'tool3',
    name: 'Biblia Interlineal',
    description: 'Herramienta fundamental para consultar el texto original Griego y Hebreo.',
    url: 'https://logosklogos.com/',
    icon: 'fa-language',
    colorClass: 'border-t-[#f97316]'
  }
];
