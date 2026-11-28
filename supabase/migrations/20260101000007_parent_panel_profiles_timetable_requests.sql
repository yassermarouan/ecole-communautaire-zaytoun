-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 007: Parent Panel Restoration, Avatars, Massar Code,
--                Timetable (Emploi du temps), Teacher Requests & School Contact
-- =============================================================================

-- 1. Profile avatar & Student Massar code
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS avatar_path TEXT;

ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS massar_code TEXT;

-- 2. Restore role = 'parent' on profiles ('admin', 'teacher', 'parent')
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
UPDATE public.profiles SET role = 'parent' WHERE role = 'student';
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'teacher', 'parent'));

-- 3. Restore announcements target_type = 'all_parents'
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_target_type_check;
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_target_check;
UPDATE public.announcements SET target_type = 'all_parents' WHERE target_type = 'all_students';
ALTER TABLE public.announcements
    ADD CONSTRAINT announcements_target_type_check
    CHECK (target_type IN ('all_parents', 'all_teachers', 'all', 'class', 'academic_level'));
ALTER TABLE public.announcements
    ADD CONSTRAINT announcements_target_check CHECK (
        (target_type = 'class' AND target_class_id IS NOT NULL) OR
        (target_type = 'academic_level' AND target_level_id IS NOT NULL) OR
        (target_type IN ('all_parents', 'all_teachers', 'all'))
    );

-- 4. Timetable (Suivi pédagogique / Emploi du temps)
CREATE TABLE IF NOT EXISTS public.timetable_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    room TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timetable_class ON public.timetable_entries (class_id, day_of_week, start_time);
CREATE INDEX IF NOT EXISTS idx_timetable_teacher ON public.timetable_entries (teacher_id, day_of_week, start_time);

-- 5. Teacher Requests to Parents (Mes demandes)
CREATE TABLE IF NOT EXISTS public.teacher_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    request_type TEXT NOT NULL DEFAULT 'autre' CHECK (request_type IN ('fournitures', 'document', 'reunion', 'comportement', 'autre')),
    status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente', 'vu', 'resolu')),
    parent_response TEXT,
    responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_teacher_requests_student ON public.teacher_requests (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_teacher_requests_teacher ON public.teacher_requests (teacher_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_teacher_requests_updated_at ON public.teacher_requests;
CREATE TRIGGER trg_teacher_requests_updated_at
    BEFORE UPDATE ON public.teacher_requests
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. School Contact Info (configurable by Admin, readable by all active users)
CREATE TABLE IF NOT EXISTS public.school_info (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    school_name TEXT NOT NULL DEFAULT 'ECOLE COMMUNAUTAIRE ZAYTOUN',
    arabic_name TEXT NOT NULL DEFAULT 'المدرسة الجماعاتية الزيتون',
    director_name TEXT NOT NULL DEFAULT 'Abdelmonaim Marouan',
    phone TEXT NOT NULL DEFAULT '+212 5 00 00 00 00',
    email TEXT NOT NULL DEFAULT 'contact@ecolezaytoun.ma',
    address TEXT NOT NULL DEFAULT 'Douar Zaytoun, Maroc',
    office_hours TEXT NOT NULL DEFAULT 'Lundi – Samedi : 08h30 – 12h00 / 14h00 – 16h30',
    massar_url TEXT NOT NULL DEFAULT 'https://massarservice.men.gov.ma/moutamadris/Account',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.school_info (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 7. Storage bucket for user avatars
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avatars_select" ON storage.objects;
CREATE POLICY "avatars_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'avatars' AND public.is_active_user());

DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;
CREATE POLICY "avatars_insert_own" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'avatars'
        AND (
            public.is_admin()
            OR (storage.foldername(name))[1] = auth.uid()::text
        )
    );

DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
CREATE POLICY "avatars_update_own" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'avatars'
        AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::text)
    );

DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'avatars'
        AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::text)
    );

