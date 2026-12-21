import { router } from 'expo-router';
import { CreditCard } from 'lucide-react-native';
import React, { memo, useCallback } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView, ToneKind } from '@/components/common/StateViews';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { useGetMyPaymentsQuery } from '@/features/payments/paymentApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { PaymentRecord } from '@/types/api';
import {
  extractApiErrorMessage,
  formatDateTime,
  formatNPR,
  formatStatusLabel,
} from '@/utils/formatters';

function getPayTone(status?: string): ToneKind {
  const s = (status || '').toUpperCase();
  if (s === 'PAID' || s === 'COMPLETED') return 'success';
  if (s === 'FAILED' || s === 'CANCELLED') return 'danger';
  return 'warning';
}

const PaymentHistoryCard = memo(function PaymentHistoryCard({
  pay,
}: {
  pay: PaymentRecord;
}) {
  const { colors, radii, shadows } = useThemeTokens();

  return (
    <View
      style={[
        styles.card,
        shadows.card,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>
          {formatNPR(pay.amount, pay.currency || 'NPR')}
        </Text>
        <BadgePill label={formatStatusLabel(pay.status)} tone={getPayTone(pay.status)} />
      </View>

      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
        Order #{pay.order?.orderNumber || pay.orderId.slice(0, 8)} · Provider: {pay.provider}
      </Text>
      <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
        Ref: {pay.providerRef || 'Pending reference'} · {formatDateTime(pay.createdAt)}
      </Text>

      {pay.refunds && pay.refunds.length > 0 ? (
        <View style={[styles.refundBox, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
          <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '800' }}>
            Refunds ({pay.refunds.length})
          </Text>
          {pay.refunds.map((ref) => (
            <Text key={ref.id} style={{ color: colors.textSecondary, fontSize: 12 }}>
              • {formatNPR(ref.amount)} · {formatStatusLabel(ref.status)} (
              {ref.status === 'COMPLETED' ? 'Credited' : 'Initiated / Processing'})
            </Text>
          ))}
        </View>
      ) : null}

      {(pay.status === 'PENDING' || pay.status === 'FAILED') && pay.provider !== 'COD' ? (
        <ShopixoButton
          title="Verify or Retry Payment"
          size="sm"
          variant="soft"
          onPress={() =>
            router.push({
              pathname: '/checkout/payment',
              params: {
                orderId: pay.orderId,
                paymentId: pay.id,
                provider: pay.provider,
                providerRef: pay.providerRef || '',
              },
            })
          }
        />
      ) : null}
    </View>
  );
});

export default function CustomerPaymentsHistoryScreen() {
  const { colors } = useThemeTokens();
  const paymentsQuery = useGetMyPaymentsQuery();

  const keyExtractor = useCallback((item: PaymentRecord) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: PaymentRecord }) => <PaymentHistoryCard pay={item} />,
    [],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Payment & Refund History" subtitle="All gateway attempts & refund credits" />

      {paymentsQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : paymentsQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(paymentsQuery.error)}
            onRetry={() => void paymentsQuery.refetch()}
          />
        </View>
      ) : (paymentsQuery.data || []).length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<CreditCard size={24} color={colors.primary} />}
            title="No payment transactions yet"
            message="Completed and pending order payments appear here with full transaction references."
          />
        </View>
      ) : (
        <FlatList
          data={paymentsQuery.data || []}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              refreshing={paymentsQuery.isFetching}
              onRefresh={() => void paymentsQuery.refetch()}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: 16, gap: 12, paddingBottom: 28 },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refundBox: { padding: 10, gap: 4, marginTop: 4 },
});
