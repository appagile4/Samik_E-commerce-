import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { useGetWalletTransactionsQuery } from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import type { WalletTransaction } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

const TX_FILTERS = ['ALL', 'EARNING', 'BONUS', 'PAYOUT', 'COD_ADJUSTMENT'] as const;

const TransactionRow = memo(function TransactionRow({ item }: { item: WalletTransaction }) {
  const { colors, spacing, typography, tabularNums, layout } = useAppTheme();
  const isDebit = item.entryType === 'PAYOUT' || item.amount < 0;

  return (
    <View style={layout.contentContainerStyle}>
      <SectionCard>
        <View style={styles.rowBetween}>
          <StatusPill label={item.entryType} />
          <Text
            style={[
              typography.h3,
              tabularNums,
              { color: isDebit ? colors.danger : colors.dutyOnline },
            ]}
          >
            {isDebit ? '-' : '+'}
            {formatCurrency(Math.abs(item.amount))}
          </Text>
        </View>
        <Text style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: spacing.xs }]}>
          {item.description || item.referenceId || 'Ledger entry'}
        </Text>
        <View style={[styles.footer, { marginTop: spacing.xs }]}>
          <Text style={[typography.micro, { color: colors.textMuted }]}>
            {formatDateTime(item.createdAt)}
          </Text>
          {typeof item.balanceAfter === 'number' ? (
            <Text style={[typography.micro, tabularNums, { color: colors.textMuted }]}>
              Bal: {formatCurrency(item.balanceAfter)}
            </Text>
          ) : null}
        </View>
      </SectionCard>
    </View>
  );
});

export default function WalletTransactionsScreen() {
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const [filter, setFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching, refetch } = useGetWalletTransactionsQuery({
    page,
    limit: 25,
    entryType: filter === 'ALL' ? undefined : filter,
  });

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const keyExtractor = useCallback((item: WalletTransaction) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: WalletTransaction }) => <TransactionRow item={item} />,
    [],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Wallet Ledger"
        subtitle="Credits, bonuses & payouts"
        rightSlot={
          isFetching && !refreshing ? (
            <ActivityIndicator size="small" color={colors.brandRoyal} />
          ) : null
        }
      />

      <View
        style={[
          styles.filterBar,
          {
            paddingHorizontal: layout.horizontalPadding,
            paddingVertical: spacing.md,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={[layout.contentContainerStyle, styles.chipContainer, { gap: spacing.xs + 2 }]}>
          {TX_FILTERS.map((f) => {
            const active = filter === f;
            return (
              <Pressable
                key={f}
                onPress={() => {
                  setFilter(f);
                  setPage(1);
                }}
                style={[
                  styles.chip,
                  {
                    paddingHorizontal: spacing.sm + 4,
                    paddingVertical: spacing.xs + 2,
                    borderRadius: radius.pill,
                    backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                    borderColor: active ? colors.brandNavy : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.micro,
                    { color: active ? colors.white : colors.textSecondary },
                  ]}
                >
                  {f.replace('_', ' ')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={items}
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
                  No wallet transactions recorded yet.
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
  filterBar: {
    borderBottomWidth: 1,
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footer: { flexDirection: 'row', justifyContent: 'space-between' },
});
