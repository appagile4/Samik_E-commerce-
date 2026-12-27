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
import {
  useGetEarningsHistoryQuery,
  useGetEarningsSummaryQuery,
} from '@/store/deliveryApi';
import { getResponsiveTileWidth, useAppTheme } from '@/theme/useAppTheme';
import type { EarningRecord, EarningsSummary } from '@/types/delivery';
import { formatCurrency, formatDateTime } from '@/utils/formatters';

const PERIODS = ['TODAY', 'WEEK', 'MONTH', 'ALL'] as const;
type PeriodType = (typeof PERIODS)[number];

const SHORTCUTS = [
  { label: 'Wallet & Withdraw', route: '/wallet', icon: Wallet },
  { label: 'Payout History', route: '/wallet/payouts', icon: ReceiptText },
  { label: 'COD Settlement', route: '/wallet/cod-settlement', icon: Banknote },
  { label: 'Security Deposit', route: '/wallet/security-deposit', icon: Shield },
  { label: 'Incentives', route: '/incentives', icon: Award },
  { label: 'Ledger History', route: '/wallet/transactions', icon: History },
] as const;

const EarningLedgerRow = memo(function EarningLedgerRow({ item }: { item: EarningRecord }) {
  const { colors, spacing, typography, tabularNums, layout } = useAppTheme();

  return (
    <View style={layout.contentContainerStyle}>
      <SectionCard style={{ marginBottom: spacing.sm }}>
        <View style={styles.rowBetween}>
          <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '700' }]}>
            {item.masterOrderNumber || item.suborderId || 'Delivery Earning'}
          </Text>
          <Text style={[typography.h3, tabularNums, { color: colors.dutyOnline }]}>
            +{formatCurrency(item.netAmount)}
          </Text>
        </View>
        <View style={[styles.breakdownRow, { marginTop: spacing.xs + 2, gap: spacing.sm }]}>
          <Text
            style={[
              typography.caption,
              tabularNums,
              { color: colors.textSecondary, flex: 1 },
            ]}
          >
            Base {formatCurrency(item.baseFee)}
            {item.distanceBonus ? ` · Dist ${formatCurrency(item.distanceBonus)}` : ''}
            {item.nightBonus ? ` · Night ${formatCurrency(item.nightBonus)}` : ''}
            {item.incentiveBonus ? ` · Bonus ${formatCurrency(item.incentiveBonus)}` : ''}
          </Text>
          <StatusPill label={item.status} />
        </View>
        <Text style={[typography.micro, { color: colors.textMuted, marginTop: spacing.xs }]}>
          {formatDateTime(item.createdAt)}
        </Text>
      </SectionCard>
    </View>
  );
});

