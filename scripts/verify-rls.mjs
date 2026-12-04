#!/usr/bin/env node
/**
 * Script automatisé de vérification des politiques RLS Supabase.
 * Teste l'isolation stricte entre Admin, Enseignants et Élèves sur un projet Supabase réel.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/verify-rls.mjs
 */

import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error('SUPABASE_URL et SUPABASE_ANON_KEY sont requis.');
  process.exit(1);
}

async function loginAs(username, password) {
  const res = await fetch(`${url}/functions/v1/auth-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ username, password }),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `Échec connexion pour ${username}: ${body.error}`);

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  await client.auth.setSession({
    access_token: body.access_token,
    refresh_token: body.refresh_token,
  });
  return { client, profile: body.profile };
}

async function run() {
  console.log('1. Test connexion via auth-login (Admin, Enseignant, Parent)...');
  const admin = await loginAs('directeur', 'ZaytounAdmin!2026');
  const profYoussef = await loginAs('prof.youssef', 'ZaytounProf!2026');
  const parentKarim = await loginAs('parent.karim', 'ZaytounParent!2026');
  const parentFatima = await loginAs('parent.fatima', 'ZaytounParent!2026');

  assert.equal(admin.profile.role, 'admin');
  assert.equal(profYoussef.profile.role, 'teacher');
  assert.equal(parentKarim.profile.role, 'parent');

  console.log('2. Test isolation Parent (parent.karim ne voit que ses enfants et leurs notes)...');
  const { data: karimStudents } = await parentKarim.client
    .from('students')
    .select('full_name')
    .order('full_name');
  const karimNames = (karimStudents ?? []).map((s) => s.full_name);
  assert.deepEqual(karimNames, ['Adam El Alaoui', 'Salma El Alaoui']);

  const { data: fatimaGrades } = await parentFatima.client.from('grades').select('student_id');
  const { data: karimGrades } = await parentKarim.client.from('grades').select('student_id');
  assert.ok((fatimaGrades?.length ?? 0) > 0);
  assert.ok((karimGrades?.length ?? 0) > 0);
  assert.notDeepEqual(
    fatimaGrades.map((g) => g.student_id),
    karimGrades.map((g) => g.student_id)
  );

  console.log('3. Test isolation Enseignant (prof.youssef n’accède pas aux classes non assignées)...');
  const { data: youssefClasses } = await profYoussef.client.from('classes').select('name');
  const classNames = (youssefClasses ?? []).map((c) => c.name);
  assert.ok(classNames.includes('1APG-1') || classNames.includes('1ère année primaire A'));
  assert.ok(
    !classNames.includes('6APG-1') && !classNames.includes('6ème année primaire A'),
    'prof.youssef ne doit pas voir 6APG-1'
  );

  console.log('4. Test blocage écriture non autorisée (Parent ne peut pas insérer de note)...');
  const { error: gradeInsertErr } = await parentKarim.client.from('grades').insert({
    student_id: '00000000-0000-0000-0000-000000000000',
    evaluation_id: '00000000-0000-0000-0000-000000000000',
    subject_id: '00000000-0000-0000-0000-000000000000',
    teacher_id: '00000000-0000-0000-0000-000000000000',
    grade: 20,
  });
  assert.ok(gradeInsertErr, 'Un parent ne doit jamais pouvoir créer une note');

  console.log('Tous les tests RLS et de rôles ont réussi !');
}

run().catch((e) => {
  console.error('Échec vérification RLS:', e);
  process.exit(1);
});
