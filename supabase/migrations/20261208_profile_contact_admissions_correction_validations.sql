-- ==============================================================================
-- MIGRACIÓN: PERFIL COMPLEMENTARIO, CORRECCIÓN EN ADMISIÓN Y CONVALIDACIONES
-- Seminario Bíblico Logos
-- Fecha: 2026-12-08
-- ==============================================================================

-- 1. CAMPOS DE CONTACTO Y CONGREGACIÓN EN PROFILES
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS church_name TEXT,
  ADD COLUMN IF NOT EXISTS pastor_reference TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT;

-- 2. ESTADO 'needs_correction' EN ADMISSIONS_APPLICATIONS
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'admissions_applications'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.admissions_applications DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.admissions_applications
  DROP CONSTRAINT IF EXISTS admissions_applications_status_check;

ALTER TABLE public.admissions_applications
  ADD CONSTRAINT admissions_applications_status_check
  CHECK (status IN ('pending', 'in_review', 'needs_correction', 'approved', 'rejected'));

ALTER TABLE public.admissions_applications
  ADD COLUMN IF NOT EXISTS correction_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correction_submitted_at TIMESTAMPTZ;

-- 3. TABLA DEDICADA PARA CONVALIDACIÓN DE RAMOS (GESTIONADA POR ADMINISTRACIÓN)
CREATE TABLE IF NOT EXISTS public.course_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL,
  module_name TEXT NOT NULL,
  nominal_year SMALLINT NOT NULL CHECK (nominal_year BETWEEN 1 AND 6),
  source_institution TEXT NOT NULL,
  source_subject TEXT NOT NULL,
  document_ref TEXT,
  grade NUMERIC(3,1) CHECK (grade IS NULL OR (grade >= 4.0 AND grade <= 7.0)),
  academic_cycle SMALLINT,
  validated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  validated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  validated_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_course_validation_user_module UNIQUE (user_id, module_code)
);

CREATE INDEX IF NOT EXISTS idx_course_validations_user ON public.course_validations(user_id);
CREATE INDEX IF NOT EXISTS idx_course_validations_validated_at ON public.course_validations(validated_at DESC);

ALTER TABLE public.course_validations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "course_validations_select_own_or_staff" ON public.course_validations;
CREATE POLICY "course_validations_select_own_or_staff"
  ON public.course_validations FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "course_validations_write_staff" ON public.course_validations;
CREATE POLICY "course_validations_write_staff"
  ON public.course_validations FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));