-- 8. Restore Parent Helper Functions & RLS Policies
CREATE OR REPLACE FUNCTION public.can_view_profile(p_profile_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        p_profile_id = auth.uid()
        OR public.is_admin()
        OR (
            public.current_user_role() = 'teacher'
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = p_profile_id
                  AND (
                      target.role = 'admin'
                      OR (
                          target.role = 'parent'
                          AND EXISTS (
                              SELECT 1
                              FROM public.parent_students ps
                              JOIN public.students s ON s.id = ps.student_id
                              JOIN public.teacher_assignments ta ON ta.class_id = s.class_id
                              WHERE ps.parent_id = p_profile_id
                                AND ta.teacher_id = public.current_teacher_id()
                                AND s.is_archived = false
                          )
                      )
                  )
            )
        )
        OR (
            public.current_user_role() = 'parent'
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = p_profile_id
                  AND (
                      target.role = 'admin'
                      OR (
                          target.role = 'teacher'
                          AND EXISTS (
                              SELECT 1
                              FROM public.teachers t
                              JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
                              JOIN public.students s ON s.class_id = ta.class_id
                              JOIN public.parent_students ps ON ps.student_id = s.id
                              WHERE t.profile_id = p_profile_id
                                AND ps.parent_id = auth.uid()
                                AND s.is_archived = false
                          )
                      )
                  )
            )
        );
$$;

