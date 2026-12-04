import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { getSupabaseConfig, isSupabaseConfigured, supabase } from './supabase';
import { clearAppCache } from './cache';
import { stopRealtimeHub } from './realtime';
import { clearDownloadedFilesCache, clearSignedUrlCache } from './storage';
import { Profile } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signInWithUsername: (username: string, password: string) => Promise<void>;
  requestPasswordRecovery: (username: string) => Promise<string>;
  changePassword: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const loadedUserIdRef = useRef<string | null>(null);

  const loadProfile = async (userId: string): Promise<Profile | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, username, full_name, full_name_fr, role, parent_type, phone, cin, address, occupation, external_parent_code, other_parent_info, needs_review, review_notes, must_change_password, avatar_path, is_active, push_token, created_at'
      )
      .eq('id', userId)
      .maybeSingle();

    if (error || !data || !data.is_active) {
      loadedUserIdRef.current = null;
      setProfile(null);
      if (data && !data.is_active) {
        await supabase.auth.signOut();
      }
      return null;
    }
    loadedUserIdRef.current = data.id;
    setProfile(data as Profile);
    return data as Profile;
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let mounted = true;
    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      if (initialSession?.user && loadedUserIdRef.current !== initialSession.user.id) {
        await loadProfile(initialSession.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      setSession(newSession);
      if (!newSession?.user) {
        loadedUserIdRef.current = null;
        setProfile(null);
        return;
      }
      // Avoid redundant profile fetches if we already loaded this user (e.g. INITIAL_SESSION or signInWithUsername).
      if (event === 'USER_UPDATED' || loadedUserIdRef.current !== newSession.user.id) {
        await loadProfile(newSession.user.id);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInWithUsername = async (username: string, password: string) => {
    const { url, anonKey } = getSupabaseConfig();
    if (!isSupabaseConfigured) {
      throw new Error("Configuration Supabase manquante. Veuillez configurer le fichier .env.");
    }

    const response = await fetch(`${url}/functions/v1/auth-login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
      },
      body: JSON.stringify({ username: username.trim(), password }),
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error ?? "Nom d'utilisateur ou mot de passe incorrect.");
    }

    if (payload.profile) {
      loadedUserIdRef.current = (payload.profile as Profile).id;
    }

    const { error: sessionErr } = await supabase.auth.setSession({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
    });

    if (sessionErr) {
      loadedUserIdRef.current = null;
      throw new Error('Impossible d’ouvrir votre session. Veuillez réessayer.');
    }

    if (payload.profile) {
      setProfile(payload.profile as Profile);
    }
  };

  const requestPasswordRecovery = async (username: string): Promise<string> => {
    const { url, anonKey } = getSupabaseConfig();
    if (!isSupabaseConfigured) {
      throw new Error('Configuration Supabase manquante.');
    }

    const response = await fetch(`${url}/functions/v1/auth-recover-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
      },
      body: JSON.stringify({ username: username.trim() }),
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error ?? 'Impossible de traiter votre demande.');
    }
    return payload.message;
  };

  const changePassword = async (newPassword: string) => {
    if (newPassword.length < 8) {
      throw new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error('Impossible de modifier le mot de passe : ' + error.message);
    }
    try {
      await supabase.rpc('complete_first_password_change');
    } catch {
      // Safe fallback if RPC hasn't been deployed yet
    }
    setProfile((prev) => (prev ? { ...prev, must_change_password: false } : prev));
  };

  const signOut = async () => {
    try {
      stopRealtimeHub();
      await supabase.auth.signOut();
    } finally {
      loadedUserIdRef.current = null;
      clearAppCache();
      clearSignedUrlCache();
      clearDownloadedFilesCache();
      setSession(null);
      setProfile(null);
    }
  };

  const refreshProfile = async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        signInWithUsername,
        requestPasswordRecovery,
        changePassword,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
