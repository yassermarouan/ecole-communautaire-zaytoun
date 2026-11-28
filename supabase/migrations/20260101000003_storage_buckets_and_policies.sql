-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 003: Private Storage Buckets & Role-Scoped Access Policies
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('homework-files', 'homework-files', false, 15728640, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('lesson-materials', 'lesson-materials', false, 20971520, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('announcement-images', 'announcement-images', false, 15728640, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('homework-submissions', 'homework-submissions', false, 15728640, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Helper to safely parse first folder segment as UUID without throwing on malformed paths
CREATE OR REPLACE FUNCTION public.try_parse_uuid(p_text TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    RETURN p_text::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

-- -----------------------------------------------------------------------------
-- Bucket 1: homework-files/{class_id}/{homework_id}/{filename}
-- -----------------------------------------------------------------------------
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

CREATE POLICY "homework_files_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'homework-files'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

CREATE POLICY "homework_files_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'homework-files'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

-- -----------------------------------------------------------------------------
-- Bucket 2: lesson-materials/{class_id}/{lesson_id}/{filename}
-- -----------------------------------------------------------------------------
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

CREATE POLICY "lesson_materials_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'lesson-materials'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

CREATE POLICY "lesson_materials_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'lesson-materials'
        AND (
            public.is_admin()
            OR public.teacher_teaches_class(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

-- -----------------------------------------------------------------------------
-- Bucket 3: homework-submissions/{student_id}/{homework_id}/{filename}
-- -----------------------------------------------------------------------------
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

CREATE POLICY "hw_submissions_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.parent_owns_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

CREATE POLICY "hw_submissions_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'homework-submissions'
        AND (
            public.is_admin()
            OR public.parent_owns_student(public.try_parse_uuid((storage.foldername(name))[1]))
        )
    );

-- -----------------------------------------------------------------------------
-- Bucket 4: announcement-images/{announcement_id}/{filename}
-- -----------------------------------------------------------------------------
CREATE POLICY "announcement_images_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'announcement-images'
        AND public.is_active_user()
    );

CREATE POLICY "announcement_images_admin_write" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'announcement-images' AND public.is_admin());

CREATE POLICY "announcement_images_admin_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'announcement-images' AND public.is_admin());
