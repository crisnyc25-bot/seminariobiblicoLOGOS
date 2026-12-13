import test from 'node:test';
import assert from 'node:assert/strict';
import type { Grade, StudentFinancialAgreement, UserProfile } from '../types';
import {
  AGREEMENT_SCOPE_LABELS,
  AGREEMENT_TYPE_META,
  computeEffectiveFeeCLP,
  doesAgreementApplyToCategory,
} from './financialAgreementService';
import {
  doesSubjectMatchModule,
  getDeduplicatedGrades,
  getStudentCurrentModuleGradeSummary,
  isGradeDuplicate,
  normalizeBaseSubjectName,
  normalizeSubjectName,
} from './gradeService';
import {
  formatRotationDateRange,
  formatRotationDateShort,
  getDefaultRotationSchedule,
} from './rotationScheduleService';

function makeAgreement(
  overrides: Partial<StudentFinancialAgreement> = {}
): StudentFinancialAgreement {
  return {
    id: 'agr-1',
    user_id: 'stu-1',
    agreement_type: 'scholarship',
    title: 'Beca Pastoral 50%',
    discount_percent: 50,
    custom_enrollment_clp: null,
    custom_monthly_clp: null,
    applies_to: 'monthly',
    academic_year: 2026,
    valid_from: null,
    valid_until: null,
    installments_note: null,
    notes: null,
    is_active: true,
    created_at: '2026-03-01T00:00:00Z',
    ...overrides,
  };
}

test('financialAgreementService: visibilidad, alcance y cálculo de aranceles en CLP', () => {
  const monthlyScholarship = makeAgreement({
    applies_to: 'monthly',
    discount_percent: 50,
    academic_year: 2026,
  });

  assert.equal(doesAgreementApplyToCategory(monthlyScholarship, 'monthly', 2026), true);
  assert.equal(doesAgreementApplyToCategory(monthlyScholarship, 'enrollment', 2026), false);
  assert.equal(doesAgreementApplyToCategory(monthlyScholarship, 'monthly', 2025), false);

  const inactive = makeAgreement({ is_active: false, applies_to: 'both' });
  assert.equal(doesAgreementApplyToCategory(inactive, 'monthly', 2026), false);
  assert.equal(doesAgreementApplyToCategory(null, 'enrollment', 2026), false);

  // Descuento porcentual en mensualidad
  const resPct = computeEffectiveFeeCLP(15000, monthlyScholarship, 'monthly', 2026);
  assert.deepEqual(resPct, {
    effectiveClp: 7500,
    hasDiscount: true,
    savedClp: 7500,
  });

  // Matrícula no afectada cuando applies_to='monthly'
  const resEnrollmentUnchanged = computeEffectiveFeeCLP(20000, monthlyScholarship, 'enrollment', 2026);
  assert.deepEqual(resEnrollmentUnchanged, {
    effectiveClp: 20000,
    hasDiscount: false,
    savedClp: 0,
  });

  // Arancel fijo personalizado tiene prioridad sobre discount_percent
  const customAgreement = makeAgreement({
    agreement_type: 'fixed_fee',
    applies_to: 'both',
    discount_percent: 20,
    custom_enrollment_clp: 10000,
    custom_monthly_clp: 6500,
  });

  const resCustomEnr = computeEffectiveFeeCLP(25000, customAgreement, 'enrollment', 2026);
  assert.deepEqual(resCustomEnr, {
    effectiveClp: 10000,
    hasDiscount: true,
    savedClp: 15000,
  });

  const resCustomMonth = computeEffectiveFeeCLP(15000, customAgreement, 'monthly', 2026);
  assert.deepEqual(resCustomMonth, {
    effectiveClp: 6500,
    hasDiscount: true,
    savedClp: 8500,
  });

  // Clamping por encima de 100% y redondeo limpio
  const fullWaiver = makeAgreement({
    applies_to: 'both',
    discount_percent: 140,
  });
  assert.deepEqual(computeEffectiveFeeCLP(18000, fullWaiver, 'monthly', 2026), {
    effectiveClp: 0,
    hasDiscount: true,
    savedClp: 18000,
  });

  // Metadatos y etiquetas disponibles para las 4 modalidades
  assert.equal(Object.keys(AGREEMENT_TYPE_META).length, 4);
  assert.equal(AGREEMENT_SCOPE_LABELS.both, 'Matrícula y Mensualidad');
});

