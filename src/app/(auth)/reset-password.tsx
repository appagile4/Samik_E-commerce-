import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useResetPasswordMutation, useVerifyOtpMutation } from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ target?: string; channel?: 'MOBILE' | 'EMAIL' }>();
  const router = useRouter();

  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [verifyOtp, { isLoading: verifying }] = useVerifyOtpMutation();
  const [resetPassword, { isLoading: resetting }] = useResetPasswordMutation();

  const handleVerifyResetOtp = async () => {
    setErrorMsg(null);
    if (!params.target || otp.trim().length < 4) {
      setErrorMsg('Enter the verification code sent to your account.');
      return;
    }
    try {
      const res = await verifyOtp({
        channel: params.channel === 'EMAIL' ? 'EMAIL' : 'MOBILE',
        target: params.target,
        otp: otp.trim(),
        purpose: 'PASSWORD_RESET',
      }).unwrap();
      if (!res.resetToken) {
        setErrorMsg('Reset token could not be issued. Request a new code.');
        return;
      }
      setResetToken(res.resetToken);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    }
  };

  const handleSavePassword = async () => {
    setErrorMsg(null);
    if (!resetToken) return;
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    try {
      await resetPassword({ resetToken, password, confirmPassword }).unwrap();
      Alert.alert('Password Updated', 'Sign in with your new password.');
      router.replace('/(auth)/login');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="Set New Password"
        subtitle={params.target ? `Account: ${params.target}` : undefined}
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard>
          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {!resetToken ? (
            <>
              <Text style={styles.label}>Enter 6-Digit Reset OTP</Text>
              <TextInput
                value={otp}
                onChangeText={(txt) => setOtp(txt.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="000000"
                placeholderTextColor={SHOPIXO_COLORS.textMuted}
                style={styles.otpInput}
              />
              <PrimaryButton
                title="Verify Reset OTP"
                onPress={handleVerifyResetOtp}
                loading={verifying}
                style={{ marginTop: SPACING.xl }}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>New Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Min 8 characters"
                placeholderTextColor={SHOPIXO_COLORS.textMuted}
                secureTextEntry
                style={styles.input}
              />
              <Text style={[styles.label, { marginTop: SPACING.md }]}>
                Confirm New Password
              </Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter password"
                placeholderTextColor={SHOPIXO_COLORS.textMuted}
                secureTextEntry
                style={styles.input}
              />
              <PrimaryButton
                title="Save New Password"
                onPress={handleSavePassword}
                loading={resetting}
                style={{ marginTop: SPACING.xl }}
              />
            </>
          )}
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg },
  errorBox: {
    backgroundColor: SHOPIXO_COLORS.dangerSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  errorText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.danger },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  otpInput: {
    height: 52,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: SHOPIXO_COLORS.brandRoyal,
    backgroundColor: SHOPIXO_COLORS.background,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 8,
    color: SHOPIXO_COLORS.textPrimary,
  },
  input: {
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
    color: SHOPIXO_COLORS.textPrimary,
  },
});
