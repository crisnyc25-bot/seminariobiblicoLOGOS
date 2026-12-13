-- ==============================================================================
-- MIGRACIÓN: CONTROL DE ACCESO A CLASES POR AÑO Y LIBERACIÓN POR MÓDULO
-- Seminario Bíblico Logos
-- Fecha: 2026-11-30
-- ==============================================================================

-- 1. Bandera de liberación por módulo en module_playlists
ALTER TABLE public.module_playlists
  ADD COLUMN IF NOT EXISTS is_released BOOLEAN NOT NULL DEFAULT true;

-- 2. Permisos puntuales de años y módulos liberados por alumno en profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS unlocked_years INTEGER[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS unlocked_modules TEXT[] NOT NULL DEFAULT '{}';
