import { UserProfile, PaymentRecord } from '../types';
import { getInstitutionalSettingsSync } from './settingsService';

export const ACADEMIC_MONTHS = [
  'Marzo', 
  'Abril', 
  'Mayo', 
  'Junio', 
  'Julio', 
  'Agosto', 
  'Septiembre', 
  'Octubre', 
  'Noviembre', 
  'Diciembre'
];

export const MONTH_INDICES: Record<string, number> = {
  'Marzo': 2,
  'Abril': 3,
  'Mayo': 4,
  'Junio': 5,
  'Julio': 6,
  'Agosto': 7,
  'Septiembre': 8,
  'Octubre': 9,
  'Noviembre': 10,
  'Diciembre': 11
};

export type StudentType = 'regular' | 'auditor' | 'graduate';

/**
 * Determina si el estudiante está exento de aranceles y obligaciones financieras (Oyente o Graduado).
 */
export function isFeeExemptStudent(student: Partial<UserProfile> | null | undefined): boolean {
  return student?.student_type === 'auditor' || student?.student_type === 'graduate';
}

export function getStudentTypeLabel(studentType?: string | null): string {
  if (studentType === 'auditor') return 'Oyente';
  if (studentType === 'graduate') return 'Graduado';
  return 'Regular';
}

/**
 * Verifica si un estudiante tiene una fecha de inicio de cobros configurada y válida.
 * Los estudiantes en modalidad 'auditor' (oyente) o 'graduate' (graduado) no tienen inicio de cobros aplicable.
 */
export function hasValidBillingStart(student: Partial<UserProfile> | null | undefined): boolean {
  if (!student || isFeeExemptStudent(student) || !student.billing_start_date) return false;
  return typeof student.billing_start_date === 'string' && student.billing_start_date.trim().length > 0;
}

function isValidBillingEndMonth(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 3 && val <= 12;
}

/**
 * Resuelve el último mes de cobro del ciclo (3 = Marzo .. 11 = Noviembre .. 12 = Diciembre).
 * Conserva historial por año para que un año futuro en diciembre no reactive cobros en años anteriores.
 */
export function getCycleBillingEndMonth(
  selectedYear: number,
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): number {
  if (isValidBillingEndMonth(explicitBillingEndMonth) && byYearMap === undefined) {
    return explicitBillingEndMonth;
  }

  const syncSettings = getInstitutionalSettingsSync();
  const activeCycle = syncSettings.academic_year || 2026;
  const resolvedMap = byYearMap !== undefined ? byYearMap : syncSettings.billing_end_month_by_year;
  const resolvedExplicit =
    explicitBillingEndMonth !== undefined ? explicitBillingEndMonth : syncSettings.billing_end_month;

  if (selectedYear === activeCycle && isValidBillingEndMonth(resolvedExplicit)) {
    return resolvedExplicit;
  }

  const mappedYearVal = resolvedMap?.[String(selectedYear)];
  if (isValidBillingEndMonth(mappedYearVal)) {
    return mappedYearVal;
  }

  return selectedYear === 2026 ? 11 : 12;
}

/**
 * Retorna los meses activos de cobro para un ciclo dado hasta el mes de cierre configurado.
 */
export function getActiveAcademicMonths(
  selectedYear: number,
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): string[] {
  const endMonth = getCycleBillingEndMonth(selectedYear, explicitBillingEndMonth, byYearMap);
  const maxJsMonthIndex = endMonth - 1;
  return ACADEMIC_MONTHS.filter((m) => MONTH_INDICES[m] <= maxJsMonthIndex);
}

/**
 * Determina si un mes específico debe ser cobrado al alumno.
 * Reglas de negocio:
 * 1. Los alumnos 'auditor' y 'graduate' están 100% exentos de mensualidad y cobros.
 * 2. billing_start_date es OBLIGATORIA para calcular obligaciones automáticas.
 *    Si es null o no existe, NO se generan mensualidades teóricas.
 * 3. El mes no puede exceder el mes de cierre configurado para el ciclo lectivo.
 * 4. billing_end_date delimita el cese individual de cobros.
 * 5. NO se infiere cobro desde admission_date ni admission_year.
 */
