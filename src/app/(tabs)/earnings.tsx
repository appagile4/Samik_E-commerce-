import { useRouter } from 'expo-router';
import {
  Award,
  Banknote,
  ChevronRight,
  History,
  ReceiptText,
  Shield,
  Wallet,
} from 'lucide-react-native';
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
import {
  useGetEarningsHistoryQuery,
  useGetEarningsSummaryQuery,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { EarningRecord } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

const PERIODS = ['TODAY', 'WEEK', 'MONTH', 'ALL'] as const;

export default function EarningsTabScreen() {
  const router = useRouter();
  const [period, setPeriod] = useState<'TODAY' | 'WEEK' | 'MONTH' | 'ALL'>('ALL');
  const [page, setPage] = useState(1);

  const { data: summary, refetch: refetchSummary } = useGetEarningsSummaryQuery();
  const {
    data: history,
    isLoading,
    isFetching,
    refetch: refetchHistory,
  } = useGetEarningsHistoryQuery({ page, limit: 20, period });

  const items = history?.items ?? [];

  const renderHeader = () => (
    <View style={{ marginBottom: SPACING.md }}>
      <SectionCard elevated style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Withdrawable Balance</Text>
        <Text style={styles.balanceVal}>
          {formatCurrency(summary?.availableBalance, summary?.currency)}
        </Text>
        <View style={styles.balanceMetaRow}>
          <Text style={styles.balanceMeta}>
            Pending: {formatCurrency(summary?.pendingEarnings)}
          </Text>
          <Text style={styles.balanceMeta}>
            COD Held: {formatCurrency(summary?.codOutstanding)}
          </Text>
        </View>
      </SectionCard>

      <View style={styles.shortcutGrid}>
        {[
          { label: 'Wallet & Withdraw', route: '/wallet', icon: Wallet },
          { label: 'Payout History', route: '/wallet/payouts', icon: ReceiptText },
          { label: 'COD Settlement', route: '/wallet/cod-settlement', icon: Banknote },
          { label: 'Security Deposit', route: '/wallet/security-deposit', icon: Shield },
          { label: 'Incentives', route: '/incentives', icon: Award },
          { label: 'Ledger History', route: '/wallet/transactions', icon: History },
        ].map((link) => {
          const IconComp = link.icon;
          return (
            <Pressable
              key={link.route}
              onPress={() => router.push(link.route as never)}
              style={styles.shortcutTile}
            >
              <IconComp size={18} color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.shortcutLabel} numberOfLines={1}>
                {link.label}
              </Text>
              <ChevronRight size={14} color={SHOPIXO_COLORS.textMuted} />
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.historyTitle}>Per-Order Earnings Ledger</Text>
      <View style={styles.periodRow}>
        {PERIODS.map((p) => (
          <Pressable
            key={p}
            onPress={() => {
              setPeriod(p);
              setPage(1);
            }}
            style={[styles.periodChip, period === p && styles.periodChipActive]}
          >
            <Text
              style={[
                styles.periodText,
                period === p && { color: SHOPIXO_COLORS.white },
              ]}
            >
              {p}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: EarningRecord }) => (
    <SectionCard style={{ marginBottom: SPACING.sm }}>
      <View style={styles.rowBetween}>
        <Text style={styles.orderTitle}>
          {item.masterOrderNumber || item.suborderId || 'Delivery Earning'}
        </Text>
        <Text style={styles.netAmount}>+{formatCurrency(item.netAmount)}</Text>
      </View>
      <View style={styles.breakdownRow}>
        <Text style={styles.breakdownText}>
          Base {formatCurrency(item.baseFee)}
          {item.distanceBonus ? ` · Dist ${formatCurrency(item.distanceBonus)}` : ''}
          {item.nightBonus ? ` · Night ${formatCurrency(item.nightBonus)}` : ''}
          {item.incentiveBonus ? ` · Bonus ${formatCurrency(item.incentiveBonus)}` : ''}
        </Text>
        <StatusPill label={item.status} />
      </View>
      <Text style={styles.dateText}>{formatDateTime(item.createdAt)}</Text>
    </SectionCard>
  );

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Earnings & Compensation"
        subtitle={`${summary?.completedDeliveries ?? 0} deliveries completed`}
        showBack={false}
        dark
      />
      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ListHeaderComponent={renderHeader}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={isFetching}
              onRefresh={() => {
                void refetchSummary();
                void refetchHistory();
              }}
            />
          }
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.emptyText}>
                No earning entries recorded for this period yet.
              </Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  balanceCard: { backgroundColor: SHOPIXO_COLORS.brandNavy, borderColor: 'transparent' },
  balanceLabel: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.8)' },
  balanceVal: { ...TYPOGRAPHY.hero, color: SHOPIXO_COLORS.white, marginTop: 4 },
  balanceMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  balanceMeta: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.9)' },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  shortcutTile: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: SHOPIXO_COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  shortcutLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    flex: 1,
  },
  historyTitle: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  periodRow: { flexDirection: 'row', gap: SPACING.xs + 2 },
  periodChip: {
    flex: 1,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  periodChipActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  periodText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  netAmount: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.dutyOnline },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs + 2,
    gap: SPACING.sm,
  },
  breakdownText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, flex: 1 },
  dateText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: SPACING.xs },
  emptyText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
});
