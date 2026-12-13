-- ==============================================================================
-- MIGRACIÓN: MES DE CIERRE DE COBRO CONFIGURABLE POR CICLO ACADÉMICO
-- Seminario Bíblico Logos
-- Fecha: 2026-12-04
-- ==============================================================================

ALTER TABLE public.institutional_settings
  ADD COLUMN IF NOT EXISTS billing_end_month SMALLINT NOT NULL DEFAULT 12
    CHECK (billing_end_month BETWEEN 3 AND 12),
  ADD COLUMN IF NOT EXISTS billing_end_month_by_year JSONB NOT NULL DEFAULT '{"2026": 11}'::jsonb;

-- Para el ciclo 2026 las clases finalizaron en noviembre (no se cobra diciembre)
UPDATE public.institutional_settings
SET
  billing_end_month = 11,
  billing_months_label = CASE
    WHEN billing_months_label IS NULL
      OR trim(billing_months_label) = ''
      OR billing_months_label = 'Marzo a Diciembre (10 cuotas)'
    THEN 'Marzo a Noviembre (9 cuotas)'
    ELSE billing_months_label
  END,
  billing_end_month_by_year = jsonb_set(
    COALESCE(billing_end_month_by_year, '{}'::jsonb),
    '{2026}',
    '11'::jsonb,
    true
  ),
  updated_at = now()
WHERE id = 'default'
  AND academic_year = 2026;