export function isMonthApplicableForStudent(
  student: Partial<UserProfile> | null | undefined,
  monthName: string,
  year: number,
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): boolean {
  if (!student || isFeeExemptStudent(student) || !hasValidBillingStart(student)) {
    return false;
  }

  const targetMonthIndex = MONTH_INDICES[monthName];
  if (targetMonthIndex === undefined) return false;

  // 0. Límite institucional del ciclo lectivo
  const cycleEndMonthIndex = getCycleBillingEndMonth(year, explicitBillingEndMonth, byYearMap) - 1;
  if (targetMonthIndex > cycleEndMonthIndex) {
    return false;
  }

  // 1. Delimitación de inicio: billing_start_date
  try {
    const billingStartDate = new Date(student!.billing_start_date!.trim() + 'T00:00:00');
    if (!isNaN(billingStartDate.getTime())) {
      const startYear = billingStartDate.getFullYear();
      const startMonthIndex = billingStartDate.getMonth(); // 0-11

      if (year < startYear) return false;
      if (year === startYear && targetMonthIndex < startMonthIndex) return false;
    }
  } catch {
    return false;
  }

  // 2. Delimitación de término: billing_end_date
  if (student?.billing_end_date && typeof student.billing_end_date === 'string' && student.billing_end_date.trim()) {
    try {
      const billingEndDate = new Date(student.billing_end_date.trim() + 'T00:00:00');
      if (!isNaN(billingEndDate.getTime())) {
        const endYear = billingEndDate.getFullYear();
        const endMonthIndex = billingEndDate.getMonth(); // 0-11

        if (year > endYear) return false;
        if (year === endYear && targetMonthIndex > endMonthIndex) return false;
      }
    } catch {
      // Si falla el parseo de end_date, no bloquea inicio
    }
  }

  return true;
}

/**
 * Determina si la matrícula de un año específico aplica para un alumno
 */
export function isMatriculaApplicableForStudent(
  student: Partial<UserProfile> | null | undefined,
  year: number
): boolean {
  if (!hasValidBillingStart(student)) {
    return false;
  }

  // Inicio de cobros
  try {
    const billingStart = new Date(student!.billing_start_date!.trim() + 'T00:00:00');
    if (!isNaN(billingStart.getTime()) && year < billingStart.getFullYear()) {
      return false;
    }
  } catch {
    return false;
  }

  // Fin de cobros
  if (student?.billing_end_date && typeof student.billing_end_date === 'string' && student.billing_end_date.trim()) {
    try {
      const billingEnd = new Date(student.billing_end_date.trim() + 'T00:00:00');
      if (!isNaN(billingEnd.getTime()) && year > billingEnd.getFullYear()) {
        return false;
      }
    } catch {
      // Ignorar
    }
  }

  return true;
}

export interface StudentFinancialOverview {
  isUpToDate: boolean;
  hasLatePayments: boolean;
  isPendingConfig: boolean;
  statusMessage: string;
  colorClass: string;
  pendingCount: number;
  isMatriculaPending: boolean;
  pendingMonths: string[];
  otherPendingCount: number;
  billingStartLabel: string;
}

export interface PendingPaymentDetail {
  key: string;
  label: string;
  year: number;
  category: 'matricula' | 'mensualidad' | 'otro';
  amount?: number;
  sourceStatus: 'missing' | 'pending' | 'late';
}

/**
 * Obtiene el desglose de ítems pendientes para un estudiante y años determinados.
 * Si billing_start_date es NULL, no genera ítems teóricos "missing".
 */
