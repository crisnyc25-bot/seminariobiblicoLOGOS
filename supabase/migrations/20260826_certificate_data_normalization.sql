-- ==============================================================================
-- MIGRACIÓN: NORMALIZACIÓN SEGURA DE DATOS ACADÉMICOS Y FINANCIEROS (FASE 6A)
-- Seminario Bíblico Logos
-- Fecha: 2026-08-26
-- Descripción: Normaliza datos demostrables de profiles, payments y grades de
-- forma idempotente y atómica. No altera lógica RPC, RLS ni frontend.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. PROFILES: NORMALIZACIÓN Y BACKFILL DE NIVELES
-- ==============================================================================
-- CAMPOS RESERVADOS PARA COMPLETADO MANUAL POR LA ADMINISTRACIÓN:
-- - profiles.admission_year: Año formal de ingreso al seminario.
-- - profiles.admission_date: Fecha exacta de matrícula inicial.
-- - profiles.billing_start_date: Fecha de inicio de obligaciones financieras.
-- - profiles.billing_end_date: Fecha de término/cese de obligaciones de cobro.
-- - profiles.academic_notes: Observaciones confidenciales de secretaría.

UPDATE profiles
SET current_group_level = year_level,
    updated_at = now()
WHERE role = 'student'
  AND current_group_level IS NULL
  AND year_level IS NOT NULL
  AND year_level BETWEEN 1 AND 6;


-- ==============================================================================
-- 2. PAYMENTS: ESTRUCTURA, EXTENSIÓN Y BACKFILL FINANCIERO
-- ==============================================================================
-- Estructuración de columnas adicionales para soporte de certificados financieros
ALTER TABLE payments ADD COLUMN IF NOT EXISTS academic_year smallint CHECK (academic_year IS NULL OR (academic_year BETWEEN 2000 AND 2100));
ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_kind text CHECK (payment_kind IS NULL OR payment_kind IN ('enrollment', 'tuition'));
ALTER TABLE payments ADD COLUMN IF NOT EXISTS installment_month smallint CHECK (installment_month IS NULL OR (installment_month BETWEEN 1 AND 12));

COMMENT ON COLUMN payments.academic_year IS 'Año académico extraído demostrablemente del ítem (ej: 2025, 2026)';
COMMENT ON COLUMN payments.payment_kind IS 'Tipo de pago: enrollment (Matrícula) o tuition (Mensualidad)';
COMMENT ON COLUMN payments.installment_month IS 'Mes de cuota mensual (3=Marzo a 12=Diciembre). NULL para matrículas.';

-- Backfill demostrable sobre registros de pagos existentes
UPDATE payments
SET
  academic_year = COALESCE(
    academic_year,
    (regexp_match(item_name, '(20[0-9]{2})'))[1]::smallint
  ),
  payment_kind = COALESCE(
    payment_kind,
    CASE
      WHEN category = 'Matrícula' OR item_name ILIKE 'Matrícula%' THEN 'enrollment'
      ELSE 'tuition'
    END
  ),
  installment_month = CASE
    WHEN COALESCE(
      payment_kind,
      CASE WHEN category = 'Matrícula' OR item_name ILIKE 'Matrícula%' THEN 'enrollment' ELSE 'tuition' END
    ) = 'enrollment' THEN NULL
    ELSE COALESCE(
      installment_month,
      CASE
        WHEN item_name ILIKE '%Marzo%' THEN 3
        WHEN item_name ILIKE '%Abril%' THEN 4
        WHEN item_name ILIKE '%Mayo%' THEN 5
        WHEN item_name ILIKE '%Junio%' THEN 6
        WHEN item_name ILIKE '%Julio%' THEN 7
        WHEN item_name ILIKE '%Agosto%' THEN 8
        WHEN item_name ILIKE '%Septiembre%' OR item_name ILIKE '%Setiembre%' THEN 9
        WHEN item_name ILIKE '%Octubre%' THEN 10
        WHEN item_name ILIKE '%Noviembre%' THEN 11
        WHEN item_name ILIKE '%Diciembre%' THEN 12
        ELSE NULL
      END
    )
  END,
  category = COALESCE(
    category,
    CASE
      WHEN (category = 'Matrícula' OR item_name ILIKE 'Matrícula%') THEN 'Matrícula'
      ELSE 'Mensualidad'
    END
  )
WHERE academic_year IS NULL
   OR payment_kind IS NULL
   OR category IS NULL
   OR (
     (category = 'Mensualidad' OR (category IS NULL AND item_name NOT ILIKE 'Matrícula%'))
     AND installment_month IS NULL
   );

