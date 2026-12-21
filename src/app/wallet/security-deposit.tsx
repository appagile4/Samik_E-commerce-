import { useRouter } from 'expo-router';
import {
  AlertCircle,
  CheckCircle2,
  FileWarning,
  Shield,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import {
  useGetSecurityDepositQuery,
  useRequestDepositRefundMutation,
  useSubmitDepositDisputeMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
} from '@/utils/formatters';

export default function WalletSecurityDepositScreen() {
  const router = useRouter();
  const { data: deposit, isLoading, isFetching, refetch } = useGetSecurityDepositQuery();
  const [requestRefund, { isLoading: requestingRefund }] =
    useRequestDepositRefundMutation();
  const [submitDispute, { isLoading: disputing }] =
    useSubmitDepositDisputeMutation();

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');

  const handleRequestRefund = () => {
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
  };

  const handleSubmitDispute = async () => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Security Deposit Center"
        subtitle="Liability ledger, deductions & refunds"
        dark
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading || !deposit ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <>
            <SectionCard elevated style={{ marginBottom: SPACING.md }}>
              <View style={styles.topRow}>
                <Shield size={22} color={SHOPIXO_COLORS.brandRoyal} />
                <Text style={styles.title}>Deposit Summary</Text>
                <StatusPill label={deposit.status} />
              </View>

              <View style={styles.grid}>
                <View style={styles.cell}>
                  <Text style={styles.cellLabel}>Held Balance</Text>
                  <Text style={styles.cellVal}>
                    {formatCurrency(deposit.currentHeldBalance)}
                  </Text>
                </View>
                <View style={styles.cell}>
                  <Text style={styles.cellLabel}>Required</Text>
                  <Text style={styles.cellVal}>
                    {formatCurrency(deposit.requiredAmount)}
                  </Text>
                </View>
                <View style={styles.cell}>
                  <Text style={styles.cellLabel}>Pending</Text>
                  <Text style={[styles.cellVal, { color: SHOPIXO_COLORS.accentOrange }]}>
                    {formatCurrency(deposit.pendingAmount)}
                  </Text>
                </View>
                <View style={styles.cell}>
                  <Text style={styles.cellLabel}>Deducted</Text>
                  <Text style={[styles.cellVal, { color: SHOPIXO_COLORS.danger }]}>
                    {formatCurrency(deposit.deductedAmount)}
                  </Text>
                </View>
              </View>

              {deposit.pendingAmount > 0 ? (
                <PrimaryButton
                  title={`Complete Deposit Payment (${formatCurrency(deposit.pendingAmount)})`}
                  variant="success"
                  onPress={() => router.push('/onboarding/security-deposit')}
                  style={{ marginTop: SPACING.md }}
                />
              ) : null}
            </SectionCard>

            <SectionCard style={{ marginBottom: SPACING.md }}>
              <View style={styles.topRow}>
                {deposit.refundEligible ? (
                  <CheckCircle2 size={20} color={SHOPIXO_COLORS.dutyOnline} />
                ) : (
                  <AlertCircle size={20} color={SHOPIXO_COLORS.warning} />
                )}
                <Text style={styles.title}>Refund Eligibility Check</Text>
              </View>

              <Text style={styles.eligibilityText}>
                Active orders: {deposit.eligibilityDetails?.hasActiveOrders ? 'Yes (Block)' : 'Clear'} · Unresolved COD:{' '}
                {formatCurrency(deposit.eligibilityDetails?.unresolvedCodAmount)}
              </Text>

              <View style={styles.refundActions}>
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
                  icon={<FileWarning size={16} color={SHOPIXO_COLORS.brandNavy} />}
                  onPress={() => setDisputeOpen(true)}
                  style={{ flex: 1 }}
                />
              </View>
            </SectionCard>

            <Text style={styles.ledgerHeading}>Liability Ledger Entries</Text>
            <View style={{ gap: SPACING.sm }}>
              {deposit.ledgerEntries.length === 0 ? (
                <SectionCard>
                  <Text style={styles.emptyText}>No ledger transactions yet.</Text>
                </SectionCard>
              ) : (
                deposit.ledgerEntries.map((entry) => (
                  <SectionCard key={entry.id}>
                    <View style={styles.topRow}>
                      <StatusPill label={entry.txType} />
                      <Text style={styles.ledgerAmt}>
                        {formatCurrency(entry.amount)}
                      </Text>
                    </View>
                    {entry.reason ? (
                      <Text style={styles.reasonText}>Reason: {entry.reason}</Text>
                    ) : null}
                    {entry.policyBasis ? (
                      <Text style={styles.policyText}>
                        Policy Basis: {entry.policyBasis}
                      </Text>
                    ) : null}
                    <Text style={styles.dateText}>
                      {formatDateTime(entry.createdAt)} · Balance After:{' '}
                      {formatCurrency(entry.balanceAfter)}
                    </Text>
                  </SectionCard>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={disputeOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDisputeOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.title}>Raise Deduction Dispute</Text>
            <TextInput
              value={disputeReason}
              onChangeText={setDisputeReason}
              placeholder="Explain why this deduction or hold is contested..."
              multiline
              style={styles.textArea}
            />
            <View style={styles.refundActions}>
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
                onPress={() => void handleSubmitDispute()}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.md },
  cell: {
    width: '48.5%',
    backgroundColor: SHOPIXO_COLORS.background,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  cellLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  cellVal: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, marginTop: 2 },
  eligibilityText: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.sm,
  },
  refundActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  ledgerHeading: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  ledgerAmt: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  reasonText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, marginTop: 4 },
  policyText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.brandRoyal, marginTop: 2 },
  dateText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: 4 },
  emptyText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
  backdrop: { flex: 1, backgroundColor: SHOPIXO_COLORS.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  textArea: {
    marginTop: SPACING.md,
    minHeight: 100,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    padding: SPACING.md,
    textAlignVertical: 'top',
    ...TYPOGRAPHY.bodyRegular,
  },
});
