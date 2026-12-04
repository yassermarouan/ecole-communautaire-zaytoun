-- =============================================================================
-- ECOLE COMMUNAUTAIRE ZAYTOUN
-- Initial Academic Structure Seed (Classes & Moroccan Primary Curriculum)
-- =============================================================================

-- Create classes for each of the 6 academic levels (2026-2027)
INSERT INTO public.classes (name, academic_level_id, school_year, capacity)
SELECT c_name, al.id, '2026-2027', 28
FROM public.academic_levels al
CROSS JOIN (VALUES ('1'), ('2')) AS sections(sec)
CROSS JOIN LATERAL (SELECT al.level_number || 'APG-' || sections.sec AS c_name) sub
ON CONFLICT (name, school_year) DO NOTHING;

-- Insert standard Moroccan primary subjects per level
INSERT INTO public.subjects (name, academic_level_id, code)
SELECT subj.name, al.id, subj.code
FROM public.academic_levels al
CROSS JOIN (VALUES
    ('Langue arabe', 'AR'),
    ('Langue française', 'FR'),
    ('Mathématiques', 'MATH'),
    ('Éveil scientifique', 'SCI'),
    ('Éducation islamique', 'EI'),
    ('Éducation artistique', 'ART')
) AS subj(name, code)
ON CONFLICT (name, academic_level_id) DO NOTHING;

-- Add Histoire-Géographie & Éducation civique for 4ème, 5ème, 6ème année primaire
INSERT INTO public.subjects (name, academic_level_id, code)
SELECT 'Histoire-Géographie', al.id, 'HG'
FROM public.academic_levels al
WHERE al.level_number >= 4
ON CONFLICT (name, academic_level_id) DO NOTHING;
