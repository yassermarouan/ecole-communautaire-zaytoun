import fs from 'node:fs';
import path from 'node:path';
import {
  ATTENDANCE_STATUS_LABELS,
  DAY_OF_WEEK_LABELS,
  EVENT_TYPE_LABELS,
  HOMEWORK_STATUS_LABELS,
  LESSON_CATEGORY_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  ROLE_LABELS,
  SUBMISSION_STATUS_LABELS,
  TARGET_TYPE_LABELS,
  formatDateFr,
} from '../src/lib/format';

describe('Formatage et libellés français', () => {
  test('Libellés de rôles et statuts', () => {
    expect(ROLE_LABELS.admin).toBe('Administrateur');
    expect(ROLE_LABELS.teacher).toBe('Enseignant');
    expect(ROLE_LABELS.parent).toBe('Parent');

    expect(TARGET_TYPE_LABELS.all_parents).toBe('Tous les parents');

    expect(SUBMISSION_STATUS_LABELS.a_faire).toBe('À faire');
    expect(SUBMISSION_STATUS_LABELS.en_cours).toBe('En cours');
    expect(SUBMISSION_STATUS_LABELS.remis).toBe('Remis');
    expect(SUBMISSION_STATUS_LABELS.corrige).toBe('Corrigé');

    expect(ATTENDANCE_STATUS_LABELS.present).toBe('Présent');
    expect(ATTENDANCE_STATUS_LABELS.absent).toBe('Absent');
    expect(ATTENDANCE_STATUS_LABELS.en_retard).toBe('En retard');

    expect(HOMEWORK_STATUS_LABELS.publie).toBe('Publié');
    expect(LESSON_CATEGORY_LABELS.revision).toBe('Exercice de révision');
    expect(EVENT_TYPE_LABELS.vacances).toBe('Vacances scolaires');
    expect(DAY_OF_WEEK_LABELS[1]).toBe('Lundi');
    expect(REQUEST_TYPE_LABELS.fournitures).toBe('Fournitures scolaires');
    expect(REQUEST_STATUS_LABELS.resolu).toBe('Résolu');
  });

  test('Formatage de date en français', () => {
    expect(formatDateFr('2026-09-15T10:00:00Z')).toMatch(/15\/09\/2026/);
    expect(formatDateFr(null)).toBe('—');
  });
});

describe('Sécurité & Intégrité des migrations SQL', () => {
  const repoRoot = path.resolve(__dirname, '../..');

  test('Aucune clé service_role dans le code mobile', () => {
    const mobileSrc = path.join(repoRoot, 'mobile', 'src');
    const mobileApp = path.join(repoRoot, 'mobile', 'app');

    const walk = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((e: fs.Dirent) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
      );
    };

    const files = [...walk(mobileSrc), ...walk(mobileApp)];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    }
  });

  test('Les migrations SQL contiennent les 6 niveaux primaires, RLS parent et les 5 buckets privés', () => {
    const m1 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000001_initial_schema.sql'),
      'utf8'
    );
    const m2 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000002_rls_and_helpers.sql'),
      'utf8'
    );
    const m3 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000003_storage_buckets_and_policies.sql'),
      'utf8'
    );
    const m7 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000007_parent_panel_profiles_timetable_requests.sql'),
      'utf8'
    );
    expect(m7).toContain('CREATE POLICY "students_parent_select"');
    expect(m7).toContain('CREATE POLICY "grades_parent_select"');
    expect(m7).toContain('CREATE POLICY "timetable_parent_select"');
    expect(m7).toContain('CREATE POLICY "teacher_requests_parent_select"');
    expect(m7).toContain("'avatars'");

    for (let i = 1; i <= 6; i++) {
      expect(m1).toContain(`${i}ère année primaire`.replace('2ère', '2ème').replace('3ère', '3ème').replace('4ère', '4ème').replace('5ère', '5ème').replace('6ère', '6ème'));
    }
    expect(m1).toContain('CONSTRAINT attendance_unique_student_date UNIQUE (student_id, attendance_date)');
    expect(m2).toContain('ALTER TABLE public.students ENABLE ROW LEVEL SECURITY');
    expect(m2).toContain('ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY');
    expect(m2).toContain('ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY');
    expect(m3).toContain("'homework-files', 'homework-files', false");
    expect(m3).toContain("'lesson-materials', 'lesson-materials', false");
    expect(m3).toContain("'homework-submissions', 'homework-submissions', false");
    expect(m3).toContain("'announcement-images', 'announcement-images', false");
  });
});
