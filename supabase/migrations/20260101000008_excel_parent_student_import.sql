-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 008: Excel Parent/Student Integration, Parent Metadata,
--                First-Login Password Flag & Original Class Preservation
-- =============================================================================

-- 1. Extend profiles with parent metadata, review flags & first-login password requirement
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS parent_type TEXT CHECK (parent_type IN ('mother', 'father')),
    ADD COLUMN IF NOT EXISTS full_name_fr TEXT,
    ADD COLUMN IF NOT EXISTS cin TEXT,
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS occupation TEXT,
    ADD COLUMN IF NOT EXISTS external_parent_code TEXT,
    ADD COLUMN IF NOT EXISTS other_parent_info TEXT,
    ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS review_notes TEXT,
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_external_parent_code
    ON public.profiles (external_parent_code)
    WHERE external_parent_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_parent_type
    ON public.profiles (parent_type)
    WHERE role = 'parent';

CREATE INDEX IF NOT EXISTS idx_profiles_cin
    ON public.profiles (cin)
    WHERE cin IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_needs_review
    ON public.profiles (needs_review)
    WHERE needs_review = true;

-- 2. Extend students for Excel identifiers, original class tracking, missing parent & review flags
ALTER TABLE public.students
    ALTER COLUMN date_of_birth DROP NOT NULL,
    ALTER COLUMN gender DROP NOT NULL;

ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS internal_code TEXT,
    ADD COLUMN IF NOT EXISTS first_name_ar TEXT,
    ADD COLUMN IF NOT EXISTS last_name_ar TEXT,
    ADD COLUMN IF NOT EXISTS original_level_name TEXT,
    ADD COLUMN IF NOT EXISTS original_class_code TEXT,
    ADD COLUMN IF NOT EXISTS original_class_number INTEGER,
    ADD COLUMN IF NOT EXISTS guardianship_type TEXT,
    ADD COLUMN IF NOT EXISTS missing_parent_info BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS needs_manual_review BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS manual_review_notes TEXT,
    ADD COLUMN IF NOT EXISTS source_file TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_internal_code
    ON public.students (internal_code)
    WHERE internal_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_massar_code
    ON public.students (massar_code)
    WHERE massar_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_missing_parent
    ON public.students (missing_parent_info)
    WHERE missing_parent_info = true;

CREATE INDEX IF NOT EXISTS idx_students_needs_manual_review
    ON public.students (needs_manual_review)
    WHERE needs_manual_review = true;

-- 3. Ensure all 12 classes (Levels 1-6 x Classes A/B) exist for 2026-2027 with adequate capacity
UPDATE public.classes
SET capacity = GREATEST(capacity, 40)
WHERE school_year = '2026-2027';

INSERT INTO public.classes (name, academic_level_id, school_year, capacity)
SELECT
    al.name || ' ' || sec.section,
    al.id,
    '2026-2027',
    40
FROM public.academic_levels al
CROSS JOIN (VALUES ('A'), ('B')) AS sec(section)
ON CONFLICT (name, school_year) DO UPDATE
SET capacity = GREATEST(public.classes.capacity, EXCLUDED.capacity);

-- 4. RPC for clearing forced first-login password flag once user updates password
CREATE OR REPLACE FUNCTION public.complete_first_password_change()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    UPDATE public.profiles
    SET must_change_password = false,
        updated_at = now()
    WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_first_password_change() TO authenticated;
