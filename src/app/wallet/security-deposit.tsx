import { useRouter } from 'expo-router';
import {
  AlertCircle,
  CheckCircle2,
  FileWarning,
  Shield,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetSecurityDepositQuery,
  useRequestDepositRefundMutation,
  useSubmitDepositDisputeMutation,
} from '@/store/deliveryApi';
import { getResponsiveTileWidth, KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
} from '@/utils/formatters';

export default function WalletSecurityDepositScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data: deposit, isLoading, refetch } = useGetSecurityDepositQuery();
  const [requestRefund, { isLoading: requestingRefund }] =
    useRequestDepositRefundMutation();
  const [submitDispute, { isLoading: disputing }] =
    useSubmitDepositDisputeMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');

  const handleRequestRefund = useCallback(() => {
    Alert.alert(
      'Request Security Deposit Refund',
      'Backend will verify zero active deliveries, zero unresolved COD cash, and zero open disputes.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit Request',
          onPress: async () => {
            try {
              await requestRefund({
                reason: 'Rider requested security deposit refund',
                deactivateAccount: false,
              }).unwrap();
              Alert.alert('Refund Requested', 'Submitted for refund verification.');
              void refetch();
            } catch (err) {
              Alert.alert('Not Eligible Yet', extractApiErrorMessage(err));
            }
          },
        },
      ],
    );
  }, [refetch, requestRefund]);

  const handleSubmitDispute = useCallback(async () => {
    if (!disputeReason.trim()) {
      Alert.alert('Reason Required', 'Explain why you are disputing the deduction.');
      return;
    }
    try {
      await submitDispute({ reason: disputeReason.trim() }).unwrap();
      setDisputeOpen(false);
      setDisputeReason('');
      Alert.alert('Dispute Logged', 'Admin review notified.');
      void refetch();
    } catch (err) {
      Alert.alert('Dispute Error', extractApiErrorMessage(err));
    }
  }, [disputeReason, refetch, submitDispute]);

  const cellWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding + spacing.lg,
    spacing.sm,
    layout.isTablet ? 4 : 2,
    layout.contentMaxWidth - spacing.lg * 2,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Security Deposit Center"
        subtitle="Liability ledger, deductions & refunds"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          {isLoading && !deposit ? (
            <LoadingCardSkeleton count={3} />
          ) : !deposit ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                Security deposit summary unavailable right now.
              </Text>
            </SectionCard>
          ) : (
            <>
              <SectionCard elevated style={{ marginBottom: spacing.md }}>
                <View style={[styles.topRow, { gap: spacing.sm }]}>
                  <Shield size={22} color={colors.brandRoyal} />
                  <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
                    Deposit Summary
                  </Text>
                  <StatusPill label={deposit.status} />
                </View>

                <View style={[styles.grid, { gap: spacing.sm, marginTop: spacing.md }]}>
                  <View
                    style={[
                      styles.cell,
                      {
                        width: cellWidth,
                        backgroundColor: colors.background,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[typography.micro, { color: colors.textMuted }]}>
                      Held Balance
                    </Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.textPrimary, marginTop: 2 },
                      ]}
                    >
                      {formatCurrency(deposit.currentHeldBalance)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.cell,
                      {
                        width: cellWidth,
                        backgroundColor: colors.background,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Required</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.textPrimary, marginTop: 2 },
                      ]}
                    >
                      {formatCurrency(deposit.requiredAmount)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.cell,
                      {
                        width: cellWidth,
                        backgroundColor: colors.background,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Pending</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.accentOrange, marginTop: 2 },
                      ]}
                    >
                      {formatCurrency(deposit.pendingAmount)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.cell,
                      {
                        width: cellWidth,
                        backgroundColor: colors.background,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Deducted</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.danger, marginTop: 2 },
                      ]}
                    >
                      {formatCurrency(deposit.deductedAmount)}
                    </Text>
                  </View>
                </View>

                {deposit.pendingAmount > 0 ? (
                  <PrimaryButton
                    title={`Complete Deposit Payment (${formatCurrency(deposit.pendingAmount)})`}
                    variant="success"
                    onPress={() => router.push('/onboarding/security-deposit')}
                    style={{ marginTop: spacing.md }}
                  />
                ) : null}
              </SectionCard>

              <SectionCard style={{ marginBottom: spacing.md }}>
                <View style={[styles.topRow, { gap: spacing.sm }]}>
                  {deposit.refundEligible ? (
                    <CheckCircle2 size={20} color={colors.dutyOnline} />
                  ) : (
                    <AlertCircle size={20} color={colors.warning} />
                  )}
                  <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
                    Refund Eligibility Check
                  </Text>
                </View>

                <Text
                  style={[
                    typography.caption,
                    tabularNums,
                    { color: colors.textSecondary, marginTop: spacing.sm },
                  ]}
                >
                  Active orders: {deposit.eligibilityDetails?.hasActiveOrders ? 'Yes (Block)' : 'Clear'} · Unresolved COD:{' '}
                  {formatCurrency(deposit.eligibilityDetails?.unresolvedCodAmount)}
                </Text>

                <View style={[styles.refundActions, { gap: spacing.sm, marginTop: spacing.md }]}>
                  <PrimaryButton
                    title="Request Refund"
                    variant="primary"
                    loading={requestingRefund}
                    disabled={!deposit.refundEligible || deposit.currentHeldBalance <= 0}
                    onPress={handleRequestRefund}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    title="Raise Dispute"
                    variant="outline"
                    icon={<FileWarning size={16} color={colors.textPrimary} />}
                    onPress={() => setDisputeOpen(true)}
                    style={{ flex: 1 }}
                  />
                </View>
              </SectionCard>

              {deposit.latestRejection ? (
                <SectionCard tone="danger" style={{ marginBottom: spacing.md }}>
                  <Text style={[typography.h3, { color: colors.danger }]}>
                    Application Rejection Notice
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.sm }]}>
                    Category: {deposit.latestRejection.rejectionCategory.replace(/_/g, ' ')}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textPrimary, marginTop: spacing.xs }]}>
                    Reason: {deposit.latestRejection.rejectionReason}
                  </Text>
                </SectionCard>
              ) : null}

              {(deposit.refundRequests?.length ?? 0) > 0 ? (
                <SectionCard style={{ marginBottom: spacing.md }}>
                  <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
                    Refund Tracking ({deposit.refundRequests.length})
                  </Text>
                  <View style={{ gap: spacing.sm }}>
                    {deposit.refundRequests.map((req) => {
                      const txRef = req.refundReference || req.gatewayRefundRef;
                      return (
                        <View
                          key={req.id}
                          style={{
                            padding: spacing.sm,
                            borderRadius: radius.md,
                            backgroundColor: colors.background,
                            borderWidth: 1,
                            borderColor: colors.border,
                            gap: 4,
                          }}
                        >
                          <View style={[styles.topRow, { gap: spacing.sm }]}>
                            <StatusPill label={req.status} />
                            <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
                              {formatCurrency(req.approvedAmount || req.requestedAmount)}
                            </Text>
                          </View>
                          {req.refundCode ? (
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                              Refund ID: {req.refundCode}
                            </Text>
                          ) : null}
                          {txRef ? (
                            <Text
                              style={[
                                typography.caption,
                                { fontWeight: '700', color: colors.textPrimary },
                              ]}
                            >
                              Refund Reference: {txRef}
                            </Text>
                          ) : null}
                          {req.failureReason ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                              Failure Note: {req.failureReason}
                            </Text>
                          ) : null}
                          <Text style={[typography.micro, { color: colors.textMuted }]}>
                            Created: {formatDateTime(req.createdAt)}
                            {req.refundedAt ? ` · Completed: ${formatDateTime(req.refundedAt)}` : ''}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </SectionCard>
              ) : null}

              <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
                Liability Ledger Entries
              </Text>
              <View style={{ gap: spacing.sm }}>
                {deposit.ledgerEntries.length === 0 ? (
                  <SectionCard>
                    <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                      No ledger transactions yet.
                    </Text>
                  </SectionCard>
                ) : (
                  deposit.ledgerEntries.map((entry) => (
                    <SectionCard key={entry.id}>
                      <View style={[styles.topRow, { gap: spacing.sm }]}>
                        <StatusPill label={entry.txType} />
                        <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
                          {formatCurrency(entry.amount)}
                        </Text>
                      </View>
                      {entry.reason ? (
                        <Text style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 4 }]}>
                          Reason: {entry.reason}
                        </Text>
                      ) : null}
                      {entry.policyBasis ? (
                        <Text style={[typography.caption, { color: colors.brandRoyal, marginTop: 2 }]}>
                          Policy Basis: {entry.policyBasis}
                        </Text>
                      ) : null}
                      <Text style={[typography.micro, tabularNums, { color: colors.textMuted, marginTop: 4 }]}>
                        {formatDateTime(entry.createdAt)} · Balance After:{' '}
                        {formatCurrency(entry.balanceAfter)}
                      </Text>
                    </SectionCard>
                  ))
                )}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={disputeOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDisputeOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={KEYBOARD_BEHAVIOR}
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                padding: spacing.xl,
                paddingBottom: Math.max(spacing.xxxl, insets.bottom + spacing.md),
                maxWidth: layout.isTablet ? 520 : undefined,
                width: layout.isTablet ? '100%' : undefined,
                alignSelf: 'center',
              },
            ]}
          >
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Raise Deduction Dispute
            </Text>
            <TextInput
              value={disputeReason}
              onChangeText={setDisputeReason}
              placeholder="Explain why this deduction or hold is contested..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.textArea,
                typography.bodyRegular,
                {
                  marginTop: spacing.md,
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  padding: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />
            <View style={[styles.refundActions, { gap: spacing.sm, marginTop: spacing.md }]}>
              <PrimaryButton
                title="Cancel"
                variant="outline"
                onPress={() => setDisputeOpen(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Submit Dispute"
                variant="primary"
                loading={disputing}
                onPress={handleSubmitDispute}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { borderWidth: 1 },
  refundActions: { flexDirection: 'row' },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderWidth: 1, borderBottomWidth: 0 },
  textArea: {
    minHeight: 100,
    borderWidth: 1,
    textAlignVertical: 'top',
  },
});
