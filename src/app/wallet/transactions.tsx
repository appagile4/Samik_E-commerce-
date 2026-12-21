import React, { useState } from 'react';
import {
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
import { useGetWalletTransactionsQuery } from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { WalletTransaction } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

const TX_FILTERS = ['ALL', 'EARNING', 'BONUS', 'PAYOUT', 'COD_ADJUSTMENT'] as const;

export default function WalletTransactionsScreen() {
  const [filter, setFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching, refetch } = useGetWalletTransactionsQuery({
    page,
    limit: 25,
    entryType: filter === 'ALL' ? undefined : filter,
  });

  const items = data?.items ?? [];

  const renderItem = ({ item }: { item: WalletTransaction }) => {
    const isDebit = item.entryType === 'PAYOUT' || item.amount < 0;
    return (
      <SectionCard>
        <View style={styles.rowBetween}>
          <StatusPill label={item.entryType} />
          <Text
            style={[
              styles.amount,
              {
                color: isDebit
                  ? SHOPIXO_COLORS.danger
                  : SHOPIXO_COLORS.dutyOnline,
              },
            ]}
          >
            {isDebit ? '-' : '+'}
            {formatCurrency(Math.abs(item.amount))}
          </Text>
        </View>
        <Text style={styles.desc}>{item.description || item.referenceId || 'Ledger entry'}</Text>
        <View style={styles.footer}>
          <Text style={styles.date}>{formatDateTime(item.createdAt)}</Text>
          {typeof item.balanceAfter === 'number' ? (
            <Text style={styles.date}>Bal: {formatCurrency(item.balanceAfter)}</Text>
          ) : null}
        </View>
      </SectionCard>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader title="Wallet Ledger" subtitle="Credits, bonuses & payouts" dark />

      <View style={styles.filterBar}>
        {TX_FILTERS.map((f) => (
          <Pressable
            key={f}
            onPress={() => {
              setFilter(f);
              setPage(1);
            }}
            style={[styles.chip, filter === f && styles.chipActive]}
          >
            <Text style={[styles.chipText, filter === f && { color: SHOPIXO_COLORS.white }]}>
              {f.replace('_', ' ')}
            </Text>
          </Pressable>
        ))}
      </View>

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.empty}>No wallet transactions recorded yet.</Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
    padding: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.border,
  },
  chip: {
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
  },
  chipActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  chipText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary },
  list: { padding: SPACING.lg, gap: SPACING.sm + 2, paddingBottom: SPACING.xxxl },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amount: { ...TYPOGRAPHY.h3 },
  desc: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, marginTop: SPACING.xs },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACING.xs },
  date: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  empty: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
});
