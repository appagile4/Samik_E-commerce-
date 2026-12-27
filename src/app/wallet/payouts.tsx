import React, { memo, useCallback, useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { useGetPayoutsQuery } from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PayoutRecord } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

const PayoutRow = memo(function PayoutRow({ item }: { item: PayoutRecord }) {
  const { colors, spacing, typography, tabularNums, layout } = useAppTheme();

  return (
    <View style={layout.contentContainerStyle}>
      <SectionCard>
        <View style={styles.rowBetween}>
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {formatCurrency(item.amount, item.currency)}
          </Text>
          <StatusPill label={item.status} />
        </View>
        {item.referenceCode ? (
          <Text style={[typography.caption, tabularNums, { color: colors.textSecondary, marginTop: 4 }]}>
            Ref: {item.referenceCode}
          </Text>
        ) : null}
        {item.bankLast4 ? (
          <Text style={[typography.caption, tabularNums, { color: colors.textSecondary, marginTop: 4 }]}>
            Bank Account: ****{item.bankLast4}
          </Text>
        ) : null}
        {item.rejectionReason ? (
          <Text style={[typography.caption, { color: colors.danger, marginTop: 4 }]}>
            Reason: {item.rejectionReason}
          </Text>
        ) : null}
        <Text style={[typography.micro, { color: colors.textMuted, marginTop: spacing.xs + 2 }]}>
          Requested: {formatDateTime(item.requestedAt)}
          {item.processedAt ? ` · Processed: ${formatDateTime(item.processedAt)}` : ''}
        </Text>
      </SectionCard>
    </View>
  );
});

export default function PayoutsHistoryScreen() {
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data, isLoading, refetch } = useGetPayoutsQuery({
    page: 1,
    limit: 30,
  });

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const rows = useMemo(() => data?.items ?? data?.withdrawals ?? [], [data?.items, data?.withdrawals]);

  const keyExtractor = useCallback((item: PayoutRecord) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: PayoutRecord }) => <PayoutRow item={item} />,
    [],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Payouts & Withdrawals"
        subtitle="Weekly/monthly cycles & manual transfers"
      />
      <FlatList
        data={rows}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
          gap: spacing.sm + 2,
        }}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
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
                  No payout requests recorded yet.
                </Text>
              </SectionCard>
            )}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
