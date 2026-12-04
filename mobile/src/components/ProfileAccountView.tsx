import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/auth';
import {
  getCachedSignedFileUrl,
  getSignedFileUrl,
  pickImageFile,
  uploadPrivateFile,
} from '../lib/storage';
import { sharedService } from '../services/sharedService';
import { ROLE_LABELS } from '../lib/format';
import { Colors, Radius, Spacing, Typography } from '../lib/theme';
import { Card, FormField, PrimaryButton, StatusBadge } from './UI';
import { ChildSwitcher } from './ChildSwitcher';
import { Student } from '../types/database';

interface ProfileAccountViewProps {
  childrenStudents?: Student[];
  onSaveMassarCode?: (studentId: string, code: string) => Promise<void>;
  massarUrl?: string;
  extraSection?: React.ReactNode;
}

export function ProfileAccountView({
  childrenStudents,
  onSaveMassarCode,
  massarUrl = 'https://massarservice.men.gov.ma/moutamadris/Account',
  extraSection,
}: ProfileAccountViewProps) {
  const { profile, refreshProfile, signOut } = useAuth();
  const router = useRouter();

  const [avatarUrl, setAvatarUrl] = useState<string | null>(() =>
    getCachedSignedFileUrl('avatars', profile?.avatar_path)
  );
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [massarDrafts, setMassarDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const phone = phoneDraft ?? profile?.phone ?? '';
  const resolvedAvatarUrl = profile?.avatar_path ? avatarUrl : null;

  useEffect(() => {
    let active = true;
    const avatarPath = profile?.avatar_path;
    if (!avatarPath) return undefined;
    getSignedFileUrl('avatars', avatarPath)
      .then((url) => {
        if (active) setAvatarUrl(url);
      })
      .catch(() => {
        if (active) setAvatarUrl(null);
      });
    return () => {
      active = false;
    };
  }, [profile?.avatar_path]);

  const handleChangeAvatar = async () => {
    if (!profile) return;
    try {
      const img = await pickImageFile();
      if (!img) return;
      setUploadingAvatar(true);
      const uploaded = await uploadPrivateFile('avatars', profile.id, img);
      await sharedService.updateMyProfileContact(phone.trim() || null, uploaded.path);
      await refreshProfile();
      Alert.alert('Succès', 'Votre photo de profil a été mise à jour.');
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Impossible de mettre à jour la photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!profile) return;
    try {
      setSaving(true);
      await sharedService.updateMyProfileContact(phone.trim() || null);
      if (childrenStudents && onSaveMassarCode) {
        for (const st of childrenStudents) {
          const code = (massarDrafts[st.id] ?? st.massar_code ?? st.student_number ?? '').trim();
          await onSaveMassarCode(st.id, code);
        }
      }
      await refreshProfile();
      Alert.alert('Enregistré', 'Vos informations ont été mises à jour.');
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
      <Card style={styles.profileHeader}>
        <TouchableOpacity onPress={handleChangeAvatar} style={styles.avatarWrap} disabled={uploadingAvatar}>
          {resolvedAvatarUrl ? (
            <Image source={{ uri: resolvedAvatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Ionicons name="person" size={40} color={Colors.primaryDark} />
            </View>
          )}
          <View style={styles.camBadge}>
            <Ionicons name="camera" size={14} color="#FFFFFF" />
          </View>
        </TouchableOpacity>

        <Text style={Typography.title}>{profile?.full_name}</Text>
        {profile?.full_name_fr ? (
          <Text style={Typography.caption}>{profile.full_name_fr}</Text>
        ) : null}
        <Text style={Typography.caption}>Identifiant : @{profile?.username}</Text>
        <View style={{ flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap', justifyContent: 'center' }}>
          {profile?.role ? <StatusBadge label={ROLE_LABELS[profile.role]} tone="info" /> : null}
          {profile?.role === 'parent' && profile.parent_type ? (
            <StatusBadge label={profile.parent_type === 'mother' ? 'Mère' : 'Père'} tone="success" />
          ) : null}
        </View>
        <TouchableOpacity onPress={handleChangeAvatar} disabled={uploadingAvatar}>
          <Text style={styles.changePhotoText}>
            {uploadingAvatar ? 'Téléversement en cours...' : 'Modifier ma photo de profil'}
          </Text>
        </TouchableOpacity>
      </Card>

      {profile?.role === 'parent' && childrenStudents && childrenStudents.length > 0 ? (
        <Card style={{ gap: Spacing.sm }}>
          <Text style={Typography.subtitle}>Mes enfants ({childrenStudents.length})</Text>
          <Text style={Typography.caption}>
            Sélectionnez l’enfant affiché dans l’application (vous pouvez aussi le changer depuis le menu latéral).
          </Text>
          <ChildSwitcher />
          <View style={{ gap: 6, marginTop: 4 }}>
            {childrenStudents.map((st) => (
              <View key={st.id} style={styles.childSummaryRow}>
                <Text style={Typography.label}>{st.full_name}</Text>
                <Text style={Typography.caption}>
                  {st.academic_levels?.name ?? st.original_level_name ?? 'Niveau non défini'} •{' '}
                  {st.classes?.name ?? 'Sans classe'}
                  {st.original_class_code ? ` (${st.original_class_code})` : ''}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card style={{ gap: Spacing.sm }}>
        <Text style={Typography.subtitle}>Informations personnelles</Text>
        {profile?.cin || profile?.address || profile?.occupation ? (
          <View style={{ gap: 4, marginBottom: Spacing.xs }}>
            {profile?.cin ? <Text style={Typography.caption}>CIN : {profile.cin}</Text> : null}
            {profile?.occupation ? <Text style={Typography.caption}>Profession : {profile.occupation}</Text> : null}
            {profile?.address ? <Text style={Typography.caption}>Adresse : {profile.address}</Text> : null}
          </View>
        ) : null}
        <FormField
          label="Numéro de téléphone"
          value={phone}
          onChangeText={setPhoneDraft}
          keyboardType="phone-pad"
          placeholder="Ex. 06 61 00 00 00"
        />

        {childrenStudents && childrenStudents.length > 0 ? (
          <>
            <Text style={[Typography.subtitle, { marginTop: Spacing.sm }]}>
              Codes Massar des enfants
            </Text>
            {childrenStudents.map((st) => (
              <FormField
                key={st.id}
                label={`Code Massar / N° étudiant — ${st.full_name}`}
                value={massarDrafts[st.id] ?? st.massar_code ?? st.student_number ?? ''}
                onChangeText={(txt) =>
                  setMassarDrafts((prev) => ({ ...prev, [st.id]: txt }))
                }
                autoCapitalize="characters"
                placeholder="Ex. G130045678"
              />
            ))}
          </>
        ) : null}

        <PrimaryButton
          title="Enregistrer les modifications"
          icon="save-outline"
          onPress={handleSaveProfile}
          loading={saving}
        />
      </Card>

      {profile?.role === 'parent' ? (
        <Card style={styles.massarCard}>
          <Text style={Typography.subtitle}>Portail Massar (Ministère de l’Éducation)</Text>
          <Text style={Typography.caption}>
            Accédez directement à la plateforme officielle Massar Moutamadris pour consulter le dossier national de votre enfant.
          </Text>
          <PrimaryButton
            title="Se connecter à Massar"
            icon="open-outline"
            variant="secondary"
            onPress={() => Linking.openURL(massarUrl)}
          />
        </Card>
      ) : null}

      {extraSection}

      <Card style={{ gap: Spacing.md }}>
        <Text style={Typography.subtitle}>Sécurité du compte</Text>
        <PrimaryButton
          title="Changer mon mot de passe"
          variant="outline"
          icon="key-outline"
          onPress={() => router.push('/change-password')}
        />
        <PrimaryButton
          title="Se déconnecter"
          variant="danger"
          icon="log-out-outline"
          onPress={signOut}
        />
      </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  profileHeader: { alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.xl },
  avatarWrap: { marginBottom: Spacing.xs },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: Radius.full,
    borderWidth: 3,
    borderColor: Colors.primary,
  },
  avatarPlaceholder: {
    width: 92,
    height: 92,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  camBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  changePhotoText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 4,
  },
  childSummaryRow: {
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceWarm,
    gap: 2,
  },
  massarCard: {
    backgroundColor: Colors.accentLight,
    borderColor: Colors.accent,
    gap: Spacing.sm,
  },
});
