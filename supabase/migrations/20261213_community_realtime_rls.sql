-- ==============================================================================
-- MIGRACIÓN: CHAT EN TIEMPO REAL SEGURO CON RLS POR COHORTE (SUPABASE REALTIME)
-- Seminario Bíblico Logos
-- Fecha: 2026-12-13
-- ==============================================================================

-- 1. Asegurar función auxiliar is_staff_user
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

-- 2. Asegurar columnas recientes de community_posts y tabla de votos de encuestas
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

-- 3. Endurecer políticas SELECT (RLS) para que Realtime solo envíe mensajes de salas autorizadas
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_posts_select" ON public.community_posts;
CREATE POLICY "community_posts_select"
  ON public.community_posts FOR SELECT
  TO authenticated
  USING (
    public.is_staff_user(auth.uid())
    OR channel_key IN ('general', 'prayer')
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND channel_key = ('year_' || COALESCE(p.current_group_level, p.year_level, 1)::text)
    )
  );

DROP POLICY IF EXISTS "community_comments_select" ON public.community_comments;
CREATE POLICY "community_comments_select"
  ON public.community_comments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.community_posts cp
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

-- 4. Replica Identity Full para entregar datos completos en eventos UPDATE/DELETE de Realtime
ALTER TABLE public.community_posts REPLICA IDENTITY FULL;
ALTER TABLE public.community_comments REPLICA IDENTITY FULL;
ALTER TABLE public.community_poll_votes REPLICA IDENTITY FULL;

-- 5. Habilitar publicación en tiempo real (supabase_realtime) de forma idempotente
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_posts;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_comments;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_poll_votes;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
