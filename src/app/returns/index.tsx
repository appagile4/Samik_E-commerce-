import { router } from 'expo-router';
import { CreditCard, Plus, RefreshCw, RotateCcw } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView, ToneKind } from '@/components/common/StateViews';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { useGetMyPaymentsQuery } from '@/features/payments/paymentApi';
import { useGetMyReturnsQuery } from '@/features/returns/returnApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { PaymentRefundRecord } from '@/types/api';
import { extractApiErrorMessage, formatNPR, formatShortDate, formatStatusLabel } from '@/utils/formatters';

function getTone(status?: string): ToneKind {
  const s = (status || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'APPROVED' || s === 'REFUNDED' || s === 'CREDITED') return 'success';
  if (s === 'REJECTED' || s === 'FAILED') return 'danger';
  if (s.includes('INITIATED') || s.includes('PROCESSING') || s.includes('PICKUP')) return 'primary';
  return 'warning';
}

export default function ReturnsAndRefundsHubScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const [tab, setTab] = useState<'RETURNS' | 'REFUNDS' | 'REPLACEMENTS'>('RETURNS');

  const returnsQuery = useGetMyReturnsQuery();
  const paymentsQuery = useGetMyPaymentsQuery();

  const refundsList = useMemo(() => {
    const out: (PaymentRefundRecord & { provider: string; orderNumber?: string })[] = [];
    for (const pay of paymentsQuery.data || []) {
      for (const ref of pay.refunds || []) {
        out.push({
          ...ref,
          provider: pay.provider,
          orderNumber: pay.order?.orderNumber,
        });
      }
    }
    return out.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [paymentsQuery.data]);

  const returns = returnsQuery.data?.returns || [];
  const replacements = returnsQuery.data?.replacements || [];

  const loading = returnsQuery.isLoading || paymentsQuery.isLoading;
  const refreshing = returnsQuery.isFetching || paymentsQuery.isFetching;

  const handleRefresh = () => {
    void returnsQuery.refetch();
    void paymentsQuery.refetch();
  };

  const idKeyExtractor = useCallback((item: { id: string }) => item.id, []);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Returns & Refunds"
        subtitle="Requests, pickup progress & credited refunds"
        rightAction={
          <ShopixoButton
            title="New Request"
            size="sm"
            variant="soft"
            icon={<Plus size={14} color={colors.primary} />}
            onPress={() => router.push('/returns/new')}
          />
        }
      />

      <View style={[styles.tabBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {(
          [
            { key: 'RETURNS', label: `Returns (${returns.length})` },
            { key: 'REFUNDS', label: `Refunds (${refundsList.length})` },
            { key: 'REPLACEMENTS', label: `Exchanges (${replacements.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[
                styles.tabBtn,
                active && { borderBottomColor: colors.primary, borderBottomWidth: 2.5 },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.textSecondary,
                  fontSize: 12.5,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : returnsQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(returnsQuery.error)}
            onRetry={handleRefresh}
          />
        </View>
      ) : tab === 'RETURNS' ? (
        returns.length === 0 ? (
          <View style={{ padding: 18 }}>
            <EmptyStateView
              icon={<RotateCcw size={24} color={colors.primary} />}
              title="No return requests"
              message="Delivered orders eligible under the return policy can request a return or exchange here."
              actionLabel="Request Return"
              onAction={() => router.push('/returns/new')}
            />
          </View>
        ) : (
          <FlatList
            data={returns}
            keyExtractor={idKeyExtractor}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => router.push({ pathname: '/returns/[id]', params: { id: item.id } })}
                style={[
                  styles.card,
                  shadows.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                    {item.returnNumber || `RET-${item.id.slice(0, 8).toUpperCase()}`}
                  </Text>
                  <BadgePill label={formatStatusLabel(item.status)} tone={getTone(item.status)} />
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                  {item.orderItem?.productTitle || 'Returned Item'} · Qty {item.quantity} ·{' '}
                  {item.resolutionType || 'REFUND'}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Reason: {item.reason} · Submitted {formatShortDate(item.createdAt)}
                </Text>
                {item.rejectionReason ? (
                  <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>
                    Rejection note: {item.rejectionReason}
                  </Text>
                ) : null}
              </Pressable>
            )}
          />
        )
      ) : tab === 'REFUNDS' ? (
        refundsList.length === 0 ? (
          <View style={{ padding: 18 }}>
            <EmptyStateView
              icon={<CreditCard size={24} color={colors.primary} />}
              title="No refund transactions"
              message="Approved return refunds and payment gateway reversals appear here with exact status (Initiated vs Completed)."
            />
          </View>
        ) : (
          <FlatList
            data={refundsList}
            keyExtractor={idKeyExtractor}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const s = (item.status || '').toUpperCase();
              const statusDesc =
                s === 'COMPLETED'
                  ? `Refund Credited${item.processedAt ? ` on ${formatShortDate(item.processedAt)}` : ''}`
                  : s === 'INITIATED' || s === 'PROCESSING'
                    ? 'Refund Initiated (Awaiting Bank / Wallet Credit)'
                    : formatStatusLabel(item.status);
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
                      {formatNPR(item.amount)}
                    </Text>
                    <BadgePill label={formatStatusLabel(item.status)} tone={getTone(item.status)} />
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12.5, fontWeight: '700' }}>
                    {statusDesc}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Order #{item.orderNumber || '—'} · Method: {item.provider} · Ref:{' '}
                    {item.providerRef || item.id.slice(0, 10)}
                  </Text>
                </View>
              );
            }}
          />
        )
      ) : replacements.length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<RefreshCw size={24} color={colors.primary} />}
            title="No replacements or exchanges"
            message="Exchange sizes/colours or request equivalent replacements on delivered items."
            actionLabel="Request Exchange"
            onAction={() => router.push('/returns/new')}
          />
        </View>
      ) : (
        <FlatList
          data={replacements}
          keyExtractor={idKeyExtractor}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <View
              style={[
                styles.card,
                shadows.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                  {item.requestNumber} · {item.requestType}
                </Text>
                <BadgePill label={formatStatusLabel(item.status)} tone={getTone(item.status)} />
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                Reason: {item.reason} · Qty {item.quantity}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Price Difference: {formatNPR(item.priceDifference || 0)} (
                {item.adjustmentDirection || 'NONE'}) ·{' '}
                {item.stockReserved ? 'Replacement Stock Reserved' : 'Pending Allocation'}
              </Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabBar: { flexDirection: 'row', borderBottomWidth: 1 },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  listContent: { padding: 16, gap: 12, paddingBottom: 28 },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
});
