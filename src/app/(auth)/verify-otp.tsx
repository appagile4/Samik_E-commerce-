import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useSendOtpMutation, useVerifyOtpMutation } from '@/store/deliveryApi';
import { updateUserProfile } from '@/store/slices/authSlice';
import type { RootState } from '@/store/store';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function VerifyOtpScreen() {
  const user = useSelector((s: RootState) => s.auth.user);
  const dispatch = useDispatch();
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();

  const [channel, setChannel] = useState<'MOBILE' | 'EMAIL'>('MOBILE');
  const [otp, setOtp] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(45);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sendOtp, { isLoading: sending }] = useSendOtpMutation();
  const [verifyOtp, { isLoading: verifying }] = useVerifyOtpMutation();

  const target =
    channel === 'MOBILE' ? user?.mobile || '' : user?.email || '';

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  const handleSendOtp = useCallback(async () => {
    if (!target) {
      setErrorMsg(`No ${channel.toLowerCase()} found on your profile.`);
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await sendOtp({
        channel,
        target,
        purpose:
          channel === 'MOBILE'
            ? 'DELIVERY_MOBILE_VERIFY'
            : 'DELIVERY_EMAIL_VERIFY',
      }).unwrap();
      setSecondsLeft(45);
      setInfoMsg(`A 6-digit verification code was sent to ${target}.`);
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'Unable to send the verification code right now. Please try again.',
        ),
      );
    }
  }, [channel, sendOtp, target]);

  const handleVerify = useCallback(async () => {
    setErrorMsg(null);
    if (otp.trim().length < 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }
    try {
      await verifyOtp({
        channel,
        target,
        otp: otp.trim(),
        purpose:
          channel === 'MOBILE'
            ? 'DELIVERY_MOBILE_VERIFY'
            : 'DELIVERY_EMAIL_VERIFY',
      }).unwrap();

      if (channel === 'MOBILE') {
        dispatch(updateUserProfile({ isMobileVerified: true }));
        Alert.alert('Verified', 'Mobile number verified. Complete partner onboarding next.');
        router.replace('/onboarding');
      } else {
        dispatch(updateUserProfile({ isEmailVerified: true }));
        Alert.alert('Verified', 'Email verified.');
        if (user?.isMobileVerified) {
          router.replace('/onboarding');
        } else {
          setChannel('MOBILE');
          setOtp('');
        }
      }
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'The verification code is incorrect or expired. Please try again.',
        ),
      );
    }
  }, [channel, dispatch, otp, router, target, user, verifyOtp]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="OTP Verification"
        subtitle="Mandatory contact verification"
        showBack={false}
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
            <View style={[styles.iconRow, { gap: spacing.md, marginBottom: spacing.lg }]}>
              <View style={[styles.badge, { backgroundColor: colors.brandSky }]}>
                <ShieldCheck size={24} color={colors.brandRoyal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Verify Your {channel === 'MOBILE' ? 'Mobile' : 'Email'}
                </Text>
                <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: 2 }]}>
                  {target || 'Not set'}
                </Text>
              </View>
            </View>

            <View style={[styles.tabRow, { gap: spacing.sm, marginBottom: spacing.md }]}>
              <Pressable
                onPress={() => {
                  setChannel('MOBILE');
                  setOtp('');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                style={[
                  styles.tab,
                  {
                    paddingVertical: spacing.sm + 2,
                    borderRadius: radius.md,
                    backgroundColor: channel === 'MOBILE' ? colors.brandNavy : colors.surfaceMuted,
                    borderColor: channel === 'MOBILE' ? colors.brandNavy : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      fontWeight: '700',
                      color: channel === 'MOBILE' ? colors.white : colors.textSecondary,
                    },
                  ]}
                >
                  Mobile OTP
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setChannel('EMAIL');
                  setOtp('');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                style={[
                  styles.tab,
                  {
                    paddingVertical: spacing.sm + 2,
                    borderRadius: radius.md,
                    backgroundColor: channel === 'EMAIL' ? colors.brandNavy : colors.surfaceMuted,
                    borderColor: channel === 'EMAIL' ? colors.brandNavy : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      fontWeight: '700',
                      color: channel === 'EMAIL' ? colors.white : colors.textSecondary,
                    },
                  ]}
                >
                  Email OTP
                </Text>
              </Pressable>
            </View>

            {infoMsg ? (
              <View
                style={{
                  backgroundColor: colors.infoSoft,
                  padding: spacing.md,
                  borderRadius: radius.md,
                  marginBottom: spacing.md,
                }}
              >
                <Text style={[typography.caption, { color: colors.info }]}>{infoMsg}</Text>
              </View>
            ) : null}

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

            <Text
              style={[
                typography.caption,
                { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              6-Digit Code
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
              title="Verify & Continue"
              onPress={handleVerify}
              loading={verifying}
              style={{ marginTop: spacing.lg }}
            />

            <Pressable
              disabled={secondsLeft > 0 || sending}
              onPress={handleSendOtp}
              style={[styles.resendBtn, { paddingVertical: spacing.md, marginTop: spacing.sm }]}
            >
              <Text
                style={[
                  typography.caption,
                  tabularNums,
                  { fontWeight: '700', color: colors.brandRoyal },
                ]}
              >
                {secondsLeft > 0
                  ? `Resend OTP in ${secondsLeft}s`
                  : 'Send / Resend Verification OTP'}
              </Text>
            </Pressable>
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'center' },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabRow: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', borderWidth: 1 },
  otpInput: {
    height: 54,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 8,
  },
  resendBtn: { alignItems: 'center' },
});
