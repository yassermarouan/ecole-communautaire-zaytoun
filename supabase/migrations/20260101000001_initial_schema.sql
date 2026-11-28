-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN (المدرسة الجماعاتية الزيتون)
-- Migration 001: Core Schema, Constraints, Indexes, and Academic Levels
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Profiles (linked 1:1 to auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'parent')),
    phone TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    push_token TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT profiles_username_format CHECK (char_length(trim(username)) >= 3)
);

-- Case-insensitive unique username
CREATE UNIQUE INDEX idx_profiles_username_lower ON public.profiles (lower(trim(username)));
CREATE INDEX idx_profiles_role ON public.profiles (role);
CREATE INDEX idx_profiles_active ON public.profiles (is_active);

-- -----------------------------------------------------------------------------
-- 2. Academic Levels (1ère à 6ème année primaire)
-- -----------------------------------------------------------------------------
CREATE TABLE public.academic_levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    level_number INTEGER NOT NULL UNIQUE CHECK (level_number BETWEEN 1 AND 6),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.academic_levels (name, level_number) VALUES
    ('1ère année primaire', 1),
    ('2ème année primaire', 2),
    ('3ème année primaire', 3),
    ('4ème année primaire', 4),
    ('5ème année primaire', 5),
    ('6ème année primaire', 6)
ON CONFLICT (level_number) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Classes
-- -----------------------------------------------------------------------------
CREATE TABLE public.classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    academic_level_id UUID NOT NULL REFERENCES public.academic_levels(id) ON DELETE RESTRICT,
    school_year TEXT NOT NULL DEFAULT '2026-2027',
    capacity INTEGER NOT NULL DEFAULT 30 CHECK (capacity > 0 AND capacity <= 60),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, school_year)
);

CREATE INDEX idx_classes_level ON public.classes (academic_level_id);

-- -----------------------------------------------------------------------------
-- 4. Students
-- -----------------------------------------------------------------------------
CREATE TABLE public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_number TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    date_of_birth DATE NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
    class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
    academic_level_id UUID NOT NULL REFERENCES public.academic_levels(id) ON DELETE RESTRICT,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_students_class ON public.students (class_id);
CREATE INDEX idx_students_level ON public.students (academic_level_id);
CREATE INDEX idx_students_archived ON public.students (is_archived);

-- -----------------------------------------------------------------------------
-- 5. Parent <-> Student Relationships (M:N)
-- -----------------------------------------------------------------------------
CREATE TABLE public.parent_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    relationship TEXT NOT NULL DEFAULT 'Parent' CHECK (relationship IN ('Père', 'Mère', 'Tuteur légal', 'Parent')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (parent_id, student_id)
);

CREATE INDEX idx_parent_students_parent ON public.parent_students (parent_id);
CREATE INDEX idx_parent_students_student ON public.parent_students (student_id);

-- -----------------------------------------------------------------------------
-- 6. Teachers
-- -----------------------------------------------------------------------------
CREATE TABLE public.teachers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    phone TEXT,
    specialty TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_teachers_profile ON public.teachers (profile_id);

-- -----------------------------------------------------------------------------
-- 7. Subjects
-- -----------------------------------------------------------------------------
CREATE TABLE public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    academic_level_id UUID NOT NULL REFERENCES public.academic_levels(id) ON DELETE CASCADE,
    code TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, academic_level_id)
);

CREATE INDEX idx_subjects_level ON public.subjects (academic_level_id);

-- -----------------------------------------------------------------------------
-- 8. Teacher Assignments (Teacher <-> Subject <-> Class)
-- -----------------------------------------------------------------------------
CREATE TABLE public.teacher_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (teacher_id, subject_id, class_id)
);

CREATE INDEX idx_ta_teacher ON public.teacher_assignments (teacher_id);
CREATE INDEX idx_ta_class ON public.teacher_assignments (class_id);
CREATE INDEX idx_ta_subject ON public.teacher_assignments (subject_id);

