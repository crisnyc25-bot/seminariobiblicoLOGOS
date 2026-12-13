-- Migración opcional recomendada para menciones (@usuario) en el chat grupal de Comunidad
-- Nota: El servidor es retrocompatible y funciona incluso antes de ejecutar este script.

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS mentioned_user_ids uuid[] DEFAULT '{}'::uuid[];

CREATE INDEX IF NOT EXISTS idx_community_posts_mentioned_users
  ON public.community_posts USING GIN (mentioned_user_ids);
