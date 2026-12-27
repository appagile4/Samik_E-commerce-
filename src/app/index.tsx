import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Bike, ShieldCheck } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useDispatch, useSelector } from 'react-redux';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { setDutyState } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { LIGHT_COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function SplashRouteScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { accessToken, user, hydrated } = useSelector((s: RootState) => s.auth);

  const scale = useSharedValue(0.86);
  const opacity = useSharedValue(0);

  const { data: profile, isFetching, isError } = useGetProfileQuery(undefined, {
    skip: !hydrated || !accessToken,
  });

  useEffect(() => {
    scale.value = withSpring(1, { damping: 14, stiffness: 150 });
    opacity.value = withTiming(1, { duration: 420 });
  }, [opacity, scale]);

  const logoAnim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  useEffect(() => {
    if (!hydrated) return;

    if (!accessToken || !user) {
      const timer = setTimeout(() => {
        router.replace('/(auth)/login');
      }, 300);
      return () => clearTimeout(timer);
    }

    if (user.isMobileVerified === false) {
      router.replace('/(auth)/verify-otp');
      return;
    }

    if (isFetching) return;

    if (profile?.partner) {
      dispatch(
        setDutyState({
          dutyStatus: profile.partner.dutyStatus || 'OFFLINE',
          isOnline: Boolean(profile.partner.isOnline),
          lastHeartbeatAt: profile.partner.lastHeartbeatAt ?? null,
        }),
      );
    }

    const kyc = (
      profile?.partner?.status ||
      profile?.partner?.kycStatus ||
      profile?.application?.status ||
      ''
    ).toUpperCase();
    const onboarding = (profile?.partner?.onboardingStatus || '').toUpperCase();

    if (
      kyc === 'REJECTED' ||
      kyc === 'RESUBMISSION_REQUIRED' ||
      kyc === 'SUSPENDED' ||
      kyc === 'PENDING_APPROVAL' ||
      kyc === 'UNDER_REVIEW' ||
      kyc === 'SUBMITTED' ||
      kyc === 'SECURITY_DEPOSIT_PENDING'
    ) {
      router.replace('/onboarding/application-status');
      return;
    }

    if (onboarding === 'APPROVED' || kyc === 'APPROVED' || kyc === 'ACTIVE') {
      router.replace('/(tabs)/home');
      return;
    }

    if (isError) {
      router.replace('/(tabs)/home');
      return;
    }

    router.replace('/onboarding');
  }, [accessToken, dispatch, hydrated, isError, isFetching, profile, router, user]);

  return (
    <LinearGradient
      colors={['#0B162C', '#10244A']}
      style={styles.container}
    >
      <Animated.View style={[styles.logoBox, logoAnim]}>
        <View style={styles.emblem}>
          <Bike size={42} color={LIGHT_COLORS.brandNavy} />
        </View>
        <Text style={styles.brandTitle}>SAMIK DELIVERY</Text>
        <View style={styles.partnerBadge}>
          <ShieldCheck size={14} color={LIGHT_COLORS.dutyOnlineBg} />
          <Text style={styles.partnerLabel}>DELIVERY PARTNER</Text>
        </View>
      </Animated.View>

      <View style={styles.footer}>
        <ActivityIndicator color={LIGHT_COLORS.white} size="small" />
        <Text style={styles.footerText}>Preparing fleet dispatch &amp; live routes...</Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  logoBox: {
    alignItems: 'center',
  },
  emblem: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: LIGHT_COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 2.5,
    color: LIGHT_COLORS.white,
  },
  partnerBadge: {
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.pill,
  },
  partnerLabel: {
    ...TYPOGRAPHY.micro,
    color: LIGHT_COLORS.white,
    letterSpacing: 1.5,
  },
  footer: {
    position: 'absolute',
    bottom: 56,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  footerText: {
    ...TYPOGRAPHY.caption,
    color: 'rgba(255,255,255,0.8)',
  },
});
