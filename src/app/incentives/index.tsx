import { Award } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import {
  useGetCompensationRulesQuery,
  useGetIncentivesQuery,
} from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatCurrency } from '@/utils/formatters';

export default function IncentivesScreen() {
  const { data, isLoading, isFetching, refetch } = useGetIncentivesQuery();
  const { data: compData } = useGetCompensationRulesQuery({});

  const campaigns = data?.campaigns ?? [];
  const rule = compData?.applicableRule;

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Incentives & Pay Rates"
        subtitle="Live target bonuses & shift slabs"
        dark
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {rule ? (
          <SectionCard style={{ marginBottom: SPACING.md }}>
            <Text style={styles.sectionTitle}>Your Active Rate Card</Text>
            <View style={styles.ruleGrid}>
              <Text style={styles.ruleItem}>
                • Base Pay: {formatCurrency(rule.basePayPerDelivery)} / delivery
              </Text>
              <Text style={styles.ruleItem}>
                • Distance Pay: {formatCurrency(rule.perKmRate)} / km
              </Text>
              {rule.nightShiftBonus ? (
                <Text style={styles.ruleItem}>
                  • Night Shift Bonus: +{formatCurrency(rule.nightShiftBonus)}
                </Text>
              ) : null}
              {rule.weekendBonus ? (
                <Text style={styles.ruleItem}>
                  • Weekend Bonus: +{formatCurrency(rule.weekendBonus)}
                </Text>
              ) : null}
              {rule.fixedSalaryAmount ? (
                <Text style={styles.ruleItem}>
                  • Fixed Salary ({rule.fixedSalaryModel}):{' '}
                  {formatCurrency(rule.fixedSalaryAmount)}
                </Text>
              ) : null}
            </View>
          </SectionCard>
        ) : null}

        <Text style={styles.sectionTitle}>Active Incentive Campaigns</Text>

        {isLoading ? (
          <LoadingCardSkeleton count={3} />
        ) : campaigns.length === 0 ? (
          <SectionCard style={{ marginTop: SPACING.sm }}>
            <Text style={styles.empty}>No active target campaigns right now.</Text>
          </SectionCard>
        ) : (
          <View style={{ gap: SPACING.md, marginTop: SPACING.sm }}>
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
                  <View style={styles.campHead}>
                    <Award size={20} color={SHOPIXO_COLORS.accentAmber} />
                    <Text style={styles.campTitle}>{camp.title}</Text>
                    <StatusPill label={camp.status} />
                  </View>
                  {camp.description ? (
                    <Text style={styles.campDesc}>{camp.description}</Text>
                  ) : null}

                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${pct}%` }]} />
                  </View>

                  <View style={styles.campFoot}>
                    <Text style={styles.campMeta}>
                      {camp.completedDeliveries} / {camp.targetDeliveries} orders
                    </Text>
                    <Text style={styles.reward}>
                      Reward {formatCurrency(camp.rewardAmount)}
                    </Text>
                  </View>
                </SectionCard>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  ruleGrid: { marginTop: SPACING.sm, gap: 4 },
  ruleItem: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
  campHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  campTitle: { ...TYPOGRAPHY.body, fontWeight: '800', color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  campDesc: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    marginTop: SPACING.md,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: SHOPIXO_COLORS.dutyOnline },
  campFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
  },
  campMeta: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary },
  reward: { ...TYPOGRAPHY.body, fontWeight: '800', color: SHOPIXO_COLORS.dutyOnline },
  empty: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
});
