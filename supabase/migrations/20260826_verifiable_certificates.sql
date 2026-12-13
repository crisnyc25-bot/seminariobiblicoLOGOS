-- Migration: 20260826_verifiable_certificates.sql
-- Description: Verifiable Digital Certificates Schema and Security Definer RPCs (Audited & Hardened)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tabla canonical public.certificates (Ruta segura de migración)
DO $$
DECLARE
    v_count INTEGER;
    v_incompatible INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_tables 
        WHERE schemaname = 'public' AND tablename = 'certificates'
    ) THEN
        CREATE TABLE public.certificates (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            verification_code TEXT NOT NULL UNIQUE,
            user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
            holder_name TEXT NOT NULL,
            certificate_type TEXT NOT NULL,
            title TEXT NOT NULL,
            academic_year INTEGER NOT NULL,
            level TEXT NULL,
            issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            issued_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
            issuance_method TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'valid',
            revoked_at TIMESTAMPTZ NULL,
            revoked_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
            revocation_reason TEXT NULL,
            data_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
    ELSE
        -- La tabla existe. Verificar si contiene filas
        SELECT count(*) INTO v_count FROM public.certificates;
        
        IF v_count > 0 THEN
            -- Verificar si faltan columnas canónicas esenciales (todas las columnas de la especificación)
            IF NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'id'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'user_id'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'issued_by'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'holder_name'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'verification_code'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'certificate_type'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'title'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'academic_year'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'issuance_method'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'status'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'data_snapshot'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'created_at'
            ) OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'updated_at'
            ) THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros legacy incompatibles que carecen de la totalidad de las columnas canónicas obligatorias. Migración abortada para revisión manual.', v_count;
            END IF;

            -- Verificar si alguna fila existente contiene datos nulos en campos obligatorios
            EXECUTE 'SELECT count(*) FROM public.certificates WHERE id IS NULL OR user_id IS NULL OR issued_by IS NULL OR holder_name IS NULL OR certificate_type IS NULL OR title IS NULL OR academic_year IS NULL OR verification_code IS NULL OR issuance_method IS NULL OR status IS NULL OR data_snapshot IS NULL OR created_at IS NULL OR updated_at IS NULL' INTO v_incompatible;
            IF v_incompatible > 0 THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros legacy con datos obligatorios incompletos (NULL). Migración abortada para revisión manual.', v_incompatible;
            END IF;

            -- Verificar que verification_code cumpla con el formato canónico
            EXECUTE 'SELECT count(*) FROM public.certificates WHERE verification_code !~ ''^SBL-[0-9]{4}-[A-F0-9]{12}$''' INTO v_incompatible;
            IF v_incompatible > 0 THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros con verification_code que no cumple el formato SBL-AAAA-XXXXXXXXXXXX. Migración abortada.', v_incompatible;
            END IF;

            -- Verificar que certificate_type contenga un tipo permitido
            EXECUTE 'SELECT count(*) FROM public.certificates WHERE certificate_type NOT IN (''regular_student'', ''enrollment'', ''financial'', ''grades'')' INTO v_incompatible;
            IF v_incompatible > 0 THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros con certificate_type no permitido. Migración abortada.', v_incompatible;
            END IF;

            -- Verificar que issuance_method contenga un valor permitido
            EXECUTE 'SELECT count(*) FROM public.certificates WHERE issuance_method NOT IN (''self_service'', ''teacher_issued'')' INTO v_incompatible;
            IF v_incompatible > 0 THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros con issuance_method no permitido. Migración abortada.', v_incompatible;
            END IF;

            -- Verificar que status contenga un valor permitido
            EXECUTE 'SELECT count(*) FROM public.certificates WHERE status NOT IN (''valid'', ''revoked'')' INTO v_incompatible;
            IF v_incompatible > 0 THEN
                RAISE EXCEPTION 'La tabla public.certificates contiene % registros con status no permitido. Migración abortada.', v_incompatible;
            END IF;
        END IF;

        -- Adaptación de columnas si la tabla estaba vacía o es 100% compatible
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'user_id') THEN
            ALTER TABLE public.certificates ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE RESTRICT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'holder_name') THEN
            ALTER TABLE public.certificates ADD COLUMN holder_name TEXT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'title') THEN
            ALTER TABLE public.certificates ADD COLUMN title TEXT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'academic_year') THEN
            ALTER TABLE public.certificates ADD COLUMN academic_year INTEGER;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'level') THEN
            ALTER TABLE public.certificates ADD COLUMN level TEXT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'issued_by') THEN
            ALTER TABLE public.certificates ADD COLUMN issued_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'issuance_method') THEN
            ALTER TABLE public.certificates ADD COLUMN issuance_method TEXT;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'status') THEN
            ALTER TABLE public.certificates ADD COLUMN status TEXT DEFAULT 'valid';
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'data_snapshot') THEN
            ALTER TABLE public.certificates ADD COLUMN data_snapshot JSONB DEFAULT '{}'::jsonb;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'created_at') THEN
            ALTER TABLE public.certificates ADD COLUMN created_at TIMESTAMPTZ DEFAULT now();
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'certificates' AND column_name = 'updated_at') THEN
            ALTER TABLE public.certificates ADD COLUMN updated_at TIMESTAMPTZ DEFAULT now();
        END IF;

        -- Asegurar DEFAULTs correctos
        ALTER TABLE public.certificates ALTER COLUMN id SET DEFAULT gen_random_uuid();
        ALTER TABLE public.certificates ALTER COLUMN status SET DEFAULT 'valid';
        ALTER TABLE public.certificates ALTER COLUMN data_snapshot SET DEFAULT '{}'::jsonb;
        ALTER TABLE public.certificates ALTER COLUMN created_at SET DEFAULT now();
        ALTER TABLE public.certificates ALTER COLUMN updated_at SET DEFAULT now();

        -- Aplicar restricciones NOT NULL estrictas
        ALTER TABLE public.certificates ALTER COLUMN user_id SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN issued_by SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN verification_code SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN holder_name SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN certificate_type SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN title SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN academic_year SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN issuance_method SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN status SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN data_snapshot SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN created_at SET NOT NULL;
        ALTER TABLE public.certificates ALTER COLUMN updated_at SET NOT NULL;

        -- Comprobar restricción UNIQUE en verification_code
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint 
            WHERE conrelid = 'public.certificates'::regclass AND contype = 'u'
        ) THEN
            ALTER TABLE public.certificates ADD CONSTRAINT uq_certificates_verification_code UNIQUE (verification_code);
        END IF;
    END IF;
