-- ==============================================================================
-- MIGRACIÓN: HABILITACIÓN COMPLETA DE LOS 4 CERTIFICADOS VERIFICABLES
-- Seminario Bíblico Logos
-- Fecha: 2026-11-28
-- Descripción: Asegura columnas opcionales en grades/payments y actualiza la
-- función public.issue_certificate para emitir los 4 tipos oficiales
-- ('regular_student', 'enrollment', 'financial', 'grades') con snapshot real.
-- ==============================================================================

BEGIN;

-- 1. Asegurar columnas estructuradas en profiles, payments y grades de forma tolerante e idempotente
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS student_type text DEFAULT 'regular';

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS amount numeric DEFAULT 0;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS academic_year smallint;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS payment_kind text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS installment_month smallint;

ALTER TABLE public.grades ADD COLUMN IF NOT EXISTS academic_year smallint;
ALTER TABLE public.grades ADD COLUMN IF NOT EXISTS level smallint;
ALTER TABLE public.grades ADD COLUMN IF NOT EXISTS subject_name text;

-- Backfill suave (no falla ante formatos legacy personalizados)
UPDATE public.payments
SET
  academic_year = COALESCE(
    academic_year,
    NULLIF((regexp_match(item_name, '(20[0-9]{2})'))[1], '')::smallint
  ),
  payment_kind = COALESCE(
    payment_kind,
    CASE
      WHEN COALESCE(category, '') = 'Matrícula' OR item_name ~* 'matr[ií]cula' THEN 'enrollment'
      ELSE 'tuition'
    END
  )
WHERE academic_year IS NULL OR payment_kind IS NULL;

UPDATE public.grades
SET
  academic_year = COALESCE(academic_year, EXTRACT(YEAR FROM date::date)::smallint),
  level = COALESCE(
    level,
    NULLIF((regexp_match(subject, '\(([1-6])°\s*A[nñ]o\)'))[1], '')::smallint
  ),
  subject_name = COALESCE(
    subject_name,
    NULLIF(TRIM(regexp_replace(subject, '\s*\([1-6]°\s*A[nñ]o\)\s*$', '')), ''),
    subject
  )
WHERE academic_year IS NULL OR subject_name IS NULL OR (level IS NULL AND subject ~ '\([1-6]°\s*A[nñ]o\)');

