-- Migración: Calendario Académico (Agenda Real por Nivel) y Notificaciones Push PWA
-- Nota: El servidor cuenta con respaldo en memoria si esta migración aún no se ejecuta en Supabase.

-- 1. Tabla de eventos académicos estructurados por nivel y categoría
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

-- 2. Tabla de suscripciones Web Push (PWA) por usuario y dispositivo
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

-- 3. Configuración privada de claves VAPID (solo accesible vía Service Role en el servidor)
CREATE TABLE IF NOT EXISTS public.push_vapid_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'mailto:contacto@seminariologos.cl',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.push_vapid_config ENABLE ROW LEVEL SECURITY;
-- Sin políticas públicas/authenticated: únicamente service_role puede leer/escribir claves privadas VAPID.
