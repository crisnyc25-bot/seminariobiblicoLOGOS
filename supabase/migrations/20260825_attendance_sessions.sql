DO $$
BEGIN
    -- attendance_sessions table
    IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'attendance_sessions') THEN
        CREATE TABLE public.attendance_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
            created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
            academic_year INTEGER NOT NULL,
            year_level INTEGER NOT NULL CHECK (year_level BETWEEN 1 AND 6),
            module TEXT NOT NULL CHECK (btrim(module) <> ''),
            class_date DATE NOT NULL,
            opens_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at TIMESTAMPTZ NOT NULL,
            closed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        
        CREATE INDEX idx_attendance_sessions_token ON public.attendance_sessions(token);
        CREATE INDEX idx_attendance_sessions_expires_at ON public.attendance_sessions(expires_at);
        CREATE INDEX idx_attendance_sessions_created ON public.attendance_sessions(created_by, created_at);
    END IF;

    -- Alter attendance table
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'attendance' AND column_name = 'session_id') THEN
        ALTER TABLE public.attendance ADD COLUMN session_id UUID REFERENCES public.attendance_sessions(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'attendance' AND column_name = 'source') THEN
        ALTER TABLE public.attendance ADD COLUMN source TEXT NOT NULL DEFAULT 'Manual';
    END IF;

    IF NOT EXISTS (SELECT FROM pg_indexes WHERE indexname = 'idx_attendance_unique_session_user') THEN
        CREATE UNIQUE INDEX idx_attendance_unique_session_user ON public.attendance(session_id, user_id) WHERE session_id IS NOT NULL;
    END IF;
END $$;

-- RLS for attendance_sessions
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profesores pueden gestionar sesiones" ON public.attendance_sessions;
CREATE POLICY "Profesores pueden gestionar sesiones"
    ON public.attendance_sessions FOR ALL
    TO authenticated
    USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'teacher')
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'teacher')
    );

-- Drop old overload signature if it exists
DROP FUNCTION IF EXISTS public.create_attendance_session(INTEGER, TEXT, DATE, INTEGER);

-- RPCs
-- 1. create_attendance_session (3 parameters: level, module, class_date)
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
    v_teacher_id UUID;
    v_academic_year INTEGER;
    v_opens_at TIMESTAMPTZ;
    v_expires_at TIMESTAMPTZ;
    v_session_rec RECORD;
BEGIN
    v_teacher_id := auth.uid();
    IF v_teacher_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_teacher_id AND role = 'teacher') THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Solo los profesores pueden crear sesiones');
    END IF;

    IF p_year_level IS NULL OR p_year_level NOT BETWEEN 1 AND 6 OR p_module IS NULL OR btrim(p_module) = '' OR p_class_date IS NULL THEN
        RETURN jsonb_build_object('status', 'invalid', 'message', 'Parámetros de sesión inválidos');
    END IF;

    v_academic_year := EXTRACT(YEAR FROM p_class_date)::INTEGER;
    v_opens_at := now();
    v_expires_at := v_opens_at + interval '1 hour';

    INSERT INTO attendance_sessions (created_by, academic_year, year_level, module, class_date, opens_at, expires_at)
    VALUES (v_teacher_id, v_academic_year, p_year_level, btrim(p_module), p_class_date, v_opens_at, v_expires_at)
    RETURNING * INTO v_session_rec;

    RETURN jsonb_build_object(
        'status', 'success',
        'message', 'Sesión creada exitosamente',
        'data', row_to_json(v_session_rec)
    );
END;
$$;

-- 2. get_attendance_session_info
CREATE OR REPLACE FUNCTION public.get_attendance_session_info(p_token UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session RECORD;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
    END IF;

    IF p_token IS NULL THEN
        RETURN jsonb_build_object('status', 'invalid', 'message', 'Token de sesión no especificado');
    END IF;

    SELECT * INTO v_session
    FROM attendance_sessions
    WHERE token = p_token;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'invalid', 'message', 'Sesión no encontrada o token inválido');
    END IF;

    IF v_session.closed_at IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'closed', 'message', 'La sesión fue cerrada por el profesor', 'data', row_to_json(v_session));
    END IF;

    IF now() < v_session.opens_at OR now() > v_session.expires_at THEN
        RETURN jsonb_build_object('status', 'expired', 'message', 'La sesión de asistencia ha expirado', 'data', row_to_json(v_session));
    END IF;

    RETURN jsonb_build_object(
        'status', 'valid',
        'message', 'Sesión activa y válida',
        'data', row_to_json(v_session)
    );