END $$;

-- Restricciones CHECK estáticas e inmutables
ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_type;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_type 
    CHECK (certificate_type IN ('regular_student', 'enrollment', 'financial', 'grades'));

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_issuance_method;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_issuance_method 
    CHECK (issuance_method IN ('self_service', 'teacher_issued'));

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_status;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_status 
    CHECK (status IN ('valid', 'revoked'));

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_academic_year;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_academic_year 
    CHECK (academic_year BETWEEN 2000 AND 2100);

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_holder_name;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_holder_name 
    CHECK (length(trim(holder_name)) > 0);

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_title;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_title 
    CHECK (length(trim(title)) > 0);

ALTER TABLE public.certificates DROP CONSTRAINT IF EXISTS chk_certificates_verification_code;
ALTER TABLE public.certificates ADD CONSTRAINT chk_certificates_verification_code 
    CHECK (verification_code ~ '^SBL-[0-9]{4}-[A-F0-9]{12}$');

-- Índices
CREATE INDEX IF NOT EXISTS idx_certificates_user_id ON public.certificates(user_id);
CREATE INDEX IF NOT EXISTS idx_certificates_verification_code ON public.certificates(verification_code);
CREATE INDEX IF NOT EXISTS idx_certificates_issued_at ON public.certificates(issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates(status);

-- 2. Habilitar RLS y Políticas Seguras
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

-- Eliminación explícita de políticas antiguas inseguras
DROP POLICY IF EXISTS "Lectura publica de certificados para verificacion" ON public.certificates;
DROP POLICY IF EXISTS "Profesores pueden administrar certificados" ON public.certificates;
DROP POLICY IF EXISTS "Estudiantes leen sus propios certificados" ON public.certificates;
DROP POLICY IF EXISTS "Docentes y admin leen todos los certificados" ON public.certificates;

-- Política SELECT para el propio alumno
CREATE POLICY "Estudiantes leen sus propios certificados"
    ON public.certificates FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- Política SELECT para docentes y administradores
CREATE POLICY "Docentes y admin leen todos los certificados"
    ON public.certificates FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() 
            AND profiles.role IN ('teacher', 'admin')
        )
    );

-- 3. Limpieza de Privilegios en la Tabla Directa
REVOKE ALL ON public.certificates FROM PUBLIC, anon;
GRANT SELECT ON public.certificates TO authenticated;


