import test from 'node:test';
import assertNode from 'node:assert/strict';
import {
  isMonthApplicableForStudent,
  isMatriculaApplicableForStudent,
  hasValidBillingStart,
  calculateStudentFinancialOverview,
  getPendingPaymentDetailsForStudent,
  getActiveAcademicMonths,
  getYearlyPaymentVisualGrid,
  ACADEMIC_MONTHS,
} from './billingService';
import {
  normalizeSubjectName,
  doesSubjectMatchModule,
  getDeduplicatedGrades,
  getStudentCurrentModuleGradeSummary,
} from './gradeService';
import { Grade, UserProfile } from '../types';

/**
 * Suite Automatizada de Pruebas — Reglas Financieras y Académicas SBL
 */
export function runBillingServiceTests(): { passed: number; failed: number; results: string[] } {
  const results: string[] = [];
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      passed++;
      results.push(`PASS: ${testName}`);
    } else {
      failed++;
      results.push(`FAIL: ${testName}`);
    }
  }

  // --- CASO 1: SIN BILLING_START_DATE (PENDIENTE DE CONFIGURACIÓN) ---
  const pendingConfigStudent: Partial<UserProfile> = {
    id: 'test-pending-1',
    full_name: 'Estudiante Pendiente Config',
    admission_year: null,
    admission_date: null,
    billing_start_date: null,
    billing_end_date: null,
  };

  assert(
    hasValidBillingStart(pendingConfigStudent) === false,
    'Sin billing_start_date: hasValidBillingStart es false'
  );

  const noTheoreticalMonths = ACADEMIC_MONTHS.every(
    (m) => isMonthApplicableForStudent(pendingConfigStudent, m, 2026) === false
  );
  assert(
    noTheoreticalMonths,
    'Sin billing_start_date: Ningún mes genera cobro teórico automático'
  );

  assert(
    isMatriculaApplicableForStudent(pendingConfigStudent, 2026) === false,
    'Sin billing_start_date: Matrícula 2026 no aplica automáticamente'
  );

  const pendingOverview = calculateStudentFinancialOverview(pendingConfigStudent, [], 2026);
  assert(
    pendingOverview.isPendingConfig === true && pendingOverview.hasLatePayments === false,
    'Sin billing_start_date: Overview marca isPendingConfig=true sin morosidad falsa'
  );

  // --- CASO 2: INICIO A MITAD DE AÑO (Agosto 2026) ---
  const midYearStudent: Partial<UserProfile> = {
    id: 'test-mid-2026',
    full_name: 'Estudiante Ingreso Tardío',
    billing_start_date: '2026-08-01',
    billing_end_date: null,
  };

  const marchExempt = isMonthApplicableForStudent(midYearStudent, 'Marzo', 2026, 12) === false;
  const julyExempt = isMonthApplicableForStudent(midYearStudent, 'Julio', 2026, 12) === false;
  const augustApplicable = isMonthApplicableForStudent(midYearStudent, 'Agosto', 2026, 12) === true;
  const decemberApplicable = isMonthApplicableForStudent(midYearStudent, 'Diciembre', 2026, 12) === true;
  const year2025Exempt = isMonthApplicableForStudent(midYearStudent, 'Octubre', 2025, 12) === false;

  assert(marchExempt && julyExempt, 'Inicio Agosto 2026: Marzo a Julio 2026 están exentos');
  assert(augustApplicable && decemberApplicable, 'Inicio Agosto 2026 (cierre Diciembre): Agosto a Diciembre 2026 son aplicables');
  assert(year2025Exempt, 'Inicio Agosto 2026: Años anteriores (2025) quedan exentos');

  // --- CASO 3: TÉRMINO A MITAD DE AÑO (Marzo a Junio 2026) ---
  const suspendedStudent: Partial<UserProfile> = {
    id: 'test-suspended-2026',
    full_name: 'Estudiante Retirado en Junio',
    billing_start_date: '2026-03-01',
    billing_end_date: '2026-06-30',
  };

  const marchBeforeEnd = isMonthApplicableForStudent(suspendedStudent, 'Marzo', 2026) === true;
  const juneBeforeEnd = isMonthApplicableForStudent(suspendedStudent, 'Junio', 2026) === true;
  const julyAfterEnd = isMonthApplicableForStudent(suspendedStudent, 'Julio', 2026) === false;
  const decAfterEnd = isMonthApplicableForStudent(suspendedStudent, 'Diciembre', 2026) === false;
  const futureYear2027Exempt = isMonthApplicableForStudent(suspendedStudent, 'Marzo', 2027) === false;

  assert(marchBeforeEnd && juneBeforeEnd, 'Término Junio 2026: Marzo a Junio 2026 son aplicables');
  assert(julyAfterEnd && decAfterEnd, 'Término Junio 2026: Julio a Diciembre 2026 están exentos');
  assert(futureYear2027Exempt, 'Término Junio 2026: Años futuros (2027) están exentos');

  // --- CASO 4: VENTANA ACTIVA CON AMBAS FECHAS (Abril 2026 a Septiembre 2026) ---
  const boundedStudent: Partial<UserProfile> = {
    id: 'test-bounded',
    full_name: 'Estudiante Ventana Limitada',
    billing_start_date: '2026-04-15',
    billing_end_date: '2026-09-15',
  };

  assert(isMonthApplicableForStudent(boundedStudent, 'Marzo', 2026) === false, 'Ventana Abril-Sept: Marzo 2026 exento');
  assert(isMonthApplicableForStudent(boundedStudent, 'Abril', 2026) === true, 'Ventana Abril-Sept: Abril 2026 aplicable');
  assert(isMonthApplicableForStudent(boundedStudent, 'Agosto', 2026) === true, 'Ventana Abril-Sept: Agosto 2026 aplicable');
  assert(isMonthApplicableForStudent(boundedStudent, 'Septiembre', 2026) === true, 'Ventana Abril-Sept: Septiembre 2026 aplicable');
  assert(isMonthApplicableForStudent(boundedStudent, 'Octubre', 2026) === false, 'Ventana Abril-Sept: Octubre 2026 exento');

  // --- CASO 5: NO INFERENCIA DESDE ADMISSION_DATE/ADMISSION_YEAR SI BILLING_START ES NULL ---
  const studentWithAdmOnly: Partial<UserProfile> = {
    id: 'test-adm-only',
    full_name: 'Estudiante con solo fecha de ingreso antigua',
    admission_year: 2024,
    admission_date: '2024-03-01',
    billing_start_date: null,
    billing_end_date: null,
  };

  assert(
    isMonthApplicableForStudent(studentWithAdmOnly, 'Marzo', 2026) === false,
    'Sin billing_start_date: No infiere cobros desde admission_date o admission_year'
  );

  // --- CASO 6: MODALIDAD OYENTE (AUDITOR) SIEMPRE EXENTO ---
  const auditorStudent: Partial<UserProfile> = {
    id: 'test-auditor',
    full_name: 'Estudiante Oyente',
    student_type: 'auditor',
    billing_start_date: '2026-03-01',
  };

  assert(
    hasValidBillingStart(auditorStudent) === false &&
      isMonthApplicableForStudent(auditorStudent, 'Marzo', 2026) === false &&
      isMatriculaApplicableForStudent(auditorStudent, 2026) === false,
    'Oyente: Exento total de matrícula y mensualidades'
  );

  const auditorOverview = calculateStudentFinancialOverview(auditorStudent, [], 2026);
  assert(
    auditorOverview.isUpToDate === true && auditorOverview.hasLatePayments === false,
    'Oyente: Overview siempre al día y sin morosidad'
  );

  // --- CASO 7: PERFIL GRADUADO (EXENTO IGUAL QUE OYENTE) ---
  const graduateStudent: Partial<UserProfile> = {
    id: 'test-graduate',
    full_name: 'Estudiante Graduado 6° Año',
    student_type: 'graduate',
    current_group_level: 6,
    billing_start_date: '2026-03-01',
  };

  assert(
    hasValidBillingStart(graduateStudent) === false &&
      isMonthApplicableForStudent(graduateStudent, 'Marzo', 2026) === false &&
      isMatriculaApplicableForStudent(graduateStudent, 2026) === false,
    'Graduado: Exento total de matrícula y mensualidades'
  );

  const graduateOverview = calculateStudentFinancialOverview(graduateStudent, [], 2026);
  assert(
    graduateOverview.isUpToDate === true &&
      graduateOverview.hasLatePayments === false &&
      graduateOverview.statusMessage.includes('Graduado'),
    'Graduado: Overview siempre al día y sin morosidad'
  );

  // --- CASO 8: MES DE CIERRE DEL CICLO CONFIGURABLE (EJ. 2026 CIERRA EN NOVIEMBRE) ---
  const regular2026Student: Partial<UserProfile> = {
    id: 'test-regular-2026',
    full_name: 'Estudiante Regular 2026',
    student_type: 'regular',
    billing_start_date: '2026-03-01',
    billing_end_date: null,
  };
  const endMonthMap = { '2025': 12, '2026': 11, '2027': 12 };

  const active2026 = getActiveAcademicMonths(2026, 11, endMonthMap);
  const active2025 = getActiveAcademicMonths(2025, 11, endMonthMap);
  assert(
    active2026.length === 9 && active2026[active2026.length - 1] === 'Noviembre' && !active2026.includes('Diciembre'),
    'Cierre Noviembre 2026: getActiveAcademicMonths excluye Diciembre y deja 9 cuotas'
  );
  assert(
    active2025.length === 10 && active2025.includes('Diciembre'),
    'Cierre Noviembre 2026: Año histórico 2025 conserva Diciembre (10 cuotas)'
  );
  assert(
    isMonthApplicableForStudent(regular2026Student, 'Noviembre', 2026, 11, endMonthMap) === true &&
      isMonthApplicableForStudent(regular2026Student, 'Diciembre', 2026, 11, endMonthMap) === false,
    'Cierre Noviembre 2026: Noviembre aplica y Diciembre queda excluido'
  );

  const pendingWithDecRow = getPendingPaymentDetailsForStudent(
    regular2026Student,
    [{ id: 'dec-stray', user_id: 'test-regular-2026', item_name: 'Diciembre 2026', amount: 8000, status: 'pending', updated_at: '' }],
    [2026],
    11,
    endMonthMap
  );
  assert(
    !pendingWithDecRow.some((d) => d.label.includes('Diciembre')),
    'Cierre Noviembre 2026: No cobra ni muestra Diciembre 2026 aunque exista registro pendiente en BD'
  );

  const gridNov = getYearlyPaymentVisualGrid(regular2026Student, [], 2026, new Date('2026-12-04T12:00:00'), 11, endMonthMap);
  assert(
    gridNov.items.length === 10 && !gridNov.items.some((item) => item.itemLabel === 'Diciembre'),
    'Cierre Noviembre 2026: Grilla visual muestra Matrícula + 9 cuotas sin Diciembre'
  );

  return { passed, failed, results };
}

