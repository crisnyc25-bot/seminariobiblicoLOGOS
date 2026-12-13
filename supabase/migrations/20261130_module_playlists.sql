-- ============================================================================
-- Migración: Gestión Dinámica de Playlists de YouTube por Módulo
-- Fecha: 2026-11-30
-- Descripción: Permite a administradores/docentes actualizar las listas de
-- reproducción de cada módulo desde el portal sin necesidad de republicar.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.module_playlists (
  module_id TEXT PRIMARY KEY,
  year_level INTEGER NOT NULL CHECK (year_level BETWEEN 1 AND 6),
  title TEXT NOT NULL,
  playlist_url TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.module_playlists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "module_playlists_select_all" ON public.module_playlists;
CREATE POLICY "module_playlists_select_all"
ON public.module_playlists
FOR SELECT
TO authenticated, anon
USING (true);

DROP POLICY IF EXISTS "module_playlists_staff_insert" ON public.module_playlists;
CREATE POLICY "module_playlists_staff_insert"
ON public.module_playlists
FOR INSERT
TO authenticated
WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "module_playlists_staff_update" ON public.module_playlists;
CREATE POLICY "module_playlists_staff_update"
ON public.module_playlists
FOR UPDATE
TO authenticated
USING (public.is_staff_user(auth.uid()))
WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "module_playlists_staff_delete" ON public.module_playlists;
CREATE POLICY "module_playlists_staff_delete"
ON public.module_playlists
FOR DELETE
TO authenticated
USING (public.is_staff_user(auth.uid()));
