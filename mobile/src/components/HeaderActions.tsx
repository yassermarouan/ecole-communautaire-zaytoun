import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/auth';
import { useNotifications } from '../lib/notifications';
import { ROLE_LABELS } from '../lib/format';
import { Colors, Radius, Spacing, Typography } from '../lib/theme';
import { PrimaryButton, StatusBadge } from './UI';

export function HeaderActions() {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const { unreadCount } = useNotifications();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
  };

  return (
    <View style={styles.row}>
      <TouchableOpacity
        onPress={() => router.push('/notifications')}
        style={styles.circleBtn}
        accessibilityLabel="Notifications"
      >
        <Ionicons name="notifications-outline" size={20} color={Colors.primaryDark} />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => setMenuOpen(true)}
        style={[styles.circleBtn, styles.logoutBtn]}
        accessibilityLabel="Compte et déconnexion"
      >
        <Ionicons name="log-out-outline" size={20} color={Colors.danger} />
      </TouchableOpacity>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.userBox}>
              <Text style={Typography.title}>{profile?.full_name ?? 'Utilisateur'}</Text>
              <Text style={Typography.caption}>Identifiant : {profile?.username ?? '—'}</Text>
              {profile?.role ? <StatusBadge label={ROLE_LABELS[profile.role]} tone="info" /> : null}
            </View>

            <PrimaryButton
              title="Changer mon mot de passe"
              variant="secondary"
              icon="key-outline"
              onPress={() => {
                setMenuOpen(false);
                router.push('/change-password');
              }}
            />

            <PrimaryButton
              title="Se déconnecter"
              variant="danger"
              icon="log-out-outline"
              onPress={handleSignOut}
            />

            <PrimaryButton title="Annuler" variant="outline" onPress={() => setMenuOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 14,
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutBtn: {
    backgroundColor: Colors.dangerBg,
  },
  badge: {
    position: 'absolute',
    right: -3,
    top: -3,
    backgroundColor: Colors.danger,
    borderRadius: Radius.full,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  userBox: {
    gap: 4,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
});
