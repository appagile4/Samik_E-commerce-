import { Link, useRouter } from 'expo-router';
import { Bike, Eye, EyeOff, Lock, Moon, ShieldAlert, Sun, User } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SectionCard } from '@/components/SectionCard';
import { useLoginPartnerMutation } from '@/store/deliveryApi';
import { setCredentials } from '@/store/slices/authSlice';
import type { RootState } from '@/store/store';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function DeliveryLoginScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  const { isDark, colors, radius, spacing, typography, layout, cycleMode } = useAppTheme();
  const expiredMsg = useSelector((s: RootState) => s.auth.sessionExpiredReason);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [loginPartner, { isLoading }] = useLoginPartnerMutation();

  const handleLogin = useCallback(async () => {
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg('Enter your registered email or mobile number and password.');
      return;
    }

    try {
      const deviceId = await secureTokenStorage.getOrCreateDeviceId();
      const session = await loginPartner({
        identifier: identifier.trim(),
        password,
        deviceInfo: {
          platform: Platform.OS,
          deviceId,
          app: 'Samik_Rider',
        },
      }).unwrap();

      if (session.user?.role !== 'DELIVERY_PARTNER') {
        setErrorMsg(
          'Access denied: this portal is exclusively for Delivery Partner accounts.',
        );
        return;
      }

      await secureTokenStorage.saveTokens(session.accessToken, session.refreshToken);
      dispatch(setCredentials({ user: session.user, accessToken: session.accessToken }));

      if (session.user.isMobileVerified === false || session.requiresMobileVerification) {
        router.replace('/(auth)/verify-otp');
        return;
      }
      router.replace('/');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Invalid delivery partner credentials.'));
    }
  }, [dispatch, identifier, loginPartner, password, router]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + spacing.md,
          paddingHorizontal: layout.horizontalPadding,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[layout.contentContainerStyle, { maxWidth: 480 }]}>
          <View style={styles.topUtilityRow}>
            <View style={styles.brandLockup}>
              <View style={[styles.brandIcon, { backgroundColor: colors.brandNavy }]}>
                <Bike size={22} color={colors.white} />
              </View>
              <View>
                <Text style={[typography.h2, { color: colors.textPrimary }]}>
                  Samik Delivery
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Partner Dispatch &amp; Earnings
                </Text>
              </View>
            </View>
            <Pressable
              onPress={cycleMode}
              hitSlop={8}
              accessibilityLabel="Switch light or dark theme"
              style={[
                styles.themeBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {isDark ? (
                <Sun size={18} color={colors.accentAmber} />
              ) : (
                <Moon size={18} color={colors.textPrimary} />
              )}
            </Pressable>
          </View>

          {expiredMsg ? (
            <View
              style={[
                styles.warningBox,
                {
                  backgroundColor: colors.warningSoft,
                  borderColor: colors.warningBorder,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  marginBottom: spacing.md,
                },
              ]}
            >
              <ShieldAlert size={18} color={colors.warning} />
              <Text style={[typography.caption, { color: colors.warning, flex: 1 }]}>
                {expiredMsg}
              </Text>
            </View>
          ) : null}

          <SectionCard elevated>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>Partner Sign In</Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: 2, marginBottom: spacing.lg },
              ]}
            >
              Restricted strictly to registered Delivery Partner accounts.
            </Text>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.dangerBorder,
                    borderRadius: radius.md,
                    padding: spacing.md,
                    marginBottom: spacing.md,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.danger, fontWeight: '600' }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            <Text
              style={[
                typography.caption,
                { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              Mobile Number or Email
            </Text>
            <View
              style={[
                styles.inputWrap,
                {
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <User size={18} color={colors.textMuted} />
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="+97798... or partner@email.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={[typography.body, { flex: 1, color: colors.textPrimary }]}
              />
            </View>

            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.md,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Password
            </Text>
            <View
              style={[
                styles.inputWrap,
                {
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Lock size={18} color={colors.textMuted} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                style={[typography.body, { flex: 1, color: colors.textPrimary }]}
              />
              <Pressable onPress={() => setShowPassword((p) => !p)} hitSlop={8}>
                {showPassword ? (
                  <EyeOff size={18} color={colors.textMuted} />
                ) : (
                  <Eye size={18} color={colors.textMuted} />
                )}
              </Pressable>
            </View>

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <Pressable hitSlop={8}>
                  <Text
                    style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}
                  >
                    Forgot password?
                  </Text>
                </Pressable>
              </Link>
            </View>

            <PrimaryButton
              title="Sign In to Duty"
              onPress={handleLogin}
              loading={isLoading}
            />
          </SectionCard>

          <View style={styles.footerCard}>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
              New to Samik Delivery?
            </Text>
            <Link href="/(auth)/register" asChild>
              <Pressable
                style={[
                  styles.registerBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderStrong,
                    borderRadius: radius.pill,
                  },
                ]}
              >
                <Text style={[typography.body, { fontWeight: '700', color: colors.brandRoyal }]}>
                  Register as Delivery Partner
                </Text>
              </Pressable>
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 24,
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
  },
  errorBox: {
    borderWidth: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    height: 48,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: 10,
    marginBottom: 18,
  },
  footerCard: {
    marginTop: 24,
    alignItems: 'center',
    gap: 10,
  },
  registerBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderWidth: 1,
  },
});