CREATE OR REPLACE FUNCTION public.can_message_user(p_receiver_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        p_receiver_id <> auth.uid()
        AND public.is_active_user()
        AND EXISTS (SELECT 1 FROM public.profiles r WHERE r.id = p_receiver_id AND r.is_active = true)
        AND (
            public.is_admin()
            OR (
                public.current_user_role() IN ('teacher', 'parent')
                AND public.can_view_profile(p_receiver_id)
            )
        );
$$;

-- Allow active users to update their own phone and avatar_path safely
DROP POLICY IF EXISTS "profiles_update_own_push" ON public.profiles;
CREATE POLICY "profiles_update_own_fields" ON public.profiles
    FOR UPDATE USING (id = auth.uid() AND is_active = true)
    WITH CHECK (
        id = auth.uid()
        AND role = public.current_user_role()
        AND is_active = true
    );

-- Safe RPC for parent to update their own phone or their child's Massar code
CREATE OR REPLACE FUNCTION public.update_my_profile_contact(p_phone TEXT, p_avatar_path TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.profiles
    SET
        phone = NULLIF(trim(COALESCE(p_phone, '')), ''),
        avatar_path = COALESCE(p_avatar_path, avatar_path)
    WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.update_child_massar_code(p_student_id UUID, p_massar_code TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT (public.is_admin() OR public.parent_owns_student(p_student_id)) THEN
        RAISE EXCEPTION 'Accès non autorisé';
    END IF;

    UPDATE public.students
    SET massar_code = NULLIF(trim(COALESCE(p_massar_code, '')), '')
    WHERE id = p_student_id;
END;
$$;

-- Drop student-only policies & restore parent policies
DROP POLICY IF EXISTS "classes_student_select" ON public.classes;
CREATE POLICY "classes_parent_select" ON public.classes
    FOR SELECT USING (public.parent_has_child_in_class(id));

DROP POLICY IF EXISTS "students_student_select" ON public.students;
CREATE POLICY "students_parent_select" ON public.students
    FOR SELECT USING (is_archived = false AND public.parent_owns_student(id));

DROP POLICY IF EXISTS "teachers_student_select" ON public.teachers;
CREATE POLICY "teachers_parent_select" ON public.teachers
    FOR SELECT USING (
        public.current_user_role() = 'parent'
        AND EXISTS (
            SELECT 1
            FROM public.teacher_assignments ta
            JOIN public.students s ON s.class_id = ta.class_id
            JOIN public.parent_students ps ON ps.student_id = s.id
            WHERE ta.teacher_id = teachers.id
              AND ps.parent_id = auth.uid()
              AND s.is_archived = false
        )
    );

DROP POLICY IF EXISTS "ta_student_select" ON public.teacher_assignments;
CREATE POLICY "ta_parent_select" ON public.teacher_assignments
    FOR SELECT USING (public.parent_has_child_in_class(class_id));

DROP POLICY IF EXISTS "homework_student_select" ON public.homework;
CREATE POLICY "homework_parent_select" ON public.homework
    FOR SELECT USING (status = 'publie' AND public.parent_has_child_in_class(class_id));

DROP POLICY IF EXISTS "hw_sub_student_select" ON public.homework_submissions;
DROP POLICY IF EXISTS "hw_sub_student_insert" ON public.homework_submissions;
DROP POLICY IF EXISTS "hw_sub_student_update" ON public.homework_submissions;

CREATE POLICY "hw_sub_parent_select" ON public.homework_submissions
    FOR SELECT USING (public.parent_owns_student(student_id));

CREATE POLICY "hw_sub_parent_insert" ON public.homework_submissions
    FOR INSERT WITH CHECK (
        public.parent_owns_student(student_id)
        AND submitted_by_user_id = auth.uid()
        AND status IN ('a_faire', 'en_cours', 'remis')
        AND grade IS NULL
        AND teacher_feedback IS NULL
        AND EXISTS (
            SELECT 1 FROM public.homework h
            JOIN public.students s ON s.id = homework_submissions.student_id
            WHERE h.id = homework_submissions.homework_id
              AND h.class_id = s.class_id
              AND h.status = 'publie'
        )
    );

CREATE POLICY "hw_sub_parent_update" ON public.homework_submissions
    FOR UPDATE USING (
        public.parent_owns_student(student_id)
        AND status <> 'corrige'
    )
    WITH CHECK (
        public.parent_owns_student(student_id)
        AND submitted_by_user_id = auth.uid()
        AND status IN ('a_faire', 'en_cours', 'remis')
    );

DROP POLICY IF EXISTS "lessons_student_select" ON public.lessons;
CREATE POLICY "lessons_parent_select" ON public.lessons
    FOR SELECT USING (is_published = true AND public.parent_has_child_in_class(class_id));

DROP POLICY IF EXISTS "materials_student_select" ON public.learning_materials;
CREATE POLICY "materials_parent_select" ON public.learning_materials
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.lessons l
            WHERE l.id = learning_materials.lesson_id
              AND l.is_published = true
              AND public.parent_has_child_in_class(l.class_id)
        )
    );

DROP POLICY IF EXISTS "attendance_student_select" ON public.attendance;
CREATE POLICY "attendance_parent_select" ON public.attendance
    FOR SELECT USING (public.parent_owns_student(student_id));

DROP POLICY IF EXISTS "evaluations_student_select" ON public.evaluations;
CREATE POLICY "evaluations_parent_select" ON public.evaluations
    FOR SELECT USING (public.parent_has_child_in_class(class_id));

DROP POLICY IF EXISTS "grades_student_select" ON public.grades;
CREATE POLICY "grades_parent_select" ON public.grades
    FOR SELECT USING (public.parent_owns_student(student_id));

DROP POLICY IF EXISTS "announcements_student_select" ON public.announcements;
CREATE POLICY "announcements_parent_select" ON public.announcements
    FOR SELECT USING (
        status = 'publie'
        AND public.current_user_role() = 'parent'
        AND (
            target_type IN ('all', 'all_parents')
            OR (target_type = 'class' AND public.parent_has_child_in_class(target_class_id))
            OR (target_type = 'academic_level' AND public.parent_has_child_in_level(target_level_id))
        )
    );

DROP POLICY IF EXISTS "school_events_student_select" ON public.school_events;
CREATE POLICY "school_events_parent_select" ON public.school_events
    FOR SELECT USING (
        public.current_user_role() = 'parent'
        AND (target_class_id IS NULL OR public.parent_has_child_in_class(target_class_id))
    );

-- RLS for new tables: timetable_entries, teacher_requests, school_info
ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_info ENABLE ROW LEVEL SECURITY;

CREATE POLICY "timetable_admin_all" ON public.timetable_entries
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "timetable_teacher_select" ON public.timetable_entries
    FOR SELECT USING (
        teacher_id = public.current_teacher_id()
        OR public.teacher_teaches_class(class_id)
    );

CREATE POLICY "timetable_parent_select" ON public.timetable_entries
    FOR SELECT USING (public.parent_has_child_in_class(class_id));

CREATE POLICY "teacher_requests_admin_all" ON public.teacher_requests
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "teacher_requests_teacher_all" ON public.teacher_requests
    FOR ALL USING (teacher_id = public.current_teacher_id())
    WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_student(student_id)
    );

