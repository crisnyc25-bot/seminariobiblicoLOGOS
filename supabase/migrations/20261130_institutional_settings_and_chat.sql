-- ==============================================================================
-- MIGRACIÓN: PARÁMETROS INSTITUCIONALES EDITABLES Y CHAT GRUPAL EN COMUNIDAD
-- Seminario Bíblico Logos
-- Fecha: 2026-11-30
-- ==============================================================================

-- 1. Tabla singleton de parámetros institucionales editables por Administración
CREATE TABLE IF NOT EXISTS public.institutional_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  academic_year INTEGER NOT NULL DEFAULT 2026 CHECK (academic_year BETWEEN 2000 AND 2100),
  module_hours_default INTEGER NOT NULL DEFAULT 12 CHECK (module_hours_default BETWEEN 1 AND 200),
  enrollment_fee_clp INTEGER NOT NULL DEFAULT 10000 CHECK (enrollment_fee_clp >= 0),
  monthly_fee_clp INTEGER NOT NULL DEFAULT 8000 CHECK (monthly_fee_clp >= 0),
  billing_months_label TEXT NOT NULL DEFAULT 'Marzo a Diciembre (10 cuotas)',
  bank_name TEXT NOT NULL DEFAULT 'Banco Estado',
  account_type TEXT NOT NULL DEFAULT 'Cuenta Corriente',
  account_holder TEXT NOT NULL DEFAULT 'IGLESIA METODISTA PENTECOSTAL CAMINO AL CIELO',
  account_rut TEXT NOT NULL DEFAULT '65.007.903-5',
  account_number TEXT NOT NULL DEFAULT '62900106128',
  treasury_email TEXT NOT NULL DEFAULT 'seminariobiblicop@gmail.com',
  treasury_whatsapp TEXT NOT NULL DEFAULT '+569 7176 5198',
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.institutional_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.institutional_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "institutional_settings_select_all" ON public.institutional_settings;
CREATE POLICY "institutional_settings_select_all"
  ON public.institutional_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "institutional_settings_admin_write" ON public.institutional_settings;
CREATE POLICY "institutional_settings_admin_write"
  ON public.institutional_settings FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND lower(role) = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND lower(role) = 'admin'
    )
  );

-- 2. Soporte de respuestas citadas tipo chat en community_posts
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS reply_to_id UUID,
  ADD COLUMN IF NOT EXISTS reply_to_author TEXT,
  ADD COLUMN IF NOT EXISTS reply_to_preview TEXT;

-- 3. Publicación opcional en Supabase Realtime
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.community_posts;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
