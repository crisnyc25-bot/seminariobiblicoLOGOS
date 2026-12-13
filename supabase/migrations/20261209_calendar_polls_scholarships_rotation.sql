-- ==============================================================================
-- MIGRACIÓN: ENCUESTAS EN CHAT, BECAS/CONVENIOS Y ROTACIÓN ANUAL
-- Seminario Bíblico Logos
-- Fecha: 2026-12-09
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

-- 3. CRONOGRAMA DE ROTACIÓN ANUAL EN PARAMETROS INSTITUCIONALES
ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS annual_rotation_schedule JSONB NULL;
