-- ==============================================================================
-- MIGRACIÓN: ENDURECIMIENTO DE ROLES ('teacher' / 'admin') Y POLÍTICAS RLS
-- Seminario Bíblico Logos
-- Fecha: 2026-11-28
-- ==============================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS student_type text DEFAULT 'regular';

-- Helper seguro para verificar si el usuario autenticado es docente o administrador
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

-- 1. UNIFICAR 'teacher' Y 'admin' EN ATTENDANCE_SESSIONS Y SUS RPCs
DROP POLICY IF EXISTS "Profesores pueden gestionar sesiones" ON public.attendance_sessions;
CREATE POLICY "Profesores pueden gestionar sesiones"
  ON public.attendance_sessions FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

CREATE OR REPLACE FUNCTION public.create_attendance_session(
  p_year_level INTEGER,
  p_module TEXT,
  p_class_date DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff_id UUID;
  v_academic_year INTEGER;
  v_opens_at TIMESTAMPTZ;
  v_expires_at TIMESTAMPTZ;
  v_session_rec RECORD;
BEGIN
  v_staff_id := auth.uid();
  IF v_staff_id IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
  END IF;

  IF NOT public.is_staff_user(v_staff_id) THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Solo docentes y administradores pueden crear sesiones');
  END IF;

  IF p_year_level IS NULL OR p_year_level NOT BETWEEN 1 AND 6 OR p_module IS NULL OR btrim(p_module) = '' OR p_class_date IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid', 'message', 'Parámetros de sesión inválidos');
  END IF;

  v_academic_year := EXTRACT(YEAR FROM p_class_date)::INTEGER;
  v_opens_at := now();
  v_expires_at := v_opens_at + interval '1 hour';

  INSERT INTO attendance_sessions (created_by, academic_year, year_level, module, class_date, opens_at, expires_at)
  VALUES (v_staff_id, v_academic_year, p_year_level, btrim(p_module), p_class_date, v_opens_at, v_expires_at)
  RETURNING * INTO v_session_rec;

  RETURN jsonb_build_object(
    'status', 'success',
    'message', 'Sesión creada exitosamente',
    'data', row_to_json(v_session_rec)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.close_attendance_session(p_session_id UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff_id UUID;
  v_is_admin BOOLEAN;
  v_session_rec RECORD;
BEGIN
  v_staff_id := auth.uid();
  IF v_staff_id IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
  END IF;

  IF NOT public.is_staff_user(v_staff_id) THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Solo docentes y administradores pueden cerrar sesiones');
  END IF;

  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = v_staff_id AND lower(role) = 'admin') INTO v_is_admin;

  SELECT * INTO v_session_rec
  FROM attendance_sessions
  WHERE id = p_session_id AND (created_by = v_staff_id OR v_is_admin);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Sesión no encontrada o sin autorización');
  END IF;

  UPDATE attendance_sessions
  SET closed_at = now()
  WHERE id = p_session_id AND (created_by = v_staff_id OR v_is_admin) AND closed_at IS NULL;

  RETURN jsonb_build_object('status', 'success', 'message', 'Sesión cerrada correctamente');
END;
$$;

-- 2. UNIFICAR ACCESO DOCENTE/ADMIN EN CURRICULUM_MODULES
DROP POLICY IF EXISTS "Curriculum modules writable by admin" ON public.curriculum_modules;
CREATE POLICY "Curriculum modules writable by admin"
  ON public.curriculum_modules FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

-- 3. ENDURECER PROFILES (Evitar auto-escalamiento de rol/estado/fechas desde cliente)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_student" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_hardened" ON public.profiles;
CREATE POLICY "profiles_select_hardened"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_hardened" ON public.profiles;
CREATE POLICY "profiles_update_hardened"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_staff_user(auth.uid()))
  WITH CHECK (id = auth.uid() OR public.is_staff_user(auth.uid()));

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Permitir cambios completos desde service_role (auth.uid() IS NULL) o personal staff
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

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- 4. ENDURECER ATTENDANCE (Los alumnos no pueden borrar asistencias ni insertar fuera de su nivel)
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "attendance_select" ON public.attendance;
DROP POLICY IF EXISTS "attendance_select_hardened" ON public.attendance;
CREATE POLICY "attendance_select_hardened"
  ON public.attendance FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "attendance_insert" ON public.attendance;
DROP POLICY IF EXISTS "attendance_insert_hardened" ON public.attendance;
CREATE POLICY "attendance_insert_hardened"
  ON public.attendance FOR INSERT
  TO authenticated
  WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "attendance_delete_hardened" ON public.attendance;
CREATE POLICY "attendance_delete_hardened"
  ON public.attendance FOR DELETE
  TO authenticated
  USING (public.is_staff_user(auth.uid()));

-- 5. ENDURECER ANNOUNCEMENTS (Ocultar avisos privados de otros alumnos a nivel RLS)
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_select" ON public.announcements;
DROP POLICY IF EXISTS "announcements_select_hardened" ON public.announcements;
CREATE POLICY "announcements_select_hardened"
  ON public.announcements FOR SELECT
  TO authenticated
  USING (
    target_type = 'all'
    OR COALESCE(target_id::text, '') = auth.uid()::text
    OR public.is_staff_user(auth.uid())
  );

DROP POLICY IF EXISTS "announcements_modify_teachers" ON public.announcements;
DROP POLICY IF EXISTS "announcements_modify_hardened" ON public.announcements;
CREATE POLICY "announcements_modify_hardened"
  ON public.announcements FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

-- 6. ENDURECER GRADES, PAYMENTS Y USER_PROGRESS
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "grades_select" ON public.grades;
CREATE POLICY "grades_select" ON public.grades FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));
DROP POLICY IF EXISTS "grades_modify_teachers" ON public.grades;
CREATE POLICY "grades_modify_teachers" ON public.grades FOR ALL TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payments_select" ON public.payments;
CREATE POLICY "payments_select" ON public.payments FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));
DROP POLICY IF EXISTS "payments_manage_teachers" ON public.payments;
CREATE POLICY "payments_manage_teachers" ON public.payments FOR ALL TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

ALTER TABLE public.user_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_progress_self" ON public.user_progress;
CREATE POLICY "user_progress_self" ON public.user_progress FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()))
  WITH CHECK (user_id = auth.uid() OR public.is_staff_user(auth.uid()));
