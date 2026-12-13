import { normalizeBaseSubjectName } from './gradeService';

export interface ReadingPlanChapter {
  chapterId: string; // Formato USFM API.Bible ej: 'GEN.1'
  bookId: string;    // ej: 'GEN'
  label: string;     // ej: 'Génesis 1'
  focus?: string;    // Enfoque breve del pasaje
}

export interface ModuleReadingPlan {
  id: string;
  moduleName: string;
  yearLevel: number;
  title: string;
  description: string;
  chapters: ReadingPlanChapter[];
}

function buildRange(
  bookId: string,
  bookName: string,
  start: number,
  end: number,
  focus?: string
): ReadingPlanChapter[] {
  const items: ReadingPlanChapter[] = [];
  for (let ch = start; ch <= end; ch++) {
    items.push({
      chapterId: `${bookId}.${ch}`,
      bookId,
      label: `${bookName} ${ch}`,
      focus,
    });
  }
  return items;
}

export const MODULE_READING_PLANS: ModuleReadingPlan[] = [
  // 1° AÑO
  {
    id: 'y1-teologia-sistematica',
    moduleName: 'Teología Sistemática',
    yearLevel: 1,
    title: 'Fundamentos Bíblicos de la Doctrina',
    description: 'Pasajes clave sobre revelación, Trinidad, creación, redención y esperanza cristiana.',
    chapters: [
      ...buildRange('PSA', 'Salmos', 19, 19, 'Revelación general y especial'),
      ...buildRange('JHN', 'Juan', 1, 1, 'El Verbo eterno'),
      ...buildRange('ROM', 'Romanos', 3, 5, 'Justificación por la fe'),
      ...buildRange('ROM', 'Romanos', 8, 8, 'Vida en el Espíritu'),
      ...buildRange('EPH', 'Efesios', 1, 2, 'Propósito eterno y gracia'),
      ...buildRange('COL', 'Colosenses', 1, 2, 'Preeminencia de Cristo'),
      ...buildRange('1CO', '1 Corintios', 15, 15, 'La resurrección'),
      ...buildRange('REV', 'Apocalipsis', 21, 22, 'Consumación y nueva creación'),
    ],
  },
  {
    id: 'y1-hermeneutica',
    moduleName: 'Hermenéutica',
    yearLevel: 1,
    title: 'Principios de Interpretación en el Texto',
    description: 'Lecturas que ejemplifican narrativa, poesía, profecía, evangelio, epístola y tipología.',
    chapters: [
      ...buildRange('NEH', 'Nehemías', 8, 8, 'Leer e interpretar con claridad'),
      ...buildRange('PSA', 'Salmos', 1, 2, 'Paralelismo hebreo'),
      ...buildRange('ISA', 'Isaías', 53, 53, 'Profecía mesiánica'),
      ...buildRange('MAT', 'Mateo', 13, 13, 'Parábolas del Reino'),
      ...buildRange('LUK', 'Lucas', 24, 24, 'Hermenéutica cristocéntrica'),
      ...buildRange('GAL', 'Gálatas', 3, 4, 'Argumentación paulina'),
      ...buildRange('HEB', 'Hebreos', 1, 2, 'Uso del AT en el NT'),
      ...buildRange('2TI', '2 Timoteo', 2, 3, 'Trazar bien la Palabra'),
    ],
  },
  {
    id: 'y1-pentateuco',
    moduleName: 'Pentateuco',
    yearLevel: 1,
    title: 'Recorrido por los 5 Libros de la Ley',
    description: 'Creación, pacto abrahámico, liberación del éxodo, santidad y renovación del pacto.',
    chapters: [
      ...buildRange('GEN', 'Génesis', 1, 3, 'Creación y caída'),
      ...buildRange('GEN', 'Génesis', 12, 12, 'Llamamiento a Abraham'),
      ...buildRange('GEN', 'Génesis', 15, 15, 'Pacto y fe'),
      ...buildRange('EXO', 'Éxodo', 3, 3, 'El Dios que libera'),
      ...buildRange('EXO', 'Éxodo', 12, 12, 'La Pascua'),
      ...buildRange('EXO', 'Éxodo', 19, 20, 'Sinaí y el Decálogo'),
      ...buildRange('LEV', 'Levítico', 16, 16, 'El día de expiación'),
      ...buildRange('NUM', 'Números', 13, 14, 'Fe y peregrinación'),
      ...buildRange('DEU', 'Deuteronomio', 6, 6, 'El Shemá'),
      ...buildRange('DEU', 'Deuteronomio', 30, 30, 'Fidelidad y elección'),
    ],
  },
  {
    id: 'y1-homiletica',
    moduleName: 'Homilética',
    yearLevel: 1,
    title: 'Grandes Sermones y Discursos Bíblicos',
    description: 'Modelos bíblicos de predicación expositiva, evangelística y pastoral.',
    chapters: [
      ...buildRange('MAT', 'Mateo', 5, 7, 'Sermón del Monte'),
      ...buildRange('ACT', 'Hechos', 2, 2, 'Sermón de Pentecostés'),
      ...buildRange('ACT', 'Hechos', 7, 7, 'Discurso histórico de Esteban'),
      ...buildRange('ACT', 'Hechos', 13, 13, 'Predicación en Antioquía'),
      ...buildRange('ACT', 'Hechos', 17, 17, 'Discurso en el Areópago'),
      ...buildRange('ACT', 'Hechos', 20, 20, 'Exhortación a ancianos en Mileto'),
      ...buildRange('1CO', '1 Corintios', 2, 2, 'La predicación de la cruz'),
      ...buildRange('2TI', '2 Timoteo', 4, 4, 'Predica la Palabra'),
    ],
  },

  // 2° AÑO
  {
    id: 'y2-liderazgo-espiritual',
    moduleName: 'Liderazgo Espiritual',
    yearLevel: 2,
    title: 'Liderazgo de Servicio y Carácter',
    description: 'Modelos bíblicos de liderazgo desde Moisés y Nehemías hasta Cristo y Pablo.',
    chapters: [
      ...buildRange('EXO', 'Éxodo', 18, 18, 'Delegación y consejo'),
      ...buildRange('JOS', 'Josué', 1, 1, 'Transición y valentía'),
      ...buildRange('NEH', 'Nehemías', 1, 2, 'Visión y oración'),
      ...buildRange('MRK', 'Marcos', 10, 10, 'El líder siervo'),
      ...buildRange('JHN', 'Juan', 13, 13, 'Lavamiento de pies'),
      ...buildRange('1TI', '1 Timoteo', 3, 4, 'Carácter del obrero'),
      ...buildRange('TIT', 'Tito', 1, 2, 'Integridad y enseñanza'),
      ...buildRange('1PE', '1 Pedro', 5, 5, 'Apacentar sin señorío'),
    ],
  },
  {
    id: 'y2-libros-historicos',
    moduleName: 'Libros Históricos',
    yearLevel: 2,
    title: 'De la Conquista al Retorno del Exilio',
    description: 'Episodios medulares de Josué, Jueces, Rut, Samuel, Reyes, Esdras y Nehemías.',
    chapters: [
      ...buildRange('JOS', 'Josué', 24, 24, 'Renovación del pacto en Siquem'),
      ...buildRange('JDG', 'Jueces', 2, 2, 'Ciclo de infidelidad y liberación'),
      ...buildRange('RUT', 'Rut', 1, 4, 'Redención y fidelidad'),
      ...buildRange('1SA', '1 Samuel', 16, 17, 'Ungimiento de David'),
      ...buildRange('2SA', '2 Samuel', 7, 7, 'Pacto davídico'),
      ...buildRange('1KI', '1 Reyes', 8, 8, 'Dedicación del templo'),
      ...buildRange('1KI', '1 Reyes', 18, 18, 'Elías en el Carmelo'),
      ...buildRange('2KI', '2 Reyes', 22, 23, 'Reforma de Josías'),
      ...buildRange('EZR', 'Esdras', 7, 7, 'Corazón dispuesto para la Ley'),
    ],
  },
  {
    id: 'y2-evangelios-sinopticos',
    moduleName: 'Evangelios Sinópticos',
    yearLevel: 2,
    title: 'Ministerio de Jesús en Mateo, Marcos y Lucas',
    description: 'Nacimiento, Reino de Dios, milagros, pasión y resurrección en los Sinópticos.',
    chapters: [
      ...buildRange('LUK', 'Lucas', 1, 2, 'Encarnación y nacimiento'),
      ...buildRange('MAT', 'Mateo', 3, 4, 'Bautismo y tentación'),
      ...buildRange('MRK', 'Marcos', 1, 2, 'Autoridad del Reino'),
      ...buildRange('MAT', 'Mateo', 16, 17, 'Confesión y transfiguración'),
      ...buildRange('LUK', 'Lucas', 10, 10, 'El buen samaritano'),
      ...buildRange('LUK', 'Lucas', 15, 15, 'Parábolas de la misericordia'),
      ...buildRange('MRK', 'Marcos', 14, 16, 'Pasión y resurrección'),
      ...buildRange('MAT', 'Mateo', 28, 28, 'La Gran Comisión'),
    ],
  },
  {
    id: 'y2-etica-cristiana',
    moduleName: 'Ética Cristiana',
    yearLevel: 2,
    title: 'Conducta del Discípulo en el Mundo',
    description: 'Fundamentos morales de las Escrituras para la familia, la justicia y la vida pública.',
    chapters: [
      ...buildRange('EXO', 'Éxodo', 20, 20, 'Los diez mandamientos'),
      ...buildRange('MIC', 'Miqueas', 6, 6, 'Justicia, misericordia y humildad'),
      ...buildRange('MAT', 'Mateo', 5, 6, 'Ética del Reino'),
      ...buildRange('ROM', 'Romanos', 12, 14, 'Vida consagrada y amor al prójimo'),
      ...buildRange('1CO', '1 Corintios', 6, 6, 'Santidad del cuerpo'),
      ...buildRange('1CO', '1 Corintios', 13, 13, 'El camino del amor'),
      ...buildRange('EPH', 'Efesios', 4, 5, 'Nueva vida y relaciones'),
      ...buildRange('JAS', 'Santiago', 2, 2, 'Fe y obras de misericordia'),
    ],
  },

  // 3° AÑO
  {
    id: 'y3-teologia-juanina',
    moduleName: 'Teología Juanina',
    yearLevel: 3,
    title: 'Evangelio y Epístolas de Juan',
    description: 'Luz, vida eterna, permanencia en Cristo y comunión en el amor.',
    chapters: [
      ...buildRange('JHN', 'Juan', 1, 4, 'Verbo, nuevo nacimiento y agua viva'),
      ...buildRange('JHN', 'Juan', 6, 6, 'Pan de vida'),
      ...buildRange('JHN', 'Juan', 10, 10, 'El Buen Pastor'),
      ...buildRange('JHN', 'Juan', 14, 17, 'Discurso de despedida y oración sacerdotal'),
      ...buildRange('1JN', '1 Juan', 1, 5, 'Luz, amor y certeza en Cristo'),
    ],
  },
  {
    id: 'y3-hechos',
    moduleName: 'Hechos',
    yearLevel: 3,
    title: 'Expansión de la Iglesia Primitiva',
    description: 'Lectura estructurada de Hechos: Jerusalén, Judea, Samaria y hasta lo último de la tierra.',
    chapters: [
      ...buildRange('ACT', 'Hechos', 1, 2, 'Promesa y Pentecostés'),
      ...buildRange('ACT', 'Hechos', 4, 4, 'Valentía y comunión'),
      ...buildRange('ACT', 'Hechos', 8, 10, 'Samaria, el etíope y Cornelio'),
      ...buildRange('ACT', 'Hechos', 13, 15, 'Misión a gentiles y Concilio de Jerusalén'),
      ...buildRange('ACT', 'Hechos', 16, 17, 'Europa: Filipos, Tesalónica y Atenas'),
      ...buildRange('ACT', 'Hechos', 19, 20, 'Éfeso y despedida en Mileto'),
      ...buildRange('ACT', 'Hechos', 26, 28, 'Testimonio ante reyes y llegada a Roma'),
    ],
  },
  {
    id: 'y3-libros-poeticos',
    moduleName: 'Libros Poéticos',
    yearLevel: 3,
    title: 'Sabiduría y Adoración en Israel',
    description: 'Selección devocional y literaria de Job, Salmos, Proverbios, Eclesiastés y Cantares.',
    chapters: [
      ...buildRange('JOB', 'Job', 1, 2, 'Integridad ante la prueba'),
      ...buildRange('JOB', 'Job', 38, 38, 'Soberanía de Dios en la creación'),
      ...buildRange('PSA', 'Salmos', 23, 23, 'Confianza pastoral'),
      ...buildRange('PSA', 'Salmos', 51, 51, 'Arrepentimiento y restauración'),
      ...buildRange('PSA', 'Salmos', 103, 103, 'Bendición y misericordia'),
      ...buildRange('PSA', 'Salmos', 139, 139, 'Omnisciencia de Dios'),
      ...buildRange('PRO', 'Proverbios', 1, 3, 'El principio de la sabiduría'),
      ...buildRange('ECC', 'Eclesiastés', 3, 3, 'Todo tiene su tiempo'),
      ...buildRange('ECC', 'Eclesiastés', 12, 12, 'El fin del discurso'),
      ...buildRange('SNG', 'Cantares', 2, 2, 'Poesía del amor'),
    ],
  },
  {
    id: 'y3-romanos-galatas',
    moduleName: 'Romanos y Gálatas',
    yearLevel: 3,
    title: 'Justificación por la Fe y Libertad Cristiana',
    description: 'Lectura sistemática de los capítulos centrales de Romanos y toda la carta a los Gálatas.',
    chapters: [
      ...buildRange('ROM', 'Romanos', 1, 8, 'Evangelio, justificación y vida en el Espíritu'),
      ...buildRange('GAL', 'Gálatas', 1, 6, 'Libertad en Cristo frente al legalismo'),
    ],
  },

  // 4° AÑO
  {
    id: 'y4-corintios',
    moduleName: '1° y 2° Corintios',
    yearLevel: 4,
    title: 'La Iglesia en Medio de la Cultura',
    description: 'Unidad eclesial, dones espirituales, ministerio apostólico y esperanza de gloria.',
    chapters: [
      ...buildRange('1CO', '1 Corintios', 1, 3, 'Sabiduría de la cruz y unidad'),
      ...buildRange('1CO', '1 Corintios', 10, 15, 'Cena del Señor, dones, amor y resurrección'),
      ...buildRange('2CO', '2 Corintios', 3, 5, 'Ministerio del nuevo pacto y reconciliación'),
      ...buildRange('2CO', '2 Corintios', 12, 12, 'Poder perfeccionado en la debilidad'),
    ],
  },
  {
    id: 'y4-libros-profeticos',
    moduleName: 'Libros Proféticos',
    yearLevel: 4,
    title: 'Voz Profética, Juicio y Esperanza Mesiánica',
    description: 'Llamamientos proféticos y promesas del Siervo y del Nuevo Pacto.',
    chapters: [
      ...buildRange('ISA', 'Isaías', 6, 6, 'Llamamiento de Isaías'),
      ...buildRange('ISA', 'Isaías', 9, 9, 'Príncipe de Paz'),
      ...buildRange('ISA', 'Isaías', 40, 40, 'Consolad a mi pueblo'),
      ...buildRange('ISA', 'Isaías', 53, 53, 'El Siervo sufriente'),
      ...buildRange('JER', 'Jeremías', 1, 1, 'Vocación de Jeremías'),
      ...buildRange('JER', 'Jeremías', 31, 31, 'El Nuevo Pacto'),
      ...buildRange('EZK', 'Ezequiel', 36, 37, 'Corazón nuevo y huesos secos'),
      ...buildRange('JOL', 'Joel', 2, 2, 'Derramamiento del Espíritu'),
      ...buildRange('AMO', 'Amós', 5, 5, 'Justicia como río impetuoso'),
      ...buildRange('MAL', 'Malaquías', 3, 4, 'El día que viene'),
    ],
  },
  {
    id: 'y4-epistolas-paulinas-1',
    moduleName: 'Epístolas Paulinas I',
    yearLevel: 4,
    title: 'Tesalonicenses y Epístolas de la Prisión',
    description: 'Esperanza en 1 y 2 Tesalonicenses junto a Efesios, Filipenses, Colosenses y Filemón.',
    chapters: [
      ...buildRange('1TH', '1 Tesalonicenses', 4, 5, 'Esperanza y sobriedad'),
      ...buildRange('EPH', 'Efesios', 1, 6, 'El misterio de Cristo y la Iglesia'),
      ...buildRange('PHP', 'Filipenses', 1, 4, 'Gozo en Cristo y humillación'),
      ...buildRange('COL', 'Colosenses', 1, 3, 'Plenitud en Cristo'),
      ...buildRange('PHM', 'Filemón', 1, 1, 'Reconciliación fraterna'),
    ],
  },
  {
    id: 'y4-religiones-comparadas',
    moduleName: 'Religiones Comparadas',
    yearLevel: 4,
    title: 'Singularidad de Cristo frente a Cosmovisiones',
    description: 'Textos bíblicos frente a idolatría, sincretismo, gnosticismo naciente y filosofía antigua.',
    chapters: [
      ...buildRange('DEU', 'Deuteronomio', 4, 4, 'Monoteísmo bíblico'),
      ...buildRange('ISA', 'Isaías', 44, 45, 'Solo Yo soy Dios'),
      ...buildRange('ACT', 'Hechos', 14, 14, 'Testimonio en Listra'),
      ...buildRange('ACT', 'Hechos', 17, 17, 'Diálogo con estoicos y epicúreos'),
      ...buildRange('ROM', 'Romanos', 1, 2, 'Verdad revelada e idolatría'),
      ...buildRange('COL', 'Colosenses', 2, 2, 'Plenitud frente a filosofías vacías'),
      ...buildRange('HEB', 'Hebreos', 1, 1, 'Supremacía del Hijo'),
      ...buildRange('1JN', '1 Juan', 4, 4, 'Probar los espíritus'),
    ],
  },

  // 5° AÑO
  {
    id: 'y5-epistolas-paulinas-2',
    moduleName: 'Epístolas Paulinas II',
    yearLevel: 5,
    title: 'Epístolas Pastorales: Orden y Sana Doctrina',
    description: 'Lectura completa de 1 Timoteo, 2 Timoteo y Tito para el cuidado ministerial.',
    chapters: [
      ...buildRange('1TI', '1 Timoteo', 1, 6, 'Piedad, orden y fidelidad'),
      ...buildRange('2TI', '2 Timoteo', 1, 4, 'Testamento ministerial de Pablo'),
      ...buildRange('TIT', 'Tito', 1, 3, 'Buenas obras y gracia salvadora'),
    ],
  },
  {
    id: 'y5-grupos-pequenos',
    moduleName: 'Dinámicas de Grupos Pequeños',
    yearLevel: 5,
    title: 'Comunión, Discipulado y Koinonía en Casas',
    description: 'Fundamento bíblico de las reuniones en hogares, hospitalidad y edificación mutua.',
    chapters: [
      ...buildRange('ACT', 'Hechos', 2, 2, 'En el templo y por las casas'),
      ...buildRange('ACT', 'Hechos', 6, 6, 'Servicio ordenado en comunidad'),
      ...buildRange('ROM', 'Romanos', 16, 16, 'Iglesias en los hogares'),
      ...buildRange('1CO', '1 Corintios', 12, 12, 'Un cuerpo, muchos miembros'),
      ...buildRange('1CO', '1 Corintios', 14, 14, 'Edificación en la asamblea'),
      ...buildRange('GAL', 'Gálatas', 6, 6, 'Sobrellevar las cargas'),
      ...buildRange('EPH', 'Efesios', 4, 4, 'Crecimiento de cada coyuntura'),
      ...buildRange('HEB', 'Hebreos', 10, 10, 'No dejar de congregarnos'),
    ],
  },
  {
    id: 'y5-apocalipsis-daniel',
    moduleName: 'Apocalipsis y Daniel',
    yearLevel: 5,
    title: 'Escatología Bíblica y Soberanía de Dios',
    description: 'Visiones del reino eterno en Daniel y el triunfo del Cordero en Apocalipsis.',
    chapters: [
      ...buildRange('DAN', 'Daniel', 2, 2, 'Los reinos y la piedra no cortada con mano'),
      ...buildRange('DAN', 'Daniel', 7, 7, 'El Anciano de días y el Hijo del Hombre'),
      ...buildRange('DAN', 'Daniel', 9, 9, 'Oración profética'),
      ...buildRange('DAN', 'Daniel', 12, 12, 'Resurrección y promesa final'),
      ...buildRange('REV', 'Apocalipsis', 1, 5, 'Cristo glorificado, iglesias y el Cordero'),
      ...buildRange('REV', 'Apocalipsis', 7, 7, 'La gran multitud'),
      ...buildRange('REV', 'Apocalipsis', 19, 22, 'Bodas del Cordero y Cielos Nuevos'),
    ],
  },
  {
    id: 'y5-epistolas-universales',
    moduleName: 'Epístolas Universales',
    yearLevel: 5,
    title: 'Hebreos, Santiago, 1 y 2 Pedro, Judas',
    description: 'Perseverancia, fe viva, esperanza en el sufrimiento y defensa de la fe.',
    chapters: [
      ...buildRange('HEB', 'Hebreos', 11, 12, 'Héroes de la fe y carrera cristiana'),
      ...buildRange('JAS', 'Santiago', 1, 5, 'Sabiduría práctica y fe operante'),
      ...buildRange('1PE', '1 Pedro', 1, 3, 'Esperanza viva y testimonio'),
      ...buildRange('2PE', '2 Pedro', 1, 3, 'Promesas y vigilancia'),
      ...buildRange('JUD', 'Judas', 1, 1, 'Contender por la fe'),
    ],
  },

  // 6° AÑO
  {
    id: 'y6-homiletica-2',
    moduleName: 'Homilética II',
    yearLevel: 6,
    title: 'Exposición Avanzada y Tono Profético',
    description: 'Textos modelo para series expositivas en narrativa, salmos y discurso apostólico.',
    chapters: [
      ...buildRange('NEH', 'Nehemías', 8, 8, 'Exposición clara al pueblo'),
      ...buildRange('ISA', 'Isaías', 55, 55, 'Invitación del evangelio'),
      ...buildRange('LUK', 'Lucas', 4, 4, 'Sinagoga de Nazaret'),
      ...buildRange('ACT', 'Hechos', 20, 20, 'Todo el consejo de Dios'),
      ...buildRange('2CO', '2 Corintios', 4, 4, 'Predicar a Jesucristo como Señor'),
      ...buildRange('1TH', '1 Tesalonicenses', 2, 2, 'Motivación pastoral del predicador'),
      ...buildRange('HEB', 'Hebreos', 4, 4, 'La Palabra viva y eficaz'),
      ...buildRange('2TI', '2 Timoteo', 4, 4, 'Perseverancia en la enseñanza'),
    ],
  },
  {
    id: 'y6-historia-iglesia',
    moduleName: 'Historia de la Iglesia',
    yearLevel: 6,
    title: 'Raíces Apostólicas de la Historia Cristiana',
    description: 'Pasajes base sobre la iglesia naciente, concilios tempranos y continuidad del Evangelio.',
    chapters: [
      ...buildRange('MAT', 'Mateo', 16, 16, 'Edificaré mi iglesia'),
      ...buildRange('JHN', 'Juan', 17, 17, 'Unidad a través de los siglos'),
      ...buildRange('ACT', 'Hechos', 15, 15, 'Primer concilio en Jerusalén'),
      ...buildRange('ROM', 'Romanos', 15, 15, 'Misión hasta Hispania'),
      ...buildRange('1CO', '1 Corintios', 11, 11, 'Tradición recibida del Señor'),
      ...buildRange('1TI', '1 Timoteo', 3, 3, 'Columna y baluarte de la verdad'),
      ...buildRange('REV', 'Apocalipsis', 2, 3, 'Las siete iglesias de Asia'),
    ],
  },
  {
    id: 'y6-hermeneutica-2',
    moduleName: 'Hermenéutica II',
    yearLevel: 6,
    title: 'Géneros Complejos y Tipología Bíblica',
    description: 'Pasajes de alta complejidad exegética en profecía, apocalíptica y tipología del santuario.',
    chapters: [
      ...buildRange('PSA', 'Salmos', 110, 110, 'Sacerdocio según Melquisedec'),
      ...buildRange('EZK', 'Ezequiel', 1, 1, 'Visión inaugural'),
      ...buildRange('ZEC', 'Zacarías', 12, 12, 'Mirarán al que traspasaron'),
      ...buildRange('MAT', 'Mateo', 24, 24, 'Discurso del Monte de los Olivos'),
      ...buildRange('ROM', 'Romanos', 9, 11, 'Misterio de Israel y los gentiles'),
      ...buildRange('HEB', 'Hebreos', 7, 9, 'Tipología del santuario'),
      ...buildRange('2PE', '2 Pedro', 3, 3, 'Interpretación responsable de las Escrituras'),
    ],
  },
  {
    id: 'y6-apologetica',
    moduleName: 'Apologética',
    yearLevel: 6,
    title: 'Defensa Racional y Bíblica de la Fe',
    description: 'Textos clave sobre evidencia de la resurrección, creación, verdad y testimonio manso.',
    chapters: [
      ...buildRange('PSA', 'Salmos', 8, 8, 'Grandeza y dignidad humana'),
      ...buildRange('PSA', 'Salmos', 19, 19, 'Testimonio de los cielos y la Ley'),
      ...buildRange('JHN', 'Juan', 20, 20, 'Señales escritas para creer'),
      ...buildRange('ACT', 'Hechos', 17, 17, 'Razón y fe en Atenas'),
      ...buildRange('ROM', 'Romanos', 1, 1, 'Atributos invisibles de Dios'),
      ...buildRange('1CO', '1 Corintios', 15, 15, 'Evidencia histórica de la resurrección'),
      ...buildRange('2CO', '2 Corintios', 10, 10, 'Derribando argumentos'),
      ...buildRange('1PE', '1 Pedro', 3, 3, 'Razón de la esperanza con mansedumbre'),
    ],
  },
];

export function getReadingPlanForModule(
  moduleName?: string | null,
  fallbackYearLevel?: number | null
): ModuleReadingPlan {
  if (moduleName) {
    const targetNorm = normalizeBaseSubjectName(moduleName);
    const targetIsII = /\b(ii|2)\b/.test(targetNorm);
    const matched = MODULE_READING_PLANS.find((plan) => {
      const pNorm = normalizeBaseSubjectName(plan.moduleName);
      const pIsII = /\b(ii|2)\b/.test(pNorm);
      if (pIsII !== targetIsII) return false;
      return pNorm === targetNorm || pNorm.includes(targetNorm) || targetNorm.includes(pNorm);
    });
    if (matched) return matched;
  }

  const yr = Math.min(6, Math.max(1, Number(fallbackYearLevel || 1)));
  return MODULE_READING_PLANS.find((p) => p.yearLevel === yr) || MODULE_READING_PLANS[0];
}
