import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  DrawerContentComponentProps,
  DrawerContentScrollView,
  DrawerItemList,
} from 'expo-router/drawer';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';
import { getCachedSignedFileUrl, getSignedFileUrl } from '../lib/storage';
import { ROLE_LABELS } from '../lib/format';
import { Colors, Radius, Spacing } from '../lib/theme';
import { ChildSwitcher } from './ChildSwitcher';
import { HeaderActions } from './HeaderActions';
import { ZaytounLogo } from './ZaytounLogo';

/** Shared performance-tuned Drawer screenOptions used across Admin, Teacher, and Parent panels. */
export const SHARED_DRAWER_SCREEN_OPTIONS = {
  drawerType: 'front' as const,
  freezeOnBlur: true,
  swipeEdgeWidth: 40,
  drawerActiveTintColor: Colors.primary,
  drawerInactiveTintColor: Colors.textSecondary,
  drawerActiveBackgroundColor: Colors.primaryLight,
  headerStyle: { backgroundColor: Colors.surface },
  headerTintColor: Colors.primaryDark,
  headerTitle: () => <ZaytounLogo compact />,
  headerRight: () => <HeaderActions />,
};

/** Hook returning Drawer screenOptions with bottom safe-area padding for Android/iOS navigation bars. */
export function useDrawerScreenOptions() {
  const insets = useSafeAreaInsets();
  return {
    ...SHARED_DRAWER_SCREEN_OPTIONS,
    sceneStyle: {
      paddingBottom: insets.bottom,
      backgroundColor: Colors.background,
    },
  };
}

/** Creates a typed Drawer icon renderer compatible with expo-router/drawer ColorValue props. */
export function renderDrawerIcon(name: keyof typeof Ionicons.glyphMap) {
  function DrawerIcon({ color, size }: { color?: unknown; size: number }) {
    return (
      <Ionicons name={name} size={size} color={typeof color === 'string' ? color : Colors.primary} />
    );
  }
  return DrawerIcon;
}

export function CustomDrawerContent(props: DrawerContentComponentProps) {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() =>
    getCachedSignedFileUrl('avatars', profile?.avatar_path)
  );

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

  const resolvedAvatarUrl = profile?.avatar_path ? avatarUrl : null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + Spacing.md }]}>
        <ZaytounLogo compact light />
        <View style={styles.profileRow}>
          {resolvedAvatarUrl ? (
            <Image source={{ uri: resolvedAvatarUrl }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatarFallback}>
              <Ionicons name="person" size={24} color={Colors.primaryDark} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.userName} numberOfLines={1}>
              {profile?.full_name ?? 'Utilisateur'}
            </Text>
            <Text style={styles.userMeta} numberOfLines={1}>
              @{profile?.username} • {profile?.role ? ROLE_LABELS[profile.role] : ''}
            </Text>
          </View>
        </View>
        {profile?.role === 'parent' ? <ChildSwitcher variant="drawer" /> : null}
      </View>

      <DrawerContentScrollView {...props} contentContainerStyle={styles.scroll}>
        <DrawerItemList {...props} />
      </DrawerContentScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) + Spacing.md }]}>
        <TouchableOpacity
          style={styles.footerBtn}
          onPress={() => {
            props.navigation.closeDrawer();
            router.push('/change-password');
          }}
        >
          <Ionicons name="key-outline" size={18} color={Colors.primaryDark} />
          <Text style={styles.footerBtnText}>Changer le mot de passe</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.footerBtn, styles.logoutBtn]}
          onPress={async () => {
            props.navigation.closeDrawer();
            await signOut();
          }}
        >
          <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
          <Text style={[styles.footerBtnText, { color: Colors.danger }]}>Se déconnecter</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.surface,
  },
  header: {
    backgroundColor: Colors.primaryDark,
    paddingTop: 48,
    paddingBottom: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: 'rgba(255,255,255,0.12)',
    padding: Spacing.sm,
    borderRadius: Radius.md,
  },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  userMeta: {
    fontSize: 12,
    color: '#DCEEE3',
  },
  scroll: {
    paddingTop: Spacing.sm,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    padding: Spacing.md,
    gap: Spacing.xs,
    paddingBottom: Spacing.xl,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  logoutBtn: {
    backgroundColor: Colors.dangerBg,
  },
  footerBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
});
