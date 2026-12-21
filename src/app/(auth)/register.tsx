import { Link, useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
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
import { useDispatch } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useRegisterPartnerMutation } from '@/store/deliveryApi';
import { setCredentials } from '@/store/slices/authSlice';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage, formatPhoneNumber } from '@/utils/formatters';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function DeliveryRegisterScreen() {
  const router = useRouter();
  const dispatch = useDispatch();

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [registerPartner, { isLoading }] = useRegisterPartnerMutation();

  const handleRegister = async () => {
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

      await secureTokenStorage.saveTokens(session.accessToken, session.refreshToken);
      dispatch(setCredentials({ user: session.user, accessToken: session.accessToken }));
      router.replace('/(auth)/verify-otp');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Registration failed. Check details.'));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="Partner Registration"
        subtitle="Create a dedicated Delivery Partner account"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <SectionCard>
          <Text style={styles.hint}>
            Mobile verification via OTP is mandatory before uploading KYC and vehicle details.
          </Text>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Full Legal Name</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="e.g. Aarav Shrestha"
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            style={styles.input}
          />

          <Text style={styles.label}>Mobile Number (+977 / +91)</Text>
          <TextInput
            value={mobile}
            onChangeText={setMobile}
            placeholder="+97798XXXXXXXX"
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Email Address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="rider@domain.com"
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.label}>Password (min 8 characters)</Text>
          <View style={styles.passwordWrap}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Create a strong password"
              placeholderTextColor={SHOPIXO_COLORS.textMuted}
              secureTextEntry={!showPass}
              style={styles.passwordInput}
            />
            <Pressable onPress={() => setShowPass((p) => !p)}>
              {showPass ? (
                <EyeOff size={18} color={SHOPIXO_COLORS.textMuted} />
              ) : (
                <Eye size={18} color={SHOPIXO_COLORS.textMuted} />
              )}
            </Pressable>
          </View>

          <Text style={styles.label}>Confirm Password</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter password"
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            secureTextEntry={!showPass}
            style={styles.input}
          />

          <PrimaryButton
            title="Create Account & Verify Mobile"
            onPress={handleRegister}
            loading={isLoading}
            style={{ marginTop: SPACING.xl }}
          />
        </SectionCard>

        <View style={styles.loginRow}>
          <Text style={styles.loginHint}>Already registered?</Text>
          <Link href="/(auth)/login" asChild>
            <Pressable>
              <Text style={styles.loginLink}>Sign In</Text>
            </Pressable>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
  },
  hint: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginBottom: SPACING.md,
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
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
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
  passwordWrap: {
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
    color: SHOPIXO_COLORS.textPrimary,
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: SPACING.xl,
  },
  loginHint: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
  },
  loginLink: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandRoyal,
  },
});
