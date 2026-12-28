import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, KeyRound, Lock, Mail } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GoogleContinueButton } from '@/components/auth/GoogleContinueButton';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import {
  useLoginWithPasswordMutation,
  useRequestEmailOtpMutation,
  useVerifyEmailOtpMutation,
} from '@/features/auth/authApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function CustomerLoginScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ redirect?: string }>();

  const [authTab, setAuthTab] = useState<'PASSWORD' | 'OTP'>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpSentEmail, setOtpSentEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  const [loginWithPassword, { isLoading: passwordLoading }] = useLoginWithPasswordMutation();
  const [requestOtp, { isLoading: requestingOtp }] = useRequestEmailOtpMutation();
  const [verifyOtp, { isLoading: verifyingOtp }] = useVerifyEmailOtpMutation();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleEmailChange = (text: string) => {
    setEmail(text);
    setFormError(null);
    if (otpRequested && text.trim().toLowerCase() !== otpSentEmail) {
      setOtpRequested(false);
      setOtp('');
      setResendCooldown(0);
    }
  };

  const navigateAfterAuth = () => {
    if (params.redirect && params.redirect.startsWith('/')) {
      router.replace(params.redirect as never);
    } else {
      router.replace('/(tabs)');
    }
  };

  const handlePasswordSubmit = async () => {
    setFormError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Enter your password.');
      return;
    }
    try {
      await loginWithPassword({
        email: cleanedEmail,
        password,
        deviceInfo: `Samik Mobile (${Platform.OS})`,
      }).unwrap();
      showToast('Welcome back to Samik!', 'success');
      navigateAfterAuth();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Invalid email or password.'));
    }
  };

  const handleSendOtp = async () => {
    setFormError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      setFormError('Enter a valid email address.');
      return;
    }
    try {
      await requestOtp({ email: cleanedEmail, purpose: 'EMAIL_AUTH' }).unwrap();
      setOtpSentEmail(cleanedEmail);
      setOtpRequested(true);
      setResendCooldown(60);
      showToast('6-digit OTP sent to your email.', 'success');
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Could not request OTP.'));
    }
  };

  const handleVerifyOtp = async () => {
    setFormError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (otp.trim().length < 6) {
      setFormError('Enter the 6-digit OTP from your email.');
      return;
    }
    try {
      const res = await verifyOtp({
        email: cleanedEmail,
        otp: otp.trim(),
        purpose: 'EMAIL_AUTH',
        deviceInfo: `Samik Mobile (${Platform.OS})`,
      }).unwrap();

      if ('status' in res && res.status === 'AUTHENTICATED') {
        showToast('Signed in successfully!', 'success');
        navigateAfterAuth();
      } else if ('status' in res && res.status === 'REGISTRATION_REQUIRED') {
        showToast('Email verified! Finish creating your profile.', 'info');
        router.replace({
          pathname: '/auth/register',
          params: {
            email: res.email,
            registrationToken: res.registrationToken,
          },
        });
      }
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'OTP verification failed.'));
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Sign In to Samik" subtitle="Customer Shopping Account" />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heroHeader}>
            <View style={[styles.logoFrame, { backgroundColor: colors.primarySoft }]}>
              <Image
                source={require('@/assets/images/shopixo-icon.png')}
                style={styles.logoImg}
                contentFit="contain"
              />
            </View>
            <Text style={[styles.headline, { color: colors.text }]}>Welcome back</Text>
            <Text style={[styles.subline, { color: colors.textSecondary }]}>
              Track orders, sync cart across devices, and check out faster.
            </Text>
          </View>

          <View
            style={[
              styles.card,
              shadows.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.lg,
              },
            ]}
          >
            <View style={[styles.tabRow, { backgroundColor: colors.surfaceMuted, borderRadius: radii.md }]}>
              <Pressable
                onPress={() => {
                  setAuthTab('PASSWORD');
                  setFormError(null);
                }}
                style={[
                  styles.tabBtn,
                  authTab === 'PASSWORD' && {
                    backgroundColor: colors.surface,
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: authTab === 'PASSWORD' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  Password
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAuthTab('OTP');
                  setFormError(null);
                }}
                style={[
                  styles.tabBtn,
                  authTab === 'OTP' && {
                    backgroundColor: colors.surface,
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: authTab === 'OTP' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  Email OTP
                </Text>
              </Pressable>
            </View>

            {formError ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
                <Text style={[styles.errorText, { color: colors.danger }]}>{formError}</Text>
              </View>
            ) : null}

            <ShopixoInput
              label="Email Address"
              value={email}
              onChangeText={handleEmailChange}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              leftIcon={<Mail size={17} color={colors.textMuted} />}
            />

            {authTab === 'PASSWORD' ? (
              <>
                <ShopixoInput
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  isPassword
                  leftIcon={<Lock size={17} color={colors.textMuted} />}
                />
                <Pressable
                  onPress={() => router.push('/auth/forgot-password')}
                  style={styles.forgotLink}
                  hitSlop={8}
                >
                  <Text style={[styles.linkText, { color: colors.primary }]}>
                    Forgot password?
                  </Text>
                </Pressable>
                <ShopixoButton
                  title="Sign In"
                  size="lg"
                  fullWidth
                  loading={passwordLoading}
                  onPress={() => void handlePasswordSubmit()}
                />
              </>
            ) : (
              <>
                {otpRequested ? (
                  <ShopixoInput
                    label="6-Digit Email OTP"
                    value={otp}
                    onChangeText={setOtp}
                    placeholder="Enter 6-digit code"
                    keyboardType="number-pad"
                    maxLength={6}
                    leftIcon={<KeyRound size={17} color={colors.textMuted} />}
                    helperText={
                      otpSentEmail
                        ? `Code sent to ${otpSentEmail}. Check your inbox or spam folder.`
                        : 'Check your inbox or spam folder for the verification code.'
                    }
                  />
                ) : null}

                {otpRequested ? (
                  <View style={styles.otpButtons}>
                    <ShopixoButton
                      title="Verify & Continue"
                      size="lg"
                      fullWidth
                      loading={verifyingOtp}
                      onPress={() => void handleVerifyOtp()}
                    />
                    <ShopixoButton
                      title={
                        resendCooldown > 0
                          ? `Resend OTP in ${resendCooldown}s`
                          : 'Resend Verification Code'
                      }
                      variant="ghost"
                      size="sm"
                      disabled={resendCooldown > 0}
                      loading={requestingOtp}
                      onPress={() => void handleSendOtp()}
                    />
                  </View>
                ) : (
                  <ShopixoButton
                    title="Send Login OTP"
                    size="lg"
                    fullWidth
                    loading={requestingOtp}
                    onPress={() => void handleSendOtp()}
                  />
                )}
              </>
            )}

            <View style={[styles.dividerRow]}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>OR CONTINUE WITH</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <GoogleContinueButton
              onSuccess={navigateAfterAuth}
              onError={(msg) => setFormError(msg)}
            />

            <View style={[styles.dividerRow]}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>NEW TO SAMIK?</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <ShopixoButton
              title="Create Customer Account"
              variant="soft"
              size="md"
              fullWidth
              icon={<ArrowRight size={16} color={colors.primary} />}
              onPress={() =>
                router.push(
                  params.redirect
                    ? { pathname: '/auth/register', params: { redirect: params.redirect } }
                    : '/auth/register',
                )
              }
            />

            <Pressable onPress={() => router.push('/policies')} style={{ paddingTop: 4 }}>
              <Text style={{ color: colors.textMuted, fontSize: 11.5, textAlign: 'center', lineHeight: 17 }}>
                By continuing, you agree to Samik&apos;s{' '}
                <Text style={{ color: colors.primary, fontWeight: '700' }}>
                  Terms, Return Policy &amp; Privacy Policy
                </Text>
                .
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 18, gap: 18 },
  heroHeader: { alignItems: 'center', gap: 6, marginTop: 4 },
  logoFrame: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  logoImg: { width: 42, height: 42 },
  headline: { fontSize: 22, fontWeight: '800' },
  subline: { fontSize: 13, textAlign: 'center', maxWidth: 300 },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  tabRow: { flexDirection: 'row', padding: 4 },
  tabBtn: { flex: 1, paddingVertical: 9, alignItems: 'center' },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  errorBanner: { padding: 10 },
  errorText: { fontSize: 12.5, fontWeight: '600' },
  forgotLink: { alignSelf: 'flex-end' },
  linkText: { fontSize: 12.5, fontWeight: '700' },
  otpButtons: { gap: 8 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
});
