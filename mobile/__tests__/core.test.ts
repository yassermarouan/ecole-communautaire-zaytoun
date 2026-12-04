import fs from 'node:fs';
import path from 'node:path';
import {
  clearAppCache,
  dedupFetch,
  getCacheSize,
  getCached,
  invalidateCachePrefix,
  patchCached,
  setCached,
} from '../src/lib/cache';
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
  formatStudentClassName,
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

  test('EAS Update est configuré de façon sécurisée pour Android et iOS', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
    const easJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8'));
    const updateCard = fs.readFileSync(
      path.join(mobileRoot, 'src/components/AppUpdateCard.tsx'),
      'utf8'
    );

    expect(appJson.expo.updates?.url).toMatch(/^https:\/\/u\.expo\.dev\//);
    expect(appJson.expo.runtimeVersion).toEqual({ policy: 'appVersion' });
    expect(easJson.build.preview.android.buildType).toBe('apk');
    expect(easJson.build.production.channel).toBe('production');

    expect(updateCard).toContain('Update App');
    expect(updateCard).toContain('Update Now');
    expect(updateCard).toContain('Your app is up to date');
    expect(updateCard).not.toContain('EXPO_TOKEN');
  });
});

describe('Cache et déduplication des requêtes', () => {
  beforeEach(() => {
    clearAppCache();
  });

  test('dedupFetch partage une seule promesse pour les requêtes simultanées', async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { ok: true };
    };

    const [a, b, c] = await Promise.all([
      dedupFetch('test:key', fetcher),
      dedupFetch('test:key', fetcher),
      dedupFetch('test:key', fetcher),
    ]);

    expect(calls).toBe(1);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(c).toEqual({ ok: true });

    await dedupFetch('test:key', fetcher);
    expect(calls).toBe(2);
  });

  test('invalidateCachePrefix supprime uniquement les clés correspondantes', () => {
    setCached('admin:classes', [1, 2]);
    setCached('admin:subjects', [3]);
    setCached('shared:school_info', { id: 1 });

    invalidateCachePrefix('admin:');

    expect(getCached('admin:classes')).toBeUndefined();
    expect(getCached('admin:subjects')).toBeUndefined();
    expect(getCached('shared:school_info')).toEqual({ id: 1 });
  });

  test('patchCached met à jour en place sans refetch et le cache reste borné (LRU)', () => {
    setCached('shared:chat_contacts', [
      { id: 'u1', full_name: 'Prof', role: 'teacher', subtitle: 'Math', unread_count: 2 },
    ]);

    patchCached<{ id: string; unread_count: number }[]>('shared:chat_contacts', (list) =>
      list.map((c) => (c.id === 'u1' ? { ...c, unread_count: 0 } : c))
    );
    expect(getCached<{ id: string; unread_count: number }[]>('shared:chat_contacts')?.[0].unread_count).toBe(0);

    for (let i = 0; i < 80; i += 1) {
      setCached(`item:${i}`, i);
    }
    expect(getCacheSize()).toBeLessThanOrEqual(60);
    expect(getCached('item:0')).toBeUndefined();
    expect(getCached('item:79')).toBe(79);
  });
});

describe('Intégration Excel & Sécurité du premier accès', () => {
  const repoRoot = path.resolve(__dirname, '../..');

  test('La migration 008 définit les champs parent/élève et forced password change', () => {
    const m8 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000008_excel_parent_student_import.sql'),
      'utf8'
    );
    expect(m8).toContain("parent_type TEXT CHECK (parent_type IN ('mother', 'father'))");
    expect(m8).toContain('must_change_password BOOLEAN NOT NULL DEFAULT false');
    expect(m8).toContain('original_class_code TEXT');
    expect(m8).toContain('missing_parent_info BOOLEAN NOT NULL DEFAULT false');
    expect(m8).toContain('CREATE OR REPLACE FUNCTION public.complete_first_password_change()');

    const m9 = fs.readFileSync(
      path.join(repoRoot, 'supabase/migrations/20260101000009_rename_classes_apg.sql'),
      'utf8'
    );
    expect(m9).toContain("'APG-'");
  });

  test('formatStudentClassName évite les doublons APG et gère les valeurs nulles', () => {
    expect(formatStudentClassName('1APG-1', '1APG-1')).toBe('1APG-1');
    expect(formatStudentClassName('1APG-1', null)).toBe('1APG-1');
    expect(formatStudentClassName(null, '3APG-2')).toBe('3APG-2');
    expect(formatStudentClassName(null, null)).toBe('Sans classe');
  });

  test('Aucun mot de passe par défaut en clair dans le code mobile', () => {
    const mobileSrc = path.join(repoRoot, 'mobile', 'src');
    const mobileApp = path.join(repoRoot, 'mobile', 'app');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: fs.Dirent) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
      );

    for (const file of [...walk(mobileSrc), ...walk(mobileApp)]) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/zaytoun1234/i);
    }
  });
});