-- -----------------------------------------------------------------------------
-- 9. Homework
-- -----------------------------------------------------------------------------
CREATE TABLE public.homework (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    instructions TEXT,
    hints TEXT,
    difficulty_level TEXT CHECK (difficulty_level IN ('facile', 'moyen', 'difficile')),
    attachment_path TEXT,
    attachment_name TEXT,
    submission_enabled BOOLEAN NOT NULL DEFAULT true,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    published_at TIMESTAMPTZ,
    deadline TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'publie' CHECK (status IN ('brouillon', 'publie', 'archive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_homework_class ON public.homework (class_id);
CREATE INDEX idx_homework_teacher ON public.homework (teacher_id);
CREATE INDEX idx_homework_status ON public.homework (status);
CREATE INDEX idx_homework_deadline ON public.homework (deadline);

-- -----------------------------------------------------------------------------
-- 10. Homework Submissions
-- -----------------------------------------------------------------------------
CREATE TABLE public.homework_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    homework_id UUID NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    submitted_by_parent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    submission_text TEXT,
    attachment_url TEXT,
    status TEXT NOT NULL DEFAULT 'a_faire' CHECK (status IN ('a_faire', 'en_cours', 'remis', 'corrige')),
    teacher_feedback TEXT,
    grade NUMERIC(5,2) CHECK (grade IS NULL OR (grade >= 0 AND grade <= 20)),
    submitted_at TIMESTAMPTZ,
    corrected_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (homework_id, student_id)
);

CREATE INDEX idx_hw_sub_homework ON public.homework_submissions (homework_id);
CREATE INDEX idx_hw_sub_student ON public.homework_submissions (student_id);

-- -----------------------------------------------------------------------------
-- 11. Lessons & Educational Materials (includes revision, activities, eval prep)
-- -----------------------------------------------------------------------------
CREATE TABLE public.lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    content TEXT,
    category TEXT NOT NULL DEFAULT 'lecon' CHECK (category IN ('lecon', 'revision', 'activite', 'preparation')),
    exercises TEXT,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    is_published BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_lessons_class ON public.lessons (class_id);
CREATE INDEX idx_lessons_subject ON public.lessons (subject_id);
CREATE INDEX idx_lessons_teacher ON public.lessons (teacher_id);

CREATE TABLE public.learning_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    file_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_materials_lesson ON public.learning_materials (lesson_id);

-- -----------------------------------------------------------------------------
-- 12. Attendance
-- -----------------------------------------------------------------------------
CREATE TABLE public.attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'en_retard')),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT attendance_unique_student_date UNIQUE (student_id, attendance_date)
);

CREATE INDEX idx_attendance_class_date ON public.attendance (class_id, attendance_date);
CREATE INDEX idx_attendance_student ON public.attendance (student_id);

-- -----------------------------------------------------------------------------
-- 13. Evaluations & Grades
-- -----------------------------------------------------------------------------
CREATE TABLE public.evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    evaluation_date DATE NOT NULL,
    max_score NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (max_score > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_evaluations_class ON public.evaluations (class_id);
CREATE INDEX idx_evaluations_teacher ON public.evaluations (teacher_id);

CREATE TABLE public.grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    evaluation_id UUID NOT NULL REFERENCES public.evaluations(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    grade NUMERIC(5,2) NOT NULL CHECK (grade >= 0 AND grade <= 100),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (student_id, evaluation_id)
);

CREATE INDEX idx_grades_student ON public.grades (student_id);
CREATE INDEX idx_grades_evaluation ON public.grades (evaluation_id);

-- -----------------------------------------------------------------------------
-- 14. Announcements
-- -----------------------------------------------------------------------------
CREATE TABLE public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    image_path TEXT,
    attachment_path TEXT,
    attachment_name TEXT,
    target_type TEXT NOT NULL CHECK (target_type IN ('all_parents', 'all_teachers', 'all', 'class', 'academic_level')),
    target_class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
    target_level_id UUID REFERENCES public.academic_levels(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'publie' CHECK (status IN ('brouillon', 'publie', 'archive')),
    published_at TIMESTAMPTZ,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT announcements_target_check CHECK (
        (target_type = 'class' AND target_class_id IS NOT NULL) OR
        (target_type = 'academic_level' AND target_level_id IS NOT NULL) OR
        (target_type IN ('all_parents', 'all_teachers', 'all'))
    )
);

CREATE INDEX idx_announcements_status ON public.announcements (status, published_at DESC);

-- -----------------------------------------------------------------------------
-- 15. Notifications
-- -----------------------------------------------------------------------------
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('homework', 'homework_correction', 'lesson', 'grade', 'attendance', 'announcement', 'event', 'message', 'system')),
    related_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications (user_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 16. Messages
-- -----------------------------------------------------------------------------
CREATE TABLE public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    message TEXT NOT NULL CHECK (char_length(trim(message)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_read BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_messages_participants ON public.messages (sender_id, receiver_id, created_at DESC);
CREATE INDEX idx_messages_receiver_unread ON public.messages (receiver_id, is_read);

-- -----------------------------------------------------------------------------
-- 17. School Calendar & Events
-- -----------------------------------------------------------------------------
CREATE TABLE public.school_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    event_type TEXT NOT NULL DEFAULT 'evenement' CHECK (event_type IN ('vacances', 'reunion', 'evenement', 'examen', 'autre')),
    event_date DATE NOT NULL,
    end_date DATE,
    target_class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_school_events_date ON public.school_events (event_date);

-- -----------------------------------------------------------------------------
-- 18. Password Reset Requests (Admin-mediated recovery for non-email accounts)
-- -----------------------------------------------------------------------------
CREATE TABLE public.password_reset_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente', 'traite')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_pwd_reset_status ON public.password_reset_requests (status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 19. Updated_at trigger helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_classes_updated_at BEFORE UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_students_updated_at BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_teachers_updated_at BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_homework_updated_at BEFORE UPDATE ON public.homework FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_hw_sub_updated_at BEFORE UPDATE ON public.homework_submissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_lessons_updated_at BEFORE UPDATE ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_updated_at BEFORE UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_grades_updated_at BEFORE UPDATE ON public.grades FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_announcements_updated_at BEFORE UPDATE ON public.announcements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
