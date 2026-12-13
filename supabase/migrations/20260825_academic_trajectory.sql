-- ==============================================================================
-- MIGRACIÓN: TRAYECTORIA ACADÉMICA Y CONTROL CURRICULAR
-- Seminario Bíblico Logos
-- Fecha: 2026-08-25
-- Descripción: Mantiene compatibilidad total con year_level y current_module_index,
-- e introduce los campos para soporte de ingreso a grupos activos (ej: 4° Año)
-- con materias previas pendientes para segunda vuelta, y catálogo curricular oficial.
-- ==============================================================================

-- 1. EXTENSIÓN DE LA TABLA PROFILES
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS admission_year smallint;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS admission_date date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS billing_start_date date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS billing_end_date date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS current_group_level smallint CHECK (current_group_level BETWEEN 1 AND 6);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS curriculum_round smallint DEFAULT 1 CHECK (curriculum_round IN (1, 2));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS academic_status text DEFAULT 'active' CHECK (academic_status IN ('active', 'suspended', 'withdrawn', 'graduated'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS curriculum_plan_version text DEFAULT 'PLAN_6_YEARS';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS student_type text DEFAULT 'regular';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS academic_notes text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Comentarios explicativos en las columnas
COMMENT ON COLUMN profiles.admission_year IS 'Año formal en que el estudiante ingresó a cursar al seminario';
COMMENT ON COLUMN profiles.admission_date IS 'Fecha exacta de matrícula o ingreso inicial';
COMMENT ON COLUMN profiles.billing_start_date IS 'Fecha a partir de la cual se generan obligaciones de cobro mensual';
COMMENT ON COLUMN profiles.billing_end_date IS 'Fecha en la que cesan las obligaciones de cobro por suspensión, retiro o egreso';
COMMENT ON COLUMN profiles.current_group_level IS 'Nivel del grupo presencial/online en el que está activo actualmente el estudiante (1 a 6)';
COMMENT ON COLUMN profiles.curriculum_round IS 'Ronda curricular que está cursando el estudiante: 1 = Primera vuelta, 2 = Segunda vuelta para módulos pendientes';
COMMENT ON COLUMN profiles.academic_status IS 'Estado académico: active (activo), suspended (suspendido), withdrawn (retirado), graduated (graduado)';
COMMENT ON COLUMN profiles.curriculum_plan_version IS 'Identificador de versión del plan de estudios (ej: PLAN_6_YEARS)';
COMMENT ON COLUMN profiles.academic_notes IS 'Observaciones académicas confidenciales de secretaría/docencia';

-- 2. TABLA DEL CATÁLOGO DE MÓDULOS CURRICULARES
CREATE TABLE IF NOT EXISTS curriculum_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  nominal_year smallint NOT NULL CHECK (nominal_year BETWEEN 1 AND 6),
  module_order smallint NOT NULL CHECK (module_order BETWEEN 1 AND 4),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT unique_nominal_module_order UNIQUE (nominal_year, module_order)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_modules_nominal_year ON curriculum_modules(nominal_year, module_order);

-- 3. POBLACIÓN IDEMPOTENTE DEL CATÁLOGO OFICIAL DE 24 MÓDULOS (6 AÑOS x 4 MÓDULOS)
INSERT INTO curriculum_modules (code, name, nominal_year, module_order, active)
VALUES
  -- 1° Año: Estudios Bíblicos
  ('Y1-M1', 'Teología Sistemática', 1, 1, true),
  ('Y1-M2', 'Hermenéutica', 1, 2, true),
  ('Y1-M3', 'Pentateuco', 1, 3, true),
  ('Y1-M4', 'Homilética', 1, 4, true),

  -- 2° Año: Estudios Bíblicos
  ('Y2-M1', 'Liderazgo Espiritual', 2, 1, true),
  ('Y2-M2', 'Libros Históricos', 2, 2, true),
  ('Y2-M3', 'Evangelios Sinópticos', 2, 3, true),
  ('Y2-M4', 'Ética Cristiana', 2, 4, true),

  -- 3° Año: Estudios Teológicos
  ('Y3-M1', 'Teología Juanina', 3, 1, true),
  ('Y3-M2', 'Hechos', 3, 2, true),
  ('Y3-M3', 'Libros Poéticos', 3, 3, true),
  ('Y3-M4', 'Romanos y Gálatas', 3, 4, true),

  -- 4° Año: Estudios Teológicos
  ('Y4-M1', '1° y 2° Corintios', 4, 1, true),
  ('Y4-M2', 'Libros Proféticos', 4, 2, true),
  ('Y4-M3', 'Epístolas Paulinas I', 4, 3, true),
  ('Y4-M4', 'Religiones Comparadas', 4, 4, true),

  -- 5° Año: Bachiller en Biblia y Teología
  ('Y5-M1', 'Epístolas Paulinas II', 5, 1, true),
  ('Y5-M2', 'Dinámicas de Grupos Pequeños', 5, 2, true),
  ('Y5-M3', 'Apocalipsis y Daniel', 5, 3, true),
  ('Y5-M4', 'Epístolas Universales', 5, 4, true),

  -- 6° Año: Bachiller en Biblia y Teología
  ('Y6-M1', 'Homilética II', 6, 1, true),
  ('Y6-M2', 'Historia de la Iglesia', 6, 2, true),
  ('Y6-M3', 'Hermenéutica II', 6, 3, true),
  ('Y6-M4', 'Apologética', 6, 4, true)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  nominal_year = EXCLUDED.nominal_year,
  module_order = EXCLUDED.module_order,
  active = EXCLUDED.active,
  updated_at = now();

-- 4. TABLA DE PROGRESO ACADÉMICO INDIVIDUAL (STUDENT MODULE PROGRESS)
CREATE TABLE IF NOT EXISTS student_module_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES curriculum_modules(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'enrolled', 'passed', 'failed', 'validated', 'exempted')),
  academic_cycle smallint,
  grade numeric(3,1) CHECK (grade IS NULL OR (grade >= 1.0 AND grade <= 7.0)),
  attendance_percentage numeric(5,2) CHECK (attendance_percentage IS NULL OR (attendance_percentage >= 0.0 AND attendance_percentage <= 100.0)),
  completed_at date,
  teacher_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT unique_user_module_progress UNIQUE (user_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_student_module_progress_user ON student_module_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_student_module_progress_status ON student_module_progress(status);
CREATE INDEX IF NOT EXISTS idx_student_module_progress_cycle ON student_module_progress(academic_cycle);

-- 5. POLÍTICAS DE SEGURIDAD (RLS)
ALTER TABLE curriculum_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_module_progress ENABLE ROW LEVEL SECURITY;

-- curriculum_modules: lectura para todos los autenticados, escritura para admin
DROP POLICY IF EXISTS "Curriculum modules readable by authenticated" ON curriculum_modules;
CREATE POLICY "Curriculum modules readable by authenticated"
  ON curriculum_modules FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Curriculum modules writable by admin" ON curriculum_modules;
CREATE POLICY "Curriculum modules writable by admin"
  ON curriculum_modules FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
    )
  );

-- student_module_progress:
-- Lectura: El propio alumno o profesores/administradores
DROP POLICY IF EXISTS "Progress readable by owner, teacher, or admin" ON student_module_progress;
CREATE POLICY "Progress readable by owner, teacher, or admin"
  ON student_module_progress FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id OR
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('teacher', 'admin')
    )
  );

-- Escritura: Profesores y Administradores
DROP POLICY IF EXISTS "Progress writable by teacher or admin" ON student_module_progress;
CREATE POLICY "Progress writable by teacher or admin"
  ON student_module_progress FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('teacher', 'admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('teacher', 'admin')
    )
  );
