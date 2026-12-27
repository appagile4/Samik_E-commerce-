import { Award } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetCompensationRulesQuery,
  useGetIncentivesQuery,
} from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatCurrency } from '@/utils/formatters';

export default function IncentivesScreen() {
  const { colors, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data, isLoading, refetch } = useGetIncentivesQuery();
  const { data: compData } = useGetCompensationRulesQuery({});

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const campaigns = useMemo(() => data?.campaigns ?? [], [data?.campaigns]);
  const rule = compData?.applicableRule;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Incentives & Pay Rates"
        subtitle="Live target bonuses & shift slabs"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          {rule ? (
            <SectionCard style={{ marginBottom: spacing.md }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Your Active Rate Card
              </Text>
              <View style={{ marginTop: spacing.sm, gap: 4 }}>
                <Text style={[typography.bodyRegular, tabularNums, { color: colors.textSecondary }]}>
                  • Base Pay: {formatCurrency(rule.basePayPerDelivery)} / delivery
                </Text>
                <Text style={[typography.bodyRegular, tabularNums, { color: colors.textSecondary }]}>
                  • Distance Pay: {formatCurrency(rule.perKmRate)} / km
                </Text>
                {rule.nightShiftBonus ? (
                  <Text style={[typography.bodyRegular, tabularNums, { color: colors.textSecondary }]}>
                    • Night Shift Bonus: +{formatCurrency(rule.nightShiftBonus)}
                  </Text>
                ) : null}
                {rule.weekendBonus ? (
                  <Text style={[typography.bodyRegular, tabularNums, { color: colors.textSecondary }]}>
                    • Weekend Bonus: +{formatCurrency(rule.weekendBonus)}
                  </Text>
                ) : null}
                {rule.fixedSalaryAmount ? (
                  <Text style={[typography.bodyRegular, tabularNums, { color: colors.textSecondary }]}>
                    • Fixed Salary ({rule.fixedSalaryModel}):{' '}
                    {formatCurrency(rule.fixedSalaryAmount)}
                  </Text>
                ) : null}
              </View>
            </SectionCard>
          ) : null}

          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Active Incentive Campaigns
          </Text>

          {isLoading && !data ? (
            <View style={{ marginTop: spacing.sm }}>
              <LoadingCardSkeleton count={3} />
            </View>
          ) : campaigns.length === 0 ? (
            <SectionCard style={{ marginTop: spacing.sm }}>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                No active target campaigns right now.
              </Text>
            </SectionCard>
          ) : (
            <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
              {campaigns.map((camp) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    ((camp.completedDeliveries || 0) /
                      Math.max(1, camp.targetDeliveries || 1)) *
                      100,
                  ),
                );
                return (
                  <SectionCard key={camp.id}>
                    <View style={[styles.campHead, { gap: spacing.sm }]}>
                      <Award size={20} color={colors.accentAmber} />
                      <Text style={[typography.body, { fontWeight: '800', color: colors.textPrimary, flex: 1 }]}>
                        {camp.title}
                      </Text>
                      <StatusPill label={camp.status} />
                    </View>
                    {camp.description ? (
                      <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>
                        {camp.description}
                      </Text>
                    ) : null}

                    <View
                      style={[
                        styles.progressTrack,
                        { backgroundColor: colors.surfaceMuted, marginTop: spacing.md },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${pct}%`, backgroundColor: colors.dutyOnline },
                        ]}
                      />
                    </View>

                    <View style={[styles.campFoot, { marginTop: spacing.sm }]}>
                      <Text style={[typography.caption, tabularNums, { color: colors.textSecondary }]}>
                        {camp.completedDeliveries} / {camp.targetDeliveries} orders
                      </Text>
                      <Text style={[typography.body, tabularNums, { fontWeight: '800', color: colors.dutyOnline }]}>
                        Reward {formatCurrency(camp.rewardAmount)}
                      </Text>
                    </View>
                  </SectionCard>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  campHead: { flexDirection: 'row', alignItems: 'center' },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: { height: '100%' },
  campFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
