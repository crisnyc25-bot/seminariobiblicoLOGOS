import { Grade, StudentModuleProgress, UserProfile } from '../types';
import { MODULES_BY_YEAR } from '../constants';

/**
 * Normaliza el nombre de una asignatura para comparaciones insensibles a mayúsculas,
 * espacios extra o tildes.
 */
export function normalizeSubjectName(subject: string | null | undefined): string {
  if (!subject) return '';
  return subject
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normaliza el nombre base de una asignatura removiendo sufijos entre paréntesis (ej: "(2026)" o "(6° Año)")
 */
export function normalizeBaseSubjectName(subject: string | null | undefined): string {
  if (!subject) return '';
  return subject
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*\)/g, "")
    .replace(/[°º]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Verifica coincidencia estricta entre una calificación registrada y un módulo oficial
 * (evita falsos positivos entre I y II, ej: Hermenéutica vs Hermenéutica II).
 */
export function doesSubjectMatchModule(gradeSubject: string | null | undefined, moduleName: string | null | undefined): boolean {
  const gNorm = normalizeBaseSubjectName(gradeSubject);
  const mNorm = normalizeBaseSubjectName(moduleName);
  if (!gNorm || !mNorm) return false;

  const moduleIsII = /\b(ii|2)\b/.test(mNorm);
  const gradeIsII = /\b(ii|2)\b/.test(gNorm);
  if (moduleIsII !== gradeIsII) return false;

  return gNorm === mNorm || gNorm.includes(mNorm) || mNorm.includes(gNorm);
}

/**
 * Filtra un arreglo de calificaciones para la vista del estudiante o avance curricular,
 * garantizando que si existen duplicados para una misma asignatura, se seleccione una sola
 * entrada de manera determinista (la fecha más reciente o el ID mayor), sin eliminar datos de la base de datos.
 */
export function getDeduplicatedGrades(grades: Grade[] | null | undefined): Grade[] {
  if (!grades || grades.length === 0) return [];

  const map = new Map<string, Grade>();

  for (const g of grades) {
    const key = normalizeSubjectName(g.subject);
    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, g);
    } else {
      const existing = map.get(key)!;
      const existingTime = new Date(existing.date).getTime();
      const newTime = new Date(g.date).getTime();

      // Selección determinista: preferencia por la fecha más reciente, o mayor ID si igual fecha
      if (newTime > existingTime || (newTime === existingTime && String(g.id) > String(existing.id))) {
        map.set(key, g);
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Detecta si una calificación en la bitácora es un posible duplicado en relación a la lista completa de calificaciones del alumno.
 */
export function isGradeDuplicate(grade: Grade, allGrades: Grade[]): boolean {
  if (!allGrades || allGrades.length <= 1) return false;
  const targetKey = normalizeSubjectName(grade.subject);
  if (!targetKey) return false;

  const matching = allGrades.filter(g => normalizeSubjectName(g.subject) === targetKey);
  if (matching.length <= 1) return false;

  // Marcamos como duplicado si no es la primera entrada retenida determinísticamente o si hay conflicto
  const primary = getDeduplicatedGrades(allGrades).find(g => normalizeSubjectName(g.subject) === targetKey);
  return primary ? grade.id !== primary.id : false;
}

export interface StudentGradeSummary {
  overallAverage: string | null;
  evaluatedCount: number;
  approvedCount: number;
  currentGroupLevel: number;
  currentYearLabel: string;
  currentModuleName: string;
  currentModuleGrades: Grade[];
  currentModuleAverage: string | null;
  currentCohortAverage: string | null;
  currentCohortGrades: Grade[];
  latestGrade: Grade | null;
}

/**
 * Calcula un resumen académico determinista con Promedio Global y estado/notas del Módulo en Curso.
 */
export function getStudentCurrentModuleGradeSummary(
  student: Partial<UserProfile> | null | undefined,
  rawGrades: Grade[] | null | undefined,
  enrolledModule?: (StudentModuleProgress & { module?: { name?: string; nominal_year?: number } }) | null
): StudentGradeSummary {
  const safeGrades = rawGrades || [];
  const deduplicatedGrades = getDeduplicatedGrades(safeGrades);
  const sortedDeduplicated = [...deduplicatedGrades].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const overallAverage =
    deduplicatedGrades.length > 0
      ? (deduplicatedGrades.reduce((acc, curr) => acc + curr.grade, 0) / deduplicatedGrades.length).toFixed(1)
      : null;

  const approvedCount = deduplicatedGrades.filter(g => g.grade >= 4.0).length;
  const currentGroupLevel = student?.current_group_level || student?.year_level || 1;
  const currentYearLabel = `${currentGroupLevel}° Año`;
  const yearModules = MODULES_BY_YEAR[currentYearLabel] || MODULES_BY_YEAR['1° Año'] || [];

  // 1. Determinar módulo en curso
  let currentModuleName = '';
  if (enrolledModule?.module?.name) {
    currentModuleName = enrolledModule.module.name;
  } else if (
    typeof student?.current_module_index === 'number' &&
    student.current_module_index >= 0 &&
    yearModules[student.current_module_index]
  ) {
    currentModuleName = yearModules[student.current_module_index];
  } else {
    // Inferir primer módulo del nivel actual sin calificación registrada, o último evaluado de la cohorte
    const firstUngraded = yearModules.find(modName =>
      !deduplicatedGrades.some(g => doesSubjectMatchModule(g.subject, modName))
    );
    if (firstUngraded) {
      currentModuleName = firstUngraded;
    } else {
      const latestCohortGrade = sortedDeduplicated.find(g =>
        yearModules.some(modName => doesSubjectMatchModule(g.subject, modName))
      );
      if (latestCohortGrade) {
        currentModuleName =
          yearModules.find(modName => doesSubjectMatchModule(latestCohortGrade.subject, modName)) ||
          yearModules[yearModules.length - 1] ||
          '';
      } else {
        currentModuleName = yearModules[0] || 'Módulo Actual';
      }
    }
  }

  // 2. Notas del módulo en curso (conservando múltiples evaluaciones si existen, ordenadas recientes primero)
  const currentModuleGrades = [...safeGrades]
    .filter(g => doesSubjectMatchModule(g.subject, currentModuleName))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  let currentModuleAverage: string | null = null;
  if (currentModuleGrades.length > 0) {
    const sum = currentModuleGrades.reduce((acc, g) => acc + g.grade, 0);
    currentModuleAverage = (sum / currentModuleGrades.length).toFixed(1);
  } else if (typeof enrolledModule?.grade === 'number' && !isNaN(enrolledModule.grade)) {
    currentModuleAverage = enrolledModule.grade.toFixed(1);
  }

  // 3. Notas y promedio de los módulos del año/cohorte actual
  const currentCohortGrades = sortedDeduplicated.filter(g =>
    yearModules.some(modName => doesSubjectMatchModule(g.subject, modName))
  );
  const currentCohortAverage =
    currentCohortGrades.length > 0
      ? (currentCohortGrades.reduce((acc, g) => acc + g.grade, 0) / currentCohortGrades.length).toFixed(1)
      : null;

  return {
    overallAverage,
    evaluatedCount: deduplicatedGrades.length,
    approvedCount,
    currentGroupLevel,
    currentYearLabel,
    currentModuleName,
    currentModuleGrades,
    currentModuleAverage,
    currentCohortAverage,
    currentCohortGrades,
    latestGrade: sortedDeduplicated[0] || null,
  };
}
