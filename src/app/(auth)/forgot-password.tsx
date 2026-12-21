import { useRouter } from 'expo-router';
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
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useForgotPasswordMutation } from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [channel, setChannel] = useState<'EMAIL' | 'MOBILE'>('MOBILE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [forgotPassword, { isLoading }] = useForgotPasswordMutation();

  const handleRequestReset = async () => {
    setErrorMsg(null);
    if (!identifier.trim()) {
      setErrorMsg('Enter your registered email address or mobile number.');
      return;
    }

    try {
      await forgotPassword({
        identifier: identifier.trim(),
        channel,
      }).unwrap();
      router.push({
        pathname: '/(auth)/reset-password',
        params: { target: identifier.trim(), channel },
      });
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader title="Reset Partner Password" subtitle="Receive a verification OTP" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard>
          <Text style={styles.hint}>
            Choose whether to receive your password reset code via SMS/Mobile or Email.
          </Text>

          <View style={styles.toggleRow}>
            {(['MOBILE', 'EMAIL'] as const).map((item) => (
              <Pressable
                key={item}
                onPress={() => setChannel(item)}
                style={[styles.toggleBtn, channel === item && styles.toggleActive]}
              >
                <Text
                  style={[styles.toggleText, channel === item && styles.toggleTextActive]}
                >
                  {item === 'MOBILE' ? 'Mobile SMS' : 'Email'}
                </Text>
              </Pressable>
            ))}
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>
            {channel === 'MOBILE' ? 'Registered Mobile Number' : 'Registered Email Address'}
          </Text>
          <TextInput
            value={identifier}
            onChangeText={setIdentifier}
            placeholder={channel === 'MOBILE' ? '+97798XXXXXXXX' : 'partner@email.com'}
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            autoCapitalize="none"
            keyboardType={channel === 'MOBILE' ? 'phone-pad' : 'email-address'}
            style={styles.input}
          />

          <PrimaryButton
            title="Send Reset Code"
            onPress={handleRequestReset}
            loading={isLoading}
            style={{ marginTop: SPACING.xl }}
          />
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg },
  hint: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  toggleActive: {
    backgroundColor: SHOPIXO_COLORS.brandNavy,
  },
  toggleText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textSecondary,
  },
  toggleTextActive: {
    color: SHOPIXO_COLORS.white,
  },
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
