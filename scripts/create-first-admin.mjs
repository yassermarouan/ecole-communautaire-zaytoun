#!/usr/bin/env node
/**
 * Script sécurisé côté serveur pour créer le premier compte Administrateur.
 * Utilise SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (jamais exposés dans l'app mobile).
 *
 * Usage :
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-first-admin.mjs <username> <password> "<Nom Complet>" [telephone]
 */

import { createClient } from '@supabase/supabase-js';

const [,, rawUsername, password, fullName, phone = null] = process.argv;

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Erreur: SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être définis dans l’environnement.');
  process.exit(1);
}

if (!rawUsername || !password || !fullName) {
  console.error('Usage: node scripts/create-first-admin.mjs <username> <password> "<Nom Complet>" [telephone]');
  process.exit(1);
}

const username = rawUsername.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
if (username.length < 3 || password.length < 8) {
  console.error('Erreur: nom d’utilisateur >= 3 caractères et mot de passe >= 8 caractères requis.');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: existing } = await admin
    .from('profiles')
    .select('id, username')
    .ilike('username', username)
    .maybeSingle();

  if (existing) {
    console.error(`Un utilisateur nommé "${username}" existe déjà.`);
    process.exit(1);
  }

  const internalEmail = `${username}.admin@internal.ecolezaytoun.ma`;
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: { username, full_name: fullName, role: 'admin' },
  });

  if (authErr || !created?.user) {
    console.error('Erreur Supabase Auth:', authErr?.message);
    process.exit(1);
  }

  const { error: profErr } = await admin.from('profiles').insert({
    id: created.user.id,
    username,
    full_name: fullName,
    role: 'admin',
    phone,
    is_active: true,
  });

  if (profErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    console.error('Erreur insertion profil:', profErr.message);
    process.exit(1);
  }

  console.log(`Administrateur "${username}" (${fullName}) créé avec succès (ID: ${created.user.id}).`);
}

main();
