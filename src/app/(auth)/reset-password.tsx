import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ target?: string; channel?: 'MOBILE' | 'EMAIL' }>();
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();

  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [verifyOtp, { isLoading: verifying }] = useVerifyOtpMutation();
  const [resetPassword, { isLoading: resetting }] = useResetPasswordMutation();

  const handleVerifyResetOtp = useCallback(async () => {
    setErrorMsg(null);
    if (!params.target) {
      setErrorMsg('Account details are missing. Please go back and request a new reset code.');
      return;
    }
    if (otp.trim().length < 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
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
        setErrorMsg('Verification could not be completed. Please request a new verification code.');
        return;
      }
      setResetToken(res.resetToken);
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'The verification code is incorrect or expired. Please try again.',
        ),
      );
    }
  }, [otp, params.channel, params.target, verifyOtp]);

  const handleSavePassword = useCallback(async () => {
    setErrorMsg(null);
    if (!resetToken) return;
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and confirmation password do not match.');
      return;
    }
    try {
      await resetPassword({ resetToken, password, confirmPassword }).unwrap();
      Alert.alert('Password Updated', 'Please sign in with your new password.');
      router.replace('/(auth)/login');
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'Unable to update your password right now. Please try again.',
        ),
      );
    }
  }, [confirmPassword, password, resetPassword, resetToken, router]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Set New Password"
        subtitle={params.target ? `Account: ${params.target}` : undefined}
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[layout.contentContainerStyle, { maxWidth: 480 }]}>
          <SectionCard>
            {errorMsg ? (
              <View
                style={{
                  backgroundColor: colors.dangerSoft,
                  padding: spacing.md,
                  borderRadius: radius.md,
                  marginBottom: spacing.md,
                }}
              >
                <Text style={[typography.caption, { color: colors.danger }]}>{errorMsg}</Text>
              </View>
            ) : null}

            {!resetToken ? (
              <>
                <Text
                  style={[
                    typography.caption,
                    { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
                  ]}
                >
                  Enter 6-Digit Reset OTP
                </Text>
                <TextInput
                  value={otp}
                  onChangeText={(txt) => setOtp(txt.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.otpInput,
                    tabularNums,
                    {
                      borderRadius: radius.md,
                      borderColor: colors.brandRoyal,
                      backgroundColor: colors.background,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <PrimaryButton
                  title="Verify Reset OTP"
                  onPress={handleVerifyResetOtp}
                  loading={verifying}
                  style={{ marginTop: spacing.xl }}
                />
              </>
            ) : (
              <>
                <Text
                  style={[
                    typography.caption,
                    { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
                  ]}
                >
                  New Password
                </Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Min 8 characters"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    typography.body,
                    {
                      borderRadius: radius.md,
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.background,
                      paddingHorizontal: spacing.md,
                      color: colors.textPrimary,
                    },
                  ]}
                />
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
                  Confirm New Password
                </Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    typography.body,
                    {
                      borderRadius: radius.md,
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.background,
                      paddingHorizontal: spacing.md,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <PrimaryButton
                  title="Save New Password"
                  onPress={handleSavePassword}
                  loading={resetting}
                  style={{ marginTop: spacing.xl }}
                />
              </>
            )}
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  otpInput: {
    height: 52,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 8,
  },
  input: {
    height: 48,
    borderWidth: 1,
  },
});