CREATE POLICY "teacher_requests_parent_select" ON public.teacher_requests
    FOR SELECT USING (public.parent_owns_student(student_id));

CREATE POLICY "teacher_requests_parent_respond" ON public.teacher_requests
    FOR UPDATE USING (public.parent_owns_student(student_id))
    WITH CHECK (public.parent_owns_student(student_id));

CREATE POLICY "school_info_active_select" ON public.school_info
    FOR SELECT USING (public.is_active_user());

CREATE POLICY "school_info_admin_all" ON public.school_info
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Storage policies restored for parents
DROP POLICY IF EXISTS "homework_files_select" ON storage.objects;
CREATE POLICY "homework_files_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'homework-files'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
            OR public.parent_has_child_in_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "lesson_materials_select" ON storage.objects;
CREATE POLICY "lesson_materials_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'lesson-materials'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
            OR public.parent_has_child_in_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "hw_submissions_select" ON storage.objects;
CREATE POLICY "hw_submissions_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.parent_owns_student(public.try_parse_uuid((storage.foldername(name))[1]))
            OR public.teacher_teaches_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "hw_submissions_insert" ON storage.objects;
CREATE POLICY "hw_submissions_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.parent_owns_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "hw_submissions_delete" ON storage.objects;
CREATE POLICY "hw_submissions_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.parent_owns_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

-- 9. Restore Parent Notification Triggers + Add Teacher Request Notification Trigger
CREATE OR REPLACE FUNCTION public.notify_on_homework_publish()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_subject_name TEXT;
BEGIN
    IF NEW.status = 'publie' AND (TG_OP = 'INSERT' OR OLD.status <> 'publie') THEN
        SELECT name INTO v_subject_name FROM public.subjects WHERE id = NEW.subject_id;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT DISTINCT
            ps.parent_id,
            'Nouveau devoir : ' || COALESCE(v_subject_name, 'Devoir'),
            NEW.title || ' — À rendre avant le ' || to_char(NEW.deadline AT TIME ZONE 'Africa/Casablanca', 'DD/MM/YYYY'),
            'homework',
            NEW.id
        FROM public.students s
        JOIN public.parent_students ps ON ps.student_id = s.id
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE s.class_id = NEW.class_id
          AND s.is_archived = false
          AND p.is_active = true;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_lesson_publish()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_subject_name TEXT;
BEGIN
    IF NEW.is_published = true AND (TG_OP = 'INSERT' OR OLD.is_published = false) THEN
        SELECT name INTO v_subject_name FROM public.subjects WHERE id = NEW.subject_id;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT DISTINCT
            ps.parent_id,
            'Nouvelle ressource : ' || COALESCE(v_subject_name, 'Leçon'),
            NEW.title,
            'lesson',
            NEW.id
        FROM public.students s
        JOIN public.parent_students ps ON ps.student_id = s.id
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE s.class_id = NEW.class_id
          AND s.is_archived = false
          AND p.is_active = true;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_homework_corrected()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_hw_title TEXT;
    v_student_name TEXT;