const EarningsHeader = memo(function EarningsHeader({
  summary,
  period,
  isFetchingHistory,
  onSelectPeriod,
  onNavigate,
}: {
  summary?: EarningsSummary;
  period: PeriodType;
  isFetchingHistory: boolean;
  onSelectPeriod: (p: PeriodType) => void;
  onNavigate: (route: string) => void;
}) {
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const cols = layout.isTablet ? 3 : 2;
  const tileWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding,
    spacing.sm,
    cols,
    layout.contentMaxWidth,
  );

  return (
    <View style={[layout.contentContainerStyle, { marginBottom: spacing.md }]}>
      <SectionCard
        elevated
        style={{
          backgroundColor: colors.brandNavy,
          borderColor: 'transparent',
        }}
      >
        <Text style={[typography.caption, { color: 'rgba(255,255,255,0.8)' }]}>
          Withdrawable Balance
        </Text>
        <Text
          style={[
            typography.hero,
            tabularNums,
            { color: colors.white, marginTop: 4 },
          ]}
        >
          {formatCurrency(summary?.availableBalance, summary?.currency)}
        </Text>
        <View
          style={[
            styles.balanceMetaRow,
            {
              marginTop: spacing.md,
              paddingTop: spacing.sm,
            },
          ]}
        >
          <Text style={[typography.caption, tabularNums, { color: 'rgba(255,255,255,0.9)' }]}>
            Pending: {formatCurrency(summary?.pendingEarnings)}
          </Text>
          <Text style={[typography.caption, tabularNums, { color: 'rgba(255,255,255,0.9)' }]}>
            COD Held: {formatCurrency(summary?.codOutstanding)}
          </Text>
        </View>
      </SectionCard>

      <View style={[styles.shortcutGrid, { gap: spacing.sm, marginTop: spacing.md }]}>
        {SHORTCUTS.map((link) => {
          const IconComp = link.icon;
          return (
            <Pressable
              key={link.route}
              onPress={() => onNavigate(link.route)}
              style={[
                styles.shortcutTile,
                {
                  width: tileWidth,
                  gap: spacing.xs + 2,
                  backgroundColor: colors.surface,
                  padding: spacing.md,
                  borderRadius: radius.md,
                  borderColor: colors.border,
                },
              ]}
            >
              <IconComp size={18} color={colors.brandRoyal} />
              <Text
                style={[
                  typography.caption,
                  { fontWeight: '700', color: colors.textPrimary, flex: 1 },
                ]}
                numberOfLines={1}
              >
                {link.label}
              </Text>
              <ChevronRight size={14} color={colors.textMuted} />
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.historyHeaderRow, { marginTop: spacing.lg, marginBottom: spacing.sm }]}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Per-Order Earnings Ledger
        </Text>
        {isFetchingHistory ? (
          <ActivityIndicator size="small" color={colors.brandRoyal} />
        ) : null}
      </View>

      <View style={[styles.periodRow, { gap: spacing.xs + 2 }]}>
        {PERIODS.map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              onPress={() => onSelectPeriod(p)}
              style={[
                styles.periodChip,
                {
                  paddingVertical: spacing.xs + 3,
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
                {p}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

export default function EarningsTabScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const [period, setPeriod] = useState<PeriodType>('ALL');
  const [page, setPage] = useState(1);

  const { data: summary, refetch: refetchSummary } = useGetEarningsSummaryQuery();
  const {
    data: history,
    isLoading,
    isFetching,
    refetch: refetchHistory,
  } = useGetEarningsHistoryQuery({ page, limit: 20, period });

  const { refreshing, onRefresh } = useManualRefresh(refetchSummary, refetchHistory);

  const items = useMemo(() => history?.items ?? [], [history?.items]);

  const handleSelectPeriod = useCallback((p: PeriodType) => {
    setPeriod(p);
    setPage(1);
  }, []);

  const handleNavigate = useCallback(
    (route: string) => {
      router.push(route as never);
    },
    [router],
  );

  const keyExtractor = useCallback((item: EarningRecord) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: EarningRecord }) => <EarningLedgerRow item={item} />,
    [],
  );

  const listHeader = useMemo(
    () => (
      <EarningsHeader
        summary={summary}
        period={period}
        isFetchingHistory={isFetching && !refreshing}
        onSelectPeriod={handleSelectPeriod}
        onNavigate={handleNavigate}
      />
    ),
    [handleNavigate, handleSelectPeriod, isFetching, period, refreshing, summary],
  );

  const emptyComponent = useMemo(
    () => (
      <View style={layout.contentContainerStyle}>
        {isLoading && !history ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <SectionCard>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
              No earning entries recorded for this period yet.
            </Text>
          </SectionCard>
        )}
      </View>
    ),
    [colors.textSecondary, history, isLoading, layout.contentContainerStyle, typography.bodyRegular],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Earnings & Compensation"
        subtitle={`${summary?.completedDeliveries ?? 0} deliveries completed`}
        showBack={false}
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
        }}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
        ListEmptyComponent={emptyComponent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  balanceMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  shortcutTile: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  periodRow: { flexDirection: 'row' },
  periodChip: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
