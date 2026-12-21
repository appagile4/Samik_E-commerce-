import { CheckCircle2, Clock, Star, TrendingUp } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetPerformanceQuery } from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function PerformanceMetricsScreen() {
  const { data, isLoading, isFetching, refetch } = useGetPerformanceQuery();

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Performance & Ratings"
        subtitle={data?.partnerCode ? `Partner ${data.partnerCode}` : 'Operational KPIs'}
        dark
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading || !data ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <View style={styles.grid}>
            <SectionCard style={styles.tile}>
              <Star size={22} color={SHOPIXO_COLORS.accentAmber} />
              <Text style={styles.val}>{data.customerRating?.toFixed(1) || '5.0'}</Text>
              <Text style={styles.lbl}>Customer Rating</Text>
            </SectionCard>
            <SectionCard style={styles.tile}>
              <TrendingUp size={22} color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.val}>{Math.round(data.acceptanceRatePct || 0)}%</Text>
              <Text style={styles.lbl}>Acceptance Rate</Text>
            </SectionCard>
            <SectionCard style={styles.tile}>
              <CheckCircle2 size={22} color={SHOPIXO_COLORS.dutyOnline} />
              <Text style={styles.val}>{Math.round(data.onTimeRatePct || 0)}%</Text>
              <Text style={styles.lbl}>On-Time SLA</Text>
            </SectionCard>
            <SectionCard style={styles.tile}>
              <Clock size={22} color={SHOPIXO_COLORS.brandNavy} />
              <Text style={styles.val}>{Math.round(data.avgDeliveryMinutes || 0)}m</Text>
              <Text style={styles.lbl}>Avg Delivery Time</Text>
            </SectionCard>

            <SectionCard style={styles.fullTile}>
              <Text style={styles.rowText}>
                Completed Deliveries: {data.completedDeliveriesCount}
              </Text>
              <Text style={styles.rowText}>
                Failed / Undelivered: {data.failedDeliveriesCount}
              </Text>
              <Text style={styles.rowText}>
                Online Time Today: {data.totalOnlineMinutesToday} mins
              </Text>
            </SectionCard>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  tile: {
    width: '47.5%',
    alignItems: 'center',
    paddingVertical: SPACING.lg,
  },
  val: { ...TYPOGRAPHY.hero, color: SHOPIXO_COLORS.textPrimary, marginTop: SPACING.sm },
  lbl: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: 2 },
  fullTile: { width: '100%', gap: SPACING.sm, borderRadius: RADIUS.lg },
  rowText: { ...TYPOGRAPHY.body, color: SHOPIXO_COLORS.textPrimary },
});
