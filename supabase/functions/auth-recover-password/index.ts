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
    const { username } = await req.json();
    const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';

    if (cleanUsername.length < 3) {
      return jsonResponse({ error: "Veuillez saisir un nom d'utilisateur valide." }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, username, full_name, is_active')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (profile && profile.is_active) {
      const { data: authUserData } = await adminClient.auth.admin.getUserById(profile.id);
      const email = authUserData?.user?.email;

      if (email && !email.endsWith('@internal.ecolezaytoun.ma')) {
        const anonClient = createClient(supabaseUrl, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        await anonClient.auth.resetPasswordForEmail(email);
      } else {
        // Check if a pending request already exists to prevent duplicates
        const { data: existingReq } = await adminClient
          .from('password_reset_requests')
          .select('id')
          .eq('user_id', profile.id)
          .eq('status', 'en_attente')
          .maybeSingle();

        if (!existingReq) {
          await adminClient.from('password_reset_requests').insert({
            user_id: profile.id,
            username: profile.username,
            status: 'en_attente',
          });

          const { data: admins } = await adminClient
            .from('profiles')
            .select('id')
            .eq('role', 'admin')
            .eq('is_active', true);

          if (admins && admins.length > 0) {
            await adminClient.from('notifications').insert(
              admins.map((a: { id: string }) => ({
                user_id: a.id,
                title: 'Demande de réinitialisation de mot de passe',
                message: `L'utilisateur ${profile.full_name} (${profile.username}) demande une réinitialisation de mot de passe.`,
                type: 'system',
                related_id: profile.id,
              }))
            );
          }
        }
      }
    }

    return jsonResponse({
      message:
        "Si ce compte existe, votre demande a été enregistrée. L'administration réinitialisera votre mot de passe ou vous recevrez un lien de récupération.",
    });
  } catch {
    return jsonResponse({ error: 'Impossible de traiter la demande pour le moment.' }, 500);
  }
});
