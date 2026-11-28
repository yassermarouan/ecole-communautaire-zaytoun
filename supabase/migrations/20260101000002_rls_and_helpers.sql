-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 002: Non-recursive Helper Functions & Row Level Security (RLS)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(public.current_user_role() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION public.current_teacher_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT t.id
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    WHERE t.profile_id = auth.uid() AND p.is_active = true AND p.role = 'teacher'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.teacher_teaches_class(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.teacher_assignments ta
        WHERE ta.teacher_id = public.current_teacher_id()
          AND ta.class_id = p_class_id
    );
$$;

CREATE OR REPLACE FUNCTION public.teacher_teaches_class_subject(p_class_id UUID, p_subject_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.teacher_assignments ta
        WHERE ta.teacher_id = public.current_teacher_id()
          AND ta.class_id = p_class_id
          AND ta.subject_id = p_subject_id
    );
$$;

CREATE OR REPLACE FUNCTION public.teacher_teaches_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.teacher_assignments ta ON ta.class_id = s.class_id
        WHERE s.id = p_student_id
          AND s.is_archived = false
          AND ta.teacher_id = public.current_teacher_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.parent_owns_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.parent_students ps
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE ps.parent_id = auth.uid()
          AND ps.student_id = p_student_id
          AND p.is_active = true
          AND p.role = 'parent'
    );
$$;

CREATE OR REPLACE FUNCTION public.parent_has_child_in_class(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.parent_students ps
        JOIN public.students s ON s.id = ps.student_id
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE ps.parent_id = auth.uid()
          AND s.class_id = p_class_id
          AND s.is_archived = false
          AND p.is_active = true
          AND p.role = 'parent'
    );
$$;

CREATE OR REPLACE FUNCTION public.parent_has_child_in_level(p_level_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.parent_students ps
        JOIN public.students s ON s.id = ps.student_id
        JOIN public.profiles p ON p.id = ps.parent_id
        WHERE ps.parent_id = auth.uid()
          AND s.academic_level_id = p_level_id
          AND s.is_archived = false
          AND p.is_active = true
          AND p.role = 'parent'
    );
$$;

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
            -- Active teachers can see admin profiles and parents of their students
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
            -- Active parents can see admin profiles and teachers of their children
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
                -- Teacher -> Admin or Parent of assigned student
                public.current_user_role() = 'teacher'
                AND public.can_view_profile(p_receiver_id)
            )
            OR (
                -- Parent -> Admin or Teacher of own child
                public.current_user_role() = 'parent'
                AND public.can_view_profile(p_receiver_id)
            )
        );
$$;

-- -----------------------------------------------------------------------------
-- Enable RLS on ALL tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
CREATE POLICY "profiles_select" ON public.profiles
    FOR SELECT USING (public.can_view_profile(id));

CREATE POLICY "profiles_update_own_push" ON public.profiles
    FOR UPDATE USING (id = auth.uid() AND is_active = true)
    WITH CHECK (
        id = auth.uid()
        AND role = public.current_user_role()
        AND is_active = true
    );

CREATE POLICY "profiles_admin_all" ON public.profiles
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. academic_levels
-- -----------------------------------------------------------------------------
CREATE POLICY "academic_levels_select_active" ON public.academic_levels
    FOR SELECT USING (public.is_active_user());

CREATE POLICY "academic_levels_admin_all" ON public.academic_levels
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. classes
-- -----------------------------------------------------------------------------
CREATE POLICY "classes_admin_all" ON public.classes
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "classes_teacher_select" ON public.classes
    FOR SELECT USING (public.teacher_teaches_class(id));

CREATE POLICY "classes_parent_select" ON public.classes
    FOR SELECT USING (public.parent_has_child_in_class(id));

-- -----------------------------------------------------------------------------
-- 4. students
-- -----------------------------------------------------------------------------
CREATE POLICY "students_admin_all" ON public.students
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "students_teacher_select" ON public.students
    FOR SELECT USING (
        is_archived = false AND public.teacher_teaches_class(class_id)
    );

CREATE POLICY "students_parent_select" ON public.students
    FOR SELECT USING (
        is_archived = false AND public.parent_owns_student(id)
    );

-- -----------------------------------------------------------------------------
-- 5. parent_students
-- -----------------------------------------------------------------------------
CREATE POLICY "parent_students_admin_all" ON public.parent_students
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "parent_students_parent_select" ON public.parent_students
    FOR SELECT USING (parent_id = auth.uid() AND public.is_active_user());

CREATE POLICY "parent_students_teacher_select" ON public.parent_students
    FOR SELECT USING (public.teacher_teaches_student(student_id));

