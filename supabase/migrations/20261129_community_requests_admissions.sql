-- ==============================================================================
-- MIGRACIÓN: SOLICITUDES ESTUDIANTILES, COMUNIDAD POR COHORTE Y ADMISIÓN ONLINE
-- Seminario Bíblico Logos
-- Fecha: 2026-11-29
-- ==============================================================================

-- Asegurar helper de roles staff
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

-- ==============================================================================
-- 1. CENTRO DE SOLICITUDES Y JUSTIFICATIVOS (student_requests)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.student_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('absence_justification', 'regular_certificate', 'payment_extension', 'academic_inquiry')),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  related_module TEXT,
  related_date DATE,
  attachment_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'approved', 'rejected')),
  staff_response TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_requests_user ON public.student_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_student_requests_status ON public.student_requests(status, created_at DESC);

ALTER TABLE public.student_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_requests_select" ON public.student_requests;
CREATE POLICY "student_requests_select"
  ON public.student_requests FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "student_requests_insert" ON public.student_requests;
CREATE POLICY "student_requests_insert"
  ON public.student_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    (user_id = auth.uid() AND status = 'pending' AND reviewed_by IS NULL)
    OR public.is_staff_user(auth.uid())
  );

DROP POLICY IF EXISTS "student_requests_update" ON public.student_requests;
CREATE POLICY "student_requests_update"
  ON public.student_requests FOR UPDATE
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "student_requests_delete" ON public.student_requests;
CREATE POLICY "student_requests_delete"
  ON public.student_requests FOR DELETE
  TO authenticated
  USING (
    (user_id = auth.uid() AND status = 'pending')
    OR public.is_staff_user(auth.uid())
  );

-- ==============================================================================
-- 2. COMUNIDAD POR COHORTE Y FORO DE CLASES (community_posts / comments)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_key TEXT NOT NULL,
  module_name TEXT,
  category TEXT NOT NULL DEFAULT 'question' CHECK (category IN ('question', 'reflection', 'prayer', 'resource')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'student' CHECK (author_role IN ('student', 'teacher', 'admin')),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_channel ON public.community_posts(channel_key, is_pinned DESC, created_at DESC);

ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_posts_select" ON public.community_posts;
CREATE POLICY "community_posts_select"
  ON public.community_posts FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "community_posts_insert" ON public.community_posts;
CREATE POLICY "community_posts_insert"
  ON public.community_posts FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (is_pinned = false OR public.is_staff_user(auth.uid()))
  );

DROP POLICY IF EXISTS "community_posts_update" ON public.community_posts;
CREATE POLICY "community_posts_update"
  ON public.community_posts FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_staff_user(auth.uid()))
  WITH CHECK (author_id = auth.uid() OR public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "community_posts_delete" ON public.community_posts;
CREATE POLICY "community_posts_delete"
  ON public.community_posts FOR DELETE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_staff_user(auth.uid()));

CREATE TABLE IF NOT EXISTS public.community_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'student' CHECK (author_role IN ('student', 'teacher', 'admin')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments(post_id, created_at ASC);

ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_comments_select" ON public.community_comments;
CREATE POLICY "community_comments_select"
  ON public.community_comments FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "community_comments_insert" ON public.community_comments;
CREATE POLICY "community_comments_insert"
  ON public.community_comments FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "community_comments_delete" ON public.community_comments;
CREATE POLICY "community_comments_delete"
  ON public.community_comments FOR DELETE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_staff_user(auth.uid()));

-- ==============================================================================
-- 3. ADMISIÓN Y POSTULACIÓN ONLINE (admissions_applications)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.admissions_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  rut TEXT,
  city TEXT,
  church_name TEXT,
  pastor_reference TEXT,
  student_type TEXT NOT NULL DEFAULT 'regular' CHECK (student_type IN ('regular', 'auditor')),
  desired_year_level INTEGER NOT NULL DEFAULT 1 CHECK (desired_year_level BETWEEN 1 AND 6),
  motivation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'approved', 'rejected')),
  admin_notes TEXT,
  created_user_id UUID,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admissions_status_created ON public.admissions_applications(status, created_at DESC);

ALTER TABLE public.admissions_applications ENABLE ROW LEVEL SECURITY;

-- Cualquier visitante público puede enviar una postulación inicial, pero NO leer ni modificar postulaciones ajenas
DROP POLICY IF EXISTS "admissions_public_insert" ON public.admissions_applications;
CREATE POLICY "admissions_public_insert"
  ON public.admissions_applications FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND created_user_id IS NULL
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS "admissions_staff_select" ON public.admissions_applications;
CREATE POLICY "admissions_staff_select"
  ON public.admissions_applications FOR SELECT
  TO authenticated
  USING (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "admissions_staff_update" ON public.admissions_applications;
CREATE POLICY "admissions_staff_update"
  ON public.admissions_applications FOR UPDATE
  TO authenticated
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "admissions_staff_delete" ON public.admissions_applications;
CREATE POLICY "admissions_staff_delete"
  ON public.admissions_applications FOR DELETE
  TO authenticated
  USING (public.is_staff_user(auth.uid()));

-- ==============================================================================
-- 4. BUCKET OPCIONAL PARA RESPALDOS DE JUSTIFICATIVOS (student-attachments)
-- ==============================================================================
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('student-attachments', 'student-attachments', false)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "student_attachments_insert_own" ON storage.objects;
    CREATE POLICY "student_attachments_insert_own"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'student-attachments'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "student_attachments_select_owner_or_staff" ON storage.objects;
    CREATE POLICY "student_attachments_select_owner_or_staff"
      ON storage.objects FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'student-attachments'
        AND (
          (storage.foldername(name))[1] = auth.uid()::text
          OR public.is_staff_user(auth.uid())
        )
      );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
