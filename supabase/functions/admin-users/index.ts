import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function slugifyUsername(username: string): string {
  return username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Authentification requise.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerAuth, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerAuth?.user) {
      return jsonResponse({ error: 'Session invalide.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, is_active')
      .eq('id', callerAuth.user.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
      return jsonResponse({ error: 'Action réservée aux administrateurs actifs.' }, 403);
    }

    const payload = await req.json();
    const { action } = payload;

    if (action === 'create_user') {
      const username = slugifyUsername(payload.username ?? '');
      const fullName = String(payload.full_name ?? '').trim();
      const role = payload.role;
      const password = String(payload.password ?? '');
      const phone = payload.phone ? String(payload.phone).trim() : null;
      const specialty = payload.specialty ? String(payload.specialty).trim() : null;
      const recoveryEmail = payload.recovery_email ? String(payload.recovery_email).trim() : null;
      const parentType =
        role === 'parent' && (payload.parent_type === 'mother' || payload.parent_type === 'father')
          ? payload.parent_type
          : null;
      const cin = payload.cin ? String(payload.cin).trim() : null;
      const address = payload.address ? String(payload.address).trim() : null;
      const occupation = payload.occupation ? String(payload.occupation).trim() : null;
      const fullNameFr = payload.full_name_fr ? String(payload.full_name_fr).trim() : null;
      const mustChangePassword =
        typeof payload.must_change_password === 'boolean'
          ? payload.must_change_password
          : role === 'parent';

      if (username.length < 3) {
        return jsonResponse({ error: "Le nom d'utilisateur doit contenir au moins 3 caractères alphanumériques." }, 400);
      }
      if (!fullName) {
        return jsonResponse({ error: 'Le nom complet est obligatoire.' }, 400);
      }
      if (!['admin', 'teacher', 'parent'].includes(role)) {
        return jsonResponse({ error: 'Rôle invalide.' }, 400);
      }
      if (password.length < 8) {
        return jsonResponse({ error: 'Le mot de passe doit contenir au moins 8 caractères.' }, 400);
      }

      const { data: existing } = await adminClient
        .from('profiles')
        .select('id')
        .ilike('username', username)
        .maybeSingle();

      if (existing) {
        return jsonResponse({ error: "Ce nom d'utilisateur est déjà utilisé." }, 409);
      }

      const internalEmail =
        recoveryEmail && recoveryEmail.includes('@')
          ? recoveryEmail
          : `${username}.${crypto.randomUUID().slice(0, 8)}@internal.ecolezaytoun.ma`;

      const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: { username, full_name: fullName, role },
      });

      if (createAuthError || !createdAuth?.user) {
        return jsonResponse({ error: createAuthError?.message ?? 'Erreur création compte Auth.' }, 400);
      }

      const userId = createdAuth.user.id;
      const { error: profileError } = await adminClient.from('profiles').insert({
        id: userId,
        username,
        full_name: fullName,
        full_name_fr: fullNameFr,
        role,
        parent_type: parentType,
        phone,
        cin,
        address,
        occupation,
        must_change_password: mustChangePassword,
        is_active: true,
      });

      if (profileError) {
        await adminClient.auth.admin.deleteUser(userId);
        return jsonResponse({ error: 'Erreur lors de la création du profil.' }, 500);
      }

      if (role === 'teacher') {
        const { error: teacherErr } = await adminClient.from('teachers').insert({
          profile_id: userId,
          phone,
          specialty,
        });
        if (teacherErr) {
          await adminClient.auth.admin.deleteUser(userId);
          return jsonResponse({ error: "Erreur lors de la création de la fiche enseignant." }, 500);
        }
      }

      return jsonResponse({ user_id: userId, username, full_name: fullName, role });
    }

    if (action === 'update_user') {
      const userId = String(payload.user_id ?? '');
      const fullName = String(payload.full_name ?? '').trim();
      const phone = payload.phone ? String(payload.phone).trim() : null;
      const username = payload.username ? slugifyUsername(payload.username) : undefined;
      const specialty = payload.specialty ? String(payload.specialty).trim() : undefined;

      if (!userId || !fullName) {
        return jsonResponse({ error: 'Paramètres invalides.' }, 400);
      }

      if (username) {
        const { data: conflict } = await adminClient
          .from('profiles')
          .select('id')
          .ilike('username', username)
          .neq('id', userId)
          .maybeSingle();
        if (conflict) {
          return jsonResponse({ error: "Ce nom d'utilisateur est déjà utilisé." }, 409);
        }
      }

      const updateFields: Record<string, unknown> = { full_name: fullName, phone };
      if (username) updateFields.username = username;
      if (payload.parent_type === 'mother' || payload.parent_type === 'father' || payload.parent_type === null) {
        updateFields.parent_type = payload.parent_type;
      }
      if ('cin' in payload) updateFields.cin = payload.cin ? String(payload.cin).trim() : null;
      if ('address' in payload) updateFields.address = payload.address ? String(payload.address).trim() : null;
      if ('occupation' in payload) {
        updateFields.occupation = payload.occupation ? String(payload.occupation).trim() : null;
      }
      if ('full_name_fr' in payload) {
        updateFields.full_name_fr = payload.full_name_fr ? String(payload.full_name_fr).trim() : null;
      }

      const { error: updateErr } = await adminClient.from('profiles').update(updateFields).eq('id', userId);
      if (updateErr) {
        return jsonResponse({ error: 'Impossible de mettre à jour le profil.' }, 400);
      }

      if (specialty !== undefined) {
        const { error: teacherUpdErr } = await adminClient
          .from('teachers')
          .update({ phone, specialty })
          .eq('profile_id', userId);
        if (teacherUpdErr) {
          return jsonResponse({ error: 'Impossible de mettre à jour la fiche enseignant.' }, 400);
        }
      }

      return jsonResponse({ success: true });
    }

    if (action === 'reset_password') {
      const userId = String(payload.user_id ?? '');
      const newPassword = String(payload.new_password ?? '');

      if (!userId || newPassword.length < 8) {
        return jsonResponse({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' }, 400);
      }

      const { error: resetErr } = await adminClient.auth.admin.updateUserById(userId, {
        password: newPassword,
      });

      if (resetErr) {
        return jsonResponse({ error: 'Échec de la réinitialisation du mot de passe.' }, 400);
      }

      await adminClient
        .from('password_reset_requests')
        .update({
          status: 'traite',
          resolved_at: new Date().toISOString(),
          resolved_by: callerAuth.user.id,
        })
        .eq('user_id', userId)
        .eq('status', 'en_attente');

      return jsonResponse({ success: true });
    }

    if (action === 'toggle_active') {
      const userId = String(payload.user_id ?? '');
      const isActive = Boolean(payload.is_active);

      if (!userId) {
        return jsonResponse({ error: 'Identifiant utilisateur requis.' }, 400);
      }
      if (userId === callerAuth.user.id && !isActive) {
        return jsonResponse({ error: 'Vous ne pouvez pas désactiver votre propre compte administrateur.' }, 400);
      }

      const { error: authBanErr } = await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: isActive ? 'none' : '876000h',
      });
      if (authBanErr) {
        return jsonResponse({ error: 'Erreur mise à jour statut Auth.' }, 400);
      }

      const { error: profErr } = await adminClient
        .from('profiles')
        .update({ is_active: isActive })
        .eq('id', userId);

      if (profErr) {
        return jsonResponse({ error: 'Erreur mise à jour du profil.' }, 400);
      }

      return jsonResponse({ success: true, is_active: isActive });
    }

    if (action === 'delete_user') {
      const userId = String(payload.user_id ?? '').trim();

      if (!userId) {
        return jsonResponse({ error: 'Identifiant utilisateur requis.' }, 400);
      }
      if (userId === callerAuth.user.id) {
        return jsonResponse({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.' }, 400);
      }

      // Preserve announcements/events authored by an admin being deleted (ON DELETE RESTRICT)
      await adminClient
        .from('announcements')
        .update({ created_by: callerAuth.user.id })
        .eq('created_by', userId);
      await adminClient
        .from('school_events')
        .update({ created_by: callerAuth.user.id })
        .eq('created_by', userId);

      const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId);
      if (deleteErr) {
        return jsonResponse({ error: deleteErr.message || 'Impossible de supprimer ce compte.' }, 400);
      }

      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Action inconnue.' }, 400);
  } catch {
    return jsonResponse({ error: 'Erreur serveur.' }, 500);
  }
});