-- -----------------------------------------------------------------------------
-- 6. teachers
-- -----------------------------------------------------------------------------
CREATE POLICY "teachers_admin_all" ON public.teachers
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "teachers_own_select" ON public.teachers
    FOR SELECT USING (profile_id = auth.uid() AND public.is_active_user());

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

-- -----------------------------------------------------------------------------
-- 7. subjects
-- -----------------------------------------------------------------------------
CREATE POLICY "subjects_admin_all" ON public.subjects
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "subjects_active_select" ON public.subjects
    FOR SELECT USING (public.is_active_user());

-- -----------------------------------------------------------------------------
-- 8. teacher_assignments
-- -----------------------------------------------------------------------------
CREATE POLICY "ta_admin_all" ON public.teacher_assignments
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "ta_teacher_select" ON public.teacher_assignments
    FOR SELECT USING (teacher_id = public.current_teacher_id());

CREATE POLICY "ta_parent_select" ON public.teacher_assignments
    FOR SELECT USING (public.parent_has_child_in_class(class_id));

-- -----------------------------------------------------------------------------
-- 9. homework
-- -----------------------------------------------------------------------------
CREATE POLICY "homework_admin_all" ON public.homework
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "homework_teacher_select" ON public.homework
    FOR SELECT USING (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_class(class_id)
    );

CREATE POLICY "homework_teacher_insert" ON public.homework
    FOR INSERT WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_class_subject(class_id, subject_id)
    );

CREATE POLICY "homework_teacher_update" ON public.homework
    FOR UPDATE USING (teacher_id = public.current_teacher_id())
    WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_class_subject(class_id, subject_id)
    );

CREATE POLICY "homework_teacher_delete" ON public.homework
    FOR DELETE USING (teacher_id = public.current_teacher_id());

CREATE POLICY "homework_parent_select" ON public.homework
    FOR SELECT USING (
        status = 'publie'
        AND public.parent_has_child_in_class(class_id)
    );

-- -----------------------------------------------------------------------------
-- 10. homework_submissions
-- -----------------------------------------------------------------------------
CREATE POLICY "hw_sub_admin_all" ON public.homework_submissions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "hw_sub_teacher_select" ON public.homework_submissions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.homework h
            WHERE h.id = homework_submissions.homework_id
              AND h.teacher_id = public.current_teacher_id()
        )
    );

CREATE POLICY "hw_sub_teacher_update" ON public.homework_submissions
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM public.homework h
            WHERE h.id = homework_submissions.homework_id
              AND h.teacher_id = public.current_teacher_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.homework h
            WHERE h.id = homework_submissions.homework_id
              AND h.teacher_id = public.current_teacher_id()
        )
    );

CREATE POLICY "hw_sub_teacher_insert" ON public.homework_submissions
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.homework h
            WHERE h.id = homework_submissions.homework_id
              AND h.teacher_id = public.current_teacher_id()
        )
    );

CREATE POLICY "hw_sub_parent_select" ON public.homework_submissions
    FOR SELECT USING (public.parent_owns_student(student_id));

CREATE POLICY "hw_sub_parent_insert" ON public.homework_submissions
    FOR INSERT WITH CHECK (
        public.parent_owns_student(student_id)
        AND submitted_by_parent_id = auth.uid()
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
        AND submitted_by_parent_id = auth.uid()
        AND status IN ('a_faire', 'en_cours', 'remis')
    );

-- -----------------------------------------------------------------------------
-- 11. lessons
-- -----------------------------------------------------------------------------
CREATE POLICY "lessons_admin_all" ON public.lessons
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "lessons_teacher_all" ON public.lessons
    FOR ALL USING (teacher_id = public.current_teacher_id())
    WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_class_subject(class_id, subject_id)
    );

CREATE POLICY "lessons_parent_select" ON public.lessons
    FOR SELECT USING (
        is_published = true
        AND public.parent_has_child_in_class(class_id)
    );

-- -----------------------------------------------------------------------------
-- 12. learning_materials
-- -----------------------------------------------------------------------------
CREATE POLICY "materials_admin_all" ON public.learning_materials
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "materials_teacher_all" ON public.learning_materials
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.lessons l
            WHERE l.id = learning_materials.lesson_id
              AND l.teacher_id = public.current_teacher_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.lessons l
            WHERE l.id = learning_materials.lesson_id
              AND l.teacher_id = public.current_teacher_id()
        )
    );

CREATE POLICY "materials_parent_select" ON public.learning_materials
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.lessons l
            WHERE l.id = learning_materials.lesson_id
              AND l.is_published = true
              AND public.parent_has_child_in_class(l.class_id)
        )
    );

