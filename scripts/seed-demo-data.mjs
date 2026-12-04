#!/usr/bin/env node
/**
 * Script de jeu de données de démonstration réaliste pour École Communautaire Zaytoun.
 * Crée des comptes de test (admin, enseignants, élèves), des classes, des affectations,
 * des devoirs, des leçons, des présences, des notes, des annonces et des événements.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-demo-data.mjs
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Erreur: SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis.');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function ensureUser({ username, password, fullName, role, phone, specialty }) {
  const { data: existing } = await admin
    .from('profiles')
    .select('id')
    .ilike('username', username)
    .maybeSingle();

  if (existing) return existing.id;

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: `${username}.demo@internal.ecolezaytoun.ma`,
    password,
    email_confirm: true,
    user_metadata: { username, full_name: fullName, role },
  });
  if (authErr || !authData?.user) throw authErr;

  const userId = authData.user.id;
  await admin.from('profiles').insert({
    id: userId,
    username,
    full_name: fullName,
    role,
    phone,
    is_active: true,
  });

  if (role === 'teacher') {
    await admin.from('teachers').insert({
      profile_id: userId,
      phone,
      specialty,
    });
  }
  return userId;
}

async function main() {
  console.log('Création des comptes de démonstration...');
  const adminId = await ensureUser({
    username: 'directeur',
    password: 'ZaytounAdmin!2026',
    fullName: 'Abdelmonaim Marouan',
    role: 'admin',
    phone: '0661000001',
  });

  const teacher1ProfileId = await ensureUser({
    username: 'prof.amina',
    password: 'ZaytounProf!2026',
    fullName: 'Amina Bennani',
    role: 'teacher',
    phone: '0661000002',
    specialty: 'Mathématiques & Éveil scientifique',
  });

  const teacher2ProfileId = await ensureUser({
    username: 'prof.youssef',
    password: 'ZaytounProf!2026',
    fullName: 'Youssef Chraïbi',
    role: 'teacher',
    phone: '0661000003',
    specialty: 'Langue française & Arabe',
  });

  const parent1ProfileId = await ensureUser({
    username: 'parent.karim',
    password: 'ZaytounParent!2026',
    fullName: 'Karim El Alaoui',
    role: 'parent',
    phone: '0661000010',
  });

  const parent2ProfileId = await ensureUser({
    username: 'parent.fatima',
    password: 'ZaytounParent!2026',
    fullName: 'Fatima Idrissi',
    role: 'parent',
    phone: '0661000011',
  });

  const { data: levels } = await admin.from('academic_levels').select('*').order('level_number');
  const level1 = levels.find((l) => l.level_number === 1);
  const level3 = levels.find((l) => l.level_number === 3);

  const { data: classes } = await admin.from('classes').select('*');
  const class1A = classes.find((c) => c.name === '1APG-1' || c.name === '1ère année primaire A');
  const class3A = classes.find((c) => c.name === '3APG-1' || c.name === '3ème année primaire A');

  const { data: teachers } = await admin.from('teachers').select('*');
  const teacher1 = teachers.find((t) => t.profile_id === teacher1ProfileId);
  const teacher2 = teachers.find((t) => t.profile_id === teacher2ProfileId);

  const { data: subjects } = await admin.from('subjects').select('*');
  const math1 = subjects.find((s) => s.academic_level_id === level1.id && s.code === 'MATH');
  const sci1 = subjects.find((s) => s.academic_level_id === level1.id && s.code === 'SCI');
  const fr1 = subjects.find((s) => s.academic_level_id === level1.id && s.code === 'FR');
  const math3 = subjects.find((s) => s.academic_level_id === level3.id && s.code === 'MATH');
  const fr3 = subjects.find((s) => s.academic_level_id === level3.id && s.code === 'FR');

  // Assign teachers (multiple teachers per class, dedicated by subject)
  await admin.from('teacher_assignments').upsert([
    { teacher_id: teacher1.id, subject_id: math1.id, class_id: class1A.id },
    { teacher_id: teacher1.id, subject_id: sci1.id, class_id: class1A.id },
    { teacher_id: teacher2.id, subject_id: fr1.id, class_id: class1A.id },
    { teacher_id: teacher1.id, subject_id: math3.id, class_id: class3A.id },
    { teacher_id: teacher2.id, subject_id: fr3.id, class_id: class3A.id },
  ], { onConflict: 'teacher_id,subject_id,class_id' });

  // Students (no auth account required) + Parent links
  const { data: s1 } = await admin.from('students').upsert({
    student_number: 'ZYT-2026-001',
    massar_code: 'G130001001',
    full_name: 'Salma El Alaoui',
    date_of_birth: '2019-05-14',
    gender: 'F',
    class_id: class1A.id,
    academic_level_id: level1.id,
  }, { onConflict: 'student_number' }).select().single();

  const { data: s2 } = await admin.from('students').upsert({
    student_number: 'ZYT-2026-002',
    massar_code: 'G130001002',
    full_name: 'Adam El Alaoui',
    date_of_birth: '2017-09-22',
    gender: 'M',
    class_id: class3A.id,
    academic_level_id: level3.id,
  }, { onConflict: 'student_number' }).select().single();

  const { data: s3 } = await admin.from('students').upsert({
    student_number: 'ZYT-2026-003',
    massar_code: 'G130001003',
    full_name: 'Lina Idrissi',
    date_of_birth: '2019-11-03',
    gender: 'F',
    class_id: class1A.id,
    academic_level_id: level1.id,
  }, { onConflict: 'student_number' }).select().single();

  await admin.from('parent_students').upsert([
    { parent_id: parent1ProfileId, student_id: s1.id, relationship: 'Père' },
    { parent_id: parent1ProfileId, student_id: s2.id, relationship: 'Père' },
    { parent_id: parent2ProfileId, student_id: s3.id, relationship: 'Mère' },
  ], { onConflict: 'parent_id,student_id' });

  // Homework
  const deadline = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  await admin.from('homework').insert({
    title: 'Additions jusqu’à 20',
    description: 'Résoudre les 10 exercices de la fiche sur les additions simples.',
    instructions: 'Écrire les réponses proprement dans le cahier de mathématiques.',
    hints: 'Utilisez les jetons ou comptez sur vos doigts pour vérifier.',
    difficulty_level: 'facile',
    subject_id: math1.id,
    teacher_id: teacher1.id,
    class_id: class1A.id,
    published_at: new Date().toISOString(),
    deadline,
    status: 'publie',
  });

  // Lesson
  await admin.from('lessons').insert({
    title: 'Les nombres de 0 à 20',
    description: 'Reconnaître, lire et écrire les nombres de 0 à 20.',
    content: 'Objectif : Associer chaque quantité à son écriture chiffrée et littérale.',
    category: 'lecon',
    exercises: 'Compter à voix haute de 0 à 20 puis de 20 à 0.',
    subject_id: math1.id,
    teacher_id: teacher1.id,
    class_id: class1A.id,
    is_published: true,
  });

  // Attendance
  const today = new Date().toISOString().slice(0, 10);
  await admin.from('attendance').upsert([
    { student_id: s1.id, class_id: class1A.id, teacher_id: teacher1.id, attendance_date: today, status: 'present' },
    { student_id: s3.id, class_id: class1A.id, teacher_id: teacher1.id, attendance_date: today, status: 'en_retard', comment: 'Arrivée à 8h45' },
  ], { onConflict: 'student_id,attendance_date' });

  // Evaluation & Grade
  const { data: ev } = await admin.from('evaluations').insert({
    title: 'Contrôle continu n°1',
    subject_id: math1.id,
    class_id: class1A.id,
    teacher_id: teacher1.id,
    evaluation_date: today,
    max_score: 20,
  }).select().single();

  if (ev) {
    await admin.from('grades').upsert([
      { student_id: s1.id, evaluation_id: ev.id, subject_id: math1.id, teacher_id: teacher1.id, grade: 18.5, comment: 'Très bon travail, continue ainsi !' },
      { student_id: s3.id, evaluation_id: ev.id, subject_id: math1.id, teacher_id: teacher1.id, grade: 16.0, comment: 'Bon travail.' },
    ], { onConflict: 'student_id,evaluation_id' });
  }

  // Timetable & Teacher Request
  await admin.from('timetable_entries').insert([
    { class_id: class1A.id, subject_id: math1.id, teacher_id: teacher1.id, day_of_week: 1, start_time: '08:30', end_time: '10:00', room: 'Salle 1' },
    { class_id: class1A.id, subject_id: fr1.id, teacher_id: teacher2.id, day_of_week: 1, start_time: '10:15', end_time: '11:45', room: 'Salle 1' },
    { class_id: class1A.id, subject_id: sci1.id, teacher_id: teacher1.id, day_of_week: 3, start_time: '08:30', end_time: '10:00', room: 'Salle 1' },
    { class_id: class3A.id, subject_id: math3.id, teacher_id: teacher1.id, day_of_week: 2, start_time: '08:30', end_time: '10:00', room: 'Salle 3' },
  ]);

  await admin.from('teacher_requests').insert({
    student_id: s1.id,
    class_id: class1A.id,
    teacher_id: teacher1.id,
    title: 'Cahier de mathématiques à signer',
    description: 'Merci de vérifier et signer le cahier d’exercices de Salma avant vendredi.',
    request_type: 'document',
    status: 'en_attente',
  });

  // Announcement & Event
  await admin.from('announcements').insert({
    title: 'Sortie pédagogique et ateliers verts',
    description: 'Chers parents, les ateliers de jardinage et de lecture auront lieu ce samedi à 10h00 dans la cour de l’École Communautaire Zaytoun.',
    target_type: 'all_parents',
    status: 'publie',
    published_at: new Date().toISOString(),
    created_by: adminId,
  });

  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.from('school_events').insert({
    title: 'Journée portes ouvertes & ateliers verts',
    description: 'Activités éducatives et plantation d’oliviers avec les parents et élèves.',
    event_type: 'evenement',
    event_date: nextWeek,
    created_by: adminId,
  });

  console.log('Jeu de données de démonstration prêt !');
  console.log('Comptes créés :');
  console.log('  Admin      : directeur / ZaytounAdmin!2026');
  console.log('  Enseignant : prof.amina / ZaytounProf!2026');
  console.log('  Enseignant : prof.youssef / ZaytounProf!2026');
  console.log('  Parent 1   : parent.karim / ZaytounParent!2026 (Salma & Adam)');
  console.log('  Parent 2   : parent.fatima / ZaytounParent!2026 (Lina)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
