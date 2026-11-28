import React from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '../src/lib/auth';
import { LoadingScreen } from '../src/components/UI';

export default function Index() {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!profile) return <Redirect href="/(auth)/login" />;
  if (profile.role === 'admin') return <Redirect href="/(admin)" />;
  if (profile.role === 'teacher') return <Redirect href="/(teacher)" />;
  return <Redirect href="/(parent)" />;
}
