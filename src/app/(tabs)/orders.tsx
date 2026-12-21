import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { OrderListCard } from '@/components/OrderListCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import {
  useAcceptOrderMutation,
  useGetOrdersQuery,
  useRejectOrderMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { DeliveryJob } from '@/types/delivery';
import { extractApiErrorMessage } from '@/utils/formatters';

const ORDER_BUCKETS = [
  { key: 'AVAILABLE', label: 'Incoming' },
  { key: 'ASSIGNED', label: 'Accepted' },
  { key: 'ACTIVE', label: 'In Transit' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'FAILED', label: 'Failed' },
  { key: 'RETURNS', label: 'Returns' },
  { key: 'REPLACEMENTS', label: 'Replacements' },
] as const;

export default function OrdersListScreen() {
  const params = useLocalSearchParams<{ bucket?: string }>();
  const router = useRouter();
  const [bucketOverride, setBucketOverride] = useState<{
    paramKey?: string;
    value: string;
  } | null>(null);

  const bucket =
    (bucketOverride && bucketOverride.paramKey === params.bucket
      ? bucketOverride.value
      : undefined) ||
    params.bucket ||
    'AVAILABLE';

  const { data, isLoading, isFetching, refetch } = useGetOrdersQuery(
    { bucket },
    {
      pollingInterval: bucket === 'AVAILABLE' || bucket === 'ACTIVE' ? 8000 : 0,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    },
  );
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [rejectOrder] = useRejectOrderMutation();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (bucket !== 'AVAILABLE') return;
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, [bucket]);

  const jobs = (data?.jobs ?? []).filter((j) => {
    if (
      (j.status === 'ASSIGNMENT_OFFERED' || j.status === 'OFFERED') &&
      j.offerExpiresAt &&
      new Date(j.offerExpiresAt).getTime() <= nowMs
    ) {
      return false;
    }
    return true;
  });

  const handleOpenJob = useCallback(
    (job: DeliveryJob) => {
      router.push(`/orders/${job._id}` as never);
    },
    [router],
  );

  const handleAccept = useCallback(
    async (job: DeliveryJob) => {
      try {
        await acceptOrder(job._id).unwrap();
        router.push(`/orders/${job._id}` as never);
      } catch (err) {
        Alert.alert('Accept Failed', extractApiErrorMessage(err));
      }
    },
    [acceptOrder, router],
  );

  const handleDecline = useCallback(
    async (job: DeliveryJob) => {
      try {
        await rejectOrder({ deliveryId: job._id, reason: 'Rider declined from list' }).unwrap();
        void refetch();
      } catch (err) {
        Alert.alert('Decline Failed', extractApiErrorMessage(err));
      }
    },
    [refetch, rejectOrder],
  );

  const renderItem = useCallback(
    ({ item }: { item: DeliveryJob }) => (
      <OrderListCard
        job={item}
        onPress={handleOpenJob}
        onAccept={handleAccept}
        onDecline={handleDecline}
        accepting={accepting}
      />
    ),
    [accepting, handleAccept, handleDecline, handleOpenJob],
  );

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Delivery Orders"
        subtitle={`${jobs.length} ${bucket.toLowerCase()} job(s)`}
        showBack={false}
        dark
      />

      <View style={styles.filterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContent}
        >
          {ORDER_BUCKETS.map((b) => {
            const active = bucket === b.key;
            return (
              <Pressable
                key={b.key}
                onPress={() => setBucketOverride({ paramKey: params.bucket, value: b.key })}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && { color: SHOPIXO_COLORS.white },
                  ]}
                >
                  {b.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.emptyTitle}>No {bucket.toLowerCase()} orders right now</Text>
              <Text style={styles.emptySub}>
                Switch ON DUTY on the Home tab or pull down to refresh incoming dispatches.
              </Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.border,
  },
  filterContent: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.xs + 2,
  },
  filterChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
  },
  filterChipActive: {
    backgroundColor: SHOPIXO_COLORS.brandNavy,
  },
  filterText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textSecondary,
  },
  listContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  emptyTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  emptySub: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
});
