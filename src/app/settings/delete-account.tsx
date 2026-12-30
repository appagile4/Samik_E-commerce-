import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { stopDutyHeartbeat } from '@/services/locationService';
import { disconnectDeliverySocket, teardownPushOnLogout } from '@/services/socketAndPushService';
import {
  deliveryApi,
  useDeletePartnerAccountMutation,
  useLazyGetPartnerDeletionEligibilityQuery,
} from '@/store/deliveryApi';
import { logout } from '@/store/slices/authSlice';
import { resetDutyState } from '@/store/slices/dutySlice';
import { useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function DeliveryDeleteAccountScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { colors, radius, spacing, typography, layout } = useAppTheme();

  const [checkEligibility, eligibilityState] = useLazyGetPartnerDeletionEligibilityQuery();
  const [deletePartnerAccount, { isLoading: deleting }] = useDeletePartnerAccountMutation();

  const [reason, setReason] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void checkEligibility();
  }, [checkEligibility]);

  const eligibility = eligibilityState.data;
  const checking = eligibilityState.isLoading || eligibilityState.isFetching;
  const isBlocked = Boolean(eligibility && !eligibility.eligible);
  const requiresPassword = eligibility?.requiresPassword !== false;

  const handleRefresh = useCallback(() => {
    setErrorMsg(null);
    void checkEligibility();
  }, [checkEligibility]);

  const executeDeletion = useCallback(async () => {
    setErrorMsg(null);
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Please type DELETE in capital letters to confirm account deletion.');
      return;
    }
    if (requiresPassword && !currentPassword.trim()) {
      setErrorMsg('Please enter your current password.');
      return;
    }

    try {
      await deletePartnerAccount({
        confirmationText: confirmText.trim(),
        ...(currentPassword.trim() ? { currentPassword } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }).unwrap();

      stopDutyHeartbeat();
      disconnectDeliverySocket();
      await teardownPushOnLogout().catch(() => undefined);
      await secureTokenStorage.clearTokens();
      dispatch(resetDutyState());
      dispatch(logout());
      dispatch(deliveryApi.util.resetApiState());

      Alert.alert(
        'Account Deleted',
        'Your Samik Delivery Partner account has been permanently deleted.',
      );
      router.replace('/(auth)/login');
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'Unable to delete your delivery partner account right now.',
        ),
      );
    }
  }, [
    confirmText,
    currentPassword,
    deletePartnerAccount,
    dispatch,
    reason,
    requiresPassword,
    router,
  ]);

  const promptAndDelete = useCallback(() => {
    setErrorMsg(null);
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Please type DELETE in capital letters to confirm account deletion.');
      return;
    }
    if (requiresPassword && !currentPassword.trim()) {
      setErrorMsg('Please enter your current password.');
      return;
    }

    Alert.alert(
      'Permanently Delete Rider Account?',
      'This cannot be undone. Your KYC documents, saved bank profile, push tokens, and rider login access will be permanently removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: () => {
            void executeDeletion();
          },
        },
      ],
    );
  }, [confirmText, currentPassword, executeDeletion, requiresPassword]);

  const checklistRows = eligibility
    ? [
        {
          label: 'Duty Status Offline',
          ok: !eligibility.isOnline,
          value: eligibility.isOnline ? 'Currently ON DUTY / ONLINE' : 'OFFLINE',
        },
        {
          label: 'Active / Offered Jobs',
          ok: eligibility.activeJobsCount === 0,
          value:
            eligibility.activeJobsCount === 0
              ? 'No active jobs'
              : `${eligibility.activeJobsCount} active`,
        },
        {
          label: 'Unsettled COD Cash',
          ok: eligibility.unsettledCodCount === 0,
          value:
            eligibility.unsettledCodCount === 0
              ? 'Settled (Rs 0)'
              : `${eligibility.unsettledCodCount} pending (${formatCurrency(eligibility.unsettledCodAmount)})`,
        },
        {
          label: 'Wallet & Pending Payouts',
          ok: eligibility.pendingWithdrawalsCount === 0 && eligibility.walletUnpaidAmount === 0,
          value:
            eligibility.pendingWithdrawalsCount === 0 && eligibility.walletUnpaidAmount === 0
              ? 'Cleared (Rs 0)'
              : `${formatCurrency(eligibility.walletUnpaidAmount)} / ${eligibility.pendingWithdrawalsCount} pending`,
        },
        {
          label: 'Security Deposit',
          ok: eligibility.inFlightRefundsCount === 0 && eligibility.heldDepositAmount === 0,
          value:
            eligibility.inFlightRefundsCount > 0
              ? 'Refund processing'
              : eligibility.heldDepositAmount === 0
                ? 'Settled / None held'
                : `${formatCurrency(eligibility.heldDepositAmount)} held`,
        },
      ]
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Delete Rider Account"
        subtitle="Clearance checks & permanent account removal"
        rightSlot={
          <Pressable
            onPress={handleRefresh}
            hitSlop={10}
            style={{ padding: 6 }}
            accessibilityLabel="Refresh deletion eligibility"
          >
            <RefreshCw size={18} color={colors.textPrimary} />
          </Pressable>
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: layout.horizontalPadding,
            paddingTop: spacing.lg,
            paddingBottom: spacing.xxxl,
          }}
        >
          <View style={[layout.contentContainerStyle, { gap: spacing.md }]}>
            <SectionCard
              style={{
                borderColor: colors.danger,
                backgroundColor: colors.dangerSoft,
                gap: spacing.xs,
              }}
            >
              <View style={styles.rowStart}>
                <AlertTriangle size={18} color={colors.danger} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[typography.body, { fontWeight: '800', color: colors.danger }]}>
                    Permanent Removal & Data Anonymization
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textPrimary, marginTop: 4, lineHeight: 18 },
                    ]}
                  >
                    Before deleting your Samik Delivery Partner account, you must be OFFLINE with
                    all active deliveries completed, COD cash settled, wallet payouts withdrawn, and
                    any security deposit refund finalized.
                  </Text>
                </View>
              </View>
            </SectionCard>

            <SectionCard style={{ gap: spacing.sm }}>
              <View style={styles.rowBetween}>
                <Text style={[typography.body, { fontWeight: '800', color: colors.textPrimary }]}>
                  Settlement & Duty Checklist
                </Text>
                <Pressable onPress={handleRefresh} style={styles.rowCenter}>
                  <RefreshCw size={13} color={colors.brandRoyal} />
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.brandRoyal, fontWeight: '700', marginLeft: 4 },
                    ]}
                  >
                    Recheck
                  </Text>
                </Pressable>
              </View>

              {checking ? (
                <View style={[styles.rowCenter, { paddingVertical: spacing.md, gap: 10 }]}>
                  <ActivityIndicator size="small" color={colors.brandRoyal} />
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Checking duty status, COD cash, wallet, and deposit...
                  </Text>
                </View>
              ) : eligibilityState.isError ? (
                <Text style={[typography.caption, { color: colors.danger }]}>
                  {extractApiErrorMessage(
                    eligibilityState.error,
                    'Could not load eligibility checklist right now.',
                  )}
                </Text>
              ) : (
                <View style={{ gap: spacing.xs + 2 }}>
                  {checklistRows.map((row) => (
                    <View
                      key={row.label}
                      style={[
                        styles.checkRow,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.background,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      {row.ok ? (
                        <CheckCircle2 size={16} color={colors.success} />
                      ) : (
                        <XCircle size={16} color={colors.danger} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            typography.caption,
                            { color: colors.textPrimary, fontWeight: '700' },
                          ]}
                        >
                          {row.label}
                        </Text>
                        <Text
                          style={[
                            typography.caption,
                            { color: row.ok ? colors.textSecondary : colors.danger, marginTop: 1 },
                          ]}
                        >
                          {row.value}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {isBlocked && eligibility ? (
                <View
                  style={[
                    styles.blockerBox,
                    {
                      backgroundColor: colors.dangerSoft,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.danger, fontWeight: '800', marginBottom: 4 },
                    ]}
                  >
                    Resolve these items first:
                  </Text>
                  {eligibility.blockers.map((item, idx) => (
                    <Text
                      key={idx}
                      style={[
                        typography.caption,
                        { color: colors.textPrimary, lineHeight: 18, marginTop: 2 },
                      ]}
                    >
                      • {item}
                    </Text>
                  ))}
                </View>
              ) : null}
            </SectionCard>

            <SectionCard style={{ gap: spacing.md }}>
              <Text style={[typography.body, { fontWeight: '800', color: colors.textPrimary }]}>
                Confirm Account Deletion
              </Text>

              <View>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, fontWeight: '700', marginBottom: 6 },
                  ]}
                >
                  Reason for leaving (optional)
                </Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  maxLength={300}
                  placeholder="Switching city, changing vehicle, privacy..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              {requiresPassword ? (
                <View>
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textSecondary, fontWeight: '700', marginBottom: 6 },
                    ]}
                  >
                    Current Password
                  </Text>
                  <View
                    style={[
                      styles.passwordWrap,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <TextInput
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Enter your password"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      style={[styles.passwordInput, { color: colors.textPrimary }]}
                    />
                    <Pressable onPress={() => setShowPassword((prev) => !prev)} hitSlop={8}>
                      {showPassword ? (
                        <EyeOff size={18} color={colors.textMuted} />
                      ) : (
                        <Eye size={18} color={colors.textMuted} />
                      )}
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <View>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, fontWeight: '700', marginBottom: 6 },
                  ]}
                >
                  Type DELETE to confirm
                </Text>
                <TextInput
                  value={confirmText}
                  onChangeText={setConfirmText}
                  placeholder="DELETE"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      color: colors.textPrimary,
                      fontWeight: '700',
                    },
                  ]}
                />
              </View>

              {errorMsg ? (
                <View
                  style={{
                    backgroundColor: colors.dangerSoft,
                    borderRadius: radius.sm,
                    padding: spacing.sm,
                  }}
                >
                  <Text style={[typography.caption, { color: colors.danger, fontWeight: '700' }]}>
                    {errorMsg}
                  </Text>
                </View>
              ) : null}

              <PrimaryButton
                title="Permanently Delete Rider Account"
                variant="danger"
                icon={<Trash2 size={16} color={colors.white} />}
                loading={deleting}
                disabled={checking || isBlocked}
                onPress={promptAndDelete}
              />
            </SectionCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  rowStart: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  blockerBox: { marginTop: 4 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  passwordWrap: {
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
  },
});
