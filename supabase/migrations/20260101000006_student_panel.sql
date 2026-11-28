-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 006: Transition Parent Panel -> Student Panel (Espace Élève)
-- =============================================================================

-- 1. Link students 1:1 to personal auth profiles
ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_students_profile ON public.students (profile_id);

-- 2. Rename submitted_by_parent_id -> submitted_by_user_id on homework_submissions
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'homework_submissions'
          AND column_name = 'submitted_by_parent_id'
    ) THEN
        ALTER TABLE public.homework_submissions
            RENAME COLUMN submitted_by_parent_id TO submitted_by_user_id;
    END IF;
END;
$$;

-- 3. Update role constraint on profiles to ('admin', 'teacher', 'student')
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
UPDATE public.profiles SET role = 'student' WHERE role = 'parent';
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'teacher', 'student'));

-- 4. Update announcements target_type constraint to ('all_students', 'all_teachers', 'all', 'class', 'academic_level')
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_target_type_check;
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_target_check;
UPDATE public.announcements SET target_type = 'all_students' WHERE target_type = 'all_parents';
ALTER TABLE public.announcements
    ADD CONSTRAINT announcements_target_type_check
    CHECK (target_type IN ('all_students', 'all_teachers', 'all', 'class', 'academic_level'));
ALTER TABLE public.announcements
    ADD CONSTRAINT announcements_target_check CHECK (
        (target_type = 'class' AND target_class_id IS NOT NULL) OR
        (target_type = 'academic_level' AND target_level_id IS NOT NULL) OR
        (target_type IN ('all_students', 'all_teachers', 'all'))
    );

-- 5. Student helper functions (non-recursive SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT s.id
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.profile_id = auth.uid()
      AND s.is_archived = false
      AND p.is_active = true
      AND p.role = 'student'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_own_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p_student_id IS NOT NULL AND p_student_id = public.current_student_id();
$$;

CREATE OR REPLACE FUNCTION public.student_in_class(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.profile_id = auth.uid()
          AND s.class_id = p_class_id
          AND s.is_archived = false
          AND p.is_active = true
          AND p.role = 'student'
    );
$$;

CREATE OR REPLACE FUNCTION public.student_in_level(p_level_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.profile_id = auth.uid()
          AND s.academic_level_id = p_level_id
          AND s.is_archived = false
          AND p.is_active = true
          AND p.role = 'student'
    );
$$;

-- 6. Update profile visibility & messaging permissions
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
            -- Active teachers can see admin profiles and student profiles in their assigned classes
            public.current_user_role() = 'teacher'
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = p_profile_id
                  AND (
                      target.role = 'admin'
                      OR (
                          target.role = 'student'
                          AND EXISTS (
                              SELECT 1
                              FROM public.students s
                              JOIN public.teacher_assignments ta ON ta.class_id = s.class_id
                              WHERE s.profile_id = p_profile_id
                                AND ta.teacher_id = public.current_teacher_id()
                                AND s.is_archived = false
                          )
                      )
                  )
            )
        )
        OR (
            -- Active students can see admin profiles and teachers assigned to their class
            public.current_user_role() = 'student'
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
                              WHERE t.profile_id = p_profile_id
                                AND s.profile_id = auth.uid()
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
                public.current_user_role() IN ('teacher', 'student')
                AND public.can_view_profile(p_receiver_id)
            )
        );
$$;

-- 7. Replace parent RLS policies with strict student RLS policies
DROP POLICY IF EXISTS "classes_parent_select" ON public.classes;
CREATE POLICY "classes_student_select" ON public.classes
    FOR SELECT USING (public.student_in_class(id));

DROP POLICY IF EXISTS "students_parent_select" ON public.students;
CREATE POLICY "students_student_select" ON public.students
    FOR SELECT USING (profile_id = auth.uid() AND is_archived = false AND public.is_active_user());

DROP POLICY IF EXISTS "teachers_parent_select" ON public.teachers;
CREATE POLICY "teachers_student_select" ON public.teachers
    FOR SELECT USING (
        public.current_user_role() = 'student'
        AND EXISTS (
            SELECT 1
            FROM public.teacher_assignments ta
            JOIN public.students s ON s.class_id = ta.class_id
            WHERE ta.teacher_id = teachers.id
              AND s.profile_id = auth.uid()
              AND s.is_archived = false
        )
    );

