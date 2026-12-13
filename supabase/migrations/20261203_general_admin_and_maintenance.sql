-- ==============================================================================
-- MIGRACIÓN: PERFIL ADMINISTRADOR GENERAL Y MODO MANTENCIÓN GLOBAL
-- Seminario Bíblico Logos
-- Fecha: 2026-12-03
-- ==============================================================================

-- 1. Flag explícito para identificar al Administrador General en profiles
-- (Mantiene role = 'admin' para compatibilidad con todas las políticas RLS existentes)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_general_admin BOOLEAN NOT NULL DEFAULT false;

-- 2. Campos de mantención global en institutional_settings
ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS maintenance_message TEXT NOT NULL DEFAULT 'Estamos realizando mejoras en la plataforma para seguir sirviéndote con excelencia.',
  ADD COLUMN IF NOT EXISTS maintenance_verse TEXT NOT NULL DEFAULT '«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23';

-- 3. Proteger is_general_admin contra auto-escalamiento desde cliente
CREATE OR REPLACE FUNCTION public.is_general_admin_user(p_user_id UUID DEFAULT auth.uid())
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
      AND lower(role) = 'admin'
      AND COALESCE(is_general_admin, false) = true
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_general_admin_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_general_admin_user(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Nadie autenticado vía cliente puede cambiar is_general_admin salvo service_role o un Administrador General
  IF NEW.is_general_admin IS DISTINCT FROM OLD.is_general_admin THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_general_admin_user(auth.uid()) THEN
      RAISE EXCEPTION 'Solo el Administrador General puede asignar o revocar este privilegio';
    END IF;
  END IF;

  -- Permitir cambios completos de gestión desde service_role (auth.uid() IS NULL) o personal staff
  IF auth.uid() IS NULL OR public.is_staff_user(auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- Un estudiante no puede modificar su propio rol, nivel, modalidad o estado académico/financiero
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.year_level IS DISTINCT FROM OLD.year_level
     OR NEW.current_group_level IS DISTINCT FROM OLD.current_group_level
     OR NEW.current_module_index IS DISTINCT FROM OLD.current_module_index
     OR NEW.student_type IS DISTINCT FROM OLD.student_type
     OR NEW.academic_status IS DISTINCT FROM OLD.academic_status
     OR NEW.billing_start_date IS DISTINCT FROM OLD.billing_start_date
     OR NEW.billing_end_date IS DISTINCT FROM OLD.billing_end_date THEN
    RAISE EXCEPTION 'No tienes autorización para modificar parámetros académicos o de rol';
  END IF;

  RETURN NEW;
END;
$$;
