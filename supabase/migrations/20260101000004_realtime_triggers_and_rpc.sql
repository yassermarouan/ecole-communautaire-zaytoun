-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 004: Automated Notifications, Realtime, and Dashboard RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Automatic Notification Triggers
-- -----------------------------------------------------------------------------

-- Homework published -> notify parents of students in class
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

CREATE TRIGGER trg_notify_homework_publish
AFTER INSERT OR UPDATE OF status ON public.homework
FOR EACH ROW EXECUTE FUNCTION public.notify_on_homework_publish();

-- Lesson published -> notify parents of students in class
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

CREATE TRIGGER trg_notify_lesson_publish
AFTER INSERT OR UPDATE OF is_published ON public.lessons
FOR EACH ROW EXECUTE FUNCTION public.notify_on_lesson_publish();

-- Homework corrected -> notify parents of student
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

CREATE TRIGGER trg_notify_homework_corrected
AFTER INSERT OR UPDATE OF status ON public.homework_submissions
FOR EACH ROW EXECUTE FUNCTION public.notify_on_homework_corrected();

-- Absence / Late recorded -> notify parents of student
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

CREATE TRIGGER trg_notify_attendance_issue
AFTER INSERT OR UPDATE OF status ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.notify_on_attendance_issue();

-- Grade entered -> notify parents of student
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

CREATE TRIGGER trg_notify_grade_saved
AFTER INSERT ON public.grades
FOR EACH ROW EXECUTE FUNCTION public.notify_on_grade_saved();

-- Announcement published -> notify targeted audience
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

CREATE TRIGGER trg_notify_announcement_publish
AFTER INSERT OR UPDATE OF status ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.notify_on_announcement_publish();

-- School event created -> notify relevant users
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

CREATE TRIGGER trg_notify_school_event
AFTER INSERT ON public.school_events
FOR EACH ROW EXECUTE FUNCTION public.notify_on_school_event();

-- Message received -> notify receiver
CREATE OR REPLACE FUNCTION public.notify_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sender_name TEXT;
BEGIN
    SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = NEW.sender_id;

    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    VALUES (
        NEW.receiver_id,
        'Nouveau message de ' || COALESCE(v_sender_name, 'École Zaytoun'),
        left(NEW.message, 120),
        'message',
        NEW.sender_id
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_message
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.notify_on_message();

-- -----------------------------------------------------------------------------
-- 2. RPCs for Dashboards, Notifications, and Messaging
-- -----------------------------------------------------------------------------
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

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.notifications
    SET is_read = true
    WHERE id = p_notification_id AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = auth.uid() AND is_read = false;
$$;

CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_other_user_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.messages
    SET is_read = true
    WHERE sender_id = p_other_user_id AND receiver_id = auth.uid() AND is_read = false;
$$;

-- Contacts allowed for current user to message (strictly role-scoped)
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

-- -----------------------------------------------------------------------------
-- 3. Supabase Realtime Publications (selective tables as requested)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.homework_submissions;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
    END IF;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END;
$$;
