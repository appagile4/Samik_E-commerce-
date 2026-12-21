import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function VerifyOtpScreen() {
  const user = useSelector((s: RootState) => s.auth.user);
  const dispatch = useDispatch();
  const router = useRouter();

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

  const handleSendOtp = async () => {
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
      setErrorMsg(extractApiErrorMessage(err));
    }
  };

  const handleVerify = async () => {
    setErrorMsg(null);
    if (otp.trim().length < 4) {
      setErrorMsg('Enter the 6-digit verification OTP.');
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
      setErrorMsg(extractApiErrorMessage(err, 'Invalid or expired OTP code.'));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="OTP Verification"
        subtitle="Mandatory contact verification"
        showBack={false}
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard>
          <View style={styles.iconRow}>
            <View style={styles.badge}>
              <ShieldCheck size={24} color={SHOPIXO_COLORS.brandRoyal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Verify Your {channel === 'MOBILE' ? 'Mobile' : 'Email'}</Text>
              <Text style={styles.target}>{target || 'Not set'}</Text>
            </View>
          </View>

          <View style={styles.tabRow}>
            <Pressable
              onPress={() => {
                setChannel('MOBILE');
                setOtp('');
              }}
              style={[styles.tab, channel === 'MOBILE' && styles.tabActive]}
            >
              <Text style={[styles.tabText, channel === 'MOBILE' && styles.tabTextActive]}>
                Mobile OTP
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setChannel('EMAIL');
                setOtp('');
              }}
              style={[styles.tab, channel === 'EMAIL' && styles.tabActive]}
            >
              <Text style={[styles.tabText, channel === 'EMAIL' && styles.tabTextActive]}>
                Email OTP
              </Text>
            </Pressable>
          </View>

          {infoMsg ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{infoMsg}</Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>6-Digit Code</Text>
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
            title="Verify & Continue"
            onPress={handleVerify}
            loading={verifying}
            style={{ marginTop: SPACING.lg }}
          />

          <Pressable
            disabled={secondsLeft > 0 || sending}
            onPress={handleSendOtp}
            style={styles.resendBtn}
          >
            <Text style={styles.resendText}>
              {secondsLeft > 0
                ? `Resend OTP in ${secondsLeft}s`
                : 'Send / Resend Verification OTP'}
            </Text>
          </Pressable>
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: SPACING.lg,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
  },
  target: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
  tabRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  tab: {
    flex: 1,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: SHOPIXO_COLORS.brandNavy,
  },
  tabText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textSecondary,
  },
  tabTextActive: {
    color: SHOPIXO_COLORS.white,
  },
  infoBox: {
    backgroundColor: SHOPIXO_COLORS.infoSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  infoText: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.info,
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
  },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  otpInput: {
    height: 54,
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
  resendBtn: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
    marginTop: SPACING.sm,
  },
  resendText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandRoyal,
  },
});