export function getPendingPaymentDetailsForStudent(
  student: Partial<UserProfile> | null | undefined,
  payments: PaymentRecord[],
  yearsToConsider: number[],
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): PendingPaymentDetail[] {
  // Los estudiantes oyentes y graduados están exentos de cobros y obligaciones pendientes
  if (isFeeExemptStudent(student)) {
    return [];
  }

  const currentDate = new Date();
  const currentMonthIndex = currentDate.getMonth(); // 0-11
  const currentYear = currentDate.getFullYear();
  const hasStart = hasValidBillingStart(student);

  const details: PendingPaymentDetail[] = [];

  yearsToConsider.forEach(year => {
    const yearPayments = payments.filter(p => p.item_name.includes(year.toString()));
    const activeMonths = getActiveAcademicMonths(year, explicitBillingEndMonth, byYearMap);
    const cycleEndMonthIndex = getCycleBillingEndMonth(year, explicitBillingEndMonth, byYearMap) - 1;

    if (!hasStart) {
      // Conserva visibles solo los registros de pagos reales en DB que estén explícitamente pendientes/atrasados
      // y dentro del rango de meses de cobro del ciclo configurado.
      const explicitPending = yearPayments.filter(p => {
        if (p.status === 'paid') return false;
        const matchedMonth = ACADEMIC_MONTHS.find(m => p.item_name.toLowerCase().includes(m.toLowerCase()));
        if (matchedMonth && MONTH_INDICES[matchedMonth] > cycleEndMonthIndex) {
          return false;
        }
        return true;
      });
      explicitPending.forEach(p => {
        const isMatricula = p.item_name.toLowerCase().includes('matrícula') || p.item_name.toLowerCase().includes('matricula');
        const isMensualidad = ACADEMIC_MONTHS.some(m => p.item_name.toLowerCase().includes(m.toLowerCase()));
        details.push({
          key: `${year}-db-${p.id || p.item_name}`,
          label: p.item_name,
          year,
          category: isMatricula ? 'matricula' : isMensualidad ? 'mensualidad' : 'otro',
          amount: typeof p.amount === 'number' && !isNaN(p.amount) && p.amount > 0 ? p.amount : undefined,
          sourceStatus: p.status === 'late' ? 'late' : 'pending'
        });
      });
      return;
    }

    // 1. Matrícula
    const matriculaApplicable = isMatriculaApplicableForStudent(student, year);
    const matriculaItem = yearPayments.find(p => p.item_name.toLowerCase().includes('matrícula') || p.item_name.toLowerCase().includes('matricula'));
    const isMatriculaPaid = matriculaItem?.status === 'paid';
    if (matriculaApplicable && !isMatriculaPaid && year <= currentYear) {
      if (matriculaItem) {
        details.push({
          key: `${year}-matricula-${matriculaItem.id || 'reg'}`,
          label: matriculaItem.item_name,
          year,
          category: 'matricula',
          amount: typeof matriculaItem.amount === 'number' && !isNaN(matriculaItem.amount) && matriculaItem.amount > 0 ? matriculaItem.amount : undefined,
          sourceStatus: matriculaItem.status === 'late' ? 'late' : 'pending',
        });
      } else {
        details.push({
          key: `${year}-matricula-missing`,
          label: `Matrícula ${year}`,
          year,
          category: 'matricula',
          sourceStatus: 'missing',
        });
      }
    }

    // 2. Mensualidades (solo hasta el mes de cierre del ciclo configurado)
    const pastOrCurrentMonths = activeMonths.filter(m => {
      if (year < currentYear) return true;
      if (year > currentYear) return false;
      return MONTH_INDICES[m] <= currentMonthIndex;
    });

    const applicableMonths = pastOrCurrentMonths.filter(m => 
      isMonthApplicableForStudent(student, m, year, explicitBillingEndMonth, byYearMap)
    );

    applicableMonths.forEach(m => {
      const payment = yearPayments.find(p => p.item_name.toLowerCase().includes(m.toLowerCase()));
      if (!payment || payment.status !== 'paid') {
        if (payment) {
          details.push({
            key: `${year}-mensualidad-${m.toLowerCase()}-${payment.id || 'reg'}`,
            label: payment.item_name,
            year,
            category: 'mensualidad',
            amount: typeof payment.amount === 'number' && !isNaN(payment.amount) && payment.amount > 0 ? payment.amount : undefined,
            sourceStatus: payment.status === 'late' ? 'late' : 'pending',
          });
        } else {
          details.push({
            key: `${year}-mensualidad-${m.toLowerCase()}-missing`,
            label: `${m} ${year}`,
            year,
            category: 'mensualidad',
            sourceStatus: 'missing',
          });
        }
      }
    });

    // 3. Otros cobros
    const otherPendingPayments = yearPayments.filter(p => 
      p.status !== 'paid' && 
      !p.item_name.toLowerCase().includes('matrícula') && 
      !p.item_name.toLowerCase().includes('matricula') && 
      !ACADEMIC_MONTHS.some(m => p.item_name.toLowerCase().includes(m.toLowerCase()))
    );

    otherPendingPayments.forEach(p => {
      details.push({
        key: `${year}-otro-${p.id || p.item_name}`,
        label: p.item_name,
        year,
        category: 'otro',
        amount: typeof p.amount === 'number' && !isNaN(p.amount) && p.amount > 0 ? p.amount : undefined,
        sourceStatus: p.status === 'late' ? 'late' : 'pending',
      });
    });
  });

  return details;
}

/**
 * Calcula el estado financiero completo de un estudiante para un ciclo determinado
 */
