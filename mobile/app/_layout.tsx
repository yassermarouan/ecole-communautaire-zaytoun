import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { Slot, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../src/lib/auth';
import { NotificationsProvider } from '../src/lib/notifications';
import { useRealtimeHub } from '../src/lib/realtime';
import { LoadingScreen } from '../src/components/UI';

function RootNavigatorGuard() {
  const { profile, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useRealtimeHub(profile?.id);

  useEffect(() => {
    if (loading) return;

    const firstSegment = segments[0];
    const inAuthGroup = firstSegment === '(auth)';

    if (!profile) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (profile.must_change_password) {
      if (firstSegment !== 'change-password') {
        router.replace('/change-password');
      }
      return;
    }

    const expectedGroup =
      profile.role === 'admin'
        ? '(admin)'
        : profile.role === 'teacher'
          ? '(teacher)'
          : '(parent)';

    const isSharedRoute =
      firstSegment === 'notifications' ||
      firstSegment === 'change-password' ||
      firstSegment === 'chat';

    if (!isSharedRoute && firstSegment !== expectedGroup) {
      if (profile.role === 'admin') router.replace('/(admin)');
      else if (profile.role === 'teacher') router.replace('/(teacher)');
      else router.replace('/(parent)');
    }
  }, [profile, loading, segments, router]);

  if (loading) {
    return <LoadingScreen message="Initialisation de votre espace..." />;
  }

  return <Slot />;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <AuthProvider>
          <NotificationsProvider>
            <RootNavigatorGuard />
          </NotificationsProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