-- 4. RPC SECURITY DEFINER: issue_certificate
DROP FUNCTION IF EXISTS public.issue_certificate(UUID, TEXT, JSONB, TEXT);
DROP FUNCTION IF EXISTS public.issue_certificate(TEXT, INTEGER, TEXT, UUID);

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
    v_caller_status TEXT;
    v_target_id UUID;
    v_target_name TEXT;
    v_target_role TEXT;
    v_target_status TEXT;
    v_title TEXT;
    v_method TEXT;
    v_hex12 TEXT;
    v_code TEXT;
    v_new_id UUID;
    v_issued_at TIMESTAMPTZ := now();
    v_attempts INTEGER := 0;
    v_snapshot JSONB;
BEGIN
    -- Validar autenticación
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado.');
    END IF;

    -- Obtener perfil del emisor
    SELECT role, academic_status INTO v_caller_role, v_caller_status
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL THEN
        RETURN jsonb_build_object('status', 'profile_not_found', 'message', 'Perfil del emisor no encontrado.');
    END IF;

    -- Determinar destinatario y método
    IF p_user_id IS NOT NULL AND p_user_id <> v_caller_id THEN
        IF v_caller_role NOT IN ('teacher', 'admin') THEN
            RETURN jsonb_build_object('status', 'unauthorized', 'message', 'No tiene permisos para emitir certificados para otros usuarios.');
        END IF;
        v_target_id := p_user_id;
        v_method := 'teacher_issued';
    ELSE
        -- Emisión sin p_user_id o para sí mismo
        v_target_id := v_caller_id;
        IF v_caller_role = 'student' THEN
            v_method := 'self_service';
        ELSIF v_caller_role IN ('teacher', 'admin') THEN
            -- Un profesor/admin emitiendo para sí mismo no debe registrarse como self_service académico personal
            RETURN jsonb_build_object('status', 'invalid_target', 'message', 'Docentes y administradores deben especificar un usuario alumno destinatario (p_user_id).');
        ELSE
            RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Rol no autorizado para emisión.');
        END IF;
    END IF;

    -- Obtener y validar perfil del destinatario
    SELECT full_name, role, academic_status INTO v_target_name, v_target_role, v_target_status
    FROM public.profiles
    WHERE id = v_target_id;

    IF v_target_name IS NULL OR length(trim(v_target_name)) = 0 THEN
        RETURN jsonb_build_object('status', 'profile_not_found', 'message', 'Perfil del estudiante no encontrado.');
    END IF;

    -- Validar que el destinatario sea alumno
    IF v_target_role <> 'student' THEN
        RETURN jsonb_build_object('status', 'invalid_target', 'message', 'Los certificados académicos solo pueden ser emitidos a favor de estudiantes registrados.');
    END IF;

    -- Validar que el estado académico del alumno sea 'active' de forma explícita
    IF v_target_status IS NULL OR v_target_status <> 'active' THEN
        RETURN jsonb_build_object('status', 'inactive_student', 'message', 'El estudiante no se encuentra en estado académico activo.');
    END IF;

    -- Validar certificate_type
    IF p_certificate_type NOT IN ('regular_student', 'enrollment', 'financial', 'grades') THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Tipo de certificado inválido.');
    END IF;

    -- RETORNO CONSERVADOR ANTES DE INSERT PARA TIPOS QUE REQUIEREN NORMALIZACIÓN DE ESQUEMA (enrollment, financial, grades)
    IF p_certificate_type IN ('enrollment', 'financial', 'grades') THEN
        RETURN jsonb_build_object(
            'status', 'unsupported_configuration',
            'message', 'La emisión de certificados de este tipo requiere la normalización de datos estructurados (año académico y nivel) en los registros correspondientes.'
        );
    END IF;

    -- Validar academic_year
    IF p_academic_year IS NULL OR p_academic_year < 2000 OR p_academic_year > (extract(year from now())::integer + 2) THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'Año académico fuera de rango permitido.');
    END IF;

    -- Determinar título oficial
    v_title := CASE p_certificate_type
        WHEN 'regular_student' THEN 'Certificado de Alumno Regular'
        WHEN 'enrollment'      THEN 'Certificado de Matrícula'
        WHEN 'financial'       THEN 'Certificado Financiero'
        WHEN 'grades'          THEN 'Certificado de Notas'
    END;

    v_snapshot := jsonb_build_object(
        'holder_name', v_target_name,
        'certificate_type', p_certificate_type,
        'title', v_title,
        'academic_year', p_academic_year,
        'level', p_level,
        'issued_at', v_issued_at,
        'academic_status', v_target_status
    );

    -- Generar código único SBL-AAAA-XXXXXXXXXXXX con reintento controlado (pgcrypto)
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

            EXIT; -- Inserción exitosa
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


