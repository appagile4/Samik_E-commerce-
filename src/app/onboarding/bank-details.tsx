import { useRouter } from 'expo-router';
import { Lock } from 'lucide-react-native';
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
import { StatusPill } from '@/components/StatusPill';
import {
  useGetProfileQuery,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function BankDetailsScreen() {
  const router = useRouter();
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

  const handleSave = async () => {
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
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="Step 4 · Bank Details"
        subtitle="Encrypted payout & deposit refund account"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <SectionCard style={styles.securityNote}>
          <View style={styles.noteRow}>
            <Lock size={18} color={SHOPIXO_COLORS.dutyOnline} />
            <Text style={styles.noteText}>
              Protected with AES-256-GCM encryption. Never shared with customers or other riders.
            </Text>
          </View>
        </SectionCard>

        {existingB?.maskedAccountNumber ? (
          <SectionCard style={{ marginBottom: SPACING.md }}>
            <View style={styles.savedRow}>
              <View>
                <Text style={styles.savedLabel}>Saved Bank Account</Text>
                <Text style={styles.savedVal}>
                  {existingB.bankName} · {existingB.maskedAccountNumber}
                </Text>
              </View>
              <StatusPill label={existingB.verificationStatus || 'SUBMITTED'} />
            </View>
          </SectionCard>
        ) : null}

        <SectionCard>
          <Text style={styles.label}>Account Holder Name *</Text>
          <TextInput
            value={accountHolderName}
            onChangeText={setAccountHolderName}
            placeholder="Exact name matching bank passbook"
            style={styles.input}
          />

          <Text style={styles.label}>Bank Name *</Text>
          <TextInput
            value={bankName}
            onChangeText={setBankName}
            placeholder="e.g. Nabil Bank / NIC Asia / SBI"
            style={styles.input}
          />

          <Text style={styles.label}>
            {existingB?.maskedAccountNumber
              ? 'New Account Number (Leave blank to keep existing)'
              : 'Account Number *'}
          </Text>
          <TextInput
            value={accountNumber}
            onChangeText={setAccountNumber}
            placeholder="Enter account number"
            keyboardType="number-pad"
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.label}>Confirm Account Number</Text>
          <TextInput
            value={confirmAccountNumber}
            onChangeText={setConfirmAccountNumber}
            placeholder="Re-enter account number"
            keyboardType="number-pad"
            style={styles.input}
          />

          <Text style={styles.label}>IFSC / Branch Routing Code *</Text>
          <TextInput
            value={ifscCode}
            onChangeText={setIfscCode}
            placeholder="e.g. NARBNPKA / SBIN0001234"
            autoCapitalize="characters"
            style={styles.input}
          />

          <PrimaryButton
            title="Save & Review Security Deposit"
            onPress={handleSave}
            loading={isLoading}
            style={{ marginTop: SPACING.xl }}
          />
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  securityNote: {
    backgroundColor: SHOPIXO_COLORS.successSoft,
    borderColor: '#BBF7D0',
    marginBottom: SPACING.md,
  },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  noteText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.success, flex: 1 },
  savedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  savedLabel: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted },
  savedVal: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary, marginTop: 2 },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textPrimary,
  },
});
