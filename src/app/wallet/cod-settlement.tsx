import { Banknote, Upload } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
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
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import {
  useGetCodSummaryQuery,
  useSubmitCodSettlementMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import type { CodLedgerItem } from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
} from '@/utils/formatters';

export default function CodSettlementScreen() {
  const insets = useSafeAreaInsets();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data, isLoading, refetch } = useGetCodSummaryQuery({
    page: 1,
    limit: 30,
  });
  const [submitSettlement, { isLoading: submitting }] =
    useSubmitCodSettlementMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const [selectedSuborderId, setSelectedSuborderId] = useState<string | null>(null);
  const [collectedAmount, setCollectedAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'QR'>('CASH');
  const [depositReference, setDepositReference] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [disputeNote, setDisputeNote] = useState('');

  const summary = data?.summary;
  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const openSettleModal = useCallback((suborderId: string, expected: number) => {
    setSelectedSuborderId(suborderId);
    setCollectedAmount(String(expected));
    setDepositReference('');
    setProofUrl(null);
    setDisputeNote('');
  }, []);

  const handleUploadReceipt = useCallback(async () => {
    try {
      const file = await pickImageAsset('gallery');
      if (!file) return;
      const uploaded = await uploadSupportOrProofMedia(file);
      setProofUrl(uploaded.secureUrl);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    }
  }, []);

  const handleConfirmSettlement = useCallback(async () => {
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
  }, [
    collectedAmount,
    depositReference,
    disputeNote,
    method,
    proofUrl,
    refetch,
    selectedSuborderId,
    submitSettlement,
  ]);

  const keyExtractor = useCallback((item: CodLedgerItem) => item.suborderId, []);
  const renderItem = useCallback(
    ({ item }: { item: CodLedgerItem }) => (
      <View style={layout.contentContainerStyle}>
        <SectionCard>
          <View style={styles.rowBetween}>
            <View style={styles.rowLeft}>
              <Banknote size={17} color={colors.brandRoyal} />
              <Text style={[typography.body, tabularNums, { fontWeight: '700', color: colors.textPrimary }]}>
                {item.masterOrderNumber || item.suborderId.slice(-6)}
              </Text>
            </View>
            <StatusPill label={item.status} />
          </View>
          <Text style={[typography.h3, tabularNums, { color: colors.textPrimary, marginTop: spacing.xs }]}>
            Collected: {formatCurrency(item.collectedAmount ?? item.expectedAmount)}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: 2 }]}>
            Collected At: {formatDateTime(item.collectedAt)}
          </Text>
          {item.depositReference ? (
            <Text style={[typography.micro, tabularNums, { color: colors.textMuted, marginTop: 2 }]}>
              Ref: {item.depositReference}
            </Text>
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
              style={{ marginTop: spacing.md }}
            />
          ) : null}
        </SectionCard>
      </View>
    ),
    [
      colors.brandRoyal,
      colors.textMuted,
      colors.textPrimary,
      layout.contentContainerStyle,
      openSettleModal,
      spacing.md,
      spacing.xs,
      tabularNums,
      typography.body,
      typography.h3,
      typography.micro,
    ],
  );

  const listHeader = useMemo(
    () => (
      <View style={[layout.contentContainerStyle, { marginBottom: spacing.sm }]}>
        <SectionCard>
          <View style={[styles.sumRow, { gap: spacing.md }]}>
            <View
              style={[
                styles.sumCol,
                {
                  backgroundColor: colors.background,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[typography.micro, { color: colors.textMuted }]}>Cash In Hand</Text>
              <Text
                style={[
                  typography.h2,
                  tabularNums,
                  { color: colors.warning, marginTop: 4 },
                ]}
              >
                {formatCurrency(summary?.pendingCashInHand)}
              </Text>
              <Text style={[typography.caption, tabularNums, { color: colors.textSecondary, marginTop: 2 }]}>
                {summary?.pendingCount ?? 0} pending
              </Text>
            </View>
            <View
              style={[
                styles.sumCol,
                {
                  backgroundColor: colors.background,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[typography.micro, { color: colors.textMuted }]}>Settled Total</Text>
              <Text
                style={[
                  typography.h2,
                  tabularNums,
                  { color: colors.dutyOnline, marginTop: 4 },
                ]}
              >
                {formatCurrency(summary?.settledTotal)}
              </Text>
              <Text style={[typography.caption, tabularNums, { color: colors.textSecondary, marginTop: 2 }]}>
                {summary?.settledCount ?? 0} cleared
              </Text>
            </View>
          </View>
        </SectionCard>
      </View>
    ),
    [
      colors.background,
      colors.border,
      colors.dutyOnline,
      colors.textMuted,
      colors.textSecondary,
      colors.warning,
      layout.contentContainerStyle,
      radius.md,
      spacing.md,
      spacing.sm,
      summary?.pendingCashInHand,
      summary?.pendingCount,
      summary?.settledCount,
      summary?.settledTotal,
      tabularNums,
      typography.caption,
      typography.h2,
      typography.micro,
    ],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="COD Cash Reconciliation"
        subtitle="Cash-in-hand & hub deposit receipts"
      />

      <FlatList
        data={items}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
          gap: spacing.sm + 2,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
        ListEmptyComponent={
          <View style={layout.contentContainerStyle}>
            {isLoading && !data ? (
              <LoadingCardSkeleton count={4} />
            ) : (
              <SectionCard>
                <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                  No COD orders pending reconciliation.
                </Text>
              </SectionCard>
            )}
          </View>
        }
      />

      <Modal
        visible={Boolean(selectedSuborderId)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedSuborderId(null)}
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
                gap: spacing.sm,
                maxWidth: layout.isTablet ? 520 : undefined,
                width: layout.isTablet ? '100%' : undefined,
                alignSelf: 'center',
              },
            ]}
          >
            <Text style={[typography.h2, { color: colors.textPrimary }]}>Submit COD Deposit</Text>

            <View style={[styles.methodRow, { gap: spacing.sm }]}>
              {(['CASH', 'UPI', 'QR'] as const).map((m) => {
                const active = method === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMethod(m)}
                    style={[
                      styles.methodChip,
                      {
                        borderRadius: radius.md,
                        backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                        borderColor: active ? colors.brandNavy : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        { fontWeight: '700', color: active ? colors.white : colors.textPrimary },
                      ]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={collectedAmount}
              onChangeText={setCollectedAmount}
              keyboardType="numeric"
              placeholder="Amount (Rs)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                typography.bodyRegular,
                tabularNums,
                {
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  paddingHorizontal: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />
            <TextInput
              value={depositReference}
              onChangeText={setDepositReference}
              placeholder="Deposit Slip / UPI Ref Number"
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
            <TextInput
              value={disputeNote}
              onChangeText={setDisputeNote}
              placeholder="Optional note / discrepancy reason"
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

            <Pressable
              onPress={handleUploadReceipt}
              style={[
                styles.uploadBtn,
                { borderRadius: radius.md, backgroundColor: colors.brandSky },
              ]}
            >
              <Upload size={16} color={colors.brandRoyal} />
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                {proofUrl ? 'Receipt Uploaded' : 'Upload Deposit Receipt Image'}
              </Text>
            </Pressable>

            <View style={[styles.modalActions, { gap: spacing.md, marginTop: spacing.sm }]}>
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
                onPress={handleConfirmSettlement}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  sumRow: { flexDirection: 'row' },
  sumCol: { flex: 1, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  methodRow: { flexDirection: 'row' },
  methodChip: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  input: {
    height: 46,
    borderWidth: 1,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
  },
  modalActions: { flexDirection: 'row' },
});