test('Suite financiera SBL (billingService)', () => {
  const report = runBillingServiceTests();
  assertNode.equal(report.failed, 0, report.results.filter((r) => r.startsWith('FAIL')).join(' | '));
  assertNode.ok(report.passed >= 15);
});

test('Reglas de normalización, deduplicación y promedio académico (gradeService)', () => {
  assertNode.equal(normalizeSubjectName('  Hermenéutica   Bíblica '), 'hermeneutica biblica');

  assertNode.equal(doesSubjectMatchModule('Hermenéutica II (2026)', 'Hermenéutica II'), true);
  assertNode.equal(doesSubjectMatchModule('Hermenéutica II', 'Hermenéutica'), false);

  const sampleGrades: Grade[] = [
    { id: '1', user_id: 'u1', subject: 'Hermenéutica', grade: 5.5, date: '2026-04-01' },
    { id: '2', user_id: 'u1', subject: 'Hermenéutica', grade: 6.3, date: '2026-05-10' },
    { id: '3', user_id: 'u1', subject: 'Homilética', grade: 3.5, date: '2026-06-01' },
  ];

  const deduped = getDeduplicatedGrades(sampleGrades);
  assertNode.equal(deduped.length, 2);
  const herm = deduped.find((g) => g.subject === 'Hermenéutica');
  assertNode.equal(herm?.grade, 6.3);

  const summary = getStudentCurrentModuleGradeSummary(
    { id: 'u1', year_level: 1, current_group_level: 1 },
    sampleGrades
  );
  assertNode.equal(summary.evaluatedCount, 2);
  assertNode.equal(summary.approvedCount, 1);
  assertNode.equal(summary.overallAverage, '4.9');
});
