import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSelector } from 'react-redux';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { OrderListCard } from '@/components/OrderListCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useAcceptOrderMutation,
  useGetOrdersQuery,
  useGetProfileQuery,
  useRejectOrderMutation,
} from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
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

const OrderBucketChip = memo(function OrderBucketChip({
  bucketKey,
  label,
  active,
  onSelect,
}: {
  bucketKey: string;
  label: string;
  active: boolean;
  onSelect: (bucket: string) => void;
}) {
  const { colors, radius, spacing, typography } = useAppTheme();

  return (
    <Pressable
      onPress={() => onSelect(bucketKey)}
      style={[
        styles.filterChip,
        {
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs + 3,
          borderRadius: radius.pill,
          backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
          borderColor: active ? colors.brandNavy : colors.border,
        },
      ]}
    >
      <Text
        style={[
          typography.caption,
          {
            fontWeight: '700',
            color: active ? colors.white : colors.textSecondary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
});

export default function OrdersListScreen() {
  const params = useLocalSearchParams<{ bucket?: string }>();
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();

  const socketConnected = useSelector((s: RootState) => s.duty.socketConnected);
  const isOnline = useSelector((s: RootState) => s.duty.isOnline);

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

  const { data: profile } = useGetProfileQuery();
  const partnerStatus = (
    profile?.partner?.status ||
    profile?.partner?.kycStatus ||
    profile?.application?.status ||
    ''
  ).toUpperCase();
  const isRejected = partnerStatus === 'REJECTED';

  const shouldFallbackPoll =
    isOnline && !socketConnected && (bucket === 'AVAILABLE' || bucket === 'ACTIVE');

  const { data, isLoading, isFetching, refetch } = useGetOrdersQuery(
    { bucket },
    {
      skip: isRejected,
      pollingInterval: shouldFallbackPoll ? 20000 : 0,
      refetchOnReconnect: true,
    },
  );
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [rejectOrder] = useRejectOrderMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const jobs = useMemo(() => data?.jobs ?? [], [data?.jobs]);

  const handleSelectBucket = useCallback(
    (nextBucket: string) => {
      setBucketOverride({ paramKey: params.bucket, value: nextBucket });
    },
    [params.bucket],
  );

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
      } catch (err) {
        Alert.alert('Decline Failed', extractApiErrorMessage(err));
      }
    },
    [rejectOrder],
  );

  const keyExtractor = useCallback((item: DeliveryJob) => item._id, []);

  const renderItem = useCallback(
    ({ item }: { item: DeliveryJob }) => (
      <View style={layout.contentContainerStyle}>
        <OrderListCard
          job={item}
          onPress={handleOpenJob}
          onAccept={handleAccept}
          onDecline={handleDecline}
          accepting={accepting}
          showCountdown={bucket === 'AVAILABLE'}
        />
      </View>
    ),
    [accepting, bucket, handleAccept, handleDecline, handleOpenJob, layout.contentContainerStyle],
  );

  const emptyComponent = useMemo(
    () => (
      <View style={layout.contentContainerStyle}>
        {isLoading && jobs.length === 0 ? (
          <LoadingCardSkeleton count={4} />
        ) : (
          <SectionCard>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              No {bucket.toLowerCase()} orders right now
            </Text>
            <Text
              style={[
                typography.bodyRegular,
                { color: colors.textSecondary, marginTop: 4 },
              ]}
            >
              Switch ON DUTY on the Home tab or pull down to refresh incoming dispatches.
            </Text>
          </SectionCard>
        )}
      </View>
    ),
    [
      bucket,
      colors.textPrimary,
      colors.textSecondary,
      isLoading,
      jobs.length,
      layout.contentContainerStyle,
      typography.bodyRegular,
      typography.h3,
    ],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Delivery Orders"
        subtitle={`${jobs.length} ${bucket.toLowerCase()} job(s)`}
        showBack={false}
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
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.filterContent,
            {
              paddingHorizontal: layout.horizontalPadding,
              paddingVertical: spacing.sm + 2,
              gap: spacing.xs + 2,
            },
          ]}
        >
          {ORDER_BUCKETS.map((b) => (
            <OrderBucketChip
              key={b.key}
              bucketKey={b.key}
              label={b.label}
              active={bucket === b.key}
              onSelect={handleSelectBucket}
            />
          ))}
        </ScrollView>
      </View>

      {isRejected ? (
        <View style={[{ padding: layout.horizontalPadding }, layout.contentContainerStyle]}>
          <SectionCard>
            <Text style={[typography.h3, { color: colors.danger }]}>
              Application Rejected — Dispatch Unavailable
            </Text>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: 4 }]}>
              {profile?.partner?.rejectionReason ||
                profile?.rejectionDetails?.rejectionReason ||
                'Your delivery rider application has been rejected.'}
            </Text>
            <Pressable
              onPress={() => router.push('/onboarding/application-status')}
              style={{ marginTop: spacing.md }}
            >
              <Text style={[typography.body, { fontWeight: '700', color: colors.brandRoyal }]}>
                View Rejection &amp; Deposit Refund Details →
              </Text>
            </Pressable>
          </SectionCard>
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={{
            paddingHorizontal: layout.horizontalPadding,
            paddingTop: spacing.md,
            paddingBottom: spacing.xxxl,
            gap: spacing.md,
          }}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    borderBottomWidth: 1,
  },
  filterContent: {
    alignItems: 'center',
  },
  filterChip: {
    borderWidth: 1,
  },
});
