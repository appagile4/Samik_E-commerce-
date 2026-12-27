import { Link, useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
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
import { useDispatch } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useRegisterPartnerMutation } from '@/store/deliveryApi';
import { setCredentials } from '@/store/slices/authSlice';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage, formatPhoneNumber } from '@/utils/formatters';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function DeliveryRegisterScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { colors, radius, spacing, typography, layout } = useAppTheme();

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [registerPartner, { isLoading }] = useRegisterPartnerMutation();

  const handleRegister = useCallback(async () => {
    setErrorMsg(null);
    const cleanPhone = formatPhoneNumber(mobile);
    if (!fullName.trim() || !cleanPhone || !email.trim()) {
      setErrorMsg('Please enter your full name, mobile number, and email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    try {
      const deviceId = await secureTokenStorage.getOrCreateDeviceId();
      const session = await registerPartner({
        fullName: fullName.trim(),
        mobile: cleanPhone,
        email: email.trim().toLowerCase(),
        password,
        confirmPassword,
        deviceInfo: { platform: Platform.OS, deviceId },
      }).unwrap();

      if (session.user?.role !== 'DELIVERY_PARTNER') {
        setErrorMsg(
          'This account is not registered as a Delivery Partner. Please sign in through your assigned portal.',
        );
        return;
      }

      await secureTokenStorage.saveTokens(session.accessToken, session.refreshToken);
      dispatch(setCredentials({ user: session.user, accessToken: session.accessToken }));
      router.replace('/(auth)/verify-otp');
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'Unable to create your account right now. Please check your details and try again.',
        ),
      );
    }
  }, [confirmPassword, dispatch, email, fullName, mobile, password, registerPartner, router]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Partner Registration"
        subtitle="Create a dedicated Delivery Partner account"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[layout.contentContainerStyle, { maxWidth: 520 }]}>
          <SectionCard>
            <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.md }]}>
              Mobile verification via OTP is mandatory before uploading KYC and vehicle details.
            </Text>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.dangerBorder,
                    padding: spacing.md,
                    borderRadius: radius.md,
                    marginBottom: spacing.md,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.danger }]}>{errorMsg}</Text>
              </View>
            ) : null}

            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.sm,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Full Legal Name
            </Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g. Aarav Shrestha"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                typography.bodyRegular,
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
                  marginTop: spacing.sm,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Mobile Number (+977 / +91)
            </Text>
            <TextInput
              value={mobile}
              onChangeText={setMobile}
              placeholder="+97798XXXXXXXX"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              style={[
                styles.input,
                typography.bodyRegular,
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
                  marginTop: spacing.sm,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Email Address
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="rider@domain.com"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[
                styles.input,
                typography.bodyRegular,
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
                  marginTop: spacing.sm,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Password (min 8 characters)
            </Text>
            <View
              style={[
                styles.passwordWrap,
                {
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create a strong password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPass}
                style={[typography.bodyRegular, { flex: 1, color: colors.textPrimary }]}
              />
              <Pressable onPress={() => setShowPass((p) => !p)} hitSlop={8}>
                {showPass ? (
                  <EyeOff size={18} color={colors.textMuted} />
                ) : (
                  <Eye size={18} color={colors.textMuted} />
                )}
              </Pressable>
            </View>

            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.sm,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Confirm Password
            </Text>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPass}
              style={[
                styles.input,
                typography.bodyRegular,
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
              title="Create Account & Verify Mobile"
              onPress={handleRegister}
              loading={isLoading}
              style={{ marginTop: spacing.xl }}
            />
          </SectionCard>

          <View style={styles.loginRow}>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
              Already registered?
            </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable hitSlop={8}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.brandRoyal }]}>
                  Sign In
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
  errorBox: { borderWidth: 1 },
  input: { height: 46, borderWidth: 1 },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderWidth: 1,
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 20,
  },
});
