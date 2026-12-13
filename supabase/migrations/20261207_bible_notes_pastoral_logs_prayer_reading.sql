-- Migración: Cuaderno Exegético en la Nube, Bitácora Pastoral de Retención,
-- Muro Vivo de Oración y Plan de Lectura Bíblica ligado al Módulo en Curso.

-- 1. Cuaderno Exegético en la Nube (reemplaza el guardado exclusivo en localStorage)
CREATE TABLE IF NOT EXISTS public.bible_study_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  verse_key TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  version_label TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL,
  verse_num TEXT NOT NULL,
  verse_text TEXT NOT NULL,
  highlight TEXT NULL CHECK (highlight IS NULL OR highlight IN ('gold', 'cyan', 'emerald', 'rose')),
  bookmarked BOOLEAN NOT NULL DEFAULT false,
  note TEXT NOT NULL DEFAULT '',
  module_tag TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, verse_key)
);

CREATE INDEX IF NOT EXISTS idx_bible_study_notes_user ON public.bible_study_notes (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_bible_study_notes_module ON public.bible_study_notes (user_id, module_tag);

ALTER TABLE public.bible_study_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bible_study_notes_own_select" ON public.bible_study_notes;
CREATE POLICY "bible_study_notes_own_select"
  ON public.bible_study_notes FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "bible_study_notes_own_insert" ON public.bible_study_notes;
CREATE POLICY "bible_study_notes_own_insert"
  ON public.bible_study_notes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "bible_study_notes_own_update" ON public.bible_study_notes;
CREATE POLICY "bible_study_notes_own_update"
  ON public.bible_study_notes FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "bible_study_notes_own_delete" ON public.bible_study_notes;
CREATE POLICY "bible_study_notes_own_delete"
  ON public.bible_study_notes FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 2. Bitácora de Acompañamiento Pastoral (privada para Docentes y Administración)
CREATE TABLE IF NOT EXISTS public.retention_pastoral_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT 'Docente',
  category TEXT NOT NULL DEFAULT 'pastoral'
    CHECK (category IN ('pastoral', 'academic', 'financial', 'attendance')),
  note TEXT NOT NULL,
  follow_up_date DATE NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_retention_logs_student ON public.retention_pastoral_logs (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_retention_logs_status ON public.retention_pastoral_logs (status, follow_up_date);

ALTER TABLE public.retention_pastoral_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "retention_logs_staff_all" ON public.retention_pastoral_logs;
CREATE POLICY "retention_logs_staff_all"
  ON public.retention_pastoral_logs FOR ALL TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

-- 3. Muro Vivo de Oración (separado del flujo rápido del chat)
CREATE TABLE IF NOT EXISTS public.prayer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT 'Estudiante',
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('health', 'family', 'studies', 'ministry', 'gratitude', 'general')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  is_answered BOOLEAN NOT NULL DEFAULT false,
  answered_testimony TEXT NULL,
  answered_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prayer_requests_created ON public.prayer_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prayer_requests_answered ON public.prayer_requests (is_answered, created_at DESC);

ALTER TABLE public.prayer_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "prayer_requests_select_auth" ON public.prayer_requests;
CREATE POLICY "prayer_requests_select_auth"
  ON public.prayer_requests FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "prayer_requests_insert_own" ON public.prayer_requests;
CREATE POLICY "prayer_requests_insert_own"
  ON public.prayer_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "prayer_requests_update_own_or_staff" ON public.prayer_requests;
CREATE POLICY "prayer_requests_update_own_or_staff"
  ON public.prayer_requests FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()))
  WITH CHECK (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "prayer_requests_delete_own_or_staff" ON public.prayer_requests;
CREATE POLICY "prayer_requests_delete_own_or_staff"
  ON public.prayer_requests FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

CREATE TABLE IF NOT EXISTS public.prayer_supporters (
  prayer_id UUID NOT NULL REFERENCES public.prayer_requests(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (prayer_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_prayer_supporters_prayer ON public.prayer_supporters (prayer_id);

ALTER TABLE public.prayer_supporters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "prayer_supporters_select_auth" ON public.prayer_supporters;
CREATE POLICY "prayer_supporters_select_auth"
  ON public.prayer_supporters FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "prayer_supporters_insert_own" ON public.prayer_supporters;
CREATE POLICY "prayer_supporters_insert_own"
  ON public.prayer_supporters FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "prayer_supporters_delete_own" ON public.prayer_supporters;
CREATE POLICY "prayer_supporters_delete_own"
  ON public.prayer_supporters FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 4. Progreso de Plan de Lectura Bíblica ligado al Módulo en Curso
CREATE TABLE IF NOT EXISTS public.bible_reading_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  module_name TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  chapter_ref TEXT NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_id, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_bible_reading_progress_user ON public.bible_reading_progress (user_id, plan_id);

ALTER TABLE public.bible_reading_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bible_reading_progress_own_select" ON public.bible_reading_progress;
CREATE POLICY "bible_reading_progress_own_select"
  ON public.bible_reading_progress FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "bible_reading_progress_own_insert" ON public.bible_reading_progress;
CREATE POLICY "bible_reading_progress_own_insert"
  ON public.bible_reading_progress FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "bible_reading_progress_own_delete" ON public.bible_reading_progress;
CREATE POLICY "bible_reading_progress_own_delete"
  ON public.bible_reading_progress FOR DELETE TO authenticated
  USING (user_id = auth.uid());
