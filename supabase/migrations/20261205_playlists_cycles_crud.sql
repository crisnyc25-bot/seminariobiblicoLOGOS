-- ==============================================================================
-- MIGRACIÓN: GESTIÓN COMPLETA DE PLAYLISTS (CREAR, EDITAR, ELIMINAR) Y CICLOS
-- Seminario Bíblico Logos
-- Fecha: 2026-12-05
-- ==============================================================================

-- 1. Tabla de ciclos académicos para las clases grabadas (2025, 2026, 2027, ...)
CREATE TABLE IF NOT EXISTS public.playlist_cycles (
  year INTEGER PRIMARY KEY CHECK (year BETWEEN 2020 AND 2100),
  label TEXT NOT NULL,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.playlist_cycles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "playlist_cycles_select_all" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_select_all"
ON public.playlist_cycles
FOR SELECT
TO authenticated, anon
USING (true);

DROP POLICY IF EXISTS "playlist_cycles_staff_insert" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_insert"
ON public.playlist_cycles
FOR INSERT
TO authenticated
WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "playlist_cycles_staff_update" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_update"
ON public.playlist_cycles
FOR UPDATE
TO authenticated
USING (public.is_staff_user(auth.uid()))
WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "playlist_cycles_staff_delete" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_delete"
ON public.playlist_cycles
FOR DELETE
TO authenticated
USING (public.is_staff_user(auth.uid()));

INSERT INTO public.playlist_cycles (year, label, is_visible, sort_order)
VALUES
  (2025, 'Ciclo 2025', true, 2025),
  (2026, 'Ciclo 2026', true, 2026)
ON CONFLICT (year) DO NOTHING;

-- 2. Ampliar module_playlists para creación/edición completa de módulos y año lectivo
ALTER TABLE public.module_playlists
  ADD COLUMN IF NOT EXISTS academic_year INTEGER NULL CHECK (academic_year IS NULL OR (academic_year BETWEEN 2020 AND 2100)),
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'fa-play-circle',
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