-- Índices optimizados para consultas financieras por estudiante e informe de cuotas
CREATE INDEX IF NOT EXISTS idx_payments_user_academic_year ON payments(user_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_payments_kind_status ON payments(payment_kind, status);


-- ==============================================================================
-- 3. GRADES: EXTENSIÓN Y EXTRACCIÓN ESTRUCTURADA DE ASIGNATURAS Y NIVELES
-- ==============================================================================
ALTER TABLE grades ADD COLUMN IF NOT EXISTS academic_year smallint CHECK (academic_year IS NULL OR (academic_year BETWEEN 2000 AND 2100));
ALTER TABLE grades ADD COLUMN IF NOT EXISTS level smallint CHECK (level IS NULL OR (level BETWEEN 1 AND 6));
ALTER TABLE grades ADD COLUMN IF NOT EXISTS subject_name text;

COMMENT ON COLUMN grades.academic_year IS 'Año calendario obtenido de la fecha de la calificación';
COMMENT ON COLUMN grades.level IS 'Nivel del plan de estudios (1 a 6) derivado del sufijo del ramo';
COMMENT ON COLUMN grades.subject_name IS 'Nombre de la asignatura sin sufijos de nivel (ej: Teología Sistemática)';

-- Backfill seguro basado en el patrón exacto de asignatura y fecha
UPDATE grades
SET
  academic_year = COALESCE(academic_year, EXTRACT(YEAR FROM date::date)::smallint),
  level = COALESCE(
    level,
    (regexp_match(subject, '\(([1-6])°\s*Año\)$'))[1]::smallint
  ),
  subject_name = COALESCE(
    subject_name,
    TRIM(regexp_replace(subject, '\s*\([1-6]°\s*Año\)$', ''))
  )
WHERE academic_year IS NULL OR level IS NULL OR subject_name IS NULL;

-- Índice compuesto para consultas de concentración de notas por estudiante y nivel
CREATE INDEX IF NOT EXISTS idx_grades_user_year_level ON grades(user_id, academic_year, level);


-- ==============================================================================
-- 4. VALIDACIÓN ATÓMICA DE INTEGRIDAD (FAIL-FAST ON ANOMALY)
-- ==============================================================================
DO $$
DECLARE
  v_invalid_payments integer;
  v_invalid_tuition integer;
  v_invalid_grades integer;
  v_unmapped_students integer;
BEGIN
  -- 4.1 Validar que ningún pago carezca de año o tipo
  SELECT COUNT(*) INTO v_invalid_payments
  FROM payments
  WHERE academic_year IS NULL OR payment_kind IS NULL;

  IF v_invalid_payments > 0 THEN
    RAISE EXCEPTION 'FALLO DE NORMALIZACIÓN: Se encontraron % registros en payments sin academic_year o payment_kind.', v_invalid_payments;
  END IF;

  -- 4.2 Validar que todo pago de tipo mensualidad tenga su mes asignado (3-12)
  SELECT COUNT(*) INTO v_invalid_tuition
  FROM payments
  WHERE payment_kind = 'tuition' AND installment_month IS NULL;

  IF v_invalid_tuition > 0 THEN
    RAISE EXCEPTION 'FALLO DE NORMALIZACIÓN: Se encontraron % registros de mensualidad (tuition) en payments sin installment_month.', v_invalid_tuition;
  END IF;

  -- 4.3 Validar que todas las calificaciones estén estructuradas
  SELECT COUNT(*) INTO v_invalid_grades
  FROM grades
  WHERE academic_year IS NULL OR level IS NULL OR subject_name IS NULL OR TRIM(subject_name) = '';

  IF v_invalid_grades > 0 THEN
    RAISE EXCEPTION 'FALLO DE NORMALIZACIÓN: Se encontraron % registros en grades sin academic_year, level o subject_name.', v_invalid_grades;
  END IF;

  -- 4.4 Validar asignación de current_group_level en estudiantes activos
  SELECT COUNT(*) INTO v_unmapped_students
  FROM profiles
  WHERE role = 'student'
    AND year_level BETWEEN 1 AND 6
    AND current_group_level IS NULL;

  IF v_unmapped_students > 0 THEN
    RAISE EXCEPTION 'FALLO DE NORMALIZACIÓN: Se encontraron % estudiantes activos sin current_group_level.', v_unmapped_students;
  END IF;
END $$;

COMMIT;
