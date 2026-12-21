import { LinearGradient } from 'expo-linear-gradient';
import { Link, useRouter } from 'expo-router';
import { Bike, Eye, EyeOff, Lock, ShieldAlert, User } from 'lucide-react-native';
import React, { useState } from 'react';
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
import { useDispatch, useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SectionCard } from '@/components/SectionCard';
import { useLoginPartnerMutation } from '@/store/deliveryApi';
import { setCredentials } from '@/store/slices/authSlice';
import type { RootState } from '@/store/store';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function DeliveryLoginScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const expiredMsg = useSelector((s: RootState) => s.auth.sessionExpiredReason);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [loginPartner, { isLoading }] = useLoginPartnerMutation();

  const handleLogin = async () => {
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
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient
          colors={[SHOPIXO_COLORS.brandNavy, SHOPIXO_COLORS.brandRoyal]}
          style={styles.hero}
        >
          <View style={styles.iconCircle}>
            <Bike size={30} color={SHOPIXO_COLORS.brandNavy} />
          </View>
          <Text style={styles.heroTitle}>Samik Rider</Text>
          <Text style={styles.heroSubtitle}>
            Partner Sign In · Fleet Operations & Payouts
          </Text>
        </LinearGradient>

        <View style={styles.body}>
          {expiredMsg ? (
            <View style={styles.warningBox}>
              <ShieldAlert size={18} color={SHOPIXO_COLORS.warning} />
              <Text style={styles.warningText}>{expiredMsg}</Text>
            </View>
          ) : null}

          <SectionCard elevated>
            <Text style={styles.cardHeading}>Partner Sign In</Text>
            <Text style={styles.cardHint}>
              Only registered Delivery Partner accounts can sign in here.
            </Text>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Mobile Number or Email</Text>
            <View style={styles.inputWrap}>
              <User size={18} color={SHOPIXO_COLORS.textMuted} />
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="+97798... or partner@email.com"
                placeholderTextColor={SHOPIXO_COLORS.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />
            </View>

            <Text style={[styles.label, { marginTop: SPACING.md }]}>Password</Text>
            <View style={styles.inputWrap}>
              <Lock size={18} color={SHOPIXO_COLORS.textMuted} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={SHOPIXO_COLORS.textMuted}
                secureTextEntry={!showPassword}
                style={styles.input}
              />
              <Pressable onPress={() => setShowPassword((p) => !p)} hitSlop={8}>
                {showPassword ? (
                  <EyeOff size={18} color={SHOPIXO_COLORS.textMuted} />
                ) : (
                  <Eye size={18} color={SHOPIXO_COLORS.textMuted} />
                )}
              </Pressable>
            </View>

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <Pressable>
                  <Text style={styles.linkText}>Forgot password?</Text>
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
            <Text style={styles.footerPrompt}>Want to deliver with Samik Rider?</Text>
            <Link href="/(auth)/register" asChild>
              <Pressable style={styles.registerBtn}>
                <Text style={styles.registerText}>Register as Delivery Partner</Text>
              </Pressable>
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    paddingBottom: SPACING.xxxl,
  },
  hero: {
    paddingTop: 64,
    paddingBottom: 44,
    paddingHorizontal: SPACING.xl,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    alignItems: 'center',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: SHOPIXO_COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  heroTitle: {
    ...TYPOGRAPHY.hero,
    color: SHOPIXO_COLORS.white,
  },
  heroSubtitle: {
    ...TYPOGRAPHY.caption,
    color: 'rgba(255,255,255,0.82)',
    marginTop: 4,
  },
  body: {
    paddingHorizontal: SPACING.lg,
    marginTop: -24,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  warningText: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.warning,
    flex: 1,
  },
  cardHeading: {
    ...TYPOGRAPHY.h2,
    color: SHOPIXO_COLORS.textPrimary,
  },
  cardHint: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
    marginBottom: SPACING.lg,
  },
  errorBox: {
    backgroundColor: SHOPIXO_COLORS.dangerSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.danger,
    fontWeight: '600',
  },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 50,
  },
  input: {
    flex: 1,
    ...TYPOGRAPHY.body,
    color: SHOPIXO_COLORS.textPrimary,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  linkText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandRoyal,
  },
  footerCard: {
    marginTop: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  footerPrompt: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
  },
  registerBtn: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  registerText: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandNavy,
  },
});
