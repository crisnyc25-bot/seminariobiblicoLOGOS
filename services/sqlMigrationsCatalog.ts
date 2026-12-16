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

export const SQL_COMMUNITY_REALTIME_RLS = `-- ==============================================================================
-- MIGRACIÓN: CHAT EN TIEMPO REAL SEGURO CON RLS POR COHORTE (SUPABASE REALTIME)
-- Seminario Bíblico Logos (2026-12-13)
-- ==============================================================================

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

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS reply_to_id UUID,
  ADD COLUMN IF NOT EXISTS reply_to_author TEXT,
  ADD COLUMN IF NOT EXISTS reply_to_preview TEXT,
  ADD COLUMN IF NOT EXISTS mentioned_user_ids UUID[] DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_mime TEXT,
  ADD COLUMN IF NOT EXISTS attachment_size INTEGER,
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

ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_posts_select" ON public.community_posts;
CREATE POLICY "community_posts_select"
  ON public.community_posts FOR SELECT TO authenticated
  USING (
    public.is_staff_user(auth.uid())
    OR channel_key IN ('general', 'prayer')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
    )
  );

DROP POLICY IF EXISTS "community_comments_select" ON public.community_comments;
CREATE POLICY "community_comments_select"
  ON public.community_comments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.community_posts cp
      LEFT JOIN public.profiles p ON p.id = auth.uid()
      WHERE cp.id = community_comments.post_id
        AND (
          public.is_staff_user(auth.uid())
          OR cp.channel_key IN ('general', 'prayer')
          OR cp.channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
        )
    )
  );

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

ALTER TABLE public.community_posts REPLICA IDENTITY FULL;
ALTER TABLE public.community_comments REPLICA IDENTITY FULL;
ALTER TABLE public.community_poll_votes REPLICA IDENTITY FULL;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_posts;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_comments;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_poll_votes;
EXCEPTION WHEN OTHERS THEN NULL; END $$;`;

export const SQL_CALENDAR_AND_PUSH = `-- ==============================================================================
-- MIGRACIÓN: CALENDARIO ACADÉMICO Y NOTIFICACIONES PUSH EN CELULAR/PC (PWA)
-- Seminario Bíblico Logos
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date DATE NOT NULL,
  start_time TEXT NULL,
  end_time TEXT NULL,
  category TEXT NOT NULL DEFAULT 'class'
    CHECK (category IN ('class', 'exam', 'assignment', 'payment', 'special', 'holiday')),
  target_year_level INTEGER NULL
    CHECK (target_year_level IS NULL OR (target_year_level BETWEEN 1 AND 6)),
  module_name TEXT NULL,
  location_or_link TEXT NULL,
  is_urgent BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT 'Docente',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON public.calendar_events (event_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_year ON public.calendar_events (target_year_level);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_events_select_auth" ON public.calendar_events;
CREATE POLICY "calendar_events_select_auth"
  ON public.calendar_events FOR SELECT TO authenticated
  USING (
    target_year_level IS NULL
    OR public.is_staff_user(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.year_level = calendar_events.target_year_level OR p.current_group_level = calendar_events.target_year_level)
    )
  );

DROP POLICY IF EXISTS "calendar_events_staff_insert" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_insert"
  ON public.calendar_events FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "calendar_events_staff_update" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_update"
  ON public.calendar_events FOR UPDATE TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "calendar_events_staff_delete" ON public.calendar_events;
CREATE POLICY "calendar_events_staff_delete"
  ON public.calendar_events FOR DELETE TO authenticated
  USING (public.is_staff_user(auth.uid()));

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NULL,
  device_label TEXT NULL,
  preferences JSONB NOT NULL DEFAULT '{"calendar": true, "announcements": true, "academic": true, "chat": true}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_notified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions (user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_own_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_select"
  ON public.push_subscriptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "push_subscriptions_own_insert" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_insert"
  ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "push_subscriptions_own_update" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_update"
  ON public.push_subscriptions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "push_subscriptions_own_delete" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_delete"
  ON public.push_subscriptions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.push_vapid_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'mailto:contacto@seminariologos.cl',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.push_vapid_config ENABLE ROW LEVEL SECURITY;`;

export const SQL_SITE_CMS_CONFIG = `-- ==============================================================================
-- MIGRACIÓN: PANEL AUTOADMINISTRABLE GENERAL DE TEXTOS Y CONTENIDO WEB (CMS)
-- Seminario Bíblico Logos (2026-12-14)
-- ==============================================================================

ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS site_cms_config JSONB NULL;`;

export const SQL_MIGRATIONS_CATALOG: SqlMigrationEntry[] = [
  {
    id: '20261214_site_cms_config',
    title: 'Autoadministración General de Textos y Contenidos (CMS)',
    description:
      'Agrega la columna site_cms_config (JSONB) en institutional_settings para guardar de forma permanente en Supabase todos los textos de portada, portal, menús, documentos, herramientas y bloques extra editados por el administrador.',
    sql: SQL_SITE_CMS_CONFIG,
  },
  {
    id: '20261213_community_realtime',
    title: 'Chat en Tiempo Real Seguro (Supabase Realtime + RLS por Cohorte)',
    description:
      'Activa Supabase Realtime (<1s) para mensajes, respuestas, encuestas y votos del chat en Vercel, restringiendo por RLS que cada alumno solo reciba eventos de su año, General y Oración.',
    sql: SQL_COMMUNITY_REALTIME_RLS,
  },
  {
    id: '20261206_calendar_push',
    title: 'Notificaciones Push en Celular/PC + Calendario Académico',
    description:
      'Crea las tablas push_subscriptions, push_vapid_config y calendar_events para guardar suscripciones Push de teléfonos/navegadores y claves VAPID en Supabase.',
    sql: SQL_CALENDAR_AND_PUSH,
  },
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