test('gradeService: normalización estricta, detección de duplicados y progreso modular', () => {
  assert.equal(normalizeSubjectName('  Teología   Sistemática  '), 'teologia sistematica');
  assert.equal(normalizeBaseSubjectName('Hermenéutica II (2° Año)'), 'hermeneutica ii');

  // Evitar falsos positivos entre I y II / 2
  assert.equal(doesSubjectMatchModule('Hermenéutica (1° Año)', 'Hermenéutica'), true);
  assert.equal(doesSubjectMatchModule('Hermenéutica II (2° Año)', 'Hermenéutica'), false);
  assert.equal(doesSubjectMatchModule('Hermenéutica II', 'Hermenéutica II'), true);
  assert.equal(doesSubjectMatchModule('Hermenéutica 2 (2026)', 'Hermenéutica II'), false); // '2' vs 'ii' en distinto formato

  const duplicateGrades: Grade[] = [
    { id: '10', user_id: 'u1', subject: 'Evangelismo (1° Año)', grade: 5.2, date: '2026-04-01' },
    { id: '12', user_id: 'u1', subject: 'Evangelismo (1° Año)', grade: 6.4, date: '2026-04-01' }, // misma fecha, mayor ID
    { id: '15', user_id: 'u1', subject: 'Homilética', grade: 6.0, date: '2026-05-05' },
  ];

  const deduped = getDeduplicatedGrades(duplicateGrades);
  assert.equal(deduped.length, 2);
  assert.equal(deduped.find((g) => g.id === '12')?.grade, 6.4);
  assert.equal(isGradeDuplicate(duplicateGrades[0], duplicateGrades), true);
  assert.equal(isGradeDuplicate(duplicateGrades[1], duplicateGrades), false);
  assert.equal(isGradeDuplicate(duplicateGrades[2], duplicateGrades), false);

  const student: Partial<UserProfile> = {
    id: 'u1',
    year_level: 1,
    current_group_level: 1,
    current_module_index: 0,
  };
  const summaryWithModule = getStudentCurrentModuleGradeSummary(student, duplicateGrades, {
    user_id: 'u1',
    module_id: 'mod-homiletica',
    status: 'enrolled',
    module: {
      id: 'mod-homiletica',
      code: 'HOM-101',
      name: 'Homilética',
      nominal_year: 1,
      module_order: 2,
      active: true,
    },
  });

  assert.equal(summaryWithModule.currentModuleName, 'Homilética');
  assert.equal(summaryWithModule.currentModuleAverage, '6.0');
  assert.equal(summaryWithModule.evaluatedCount, 2);
  assert.equal(summaryWithModule.approvedCount, 2);
});

test('rotationScheduleService: cronograma por defecto 1° a 6° año y formato de fechas', () => {
  const schedule2026 = getDefaultRotationSchedule(2026);
  assert.equal(schedule2026.academic_year, 2026);
  assert.equal(schedule2026.periods.length, 4);
  assert.equal(schedule2026.cells.length, 24); // 6 años * 4 ciclos

  const year1Cells = schedule2026.cells.filter((c) => c.year_level === 1);
  const year6Cells = schedule2026.cells.filter((c) => c.year_level === 6);
  assert.equal(year1Cells.length, 4);
  assert.equal(year6Cells.length, 4);
  assert.ok(year1Cells.every((c) => c.module_name.trim().length > 0));
  assert.ok(year6Cells.every((c) => c.module_name.trim().length > 0));

  // Fallback seguro ante año fuera de rango
  const fallbackSchedule = getDefaultRotationSchedule(1800);
  assert.equal(fallbackSchedule.academic_year, 2026);

  assert.equal(formatRotationDateShort('2026-03-05'), '05 mar');
  assert.equal(formatRotationDateShort('2026-11-30'), '30 nov');
  assert.equal(formatRotationDateShort('invalid'), 'Por definir');
  assert.equal(formatRotationDateShort(null), 'Por definir');
  assert.equal(formatRotationDateRange('2026-03-01', '2026-05-15'), '01 mar – 15 may');
});

test('auditLogService: redacción de secretos, etiquetas legibles y exportación', async () => {
  const {
    AUDIT_CATEGORY_META,
    buildAuditExportRows,
    formatAuditActionLabel,
    formatAuditActorRole,
  } = await import('./auditLogService');
  const { sanitizeAuditDetails } = await import('../server/services/auditLogService.ts');

  const sanitized = sanitizeAuditDetails({
    password: 'MiClaveSecreta123',
    api_key: 'sk-test-1234',
    grade: 6.5,
    subject: 'Hermenéutica',
  });
  assert.equal(sanitized.password, '[protegido]');
  assert.equal(sanitized.api_key, '[protegido]');
  assert.equal(sanitized.grade, 6.5);
  assert.equal(sanitized.subject, 'Hermenéutica');

  assert.equal(formatAuditActorRole('admin'), 'Administración');
  assert.equal(formatAuditActorRole('teacher'), 'Docente');
  assert.equal(formatAuditActionLabel('admission_approved'), 'Postulación aprobada y matrícula generada');
  assert.equal(AUDIT_CATEGORY_META.scholarships.label, 'Becas y Convenios');

  const rows = buildAuditExportRows([
    {
      id: 'log-1',
      actor_id: 'adm-1',
      actor_name: 'Pastor Director',
      actor_email: 'admin@sbl.cl',
      actor_role: 'admin',
      category: 'grades',
      action: 'grade_saved',
      entity_type: 'grade',
      entity_id: 'g-10',
      target_user_id: 'stu-1',
      target_label: 'Juan Pérez',
      summary: 'Nota registrada en Homilética: 6.5',
      details: { grade: 6.5 },
      created_at: '2026-12-12T15:00:00.000Z',
    },
  ]);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].Categoría, 'Calificaciones');
  assert.equal(rows[0].Rol, 'Administración');
  assert.equal(rows[0].Afectado_o_Recurso, 'Juan Pérez');
});