DROP POLICY IF EXISTS "ta_parent_select" ON public.teacher_assignments;
CREATE POLICY "ta_student_select" ON public.teacher_assignments
    FOR SELECT USING (public.student_in_class(class_id));

DROP POLICY IF EXISTS "homework_parent_select" ON public.homework;
CREATE POLICY "homework_student_select" ON public.homework
    FOR SELECT USING (
        status = 'publie'
        AND public.student_in_class(class_id)
    );

DROP POLICY IF EXISTS "hw_sub_parent_select" ON public.homework_submissions;
DROP POLICY IF EXISTS "hw_sub_parent_insert" ON public.homework_submissions;
DROP POLICY IF EXISTS "hw_sub_parent_update" ON public.homework_submissions;

CREATE POLICY "hw_sub_student_select" ON public.homework_submissions
    FOR SELECT USING (public.is_own_student(student_id));

CREATE POLICY "hw_sub_student_insert" ON public.homework_submissions
    FOR INSERT WITH CHECK (
        public.is_own_student(student_id)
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

CREATE POLICY "hw_sub_student_update" ON public.homework_submissions
    FOR UPDATE USING (
        public.is_own_student(student_id)
        AND status <> 'corrige'
    )
    WITH CHECK (
        public.is_own_student(student_id)
        AND submitted_by_user_id = auth.uid()
        AND status IN ('a_faire', 'en_cours', 'remis')
    );

DROP POLICY IF EXISTS "lessons_parent_select" ON public.lessons;
CREATE POLICY "lessons_student_select" ON public.lessons
    FOR SELECT USING (
        is_published = true
        AND public.student_in_class(class_id)
    );

DROP POLICY IF EXISTS "materials_parent_select" ON public.learning_materials;
CREATE POLICY "materials_student_select" ON public.learning_materials
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.lessons l
            WHERE l.id = learning_materials.lesson_id
              AND l.is_published = true
              AND public.student_in_class(l.class_id)
        )
    );

DROP POLICY IF EXISTS "attendance_parent_select" ON public.attendance;
CREATE POLICY "attendance_student_select" ON public.attendance
    FOR SELECT USING (public.is_own_student(student_id));

DROP POLICY IF EXISTS "evaluations_parent_select" ON public.evaluations;
CREATE POLICY "evaluations_student_select" ON public.evaluations
    FOR SELECT USING (public.student_in_class(class_id));

DROP POLICY IF EXISTS "grades_parent_select" ON public.grades;
CREATE POLICY "grades_student_select" ON public.grades
    FOR SELECT USING (public.is_own_student(student_id));

DROP POLICY IF EXISTS "announcements_parent_select" ON public.announcements;
CREATE POLICY "announcements_student_select" ON public.announcements
    FOR SELECT USING (
        status = 'publie'
        AND public.current_user_role() = 'student'
        AND (
            target_type IN ('all', 'all_students')
            OR (target_type = 'class' AND public.student_in_class(target_class_id))
            OR (target_type = 'academic_level' AND public.student_in_level(target_level_id))
        )
    );

DROP POLICY IF EXISTS "school_events_parent_select" ON public.school_events;
CREATE POLICY "school_events_student_select" ON public.school_events
    FOR SELECT USING (
        public.current_user_role() = 'student'
        AND (target_class_id IS NULL OR public.student_in_class(target_class_id))
    );

-- 8. Update Storage policies for Student role
DROP POLICY IF EXISTS "homework_files_select" ON storage.objects;
CREATE POLICY "homework_files_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'homework-files'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
            OR public.student_in_class(public.try_parse_uuid((storage.foldername(name))[1]))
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
            OR public.student_in_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "hw_submissions_select" ON storage.objects;
CREATE POLICY "hw_submissions_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.is_own_student(public.try_parse_uuid((storage.foldername(name))[1]))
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
            OR public.is_own_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

DROP POLICY IF EXISTS "hw_submissions_delete" ON storage.objects;
CREATE POLICY "hw_submissions_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.is_own_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