-- 2. Reemplazar issue_certificate con soporte integral para los 4 tipos
CREATE OR REPLACE FUNCTION public.issue_certificate(
    p_certificate_type TEXT,
    p_academic_year INTEGER,
    p_level TEXT DEFAULT NULL,
    p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_target_id UUID;
    v_target_name TEXT;
    v_target_role TEXT;
    v_target_status TEXT;
    v_target_type TEXT;
    v_target_year INTEGER;
    v_title TEXT;
    v_method TEXT;
    v_hex12 TEXT;
    v_code TEXT;
    v_new_id UUID;
    v_issued_at TIMESTAMPTZ := now();
    v_attempts INTEGER := 0;
    v_snapshot JSONB;
    v_level_num INTEGER;
    v_enrollment_status TEXT := 'PENDIENTE DE PAGO';
    v_payments_json JSONB := '[]'::jsonb;
    v_grades_json JSONB := '[]'::jsonb;
    v_avg NUMERIC := 0;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado.');
    END IF;

    SELECT lower(role) INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL THEN
        RETURN jsonb_build_object('status', 'profile_not_found', 'message', 'Perfil del emisor no encontrado.');
    END IF;

    IF p_user_id IS NOT NULL AND p_user_id <> v_caller_id THEN
        IF v_caller_role NOT IN ('teacher', 'admin') THEN
            RETURN jsonb_build_object('status', 'unauthorized', 'message', 'No tiene permisos para emitir certificados para otros usuarios.');
        END IF;
        v_target_id := p_user_id;
        v_method := 'teacher_issued';
    ELSE
        v_target_id := v_caller_id;
        IF v_caller_role = 'student' THEN
            v_method := 'self_service';
        ELSIF v_caller_role IN ('teacher', 'admin') THEN
            RETURN jsonb_build_object('status', 'invalid_target', 'message', 'Debes seleccionar al estudiante destinatario para emitir el certificado.');
        ELSE
            RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Rol no autorizado para emisión.');
        END IF;
    END IF;

    SELECT full_name, lower(role), COALESCE(academic_status, 'active'), COALESCE(student_type, 'regular'), COALESCE(current_group_level, year_level, 1)
    INTO v_target_name, v_target_role, v_target_status, v_target_type, v_target_year
    FROM public.profiles
    WHERE id = v_target_id;

    IF v_target_name IS NULL OR length(trim(v_target_name)) = 0 THEN
        RETURN jsonb_build_object('status', 'profile_not_found', 'message', 'Perfil del estudiante no encontrado.');
    END IF;

    IF v_target_role <> 'student' THEN
        RETURN jsonb_build_object('status', 'invalid_target', 'message', 'Los certificados académicos solo pueden emitirse a favor de estudiantes registrados.');
    END IF;

    IF v_target_type = 'auditor' THEN
        RETURN jsonb_build_object('status', 'invalid_target', 'message', 'La modalidad de Alumno Oyente / Libre no contempla certificados oficiales.');
    END IF;

    IF v_target_status <> 'active' THEN
        RETURN jsonb_build_object('status', 'inactive_student', 'message', 'El estudiante no se encuentra en estado académico activo.');
    END IF;

    IF p_certificate_type NOT IN ('regular_student', 'enrollment', 'financial', 'grades') THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Tipo de certificado inválido.');
    END IF;

    IF p_academic_year IS NULL OR p_academic_year < 2000 OR p_academic_year > (extract(year from now())::integer + 2) THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Año académico fuera de rango permitido.');
    END IF;

    v_title := CASE p_certificate_type
        WHEN 'regular_student' THEN 'Certificado de Alumno Regular'
        WHEN 'enrollment'      THEN 'Certificado de Matrícula'
        WHEN 'financial'       THEN 'Certificado Financiero'
        WHEN 'grades'          THEN 'Certificado de Notas'
    END;

    -- Construcción de snapshot real por tipo de certificado
    IF p_certificate_type = 'enrollment' THEN
        SELECT CASE
            WHEN EXISTS (
                SELECT 1 FROM public.payments
                WHERE user_id = v_target_id
                  AND status = 'paid'
                  AND (academic_year = p_academic_year OR item_name LIKE '%' || p_academic_year::text || '%')
                  AND (payment_kind = 'enrollment' OR category = 'Matrícula' OR item_name ~* 'matr[ií]cula')
            ) THEN 'MATRÍCULA PAGADA / VIGENTE'
            ELSE 'PENDIENTE DE PAGO'
        END INTO v_enrollment_status;

        v_snapshot := jsonb_build_object(
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', COALESCE(p_level, v_target_year::text || '° Año'),
            'issued_at', v_issued_at,
            'academic_status', v_target_status,
            'enrollment_status', v_enrollment_status
        );

    ELSIF p_certificate_type = 'financial' THEN
        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'item_name', p.item_name,
                    'status', p.status,
                    'updated_at', COALESCE(p.updated_at, now()),
                    'amount', COALESCE(p.amount, 0)
                ) ORDER BY COALESCE(p.installment_month, 0), p.item_name
            ),
            '[]'::jsonb
        ) INTO v_payments_json
        FROM public.payments p
        WHERE p.user_id = v_target_id
          AND (p.academic_year = p_academic_year OR p.item_name LIKE '%' || p_academic_year::text || '%');

        v_snapshot := jsonb_build_object(
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', p_level,
            'issued_at', v_issued_at,
            'academic_status', v_target_status,
            'payments', v_payments_json
        );

    ELSIF p_certificate_type = 'grades' THEN
        IF p_level IS NOT NULL AND p_level ~ '[1-6]' THEN
            v_level_num := NULLIF((regexp_match(p_level, '([1-6])'))[1], '')::integer;
        ELSE
            v_level_num := NULL;
        END IF;

        WITH matching_grades AS (
            SELECT g.subject, g.grade, g.date
            FROM public.grades g
            WHERE g.user_id = v_target_id
              AND (
                v_level_num IS NULL
                OR g.level = v_level_num
                OR g.subject ~* ('\(' || v_level_num::text || '°\s*a[nñ]o\)')
              )
            ORDER BY g.date DESC, g.subject ASC
        )
        SELECT
            COALESCE(
                jsonb_agg(
                    jsonb_build_object(
                        'subject', mg.subject,
                        'grade', mg.grade,
                        'date', mg.date
                    )
                ),
                '[]'::jsonb
            ),
            COALESCE(ROUND(AVG(mg.grade)::numeric, 1), 0)
        INTO v_grades_json, v_avg
        FROM matching_grades mg;

        v_snapshot := jsonb_build_object(
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', p_level,
            'issued_at', v_issued_at,
            'academic_status', v_target_status,
            'grades', v_grades_json,
            'average', v_avg
        );

    ELSE
        v_snapshot := jsonb_build_object(
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', COALESCE(p_level, v_target_year::text || '° Año'),
            'issued_at', v_issued_at,
            'academic_status', v_target_status
        );
    END IF;

    -- Generar código único SBL-AAAA-XXXXXXXXXXXX con reintento controlado
    LOOP
        v_attempts := v_attempts + 1;
        v_hex12 := upper(encode(extensions.gen_random_bytes(6), 'hex'));
        v_code := 'SBL-' || p_academic_year::text || '-' || v_hex12;

        BEGIN
            INSERT INTO public.certificates (
                verification_code,
                user_id,
                holder_name,
                certificate_type,
                title,
                academic_year,
                level,
                issued_at,
                issued_by,
                issuance_method,
                status,
                data_snapshot
            ) VALUES (
                v_code,
                v_target_id,
                v_target_name,
                p_certificate_type,
                v_title,
                p_academic_year,
                p_level,
                v_issued_at,
                v_caller_id,
                v_method,
                'valid',
                v_snapshot
            )
            RETURNING id INTO v_new_id;

            EXIT;
        EXCEPTION WHEN unique_violation THEN
            IF v_attempts >= 10 THEN
                RETURN jsonb_build_object('status', 'database_error', 'message', 'No se pudo generar un código único.');
            END IF;
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'success',
        'data', jsonb_build_object(
            'certificate_id', v_new_id,
            'verification_code', v_code,
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', p_level,
            'issued_at', v_issued_at,
            'status', 'valid',
            'snapshot', v_snapshot
        )
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('status', 'database_error', 'message', 'Error interno al procesar la emisión.');
END;
$$;

COMMIT;
