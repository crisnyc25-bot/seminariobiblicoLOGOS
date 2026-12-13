-- ==============================================================================
-- MIGRACIÓN DE AUDITORÍA: PROTECCIÓN RLS PARA TABLAS OPERATIVAS Y TELEMETRÍA
-- Seminario Bíblico Logos
-- Fecha: 2026-11-29
-- ==============================================================================

-- Requiere que public.is_staff_user(UUID) exista (creada en la migración anterior).
-- Si no existiera aún, se define de forma segura e idempotente.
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

-- 1. EXPENSES (Gastos institucionales: solo lectura/escritura por docentes y administradores)
DO $$
BEGIN
  IF to_regclass('public.expenses') IS NOT NULL THEN
    ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "expenses_staff_select" ON public.expenses;
    CREATE POLICY "expenses_staff_select"
      ON public.expenses FOR SELECT
      TO authenticated
      USING (public.is_staff_user(auth.uid()));

    DROP POLICY IF EXISTS "expenses_staff_modify" ON public.expenses;
    CREATE POLICY "expenses_staff_modify"
      ON public.expenses FOR ALL
      TO authenticated
      USING (public.is_staff_user(auth.uid()))
      WITH CHECK (public.is_staff_user(auth.uid()));
  END IF;
END $$;

-- 2. HISTORICAL_DATA (Resumen financiero histórico: solo docentes y administradores)
DO $$
BEGIN
  IF to_regclass('public.historical_data') IS NOT NULL THEN
    ALTER TABLE public.historical_data ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "historical_data_staff_select" ON public.historical_data;
    CREATE POLICY "historical_data_staff_select"
      ON public.historical_data FOR SELECT
      TO authenticated
      USING (public.is_staff_user(auth.uid()));

    DROP POLICY IF EXISTS "historical_data_staff_modify" ON public.historical_data;
    CREATE POLICY "historical_data_staff_modify"
      ON public.historical_data FOR ALL
      TO authenticated
      USING (public.is_staff_user(auth.uid()))
      WITH CHECK (public.is_staff_user(auth.uid()));
  END IF;
END $$;

-- 3. USER_ACTIVITY (Registro de actividad: cada usuario inserta solo sus propios eventos; solo staff consulta reportes)
DO $$
BEGIN
  IF to_regclass('public.user_activity') IS NOT NULL THEN
    ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "user_activity_insert_self" ON public.user_activity;
    CREATE POLICY "user_activity_insert_self"
      ON public.user_activity FOR INSERT
      TO authenticated
      WITH CHECK (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

    DROP POLICY IF EXISTS "user_activity_select_staff" ON public.user_activity;
    CREATE POLICY "user_activity_select_staff"
      ON public.user_activity FOR SELECT
      TO authenticated
      USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

    DROP POLICY IF EXISTS "user_activity_delete_staff" ON public.user_activity;
    CREATE POLICY "user_activity_delete_staff"
      ON public.user_activity FOR DELETE
      TO authenticated
      USING (public.is_staff_user(auth.uid()));
  END IF;
END $$;
