import { useRouter } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { OrderListCard } from '@/components/OrderListCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { useGetOrdersQuery } from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DeliveryJob } from '@/types/delivery';

export default function ReturnsQueueScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data, isLoading, refetch } = useGetOrdersQuery({
    bucket: 'RETURNS',
    jobType: 'REVERSE',
  });

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const jobs = useMemo(() => data?.jobs ?? [], [data?.jobs]);

  const handleOpen = useCallback(
    (job: DeliveryJob) => router.push(`/returns/${job._id}` as never),
    [router],
  );
  const keyExtractor = useCallback((item: DeliveryJob) => item._id, []);
  const renderItem = useCallback(
    ({ item }: { item: DeliveryJob }) => (
      <View style={layout.contentContainerStyle}>
        <OrderListCard job={item} onPress={handleOpen} />
      </View>
    ),
    [handleOpen, layout.contentContainerStyle],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Return Pickups"
        subtitle="Verify condition & return to seller/warehouse"
      />

      <FlatList
        data={jobs}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
          gap: spacing.md,
        }}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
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
              <LoadingCardSkeleton count={3} />
            ) : (
              <SectionCard>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  No pending return pickups
                </Text>
                <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: 4 }]}>
                  Reverse logistics tasks approved for pickup appear here.
                </Text>
              </SectionCard>
            )}
          </View>
        }
      />
    </View>
  );
}
