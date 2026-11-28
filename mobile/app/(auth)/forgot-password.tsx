import React, { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/lib/auth';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import { Card, FormField, PrimaryButton } from '../../src/components/UI';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { requestPasswordRecovery } = useAuth();
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async () => {
    setFeedback(null);
    if (username.trim().length < 3) {
      setFeedback({ type: 'error', text: "Veuillez saisir un nom d'utilisateur valide." });
      return;
    }
    try {
      setLoading(true);
      const msg = await requestPasswordRecovery(username.trim());
      setFeedback({ type: 'success', text: msg });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la demande.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.primary} />
          <Text style={styles.backText}>Retour à la connexion</Text>
        </TouchableOpacity>

        <Card style={{ padding: Spacing.xl }}>
          <Text style={Typography.title}>Récupération du mot de passe</Text>
          <Text style={[Typography.caption, { marginTop: 6, marginBottom: Spacing.lg }]}>
            Indiquez votre nom d’utilisateur. L’administration recevra votre demande pour réinitialiser votre accès, ou un lien vous sera envoyé si une adresse de secours est configurée.
          </Text>

          {feedback ? (
            <View
              style={[
                styles.banner,
                { backgroundColor: feedback.type === 'success' ? Colors.successBg : Colors.dangerBg },
              ]}
            >
              <Text
                style={{
                  color: feedback.type === 'success' ? Colors.success : Colors.danger,
                  fontSize: 13,
                  fontWeight: '600',
                }}
              >
                {feedback.text}
              </Text>
            </View>
          ) : null}

          <FormField
            label="Nom d'utilisateur"
            required
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Ex. eleve.salma"
          />

          <PrimaryButton
            title="Envoyer la demande"
            onPress={handleSubmit}
            loading={loading}
            icon="send-outline"
          />
        </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { padding: Spacing.xl, gap: Spacing.lg },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { color: Colors.primary, fontWeight: '600', fontSize: 15 },
  banner: {
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
});