END;
$$;

-- 3. register_attendance_from_session
CREATE OR REPLACE FUNCTION public.register_attendance_from_session(p_token UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_role TEXT;
    v_academic_status TEXT;
    v_user_level INTEGER;
    v_session RECORD;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
    END IF;

    IF p_token IS NULL THEN
        RETURN jsonb_build_object('status', 'invalid', 'message', 'Token de sesión no especificado');
    END IF;

    -- Get user profile
    SELECT role, academic_status, COALESCE(current_group_level, year_level)
    INTO v_role, v_academic_status, v_user_level
    FROM profiles
    WHERE id = v_user_id;

    IF v_role IS NULL OR v_role != 'student' OR COALESCE(v_academic_status, 'active') != 'active' THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Solo alumnos activos pueden registrar asistencia');
    END IF;

    -- Get session
    SELECT * INTO v_session
    FROM attendance_sessions
    WHERE token = p_token;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'invalid', 'message', 'Sesión no encontrada o token inválido');
    END IF;

    IF v_session.closed_at IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'closed', 'message', 'La sesión fue cerrada por el profesor');
    END IF;

    IF now() < v_session.opens_at OR now() > v_session.expires_at THEN
        RETURN jsonb_build_object('status', 'expired', 'message', 'La sesión de asistencia ha expirado');
    END IF;

    IF v_session.year_level != v_user_level THEN
        RETURN jsonb_build_object(
            'status', 'wrong_level',
            'message', format('Esta clase es para %s° Año. Tu nivel actual es %s° Año.', v_session.year_level, COALESCE(v_user_level, 0))
        );
    END IF;

    -- Check existing attendance (manual or session)
    IF EXISTS (
        SELECT 1 FROM attendance
        WHERE user_id = v_user_id
        AND session_id = v_session.id
    ) OR EXISTS (
        SELECT 1 FROM attendance
        WHERE user_id = v_user_id
        AND year::text = v_session.academic_year::text
        AND module = v_session.module
        AND class_date = v_session.class_date
    ) THEN
        RETURN jsonb_build_object('status', 'already_registered', 'message', 'Ya has registrado asistencia para esta clase');
    END IF;

    -- Insert attendance cleanly with exception handling for race condition
    BEGIN
        INSERT INTO attendance (user_id, year, module, class_date, timestamp, session_id, source)
        VALUES (v_user_id, v_session.academic_year::text, v_session.module, v_session.class_date, now(), v_session.id, 'QR/Enlace');
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object('status', 'already_registered', 'message', 'Ya has registrado asistencia para esta clase');
    END;

    RETURN jsonb_build_object(
        'status', 'success',
        'message', 'Asistencia registrada correctamente',
        'data', jsonb_build_object('module', v_session.module, 'class_date', v_session.class_date)
    );
END;
$$;

-- 4. close_attendance_session
CREATE OR REPLACE FUNCTION public.close_attendance_session(p_session_id UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_teacher_id UUID;
    v_session_rec RECORD;
BEGIN
    v_teacher_id := auth.uid();
    IF v_teacher_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_teacher_id AND role = 'teacher') THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Solo los profesores pueden cerrar sesiones');
    END IF;

    SELECT * INTO v_session_rec
    FROM attendance_sessions
    WHERE id = p_session_id AND created_by = v_teacher_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Sesión no encontrada o no pertenece al profesor');
    END IF;

    UPDATE attendance_sessions
    SET closed_at = now()
    WHERE id = p_session_id AND created_by = v_teacher_id AND closed_at IS NULL;

    RETURN jsonb_build_object('status', 'success', 'message', 'Sesión cerrada correctamente');
END;
$$;

-- Revoke public execution & grant authenticated
REVOKE EXECUTE ON FUNCTION public.create_attendance_session(INTEGER, TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_attendance_session(INTEGER, TEXT, DATE) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_attendance_session_info(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_attendance_session_info(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.register_attendance_from_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_attendance_from_session(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.close_attendance_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_attendance_session(UUID) TO authenticated;