export function calculateStudentFinancialOverview(
  student: Partial<UserProfile> | null | undefined,
  payments: PaymentRecord[],
  selectedYear: number,
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): StudentFinancialOverview {
  // 1. Alumnos Oyentes o Graduados: 100% exentos de cobros y obligaciones financieras
  if (isFeeExemptStudent(student)) {
    const isGrad = student?.student_type === 'graduate';
    return {
      isUpToDate: true,
      hasLatePayments: false,
      isPendingConfig: false,
      statusMessage: isGrad ? "Alumno Graduado (Exento de aranceles)" : "Modalidad Oyente (Exento de aranceles)",
      colorClass: "text-[#10b981] dark:text-[#34d399]",
      pendingCount: 0,
      isMatriculaPending: false,
      pendingMonths: [],
      otherPendingCount: 0,
      billingStartLabel: isGrad ? "Exento (Alumno Graduado)" : "Exento (Modalidad Oyente)"
    };
  }

  if (!hasValidBillingStart(student)) {
    return {
      isUpToDate: false,
      hasLatePayments: false, // NO se marca en rojo ni moroso
      isPendingConfig: true,
      statusMessage: "Situación financiera pendiente de configuración",
      colorClass: "text-amber-600 dark:text-amber-400",
      pendingCount: 0,
      isMatriculaPending: false,
      pendingMonths: [],
      otherPendingCount: 0,
      billingStartLabel: "Inicio de cobros: Por completar"
    };
  }

  const currentDate = new Date();
  const currentMonthIndex = currentDate.getMonth(); // 0-11
  const currentYear = currentDate.getFullYear();

  // Filtrar pagos por el año seleccionado
  const yearPayments = payments.filter(p => p.item_name.includes(selectedYear.toString()));

  // 1. Matrícula
  const matriculaApplicable = isMatriculaApplicableForStudent(student, selectedYear);
  const matriculaItem = yearPayments.find(p => p.item_name.toLowerCase().includes('matrícula') || p.item_name.toLowerCase().includes('matricula'));
  const isMatriculaPaid = matriculaItem?.status === 'paid';
  const isMatriculaPending = matriculaApplicable && !isMatriculaPaid && selectedYear <= currentYear;

  // 2. Meses exigibles a la fecha actual (respetando mes de cierre del ciclo)
  const activeMonths = getActiveAcademicMonths(selectedYear, explicitBillingEndMonth, byYearMap);
  const pastOrCurrentMonths = activeMonths.filter(m => {
    if (selectedYear < currentYear) return true;
    if (selectedYear > currentYear) return false;
    return MONTH_INDICES[m] <= currentMonthIndex;
  });

  // 3. Meses aplicables al alumno
  const applicableMonths = pastOrCurrentMonths.filter(m => 
    isMonthApplicableForStudent(student, m, selectedYear, explicitBillingEndMonth, byYearMap)
  );

  // 4. Mensualidades pendientes
  const pendingMonths = applicableMonths.filter(m => {
    const payment = yearPayments.find(p => p.item_name.toLowerCase().includes(m.toLowerCase()));
    return !payment || payment.status !== 'paid';
  });

  // 5. Otros cobros pendientes
  const otherPendingPayments = yearPayments.filter(p => 
    p.status !== 'paid' && 
    !p.item_name.toLowerCase().includes('matrícula') && 
    !p.item_name.toLowerCase().includes('matricula') && 
    !ACADEMIC_MONTHS.some(m => p.item_name.toLowerCase().includes(m.toLowerCase()))
  );

  const pendingCount = (isMatriculaPending ? 1 : 0) + pendingMonths.length + otherPendingPayments.length;
  const hasLatePayments = pendingCount > 0;

  let statusMessage = "Al día";
  let colorClass = "text-[#10b981] dark:text-[#34d399]";

  if (hasLatePayments) {
    const pendingSummary = [];
    if (isMatriculaPending) pendingSummary.push("Matrícula");
    if (pendingMonths.length > 0) pendingSummary.push(`${pendingMonths.length} Mensualidad(es)`);
    if (otherPendingPayments.length > 0) pendingSummary.push(`${otherPendingPayments.length} Otro(s)`);

    statusMessage = `Atrasado: ${pendingSummary.join(' + ')}`;
    colorClass = "text-rose-600 dark:text-rose-400";
  }

  return {
    isUpToDate: !hasLatePayments,
    hasLatePayments,
    isPendingConfig: false,
    statusMessage,
    colorClass,
    pendingCount,
    isMatriculaPending,
    pendingMonths,
    otherPendingCount: otherPendingPayments.length,
    billingStartLabel: student?.billing_start_date ? `Inicio de cobros: ${student.billing_start_date}` : "Inicio de cobros: Por completar"
  };
}

