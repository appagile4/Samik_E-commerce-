import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const [identifier, setIdentifier] = useState('');
  const [channel, setChannel] = useState<'EMAIL' | 'MOBILE'>('MOBILE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [forgotPassword, { isLoading }] = useForgotPasswordMutation();

  const handleRequestReset = useCallback(async () => {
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
  }, [channel, forgotPassword, identifier, router]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader title="Reset Partner Password" subtitle="Receive a verification OTP" />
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
            <Text
              style={[
                typography.bodyRegular,
                { color: colors.textSecondary, marginBottom: spacing.md },
              ]}
            >
              Choose whether to receive your password reset code via SMS/Mobile or Email.
            </Text>

            <View style={[styles.toggleRow, { gap: spacing.sm, marginBottom: spacing.md }]}>
              {(['MOBILE', 'EMAIL'] as const).map((item) => {
                const active = channel === item;
                return (
                  <Pressable
                    key={item}
                    onPress={() => setChannel(item)}
                    style={[
                      styles.toggleBtn,
                      {
                        paddingVertical: spacing.sm + 2,
                        borderRadius: radius.md,
                        backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                        borderColor: active ? colors.brandNavy : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        { fontWeight: '700', color: active ? colors.white : colors.textSecondary },
                      ]}
                    >
                      {item === 'MOBILE' ? 'Mobile SMS' : 'Email'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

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
                { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
              ]}
            >
              {channel === 'MOBILE' ? 'Registered Mobile Number' : 'Registered Email Address'}
            </Text>
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              placeholder={channel === 'MOBILE' ? '+97798XXXXXXXX' : 'partner@email.com'}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType={channel === 'MOBILE' ? 'phone-pad' : 'email-address'}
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
              title="Send Reset Code"
              onPress={handleRequestReset}
              loading={isLoading}
              style={{ marginTop: spacing.xl }}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  toggleRow: { flexDirection: 'row' },
  toggleBtn: { flex: 1, alignItems: 'center', borderWidth: 1 },
  errorBox: { borderWidth: 1 },
  input: { height: 48, borderWidth: 1 },
});