-- -----------------------------------------------------------------------------
-- 13. attendance
-- -----------------------------------------------------------------------------
CREATE POLICY "attendance_admin_all" ON public.attendance
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "attendance_teacher_all" ON public.attendance
    FOR ALL USING (
        public.teacher_teaches_class(class_id)
        AND teacher_id = public.current_teacher_id()
    )
    WITH CHECK (
        public.teacher_teaches_class(class_id)
        AND teacher_id = public.current_teacher_id()
        AND EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = attendance.student_id
              AND s.class_id = attendance.class_id
              AND s.is_archived = false
        )
    );

CREATE POLICY "attendance_teacher_select_class" ON public.attendance
    FOR SELECT USING (public.teacher_teaches_class(class_id));

CREATE POLICY "attendance_parent_select" ON public.attendance
    FOR SELECT USING (public.parent_owns_student(student_id));

-- -----------------------------------------------------------------------------
-- 14. evaluations & grades
-- -----------------------------------------------------------------------------
CREATE POLICY "evaluations_admin_all" ON public.evaluations
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "evaluations_teacher_all" ON public.evaluations
    FOR ALL USING (teacher_id = public.current_teacher_id())
    WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_class_subject(class_id, subject_id)
    );

CREATE POLICY "evaluations_parent_select" ON public.evaluations
    FOR SELECT USING (public.parent_has_child_in_class(class_id));

CREATE POLICY "grades_admin_all" ON public.grades
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "grades_teacher_all" ON public.grades
    FOR ALL USING (teacher_id = public.current_teacher_id())
    WITH CHECK (
        teacher_id = public.current_teacher_id()
        AND public.teacher_teaches_student(student_id)
    );

CREATE POLICY "grades_parent_select" ON public.grades
    FOR SELECT USING (public.parent_owns_student(student_id));

-- -----------------------------------------------------------------------------
-- 15. announcements
-- -----------------------------------------------------------------------------
CREATE POLICY "announcements_admin_all" ON public.announcements
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "announcements_teacher_select" ON public.announcements
    FOR SELECT USING (
        status = 'publie'
        AND public.current_user_role() = 'teacher'
        AND (
            target_type IN ('all', 'all_teachers')
            OR (target_type = 'class' AND public.teacher_teaches_class(target_class_id))
            OR (target_type = 'academic_level' AND EXISTS (
                SELECT 1
                FROM public.teacher_assignments ta
                JOIN public.classes c ON c.id = ta.class_id
                WHERE ta.teacher_id = public.current_teacher_id()
                  AND c.academic_level_id = announcements.target_level_id
            ))
        )
    );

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

-- -----------------------------------------------------------------------------
-- 16. notifications
-- -----------------------------------------------------------------------------
CREATE POLICY "notifications_admin_all" ON public.notifications
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "notifications_own_select" ON public.notifications
    FOR SELECT USING (user_id = auth.uid() AND public.is_active_user());

CREATE POLICY "notifications_own_update" ON public.notifications
    FOR UPDATE USING (user_id = auth.uid() AND public.is_active_user())
    WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 17. messages
-- -----------------------------------------------------------------------------
CREATE POLICY "messages_admin_select" ON public.messages
    FOR SELECT USING (public.is_admin());

CREATE POLICY "messages_participant_select" ON public.messages
    FOR SELECT USING (
        public.is_active_user()
        AND (sender_id = auth.uid() OR receiver_id = auth.uid())
    );

CREATE POLICY "messages_insert_authorized" ON public.messages
    FOR INSERT WITH CHECK (
        sender_id = auth.uid()
        AND public.can_message_user(receiver_id)
    );

CREATE POLICY "messages_receiver_mark_read" ON public.messages
    FOR UPDATE USING (receiver_id = auth.uid() AND public.is_active_user())
    WITH CHECK (receiver_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 18. school_events
-- -----------------------------------------------------------------------------
CREATE POLICY "school_events_admin_all" ON public.school_events
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "school_events_teacher_select" ON public.school_events
    FOR SELECT USING (
        public.current_user_role() = 'teacher'
        AND (target_class_id IS NULL OR public.teacher_teaches_class(target_class_id))
    );

CREATE POLICY "school_events_parent_select" ON public.school_events
    FOR SELECT USING (
        public.current_user_role() = 'parent'
        AND (target_class_id IS NULL OR public.parent_has_child_in_class(target_class_id))
    );

-- -----------------------------------------------------------------------------
-- 19. password_reset_requests (admin only)
-- -----------------------------------------------------------------------------
CREATE POLICY "pwd_reset_admin_all" ON public.password_reset_requests
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