-- 9. Update Automatic Notification Triggers to notify Student accounts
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
            s.profile_id,
            'Nouveau devoir : ' || COALESCE(v_subject_name, 'Devoir'),
            NEW.title || ' — À rendre avant le ' || to_char(NEW.deadline AT TIME ZONE 'Africa/Casablanca', 'DD/MM/YYYY'),
            'homework',
            NEW.id
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.class_id = NEW.class_id
          AND s.is_archived = false
          AND s.profile_id IS NOT NULL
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
            s.profile_id,
            'Nouvelle leçon : ' || COALESCE(v_subject_name, 'Leçon'),
            NEW.title,
            'lesson',
            NEW.id
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.class_id = NEW.class_id
          AND s.is_archived = false
          AND s.profile_id IS NOT NULL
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
BEGIN
    IF NEW.status = 'corrige' AND (TG_OP = 'INSERT' OR OLD.status <> 'corrige') THEN
        SELECT title INTO v_hw_title FROM public.homework WHERE id = NEW.homework_id;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT
            s.profile_id,
            'Devoir corrigé',
            COALESCE(v_hw_title, 'Devoir') ||
                CASE WHEN NEW.grade IS NOT NULL THEN ' (Note : ' || NEW.grade || '/20)' ELSE '' END,
            'homework_correction',
            NEW.homework_id
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.id = NEW.student_id
          AND s.profile_id IS NOT NULL
          AND p.is_active = true;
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
    v_label TEXT;
BEGIN
    IF NEW.status IN ('absent', 'en_retard') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
        v_label := CASE WHEN NEW.status = 'absent' THEN 'Absence signalée' ELSE 'Retard signalé' END;

        INSERT INTO public.notifications (user_id, title, message, type, related_id)
        SELECT
            s.profile_id,
            v_label,
            'Enregistré le ' || to_char(NEW.attendance_date, 'DD/MM/YYYY'),
            'attendance',
            NEW.student_id
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE s.id = NEW.student_id
          AND s.profile_id IS NOT NULL
          AND p.is_active = true;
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
    v_subject_name TEXT;
    v_max_score NUMERIC;
BEGIN
    SELECT name INTO v_subject_name FROM public.subjects WHERE id = NEW.subject_id;
    SELECT max_score INTO v_max_score FROM public.evaluations WHERE id = NEW.evaluation_id;

    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    SELECT
        s.profile_id,
        'Nouvelle note : ' || COALESCE(v_subject_name, 'Évaluation'),
        'Note obtenue : ' || NEW.grade || '/' || COALESCE(v_max_score, 20),
        'grade',
        NEW.student_id
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.id = NEW.student_id
      AND s.profile_id IS NOT NULL
      AND p.is_active = true;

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
        SELECT DISTINCT p.id, 'Annonce : ' || NEW.title, left(NEW.description, 140), 'announcement', NEW.id
        FROM public.profiles p
        WHERE p.is_active = true
          AND p.id <> NEW.created_by
          AND (
              (NEW.target_type = 'all' AND p.role IN ('teacher', 'student'))
              OR (NEW.target_type = 'all_students' AND p.role = 'student')
              OR (NEW.target_type = 'all_teachers' AND p.role = 'teacher')
              OR (NEW.target_type = 'class' AND (
                  (p.role = 'student' AND EXISTS (
                      SELECT 1 FROM public.students s
                      WHERE s.profile_id = p.id AND s.class_id = NEW.target_class_id AND s.is_archived = false
                  ))
                  OR (p.role = 'teacher' AND EXISTS (
                      SELECT 1 FROM public.teachers t
                      JOIN public.teacher_assignments ta ON ta.teacher_id = t.id
                      WHERE t.profile_id = p.id AND ta.class_id = NEW.target_class_id
                  ))
              ))
              OR (NEW.target_type = 'academic_level' AND (
                  (p.role = 'student' AND EXISTS (
                      SELECT 1 FROM public.students s
                      WHERE s.profile_id = p.id AND s.academic_level_id = NEW.target_level_id AND s.is_archived = false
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
      AND p.role IN ('teacher', 'student')
      AND (
          NEW.target_class_id IS NULL
          OR (p.role = 'student' AND EXISTS (
              SELECT 1 FROM public.students s
              WHERE s.profile_id = p.id AND s.class_id = NEW.target_class_id AND s.is_archived = false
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

-- 10. Update Dashboard & Chat Contact RPCs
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
        'total_student_accounts', (SELECT count(*) FROM public.profiles WHERE role = 'student' AND is_active = true),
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
                (SELECT c.name
                 FROM public.students st
                 JOIN public.classes c ON c.id = st.class_id
                 WHERE st.profile_id = p.id AND st.is_archived = false
                 LIMIT 1),
                'Élève'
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

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