export type YearlyPaymentVisualState = 'paid' | 'current_pending' | 'overdue' | 'upcoming' | 'exempt';

export interface YearlyPaymentVisualItem {
  itemLabel: string;
  itemName: string;
  record?: PaymentRecord;
  visualState: YearlyPaymentVisualState;
  isApplicable: boolean;
}

export interface YearlyPaymentVisualSummary {
  items: YearlyPaymentVisualItem[];
  paidCount: number;
  currentPendingCount: number;
  overdueCount: number;
  upcomingCount: number;
  exemptCount: number;
}

/**
 * Construye el desglose visual del año completo (Matrícula + Marzo a Diciembre)
 * con semáforo institucional para la vista de gestión docente/resumen:
 * - paid (verde): Pagado
 * - current_pending (amarillo): Mes actual aún no pagado (todavía dentro de plazo)
 * - overdue (rojo): En mora / mes ya vencido sin pago
 * - upcoming (neutro): Mes futuro aún no vencido
 * - exempt (gris tenue): Oyente o fuera del rango billing_start_date..billing_end_date
 */
export function getYearlyPaymentVisualGrid(
  student: Partial<UserProfile> | null | undefined,
  payments: PaymentRecord[],
  selectedYear: number,
  now: Date = new Date(),
  explicitBillingEndMonth?: number | null,
  byYearMap?: Record<string, number> | null
): YearlyPaymentVisualSummary {
  const activeMonths = getActiveAcademicMonths(selectedYear, explicitBillingEndMonth, byYearMap);
  const allItems = ['Matrícula', ...activeMonths];
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth(); // 0 = Enero, 11 = Diciembre
  const isExempt = isFeeExemptStudent(student);
  const hasBillingWindow = hasValidBillingStart(student);

  let paidCount = 0;
  let currentPendingCount = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let exemptCount = 0;

  const items: YearlyPaymentVisualItem[] = allItems.map((itemLabel) => {
    const itemName = `${itemLabel} ${selectedYear}`;
    const itemLabelLower = itemLabel.toLowerCase();

    const record =
      payments.find((p) => p.item_name.trim().toLowerCase() === itemName.toLowerCase()) ||
      payments.find((p) => {
        const nameLower = p.item_name.toLowerCase();
        if (!nameLower.includes(String(selectedYear))) return false;
        if (itemLabel === 'Matrícula') return /matr[ií]cula/.test(nameLower);
        return nameLower.includes(itemLabelLower);
      });

    const isApplicable = hasBillingWindow
      ? itemLabel === 'Matrícula'
        ? isMatriculaApplicableForStudent(student, selectedYear)
        : isMonthApplicableForStudent(student, itemLabel, selectedYear, explicitBillingEndMonth, byYearMap)
      : !isExempt;

    let visualState: YearlyPaymentVisualState;

    if (record?.status === 'paid') {
      visualState = 'paid';
      paidCount++;
    } else if (record?.status === 'late') {
      visualState = 'overdue';
      overdueCount++;
    } else if (isExempt || (hasBillingWindow && !isApplicable)) {
      visualState = 'exempt';
      exemptCount++;
    } else if (itemLabel === 'Matrícula') {
      if (selectedYear < currentYear || (selectedYear === currentYear && currentMonthIndex > 2)) {
        visualState = 'overdue';
        overdueCount++;
      } else if (selectedYear === currentYear) {
        visualState = 'current_pending';
        currentPendingCount++;
      } else {
        visualState = 'upcoming';
        upcomingCount++;
      }
    } else {
      const monthIdx = MONTH_INDICES[itemLabel];
      if (selectedYear < currentYear) {
        visualState = 'overdue';
        overdueCount++;
      } else if (selectedYear > currentYear) {
        visualState = 'upcoming';
        upcomingCount++;
      } else if (monthIdx < currentMonthIndex) {
        visualState = 'overdue';
        overdueCount++;
      } else if (monthIdx === currentMonthIndex) {
        visualState = 'current_pending';
        currentPendingCount++;
      } else {
        visualState = 'upcoming';
        upcomingCount++;
      }
    }

    return {
      itemLabel,
      itemName: record?.item_name || itemName,
      record,
      visualState,
      isApplicable,
    };
  });

  return {
    items,
    paidCount,
    currentPendingCount,
    overdueCount,
    upcomingCount,
    exemptCount,
  };
}