-- 5. RPC SECURITY DEFINER: verify_certificate
DROP FUNCTION IF EXISTS public.verify_certificate(TEXT);

CREATE OR REPLACE FUNCTION public.verify_certificate(
    p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_clean_code TEXT;
    v_cert RECORD;
BEGIN
    IF p_code IS NULL OR trim(p_code) !~* '^SBL-[0-9]{4}-[A-F0-9]{12}$' THEN
        RETURN jsonb_build_object(
            'status', 'not_found',
            'message', 'Código de verificación no encontrado o formato inválido.'
        );
    END IF;

    v_clean_code := upper(trim(p_code));

    SELECT verification_code, holder_name, certificate_type, title, academic_year, level, issued_at, status, revoked_at
    INTO v_cert
    FROM public.certificates
    WHERE upper(verification_code) = v_clean_code;

    IF v_cert.verification_code IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'not_found',
            'message', 'Certificado no encontrado o código inválido.'
        );
    END IF;

    IF v_cert.status = 'revoked' THEN
        RETURN jsonb_build_object(
            'status', 'revoked',
            'message', 'Este certificado ha sido revocado oficialmente por la institución.',
            'data', jsonb_build_object(
                'verification_code', v_cert.verification_code,
                'holder_name', v_cert.holder_name,
                'certificate_type', v_cert.certificate_type,
                'title', v_cert.title,
                'academic_year', v_cert.academic_year,
                'level', v_cert.level,
                'issued_at', v_cert.issued_at,
                'revoked_at', v_cert.revoked_at,
                'certificate_status', 'revoked'
            )
        );
    END IF;

    RETURN jsonb_build_object(
        'status', 'valid',
        'message', 'Certificado auténtico y vigente.',
        'data', jsonb_build_object(
            'verification_code', v_cert.verification_code,
            'holder_name', v_cert.holder_name,
            'certificate_type', v_cert.certificate_type,
            'title', v_cert.title,
            'academic_year', v_cert.academic_year,
            'level', v_cert.level,
            'issued_at', v_cert.issued_at,
            'certificate_status', 'valid'
        )
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'status', 'not_found',
        'message', 'Error al verificar el certificado.'
    );
END;
$$;


-- 6. RPC SECURITY DEFINER: revoke_certificate
DROP FUNCTION IF EXISTS public.revoke_certificate(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.revoke_certificate(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.revoke_certificate(
    p_certificate_id UUID,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_curr_status TEXT;
    v_clean_reason TEXT;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Usuario no autenticado.');
    END IF;

    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('teacher', 'admin') THEN
        RETURN jsonb_build_object('status', 'unauthorized', 'message', 'No tiene permisos para revocar certificados.');
    END IF;

    v_clean_reason := trim(COALESCE(p_reason, ''));
    IF length(v_clean_reason) < 5 OR length(v_clean_reason) > 300 THEN
        RETURN jsonb_build_object('status', 'invalid_input', 'message', 'El motivo de revocación debe tener entre 5 y 300 caracteres.');
    END IF;

    SELECT status INTO v_curr_status
    FROM public.certificates
    WHERE id = p_certificate_id;

    IF v_curr_status IS NULL THEN
        RETURN jsonb_build_object('status', 'not_found', 'message', 'No se encontró el certificado a revocar.');
    END IF;

    IF v_curr_status = 'revoked' THEN
        RETURN jsonb_build_object('status', 'already_revoked', 'message', 'El certificado ya se encuentra revocado.');
    END IF;

    UPDATE public.certificates
    SET status = 'revoked',
        revoked_at = now(),
        revoked_by = v_caller_id,
        revocation_reason = v_clean_reason,
        updated_at = now()
    WHERE id = p_certificate_id;

    RETURN jsonb_build_object('status', 'success', 'message', 'Certificado revocado exitosamente.');
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('status', 'database_error', 'message', 'Error interno al procesar la revocación.');
END;
$$;


-- 7. Privilegios de Ejecución Estrictos
REVOKE ALL ON FUNCTION public.issue_certificate(TEXT, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_certificate(TEXT, INTEGER, TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.verify_certificate(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_certificate(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.revoke_certificate(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_certificate(UUID, TEXT) TO authenticated;