BEGIN
    IF NEW.status = 'corrige' AND (TG_OP = 'INSERT' OR OLD.status <> 'corrige') THEN
        SELECT title INTO v_hw_title FROM public.homework WHERE id = NEW.homework_id;
        SELECT full_name INTO v_student_name FROM public.students WHERE id = NEW.student_id;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT
            ps.parent_id,
            'Devoir corrigé',
            COALESCE(v_student_name, 'Votre enfant') || ' — ' || COALESCE(v_hw_title, 'Devoir') ||
                CASE WHEN NEW.grade IS NOT NULL THEN ' (Note : ' || NEW.grade || '/20)' ELSE '' END,
            'homework_correction',
            NEW.homework_id
        FROM public.parent_students ps
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE ps.student_id = NEW.student_id AND p.is_active = true;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_attendance_issue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_student_name TEXT;
    v_label TEXT;
BEGIN
    IF NEW.status IN ('absent', 'en_retard') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
        SELECT full_name INTO v_student_name FROM public.students WHERE id = NEW.student_id;
        v_label := CASE WHEN NEW.status = 'absent' THEN 'Absence signalée' ELSE 'Retard signalé' END;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT
            ps.parent_id,
            v_label,
            COALESCE(v_student_name, 'Votre enfant') || ' le ' || to_char(NEW.attendance_date, 'DD/MM/YYYY'),
            'attendance',
            NEW.student_id
        FROM public.parent_students ps
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE ps.student_id = NEW.student_id AND p.is_active = true;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_grade_saved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_student_name TEXT;
    v_subject_name TEXT;
    v_max_score NUMERIC;
BEGIN
    SELECT full_name INTO v_student_name FROM public.students WHERE id = NEW.student_id;
    SELECT name INTO v_subject_name FROM public.subjects WHERE id = NEW.subject_id;
    SELECT max_score INTO v_max_score FROM public.evaluations WHERE id = NEW.evaluation_id;

    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    SELECT
        ps.parent_id,
        'Nouvelle note : ' || COALESCE(v_subject_name, 'Évaluation'),
        COALESCE(v_student_name, 'Votre enfant') || ' a obtenu ' || NEW.grade || '/' || COALESCE(v_max_score, 20),
        'grade',
        NEW.student_id
    FROM public.parent_students ps
    JOIN public.profiles p ON p.id = ps.parent_id
    WHERE ps.student_id = NEW.student_id AND p.is_active = true;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_announcement_publish()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'publie' AND (TG_OP = 'INSERT' OR OLD.status <> 'publie') THEN
        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT DISTINCT p.id, 'Nouveauté : ' || NEW.title, left(NEW.description, 140), 'announcement', NEW.id
        FROM public.profiles p
        WHERE p.is_active = true
          AND p.id <> NEW.created_by
          AND (
              (NEW.target_type = 'all' AND p.role IN ('teacher', 'parent'))
              OR (NEW.target_type = 'all_parents' AND p.role = 'parent')
              OR (NEW.target_type = 'all_teachers' AND p.role = 'teacher')
              OR (NEW.target_type = 'class' AND (
                  (p.role = 'parent' AND EXISTS (
                      SELECT 1 FROM public.parent_students ps
                      JOIN public.students s ON s.id = ps.student_id
                      WHERE ps.parent_id = p.id AND s.class_id = NEW.target_class_id AND s.is_archived = false
                  ))
                  OR (p.role = 'teacher' AND EXISTS (
                      SELECT 1 FROM public.teachers t
                      JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
                      WHERE t.profile_id = p.id AND ta.class_id = NEW.target_class_id
                  ))
              ))
              OR (NEW.target_type = 'academic_level' AND (
                  (p.role = 'parent' AND EXISTS (
                      SELECT 1 FROM public.parent_students ps
                      JOIN public.students s ON s.id = ps.student_id
                      WHERE ps.parent_id = p.id AND s.academic_level_id = NEW.target_level_id AND s.is_archived = false
                  ))
                  OR (p.role = 'teacher' AND EXISTS (
                      SELECT 1 FROM public.teachers t
                      JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
                      JOIN public.classes c ON c.id = ta.class_id
                      WHERE t.profile_id = p.id AND c.academic_level_id = NEW.target_level_id
                  ))
              ))
          );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_school_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    SELECT DISTINCT p.id,
        'Événement : ' || NEW.title,
        'Prévu le ' || to_char(NEW.event_date, 'DD/MM/YYYY'),
        'event',
        NEW.id
    FROM public.profiles p
    WHERE p.is_active = true
      AND p.role IN ('teacher', 'parent')
      AND (
          NEW.target_class_id IS NULL
          OR (p.role = 'parent' AND EXISTS (
              SELECT 1 FROM public.parent_students ps
              JOIN public.students s ON s.id = ps.student_id
              WHERE ps.parent_id = p.id AND s.class_id = NEW.target_class_id AND s.is_archived = false
          ))
          OR (p.role = 'teacher' AND EXISTS (
              SELECT 1 FROM public.teachers t
              JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
              WHERE t.profile_id = p.id AND ta.class_id = NEW.target_class_id
          ))
      );
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_teacher_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_student_name TEXT;
BEGIN
    SELECT full_name INTO v_student_name FROM public.students WHERE id = NEW.student_id;

    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    SELECT
        ps.parent_id,
        'Nouvelle demande de l’enseignant',
        COALESCE(v_student_name, 'Votre enfant') || ' — ' || NEW.title,
        'system',
        NEW.id
    FROM public.parent_students ps
    JOIN public.profiles p ON p.id = ps.parent_id
    WHERE ps.student_id = NEW.student_id AND p.is_active = true;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_teacher_request ON public.teacher_requests;
