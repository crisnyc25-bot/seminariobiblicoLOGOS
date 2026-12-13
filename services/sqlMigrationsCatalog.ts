export interface SqlMigrationEntry {
  id: string;
  title: string;
  description: string;
  sql: string;
}

export const SQL_POLLS_SCHOLARSHIPS_ROTATION = `-- ==============================================================================
-- MIGRACIÓN: ENCUESTAS EN CHAT, BECAS/CONVENIOS Y ROTACIÓN ANUAL
-- Seminario Bíblico Logos (2026-12-09)
-- ==============================================================================

-- 1. MINI ENCUESTAS RÁPIDAS EN CHAT GRUPAL
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS poll_data JSONB NULL;

CREATE TABLE IF NOT EXISTS public.community_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_index SMALLINT NOT NULL CHECK (option_index >= 0 AND option_index < 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_community_poll_vote_user_opt UNIQUE (post_id, user_id, option_index)
);

CREATE INDEX IF NOT EXISTS idx_community_poll_votes_post ON public.community_poll_votes(post_id);
CREATE INDEX IF NOT EXISTS idx_community_poll_votes_user ON public.community_poll_votes(user_id);

ALTER TABLE public.community_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_poll_votes_select_authenticated" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_select_authenticated"
  ON public.community_poll_votes FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.community_posts cp
      LEFT JOIN public.profiles p ON p.id = auth.uid()
      WHERE cp.id = community_poll_votes.post_id
        AND (
          public.is_staff_user(auth.uid())
          OR cp.channel_key IN ('general', 'prayer')
          OR cp.channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
        )
    )
  );

DROP POLICY IF EXISTS "community_poll_votes_insert_own" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_insert_own"
  ON public.community_poll_votes FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.community_posts cp
      LEFT JOIN public.profiles p ON p.id = auth.uid()
      WHERE cp.id = community_poll_votes.post_id
        AND (
          public.is_staff_user(auth.uid())
          OR cp.channel_key IN ('general', 'prayer')
          OR cp.channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
        )
    )
  );

DROP POLICY IF EXISTS "community_poll_votes_delete_own" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_delete_own"
  ON public.community_poll_votes FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

-- 2. GESTIÓN DE BECAS, DESCUENTOS FAMILIARES Y CONVENIOS DE PAGO
CREATE TABLE IF NOT EXISTS public.student_financial_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  agreement_type TEXT NOT NULL CHECK (
    agreement_type IN ('scholarship', 'family_discount', 'fixed_fee', 'payment_agreement')
  ),
  title TEXT NOT NULL,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  custom_enrollment_clp INTEGER CHECK (custom_enrollment_clp IS NULL OR custom_enrollment_clp >= 0),
  custom_monthly_clp INTEGER CHECK (custom_monthly_clp IS NULL OR custom_monthly_clp >= 0),
  applies_to TEXT NOT NULL DEFAULT 'both' CHECK (applies_to IN ('monthly', 'enrollment', 'both')),
  academic_year SMALLINT NOT NULL DEFAULT 2026 CHECK (academic_year BETWEEN 2000 AND 2100),
  valid_from DATE,
  valid_until DATE,
  installments_note TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_financial_agreements_user
  ON public.student_financial_agreements(user_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_student_financial_agreements_active
  ON public.student_financial_agreements(is_active, academic_year);

ALTER TABLE public.student_financial_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_financial_agreements_select_own_or_staff" ON public.student_financial_agreements;
CREATE POLICY "student_financial_agreements_select_own_or_staff"
  ON public.student_financial_agreements FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "student_financial_agreements_write_staff" ON public.student_financial_agreements;
CREATE POLICY "student_financial_agreements_write_staff"
  ON public.student_financial_agreements FOR ALL
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

-- 3. CRONOGRAMA DE ROTACIÓN ANUAL EN PARÁMETROS INSTITUCIONALES
ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS annual_rotation_schedule JSONB NULL;`;

export const SQL_POLLS_ONLY = `-- Mini Encuestas Rápidas en Chat Grupal (Supabase)
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS poll_data JSONB NULL;

CREATE TABLE IF NOT EXISTS public.community_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_index SMALLINT NOT NULL CHECK (option_index >= 0 AND option_index < 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_community_poll_vote_user_opt UNIQUE (post_id, user_id, option_index)
);

CREATE INDEX IF NOT EXISTS idx_community_poll_votes_post ON public.community_poll_votes(post_id);
CREATE INDEX IF NOT EXISTS idx_community_poll_votes_user ON public.community_poll_votes(user_id);

ALTER TABLE public.community_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_poll_votes_select_authenticated" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_select_authenticated"
  ON public.community_poll_votes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.community_posts cp
      LEFT JOIN public.profiles p ON p.id = auth.uid()
      WHERE cp.id = community_poll_votes.post_id
        AND (
          public.is_staff_user(auth.uid())
          OR cp.channel_key IN ('general', 'prayer')
          OR cp.channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
        )
    )
  );

DROP POLICY IF EXISTS "community_poll_votes_insert_own" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_insert_own"
  ON public.community_poll_votes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "community_poll_votes_delete_own" ON public.community_poll_votes;
CREATE POLICY "community_poll_votes_delete_own"
  ON public.community_poll_votes FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));`;

