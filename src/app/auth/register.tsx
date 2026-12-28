import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, KeyRound, Lock, Mail, Phone, User } from 'lucide-react-native';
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
  useCompleteEmailRegistrationMutation,
  useRequestEmailOtpMutation,
  useVerifyEmailOtpMutation,
} from '@/features/auth/authApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import {
  extractApiErrorMessage,
  isValidNepalPhone,
  normalizeNepalPhone,
  validateStrongPassword,
} from '@/utils/formatters';

export default function CustomerRegisterScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    email?: string;
    registrationToken?: string;
    redirect?: string;
  }>();
  const navigateAfterAuth = () => {
    if (params.redirect && params.redirect.startsWith('/')) {
      router.replace(params.redirect as never);
    } else {
      router.replace('/(tabs)');
    }
  };

  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'DETAILS'>(
    params.registrationToken ? 'DETAILS' : 'EMAIL',
  );
  const [email, setEmail] = useState(params.email || '');
  const [otp, setOtp] = useState('');
  const [registrationToken, setRegistrationToken] = useState(params.registrationToken || '');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [requestOtp, { isLoading: sendingOtp }] = useRequestEmailOtpMutation();
  const [verifyOtp, { isLoading: verifyingOtp }] = useVerifyEmailOtpMutation();
  const [completeReg, { isLoading: completing }] = useCompleteEmailRegistrationMutation();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  const handleRequestOtp = async () => {
    setErrorMsg(null);
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    try {
      await requestOtp({ email: cleaned, purpose: 'EMAIL_AUTH' }).unwrap();
      setStep('OTP');
      setResendCooldown(60);
      showToast('Verification OTP sent to your email.', 'success');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to send verification code.'));
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    if (otp.trim().length < 6) {
      setErrorMsg('Enter the 6-digit verification code.');
      return;
    }
    try {
      const res = await verifyOtp({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        purpose: 'EMAIL_AUTH',
        deviceInfo: `Samik Mobile (${Platform.OS})`,
      }).unwrap();

      if ('status' in res && res.status === 'AUTHENTICATED') {
        showToast('Account already exists. Signed you in!', 'success');
        navigateAfterAuth();
        return;
      }
      if ('status' in res && res.status === 'REGISTRATION_REQUIRED') {
        setRegistrationToken(res.registrationToken);
        setStep('DETAILS');
        showToast('Email verified! Complete your profile.', 'success');
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Invalid or expired OTP.'));
    }
  };

  const handleCreateAccount = async () => {
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Enter your full name (minimum 2 characters).');
      return;
    }
    const normalizedPhone = normalizeNepalPhone(phone);
    if (!isValidNepalPhone(normalizedPhone)) {
      setErrorMsg('Enter a valid Nepal mobile number (e.g. +97798XXXXXXXX or 98XXXXXXXX).');
      return;
    }
    const pwdIssue = validateStrongPassword(password);
    if (pwdIssue) {
      setErrorMsg(pwdIssue);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    try {
      await completeReg({
        registrationToken,
        fullName: fullName.trim(),
        phone: normalizedPhone,
        password,
        confirmPassword,
      }).unwrap();
      showToast('Account created! Welcome to Samik.', 'success');
      navigateAfterAuth();
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Registration failed.'));
    }
  };

  const passwordChecks = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Uppercase & lowercase', ok: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: 'Number & symbol', ok: /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) },
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Create Samik Account"
        subtitle={
          step === 'EMAIL'
            ? 'Step 1 of 3 · Email verification'
            : step === 'OTP'
              ? 'Step 2 of 3 · Verify OTP'
              : 'Step 3 of 3 · Profile & password'
        }
      />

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
            {errorMsg ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
                <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
              </View>
            ) : null}

            {step === 'EMAIL' ? (
              <>
                <Text style={[styles.stepTitle, { color: colors.text }]}>
                  Verify your email first
                </Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary }]}>
                  We will send a 6-digit verification code before completing your Samik customer
                  profile.
                </Text>
                <ShopixoInput
                  label="Email Address"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  leftIcon={<Mail size={17} color={colors.textMuted} />}
                />
                <ShopixoButton
                  title="Send Verification OTP"
                  size="lg"
                  fullWidth
                  loading={sendingOtp}
                  onPress={() => void handleRequestOtp()}
                />
              </>
            ) : null}

            {step === 'OTP' ? (
              <>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Enter verification code</Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary }]}>
                  Sent to {email.trim().toLowerCase()}
                </Text>
                <ShopixoInput
                  label="6-Digit OTP"
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="123456"
                  keyboardType="number-pad"
                  maxLength={6}
                  leftIcon={<KeyRound size={17} color={colors.textMuted} />}
                  helperText="Check your email inbox or spam folder for the verification code."
                />
                <ShopixoButton
                  title="Verify Code"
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
                  loading={sendingOtp}
                  onPress={() => void handleRequestOtp()}
                />
              </>
            ) : null}

            {step === 'DETAILS' ? (
              <>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Finish your profile</Text>
                <ShopixoInput
                  label="Full Name"
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Aarav Shrestha"
                  leftIcon={<User size={17} color={colors.textMuted} />}
                />
                <ShopixoInput
                  label="Nepal Mobile Number"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+97798XXXXXXXX"
                  keyboardType="phone-pad"
                  leftIcon={<Phone size={17} color={colors.textMuted} />}
                  helperText="Used for order updates and delivery coordination"
                />
                <ShopixoInput
                  label="Create Password"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Strong password"
                  isPassword
                  leftIcon={<Lock size={17} color={colors.textMuted} />}
                />
                <View style={styles.checkList}>
                  {passwordChecks.map((c) => (
                    <View key={c.label} style={styles.checkRow}>
                      <CheckCircle2
                        size={14}
                        color={c.ok ? colors.success : colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.checkLabel,
                          { color: c.ok ? colors.success : colors.textMuted },
                        ]}
                      >
                        {c.label}
                      </Text>
                    </View>
                  ))}
                </View>
                <ShopixoInput
                  label="Confirm Password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter password"
                  isPassword
                  leftIcon={<Lock size={17} color={colors.textMuted} />}
                />
                <ShopixoButton
                  title="Complete Registration"
                  size="lg"
                  fullWidth
                  loading={completing}
                  onPress={() => void handleCreateAccount()}
                />
              </>
            ) : null}

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>OR CONTINUE WITH</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <GoogleContinueButton
              onSuccess={navigateAfterAuth}
              onError={(msg) => setErrorMsg(msg)}
            />

            <Pressable
              onPress={() =>
                router.replace(
                  params.redirect
                    ? { pathname: '/auth/login', params: { redirect: params.redirect } }
                    : '/auth/login',
                )
              }
              style={styles.switchLink}
            >
              <Text style={[styles.switchText, { color: colors.textSecondary }]}>
                Already have an account?{' '}
                <Text style={{ color: colors.primary, fontWeight: '800' }}>Sign In</Text>
              </Text>
            </Pressable>

            <Pressable onPress={() => router.push('/policies')} style={{ paddingTop: 2 }}>
              <Text style={{ color: colors.textMuted, fontSize: 11.5, textAlign: 'center', lineHeight: 17 }}>
                By registering, you agree to Samik&apos;s{' '}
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
  scroll: { padding: 18 },
  card: { borderWidth: 1, padding: 18, gap: 14 },
  stepTitle: { fontSize: 18, fontWeight: '800' },
  stepSub: { fontSize: 13, lineHeight: 19 },
  errorBanner: { padding: 10 },
  errorText: { fontSize: 12.5, fontWeight: '600' },
  checkList: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  checkLabel: { fontSize: 11.5, fontWeight: '600' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  switchLink: { alignItems: 'center', paddingTop: 4 },
  switchText: { fontSize: 13 },
});
