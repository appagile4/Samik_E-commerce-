import { Redirect } from 'expo-router';
import React from 'react';
import { useAppSelector } from '@/store/hooks';
import { selectHasCompletedOnboarding } from '@/features/auth/authSelectors';

export default function IndexGate() {
  const hasCompletedOnboarding = useAppSelector(selectHasCompletedOnboarding);
  if (!hasCompletedOnboarding) {
    return <Redirect href="/onboarding" />;
  }
  return <Redirect href="/(tabs)" />;
}