export const SQL_ROTATION_ONLY = `-- Cronograma de Rotación Anual (1° a 6° Año) en Parámetros Institucionales
ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS annual_rotation_schedule JSONB NULL;`;

export const SQL_SCHOLARSHIPS_ONLY = `-- Gestión de Becas, Descuentos Familiares y Convenios de Pago
CREATE TABLE IF NOT EXISTS public.student_financial_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  agreement_type TEXT NOT NULL CHECK (
    agreement_type IN ('scholarship', 'family_discount', 'fixed_fee', 'payment_agreement')
  ),
  title TEXT NOT NULL,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  custom_enrollment_clp INTEGER CHECK (custom_enrollment_clp IS NULL OR custom_enrollment_clp >= 0),
  custom_monthly_clp INTEGER CHECK (custom_monthly_clp IS NULL OR custom_monthly_clp >= 0),
  applies_to TEXT NOT NULL DEFAULT 'both' CHECK (applies_to IN ('monthly', 'enrollment', 'both')),
  academic_year SMALLINT NOT NULL DEFAULT 2026 CHECK (academic_year BETWEEN 2000 AND 2100),
  valid_from DATE,
  valid_until DATE,
  installments_note TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_financial_agreements_user
  ON public.student_financial_agreements(user_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_student_financial_agreements_active
  ON public.student_financial_agreements(is_active, academic_year);

ALTER TABLE public.student_financial_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_financial_agreements_select_own_or_staff" ON public.student_financial_agreements;
CREATE POLICY "student_financial_agreements_select_own_or_staff"
  ON public.student_financial_agreements FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "student_financial_agreements_write_staff" ON public.student_financial_agreements;
CREATE POLICY "student_financial_agreements_write_staff"
  ON public.student_financial_agreements FOR ALL TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));`;

export const SQL_AUDIT_LOGS_ONLY = `-- Historial de Auditoría de Cambios Sensibles (Solo Administrador General)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_email TEXT,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('student', 'teacher', 'admin', 'system')),
  category TEXT NOT NULL CHECK (
    category IN ('grades', 'attendance', 'payments', 'scholarships', 'users', 'admissions', 'validations', 'settings', 'system')
  ),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_label TEXT,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_category ON public.audit_logs(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_user ON public.audit_logs(target_user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_logs_select_general_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_select_general_admin"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(p.role) = 'admin'
        AND COALESCE(p.is_general_admin, false) = true
    )
  );

DROP POLICY IF EXISTS "audit_logs_insert_staff" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_staff"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND public.is_staff_user(auth.uid())
  );`;

export const SQL_MIGRATIONS_CATALOG: SqlMigrationEntry[] = [
  {
    id: '20261212_audit_logs',
    title: 'Historial de Auditoría de Cambios Sensibles',
    description:
      'Crea la tabla inmutable audit_logs en Supabase con índices y políticas RLS (solo lectura para Administrador General y registro automático desde operaciones sensibles).',
    sql: SQL_AUDIT_LOGS_ONLY,
  },
  {
    id: '20261209_all',
    title: 'Paquete Completo: Encuestas Chat + Becas/Convenios + Rotación Anual',
    description:
      'Ejecuta este script único en Supabase SQL Editor para dejar persistentes las mini encuestas del chat grupal, las becas y convenios de pago, y el cronograma de rotación anual (1° a 6° Año).',
    sql: SQL_POLLS_SCHOLARSHIPS_ROTATION,
  },
  {
    id: '20261209_polls',
    title: 'Solo Encuestas Rápidas en Chat Grupal',
    description: 'Agrega la columna poll_data y la tabla community_poll_votes con sus políticas RLS.',
    sql: SQL_POLLS_ONLY,
  },
  {
    id: '20261209_rotation',
    title: 'Solo Cronograma de Rotación Anual',
    description: 'Agrega la columna annual_rotation_schedule en institutional_settings.',
    sql: SQL_ROTATION_ONLY,
  },
  {
    id: '20261209_scholarships',
    title: 'Solo Becas, Descuentos Familiares y Convenios',
    description: 'Crea la tabla student_financial_agreements con políticas RLS.',
    sql: SQL_SCHOLARSHIPS_ONLY,
  },
];