CREATE TRIGGER trg_notify_teacher_request
    AFTER INSERT ON public.teacher_requests
    FOR EACH ROW EXECUTE FUNCTION public.notify_on_teacher_request();

-- 10. Dashboard & Chat Contacts RPCs for Parent Panel
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Accès non autorisé';
    END IF;

    SELECT jsonb_build_object(
        'total_students', (SELECT count(*) FROM public.students WHERE is_archived = false),
        'total_parents', (SELECT count(*) FROM public.profiles WHERE role = 'parent' AND is_active = true),
        'total_teachers', (SELECT count(*) FROM public.profiles WHERE role = 'teacher' AND is_active = true),
        'total_classes', (SELECT count(*) FROM public.classes),
        'attendance_today', jsonb_build_object(
            'present', (SELECT count(*) FROM public.attendance WHERE attendance_date = CURRENT_DATE AND status = 'present'),
            'absent', (SELECT count(*) FROM public.attendance WHERE attendance_date = CURRENT_DATE AND status = 'absent'),
            'en_retard', (SELECT count(*) FROM public.attendance WHERE attendance_date = CURRENT_DATE AND status = 'en_retard')
        ),
        'pending_reset_requests', (SELECT count(*) FROM public.password_reset_requests WHERE status = 'en_attente')
    ) INTO v_result;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_chat_contacts()
RETURNS TABLE (
    id UUID,
    full_name TEXT,
    role TEXT,
    subtitle TEXT,
    unread_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        p.id,
        p.full_name,
        p.role,
        CASE
            WHEN p.role = 'admin' THEN 'Administration'
            WHEN p.role = 'teacher' THEN COALESCE(
                (SELECT string_agg(DISTINCT s.name, ', ')
                 FROM public.teachers t
                 JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
                 JOIN public.subjects s ON s.id = ta.subject_id
                 WHERE t.profile_id = p.id),
                'Enseignant'
            )
            ELSE COALESCE(
                (SELECT 'Parent de ' || string_agg(DISTINCT st.full_name, ', ')
                 FROM public.parent_students ps
                 JOIN public.students st ON st.id = ps.student_id
                 WHERE ps.parent_id = p.id AND st.is_archived = false),
                'Parent'
            )
        END AS subtitle,
        (
            SELECT count(*)
            FROM public.messages m
            WHERE m.sender_id = p.id AND m.receiver_id = auth.uid() AND m.is_read = false
        ) AS unread_count
    FROM public.profiles p
    WHERE p.id <> auth.uid()
      AND p.is_active = true
      AND public.can_view_profile(p.id)
    ORDER BY unread_count DESC, p.role ASC, p.full_name ASC;
$$;

-- Grants for all newly added tables/functions
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
