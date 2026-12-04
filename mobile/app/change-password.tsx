import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../src/lib/auth';
import { Colors, Spacing, Typography } from '../src/lib/theme';
import { Card, FormField, PrimaryButton } from '../src/components/UI';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { profile, changePassword, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const isForced = Boolean(profile?.must_change_password);

  const handleSave = async () => {
    if (newPassword.length < 8) {
      Alert.alert('Erreur', 'Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Erreur', 'Les deux mots de passe ne correspondent pas.');
      return;
    }
    try {
      setLoading(true);
      await changePassword(newPassword);
      Alert.alert('Succès', 'Votre mot de passe a été modifié avec succès.', [
        {
          text: 'OK',
          onPress: () => {
            if (isForced) {
              if (profile?.role === 'admin') router.replace('/(admin)');
              else if (profile?.role === 'teacher') router.replace('/(teacher)');
              else router.replace('/(parent)');
            } else {
              router.back();
            }
          },
        },
      ]);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Échec de la mise à jour.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        {isForced ? (
          <View style={{ width: 22 }} />
        ) : (
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={22} color={Colors.text} />
          </TouchableOpacity>
        )}
        <Text style={styles.title}>Changer le mot de passe</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          {isForced ? (
            <View style={{ marginBottom: Spacing.md, padding: Spacing.sm, backgroundColor: Colors.warningBg, borderRadius: 8 }}>
              <Text style={[Typography.label, { color: Colors.warning }]}>
                Première connexion requise
              </Text>
              <Text style={Typography.caption}>
                Pour votre sécurité, veuillez remplacer votre mot de passe initial par un nouveau mot de passe personnel.
              </Text>
            </View>
          ) : null}
          <Text style={[Typography.caption, { marginBottom: Spacing.lg }]}>
            Choisissez un mot de passe d’au moins 8 caractères pour sécuriser votre compte.
          </Text>

          <FormField
            label="Nouveau mot de passe"
            required
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Minimum 8 caractères"
          />

          <FormField
            label="Confirmer le mot de passe"
            required
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Ressaisir le mot de passe"
          />

          <PrimaryButton title="Enregistrer" onPress={handleSave} loading={loading} icon="key-outline" />
          {isForced ? (
            <View style={{ marginTop: Spacing.sm }}>
              <PrimaryButton title="Se déconnecter" variant="outline" onPress={signOut} />
            </View>
          ) : null}
        </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  title: { fontSize: 18, fontWeight: '700', color: Colors.text },
  content: { padding: Spacing.lg },
});
