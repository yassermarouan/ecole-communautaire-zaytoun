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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405);
  }

  try {
    const { username, password } = await req.json();
    const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';

    if (!cleanUsername || typeof password !== 'string' || password.length < 1) {
      return jsonResponse({ error: "Veuillez saisir votre nom d'utilisateur et votre mot de passe." }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Look up user profile by case-insensitive username
    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select(
        'id, username, full_name, full_name_fr, role, parent_type, phone, cin, address, occupation, avatar_path, is_active, must_change_password'
      )
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (profileError || !profile) {
      return jsonResponse({ error: "Nom d'utilisateur ou mot de passe incorrect." }, 401);
    }

    if (!profile.is_active) {
      return jsonResponse(
        { error: "Ce compte est désactivé. Veuillez contacter l'administration de l'école." },
        403
      );
    }

    const { data: authUserData, error: authUserError } = await adminClient.auth.admin.getUserById(profile.id);
    if (authUserError || !authUserData?.user?.email) {
      return jsonResponse({ error: "Nom d'utilisateur ou mot de passe incorrect." }, 401);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email: authUserData.user.email,
      password,
    });

    if (signInError || !signInData.session) {
      return jsonResponse({ error: "Nom d'utilisateur ou mot de passe incorrect." }, 401);
    }

    return jsonResponse({
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
      expires_in: signInData.session.expires_in,
      profile,
    });
  } catch {
    return jsonResponse({ error: 'Erreur lors de la connexion. Veuillez réessayer.' }, 500);
  }
});
