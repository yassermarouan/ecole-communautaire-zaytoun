import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../src/lib/auth';
import { isSupabaseConfigured } from '../../src/lib/supabase';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import { ZaytounLogo } from '../../src/components/ZaytounLogo';
import { Card, FormField, PrimaryButton } from '../../src/components/UI';

export default function LoginScreen() {
  const { signInWithUsername } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg("Veuillez saisir votre nom d'utilisateur et votre mot de passe.");
      return;
    }

    try {
      setSubmitting(true);
      await signInWithUsername(username.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de connexion.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerBox}>
            <ZaytounLogo />
            <Text style={styles.subtitle}>
              Plateforme scolaire — Administration, Enseignants & Parents
            </Text>
          </View>

          {!isSupabaseConfigured ? (
            <View style={styles.warningBanner}>
              <Text style={styles.warningText}>
                Configuration Supabase requise : renseignez EXPO_PUBLIC_SUPABASE_URL et
                EXPO_PUBLIC_SUPABASE_ANON_KEY dans mobile/.env.
              </Text>
            </View>
          ) : null}

          <Card style={styles.formCard}>
            <Text style={styles.formTitle}>Connexion à votre espace</Text>
            <Text style={styles.formHint}>
              Utilisez l’identifiant et le mot de passe fournis par l’administration de l’école.
            </Text>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <FormField
              label="Nom d'utilisateur"
              required
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Ex. parent.karim"
              returnKeyType="next"
            />

            <FormField
              label="Mot de passe"
              required
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••"
              returnKeyType="done"
              onSubmitEditing={handleLogin}
            />

            <PrimaryButton
              title="Se connecter"
              onPress={handleLogin}
              loading={submitting}
              icon="log-in-outline"
            />

            <Link href="/(auth)/forgot-password" asChild>
              <TouchableOpacity style={styles.forgotLink}>
                <Text style={styles.forgotText}>Mot de passe oublié ?</Text>
              </TouchableOpacity>
            </Link>
          </Card>

          <Text style={styles.footerNote}>
            Les comptes sont créés exclusivement par l’administration de l’École Communautaire Zaytoun.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  headerBox: {
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  subtitle: {
    ...Typography.caption,
    textAlign: 'center',
    marginTop: 4,
  },
  warningBanner: {
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.warning,
  },
  warningText: {
    color: Colors.warning,
    fontSize: 13,
    fontWeight: '600',
  },
  formCard: {
    padding: Spacing.xl,
  },
  formTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 4,
  },
  formHint: {
    ...Typography.caption,
    marginBottom: Spacing.lg,
  },
  errorBox: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  forgotLink: {
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  forgotText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  footerNote: {
    ...Typography.caption,
    textAlign: 'center',
    color: Colors.textMuted,
  },
});
