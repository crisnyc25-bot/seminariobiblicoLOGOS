-- ==============================================================================
-- MIGRACIÓN: ADMISIÓN V2 (FIRMA, 2 ETAPAS, CLÁUSULAS) Y PROFESORES DE MÓDULOS
-- Seminario Bíblico Logos
-- Fecha: 2026-11-30
-- ==============================================================================

-- Asegurar helper de roles staff
CREATE OR REPLACE FUNCTION public.is_staff_user(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND lower(role) IN ('teacher', 'admin')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_staff_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff_user(UUID) TO authenticated;

-- ==============================================================================
-- 1. AMPLIACIÓN DE ADMISSIONS_APPLICATIONS (Firma, Cláusulas, Aprobación 2 Etapas)
-- ==============================================================================
ALTER TABLE public.admissions_applications
  ADD COLUMN IF NOT EXISTS tracking_code TEXT,
  ADD COLUMN IF NOT EXISTS signature_data TEXT,
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terms_accepted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS enrollment_fee_clp INTEGER NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS monthly_fee_clp INTEGER NOT NULL DEFAULT 8000,
  ADD COLUMN IF NOT EXISTS academic_approved BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS academic_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS academic_approved_by UUID,
  ADD COLUMN IF NOT EXISTS enrollment_paid BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS enrollment_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS enrollment_payment_ref TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admissions_tracking_code
  ON public.admissions_applications(tracking_code)
  WHERE tracking_code IS NOT NULL;

-- Reforzar política de inserción pública para evitar que un postulante manipule banderas de aprobación
DROP POLICY IF EXISTS "admissions_public_insert" ON public.admissions_applications;
CREATE POLICY "admissions_public_insert"
  ON public.admissions_applications FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND created_user_id IS NULL
    AND reviewed_by IS NULL
    AND academic_approved = false
    AND enrollment_paid = false
  );

-- ==============================================================================
-- 2. ASIGNACIÓN DE PROFESORES Y HORAS POR MÓDULO PARA INFORMES (module_professors)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.module_professors (
  module_name TEXT PRIMARY KEY,
  professor_name TEXT NOT NULL DEFAULT '',
  hours_count INTEGER NOT NULL DEFAULT 12 CHECK (hours_count > 0 AND hours_count <= 200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.module_professors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "module_professors_select" ON public.module_professors;
CREATE POLICY "module_professors_select"
  ON public.module_professors FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "module_professors_staff_write" ON public.module_professors;
CREATE POLICY "module_professors_staff_write"
  ON public.module_professors FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));
