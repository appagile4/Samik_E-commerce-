import { Banknote, Upload } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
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
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import {
  useGetCodSummaryQuery,
  useSubmitCodSettlementMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
} from '@/utils/formatters';

export default function CodSettlementScreen() {
  const { data, isLoading, isFetching, refetch } = useGetCodSummaryQuery({
    page: 1,
    limit: 30,
  });
  const [submitSettlement, { isLoading: submitting }] =
    useSubmitCodSettlementMutation();

  const [selectedSuborderId, setSelectedSuborderId] = useState<string | null>(null);
  const [collectedAmount, setCollectedAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'QR'>('CASH');
  const [depositReference, setDepositReference] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [disputeNote, setDisputeNote] = useState('');

  const summary = data?.summary;
  const items = data?.items ?? [];

  const openSettleModal = (suborderId: string, expected: number) => {
    setSelectedSuborderId(suborderId);
    setCollectedAmount(String(expected));
    setDepositReference('');
    setProofUrl(null);
    setDisputeNote('');
  };

  const handleUploadReceipt = async () => {
    try {
      const file = await pickImageAsset('gallery');
      if (!file) return;
      const uploaded = await uploadSupportOrProofMedia(file);
      setProofUrl(uploaded.secureUrl);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    }
  };

  const handleConfirmSettlement = async () => {
    if (!selectedSuborderId) return;
    if (!depositReference.trim() && !disputeNote.trim()) {
      Alert.alert(
        'Deposit Reference Required',
        'Enter your bank / UPI deposit transaction reference number.',
      );
      return;
    }

    try {
      await submitSettlement({
        suborderId: selectedSuborderId,
        collectedAmount: Number(collectedAmount) || 0,
        collectionMethod: method,
        depositReference: depositReference.trim() || undefined,
        depositProofUrl: proofUrl || undefined,
        disputeNote: disputeNote.trim() || undefined,
      }).unwrap();
      setSelectedSuborderId(null);
      Alert.alert('COD Settlement Submitted', 'Sent to Finance for reconciliation.');
      void refetch();
    } catch (err) {
      Alert.alert('Settlement Failed', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="COD Cash Reconciliation"
        subtitle="Cash-in-hand & hub deposit receipts"
        dark
      />

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.suborderId}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
          ListHeaderComponent={
            <SectionCard style={styles.summaryCard}>
              <View style={styles.sumRow}>
                <View style={styles.sumCol}>
                  <Text style={styles.sumLabel}>Cash In Hand</Text>
                  <Text style={[styles.sumVal, { color: SHOPIXO_COLORS.warning }]}>
                    {formatCurrency(summary?.pendingCashInHand)}
                  </Text>
                  <Text style={styles.sumCount}>{summary?.pendingCount ?? 0} pending</Text>
                </View>
                <View style={styles.sumCol}>
                  <Text style={styles.sumLabel}>Settled Total</Text>
                  <Text style={[styles.sumVal, { color: SHOPIXO_COLORS.dutyOnline }]}>
                    {formatCurrency(summary?.settledTotal)}
                  </Text>
                  <Text style={styles.sumCount}>{summary?.settledCount ?? 0} cleared</Text>
                </View>
              </View>
            </SectionCard>
          }
          renderItem={({ item }) => (
            <SectionCard>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Banknote size={17} color={SHOPIXO_COLORS.brandNavy} />
                  <Text style={styles.orderCode}>
                    {item.masterOrderNumber || item.suborderId.slice(-6)}
                  </Text>
                </View>
                <StatusPill label={item.status} />
              </View>
              <Text style={styles.amtText}>
                Collected: {formatCurrency(item.collectedAmount ?? item.expectedAmount)}
              </Text>
              <Text style={styles.dateText}>
                Collected At: {formatDateTime(item.collectedAt)}
              </Text>
              {item.depositReference ? (
                <Text style={styles.dateText}>Ref: {item.depositReference}</Text>
              ) : null}

              {item.status !== 'SETTLED' && item.status !== 'RECONCILED' ? (
                <PrimaryButton
                  title="Submit Bank / Hub Deposit"
                  variant="secondary"
                  onPress={() =>
                    openSettleModal(
                      item.suborderId,
                      item.collectedAmount ?? item.expectedAmount,
                    )
                  }
                  style={{ marginTop: SPACING.md }}
                />
              ) : null}
            </SectionCard>
          )}
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.empty}>No COD orders pending reconciliation.</Text>
            </SectionCard>
          }
        />
      )}

      <Modal
        visible={Boolean(selectedSuborderId)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedSuborderId(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Submit COD Deposit</Text>

            <View style={styles.methodRow}>
              {(['CASH', 'UPI', 'QR'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMethod(m)}
                  style={[styles.methodChip, method === m && styles.methodActive]}
                >
                  <Text
                    style={[
                      styles.methodText,
                      method === m && { color: SHOPIXO_COLORS.white },
                    ]}
                  >
                    {m}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={collectedAmount}
              onChangeText={setCollectedAmount}
              keyboardType="numeric"
              placeholder="Amount (Rs)"
              style={styles.input}
            />
            <TextInput
              value={depositReference}
              onChangeText={setDepositReference}
              placeholder="Deposit Slip / UPI Ref Number"
              style={styles.input}
            />
            <TextInput
              value={disputeNote}
              onChangeText={setDisputeNote}
              placeholder="Optional note / discrepancy reason"
              style={styles.input}
            />

            <Pressable onPress={() => void handleUploadReceipt()} style={styles.uploadBtn}>
              <Upload size={16} color={SHOPIXO_COLORS.brandNavy} />
              <Text style={styles.uploadText}>
                {proofUrl ? 'Receipt Uploaded' : 'Upload Deposit Receipt Image'}
              </Text>
            </Pressable>

            <View style={styles.modalActions}>
              <PrimaryButton
                title="Cancel"
                variant="outline"
                onPress={() => setSelectedSuborderId(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Submit Settlement"
                variant="success"
                loading={submitting}
                onPress={() => void handleConfirmSettlement()}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, gap: SPACING.sm + 2, paddingBottom: SPACING.xxxl },
  summaryCard: { marginBottom: SPACING.sm },
  sumRow: { flexDirection: 'row', gap: SPACING.md },
  sumCol: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  sumLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  sumVal: { ...TYPOGRAPHY.h2, marginTop: 4 },
  sumCount: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  orderCode: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  amtText: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, marginTop: SPACING.xs },
  dateText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: 2 },
  empty: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
  backdrop: { flex: 1, backgroundColor: SHOPIXO_COLORS.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.sm,
  },
  sheetTitle: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary },
  methodRow: { flexDirection: 'row', gap: SPACING.sm },
  methodChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  methodActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  methodText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  uploadText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  modalActions: { flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.sm },
});
