-- Migración opcional recomendada para adjuntos (archivos y enlaces) en el chat grupal de Comunidad
-- Nota: El servidor incluye respaldo automático y funciona incluso antes de ejecutar este script.

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_mime TEXT,
  ADD COLUMN IF NOT EXISTS attachment_size INTEGER;
