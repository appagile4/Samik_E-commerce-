import { router } from 'expo-router';
import { KeyRound, Lock, Mail } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import {
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useVerifyEmailOtpMutation,
} from '@/features/auth/authApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, validateStrongPassword } from '@/utils/formatters';

export default function ForgotPasswordScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'RESET'>('EMAIL');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [forgotPwd, { isLoading: requesting }] = useForgotPasswordMutation();
  const [verifyOtp, { isLoading: verifying }] = useVerifyEmailOtpMutation();
  const [resetPwd, { isLoading: resetting }] = useResetPasswordMutation();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const sendCode = async () => {
    setErrorMsg(null);
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    try {
      await forgotPwd({ email: cleaned }).unwrap();
      setStep('OTP');
      setCooldown(60);
      showToast('Password reset OTP sent to your email.', 'success');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Could not request password reset OTP.'));
    }
  };

  const verifyResetOtp = async () => {
    setErrorMsg(null);
    if (otp.trim().length < 6) {
      setErrorMsg('Enter the 6-digit reset OTP.');
      return;
    }
    try {
      const res = await verifyOtp({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        purpose: 'PASSWORD_RESET',
      }).unwrap();
      if ('resetToken' in res && res.resetToken) {
        setResetToken(res.resetToken);
        setStep('RESET');
        showToast('OTP verified. Set your new password.', 'success');
      } else {
        setErrorMsg('Verification could not be completed. Please request a new verification code.');
      }
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(err, 'The verification code is incorrect or expired.'),
      );
    }
  };

  const submitNewPassword = async () => {
    setErrorMsg(null);
    const issue = validateStrongPassword(password);
    if (issue) {
      setErrorMsg(issue);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    try {
      await resetPwd({ resetToken, password, confirmPassword }).unwrap();
      showToast('Password reset successfully. Please sign in.', 'success');
      router.replace('/auth/login');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to reset password.'));
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Reset Password" subtitle="Recover access securely via email OTP" />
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
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            ]}
          >
            {errorMsg ? (
              <View style={[styles.errBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
                <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '600' }}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            {step === 'EMAIL' ? (
              <>
                <ShopixoInput
                  label="Registered Email"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  leftIcon={<Mail size={17} color={colors.textMuted} />}
                />
                <ShopixoButton
                  title="Send Reset OTP"
                  size="lg"
                  fullWidth
                  loading={requesting}
                  onPress={() => void sendCode()}
                />
              </>
            ) : null}

            {step === 'OTP' ? (
              <>
                <ShopixoInput
                  label="6-Digit Reset OTP"
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="123456"
                  keyboardType="number-pad"
                  maxLength={6}
                  leftIcon={<KeyRound size={17} color={colors.textMuted} />}
                  helperText="Check your email inbox or spam folder for the verification code."
                />
                <ShopixoButton
                  title="Verify OTP"
                  size="lg"
                  fullWidth
                  loading={verifying}
                  onPress={() => void verifyResetOtp()}
                />
                <ShopixoButton
                  title={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  variant="ghost"
                  size="sm"
                  disabled={cooldown > 0}
                  onPress={() => void sendCode()}
                />
              </>
            ) : null}

            {step === 'RESET' ? (
              <>
                <ShopixoInput
                  label="New Password"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="8+ chars, upper, lower, digit & symbol"
                  isPassword
                  leftIcon={<Lock size={17} color={colors.textMuted} />}
                />
                <ShopixoInput
                  label="Confirm New Password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter new password"
                  isPassword
                  leftIcon={<Lock size={17} color={colors.textMuted} />}
                />
                <ShopixoButton
                  title="Update Password"
                  size="lg"
                  fullWidth
                  loading={resetting}
                  onPress={() => void submitNewPassword()}
                />
              </>
            ) : null}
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
  errBox: { padding: 10 },
});
