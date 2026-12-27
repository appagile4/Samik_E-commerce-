import { useRouter } from 'expo-router';
import { Lock } from 'lucide-react-native';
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
import { StatusPill } from '@/components/StatusPill';
import {
  useGetProfileQuery,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function BankDetailsScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const { data: profile } = useGetProfileQuery();
  const [submitStep, { isLoading }] = useSubmitOnboardingStepMutation();

  const existingB = profile?.application?.bankInfo;
  const [accountHolderName, setAccountHolderName] = useState(
    existingB?.accountHolderName || profile?.application?.personalInfo?.fullName || '',
  );
  const [bankName, setBankName] = useState(existingB?.bankName || '');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState(existingB?.ifscCode || '');

  const handleSave = useCallback(async () => {
    const trimmedAcct = accountNumber.trim();
    if (!accountHolderName.trim() || !bankName.trim() || !ifscCode.trim()) {
      Alert.alert(
        'Bank Details Required',
        'Enter account holder name, bank name, and IFSC / SWIFT code.',
      );
      return;
    }

    if (!existingB?.maskedAccountNumber && trimmedAcct.length < 6) {
      Alert.alert('Account Number Required', 'Enter your valid bank account number.');
      return;
    }

    if (trimmedAcct && trimmedAcct !== confirmAccountNumber.trim()) {
      Alert.alert('Mismatch', 'Account number and confirmation do not match.');
      return;
    }

    try {
      await submitStep({
        step: 4,
        bankInfo: {
          accountHolderName: accountHolderName.trim(),
          bankName: bankName.trim(),
          ...(trimmedAcct ? { accountNumber: trimmedAcct } : {}),
          ifscCode: ifscCode.trim().toUpperCase(),
        },
      }).unwrap();
      router.push('/onboarding/security-deposit');
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  }, [
    accountHolderName,
    accountNumber,
    bankName,
    confirmAccountNumber,
    existingB?.maskedAccountNumber,
    ifscCode,
    router,
    submitStep,
  ]);

  const inputStyle = [
    styles.input,
    typography.bodyRegular,
    {
      borderRadius: radius.md,
      borderColor: colors.borderStrong,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.md,
      color: colors.textPrimary,
    },
  ];

  const labelStyle = [
    typography.caption,
    {
      fontWeight: '700' as const,
      color: colors.textPrimary,
      marginTop: spacing.md,
      marginBottom: spacing.xs,
    },
  ];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Step 4 · Bank Details"
        subtitle="Encrypted payout & deposit refund account"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard tone="success" style={{ marginBottom: spacing.md }}>
            <View style={[styles.noteRow, { gap: spacing.sm }]}>
              <Lock size={18} color={colors.dutyOnline} />
              <Text style={[typography.caption, { color: colors.success, flex: 1 }]}>
                Protected with AES-256-GCM encryption. Never shared with customers or other riders.
              </Text>
            </View>
          </SectionCard>

          {existingB?.maskedAccountNumber ? (
            <SectionCard style={{ marginBottom: spacing.md }}>
              <View style={styles.savedRow}>
                <View>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Saved Bank Account
                  </Text>
                  <Text
                    style={[
                      typography.body,
                      { fontWeight: '700', color: colors.textPrimary, marginTop: 2 },
                    ]}
                  >
                    {existingB.bankName} · {existingB.maskedAccountNumber}
                  </Text>
                </View>
                <StatusPill label={existingB.verificationStatus || 'SUBMITTED'} />
              </View>
            </SectionCard>
          ) : null}

          <SectionCard>
            <Text style={labelStyle}>Account Holder Name *</Text>
            <TextInput
              value={accountHolderName}
              onChangeText={setAccountHolderName}
              placeholder="Exact name matching bank passbook"
              placeholderTextColor={colors.textMuted}
              style={inputStyle}
            />

            <Text style={labelStyle}>Bank Name *</Text>
            <TextInput
              value={bankName}
              onChangeText={setBankName}
              placeholder="e.g. Nabil Bank / NIC Asia / SBI"
              placeholderTextColor={colors.textMuted}
              style={inputStyle}
            />

            <Text style={labelStyle}>
              {existingB?.maskedAccountNumber
                ? 'New Account Number (Leave blank to keep existing)'
                : 'Account Number *'}
            </Text>
            <TextInput
              value={accountNumber}
              onChangeText={setAccountNumber}
              placeholder="Enter account number"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              secureTextEntry
              style={inputStyle}
            />

            <Text style={labelStyle}>Confirm Account Number</Text>
            <TextInput
              value={confirmAccountNumber}
              onChangeText={setConfirmAccountNumber}
              placeholder="Re-enter account number"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={inputStyle}
            />

            <Text style={labelStyle}>IFSC / Branch Routing Code *</Text>
            <TextInput
              value={ifscCode}
              onChangeText={setIfscCode}
              placeholder="e.g. NARBNPKA / SBIN0001234"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              style={inputStyle}
            />

            <PrimaryButton
              title="Save & Review Security Deposit"
              onPress={handleSave}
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
  noteRow: { flexDirection: 'row', alignItems: 'center' },
  savedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: { height: 46, borderWidth: 1 },
});
