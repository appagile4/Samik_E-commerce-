import { CheckCircle2, Clock, Star, TrendingUp } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { useGetPerformanceQuery } from '@/store/deliveryApi';
import { getResponsiveTileWidth, useAppTheme } from '@/theme/useAppTheme';

export default function PerformanceMetricsScreen() {
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data, isLoading, refetch } = useGetPerformanceQuery();
  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const cols = layout.isTablet ? 4 : 2;
  const tileWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding,
    spacing.md,
    cols,
    layout.contentMaxWidth,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Performance & Ratings"
        subtitle={data?.partnerCode ? `Partner ${data.partnerCode}` : 'Operational KPIs'}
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
          {isLoading && !data ? (
            <LoadingCardSkeleton count={3} />
          ) : !data ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                Performance metrics will appear once deliveries are recorded.
              </Text>
            </SectionCard>
          ) : (
            <View style={[styles.grid, { gap: spacing.md }]}>
              <SectionCard style={[styles.tile, { width: tileWidth, paddingVertical: spacing.lg }]}>
                <Star size={22} color={colors.accentAmber} />
                <Text
                  style={[
                    typography.hero,
                    tabularNums,
                    { color: colors.textPrimary, marginTop: spacing.sm },
                  ]}
                >
                  {data.customerRating?.toFixed(1) || '5.0'}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                  Customer Rating
                </Text>
              </SectionCard>
              <SectionCard style={[styles.tile, { width: tileWidth, paddingVertical: spacing.lg }]}>
                <TrendingUp size={22} color={colors.brandRoyal} />
                <Text
                  style={[
                    typography.hero,
                    tabularNums,
                    { color: colors.textPrimary, marginTop: spacing.sm },
                  ]}
                >
                  {Math.round(data.acceptanceRatePct || 0)}%
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                  Acceptance Rate
                </Text>
              </SectionCard>
              <SectionCard style={[styles.tile, { width: tileWidth, paddingVertical: spacing.lg }]}>
                <CheckCircle2 size={22} color={colors.dutyOnline} />
                <Text
                  style={[
                    typography.hero,
                    tabularNums,
                    { color: colors.textPrimary, marginTop: spacing.sm },
                  ]}
                >
                  {Math.round(data.onTimeRatePct || 0)}%
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                  On-Time SLA
                </Text>
              </SectionCard>
              <SectionCard style={[styles.tile, { width: tileWidth, paddingVertical: spacing.lg }]}>
                <Clock size={22} color={colors.brandRoyal} />
                <Text
                  style={[
                    typography.hero,
                    tabularNums,
                    { color: colors.textPrimary, marginTop: spacing.sm },
                  ]}
                >
                  {Math.round(data.avgDeliveryMinutes || 0)}m
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                  Avg Delivery Time
                </Text>
              </SectionCard>

              <SectionCard style={{ width: '100%', gap: spacing.sm, borderRadius: radius.lg }}>
                <Text style={[typography.body, tabularNums, { color: colors.textPrimary }]}>
                  Completed Deliveries: {data.completedDeliveriesCount}
                </Text>
                <Text style={[typography.body, tabularNums, { color: colors.textPrimary }]}>
                  Failed / Undelivered: {data.failedDeliveriesCount}
                </Text>
                <Text style={[typography.body, tabularNums, { color: colors.textPrimary }]}>
                  Online Time Today: {data.totalOnlineMinutesToday} mins
                </Text>
              </SectionCard>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { alignItems: 'center' },
});
