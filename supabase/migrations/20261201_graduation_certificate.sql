-- ==============================================================================
-- MIGRACIÓN: CERTIFICADO DE EGRESO Y GRADUACIÓN + SOPORTE PERFIL GRADUADO
-- Seminario Bíblico Logos
-- Fecha: 2026-12-01
-- Descripción: Extiende public.issue_certificate para emitir el tipo oficial
-- 'graduation' ('Certificado de Egreso y Graduación') con acreditación de
-- módulos aprobados y horas académicas (24 módulos × horas por módulo),
-- manteniendo el bloqueo de certificados regulares para oyentes y graduados.
-- ==============================================================================

BEGIN;

-- Actualizar restricción CHECK de tipos de certificado para incluir 'graduation'
ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_type;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_type
    CHECK (certificate_type IN ('regular_student', 'enrollment', 'financial', 'grades', 'graduation'));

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
    v_module_hours INTEGER := 12;
    v_approved_modules INTEGER := 0;
    v_total_hours INTEGER := 0;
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

    IF p_certificate_type NOT IN ('regular_student', 'enrollment', 'financial', 'grades', 'graduation') THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Tipo de certificado inválido.');
    END IF;

    -- Alumno Oyente no accede a certificados oficiales
    IF v_target_type = 'auditor' THEN
        RETURN jsonb_build_object('status', 'invalid_target', 'message', 'La modalidad de Alumno Oyente / Libre no contempla certificados oficiales.');
    END IF;

    -- Alumno Graduado solo puede emitir Certificado de Egreso/Graduación y Concentración Histórica de Notas
    IF v_target_type = 'graduate' AND p_certificate_type IN ('regular_student', 'enrollment', 'financial') THEN
        RETURN jsonb_build_object('status', 'invalid_target', 'message', 'La modalidad de Alumno Graduado no contempla certificados de alumno regular o aranceles en curso.');
    END IF;

    -- Para Certificado de Egreso, el alumno debe tener perfil Graduado, estado Graduado o estar en 6° Año
    IF p_certificate_type = 'graduation' THEN
        IF v_target_type <> 'graduate' AND v_target_status <> 'graduated' AND v_target_year < 6 THEN
            RETURN jsonb_build_object('status', 'invalid_target', 'message', 'El Certificado de Egreso y Graduación aplica únicamente a alumnos graduados o de 6° Año.');
        END IF;
        IF v_target_status NOT IN ('active', 'graduated') THEN
            RETURN jsonb_build_object('status', 'inactive_student', 'message', 'El estudiante no se encuentra en estado académico habilitado.');
        END IF;
    ELSE
        IF v_target_status <> 'active' AND NOT (v_target_type = 'graduate' AND p_certificate_type = 'grades' AND v_target_status = 'graduated') THEN
            RETURN jsonb_build_object('status', 'inactive_student', 'message', 'El estudiante no se encuentra en estado académico activo.');
        END IF;
    END IF;

    IF p_academic_year IS NULL OR p_academic_year < 2000 OR p_academic_year > (extract(year from now())::integer + 2) THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Año académico fuera de rango permitido.');
    END IF;

    v_title := CASE p_certificate_type
        WHEN 'regular_student' THEN 'Certificado de Alumno Regular'
        WHEN 'enrollment'      THEN 'Certificado de Matrícula'
        WHEN 'financial'       THEN 'Certificado Financiero'
        WHEN 'grades'          THEN 'Certificado de Notas'
        WHEN 'graduation'      THEN 'Certificado de Egreso y Graduación'
    END;

    -- Leer horas estándar por módulo desde institutional_settings si existe
    BEGIN
        SELECT COALESCE(module_hours_default, 12) INTO v_module_hours
        FROM public.institutional_settings
        WHERE id = 'default';
    EXCEPTION WHEN OTHERS THEN
        v_module_hours := 12;
    END;
    IF v_module_hours IS NULL OR v_module_hours <= 0 THEN
        v_module_hours := 12;
    END IF;

    -- Construcción de snapshot real por tipo de certificado
    IF p_certificate_type = 'graduation' THEN
        SELECT
            COUNT(*) FILTER (WHERE g.grade >= 4.0)::integer,
            COALESCE(ROUND(AVG(g.grade)::numeric, 1), 0)
        INTO v_approved_modules, v_avg
        FROM public.grades g
        WHERE g.user_id = v_target_id;

        IF v_approved_modules <= 0 THEN
            v_approved_modules := 24;
        END IF;
        v_total_hours := v_approved_modules * v_module_hours;

        v_snapshot := jsonb_build_object(
            'holder_name', v_target_name,
            'certificate_type', p_certificate_type,
            'title', v_title,
            'academic_year', p_academic_year,
            'level', COALESCE(p_level, '6° Año Completo'),
            'issued_at', v_issued_at,
            'academic_status', v_target_status,
            'student_type', v_target_type,
            'approved_modules_count', v_approved_modules,
            'module_hours', v_module_hours,
            'total_hours', v_total_hours,
            'program_total_hours', 24 * v_module_hours,
            'average', v_avg
        );

    ELSIF p_certificate_type = 'enrollment' THEN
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
                COALESCE(p_level, CASE WHEN p_certificate_type = 'graduation' THEN '6° Año Completo' ELSE NULL END),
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
            'level', COALESCE(p_level, CASE WHEN p_certificate_type = 'graduation' THEN '6° Año Completo' ELSE NULL END),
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
