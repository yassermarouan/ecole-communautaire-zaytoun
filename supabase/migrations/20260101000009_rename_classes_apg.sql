-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Migration 009: Rename Classes to APG Codes (1APG-1 .. 6APG-2)
-- =============================================================================

UPDATE public.classes AS c
SET name = al.level_number || 'APG-' || CASE
        WHEN right(trim(c.name), 1) = 'A' THEN '1'
        ELSE '2'
    END,
    updated_at = now()
FROM public.academic_levels AS al
WHERE c.academic_level_id = al.id
  AND right(trim(c.name), 2) IN (' A', ' B')
  AND NOT EXISTS (
      SELECT 1
      FROM public.classes AS existing
      WHERE existing.school_year = c.school_year
        AND existing.name = al.level_number || 'APG-' || CASE
            WHEN right(trim(c.name), 1) = 'A' THEN '1'
            ELSE '2'
        END
  );

INSERT INTO public.classes (name, academic_level_id, school_year, capacity)
SELECT
    al.level_number || 'APG-' || sec.section_num,
    al.id,
    '2026-2027',
    40
FROM public.academic_levels al
CROSS JOIN (VALUES ('1'), ('2')) AS sec(section_num)
ON CONFLICT (name, school_year) DO UPDATE
SET capacity = GREATEST(public.classes.capacity, EXCLUDED.capacity);
