import React from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useGetPayoutsQuery } from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { PayoutRecord } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

export default function PayoutsHistoryScreen() {
  const { data, isLoading, isFetching, refetch } = useGetPayoutsQuery({
    page: 1,
    limit: 30,
  });

  const rows = data?.items ?? data?.withdrawals ?? [];

  const renderItem = ({ item }: { item: PayoutRecord }) => (
    <SectionCard>
      <View style={styles.rowBetween}>
        <Text style={styles.amt}>{formatCurrency(item.amount, item.currency)}</Text>
        <StatusPill label={item.status} />
      </View>
      {item.referenceCode ? (
        <Text style={styles.meta}>Ref: {item.referenceCode}</Text>
      ) : null}
      {item.bankLast4 ? (
        <Text style={styles.meta}>Bank Account: ****{item.bankLast4}</Text>
      ) : null}
      {item.rejectionReason ? (
        <Text style={styles.reject}>Reason: {item.rejectionReason}</Text>
      ) : null}
      <Text style={styles.date}>
        Requested: {formatDateTime(item.requestedAt)}
        {item.processedAt ? ` · Processed: ${formatDateTime(item.processedAt)}` : ''}
      </Text>
    </SectionCard>
  );

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Payouts & Withdrawals"
        subtitle="Weekly/monthly cycles & manual transfers"
        dark
      />
      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.empty}>No payout requests recorded yet.</Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, gap: SPACING.sm + 2, paddingBottom: SPACING.xxxl },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amt: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary },
  meta: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
  reject: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.danger, marginTop: 4 },
  date: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: SPACING.xs + 2 },
  empty: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
});
