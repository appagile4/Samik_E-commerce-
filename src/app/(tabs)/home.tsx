import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Bell,
  Coffee,
  Layers,
  MapPin,
  Moon,
  Navigation,
  Power,
  Radio,
  RefreshCcw,
  RotateCcw,
  Star,
  Sun,
  Truck,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { OrderListCard } from '@/components/OrderListCard';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { captureCurrentCoordinates } from '@/services/locationService';
import {
  useAcceptOrderMutation,
  useGetBatchesQuery,
  useGetEarningsSummaryQuery,
  useGetOrdersQuery,
  useGetPerformanceQuery,
  useGetProfileQuery,
  useGetSecurityDepositQuery,
  useRejectOrderMutation,
  useToggleDutyMutation,
} from '@/store/deliveryApi';
import { enqueueOffer, setDutyState } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { getResponsiveTileWidth, useAppTheme } from '@/theme/useAppTheme';
import type {
  DeliveryBatch,
  DeliveryDutyStatus,
  DeliveryJob,
  EarningsSummary,
  PerformanceMetrics,
} from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatShortDate,
  isActiveDeliveryStatus,
  isOfferJobStatus,
} from '@/utils/formatters';

interface EarningsCardProps {
  earnings?: EarningsSummary;
  onOpenEarnings: () => void;
}

const HomeEarningsCard = memo(function HomeEarningsCard({
  earnings,
  onOpenEarnings,
}: EarningsCardProps) {
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const cols = layout.isTablet ? 4 : 2;
  const tileWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding + spacing.lg,
    spacing.sm,
    cols,
    layout.contentMaxWidth - spacing.lg * 2,
  );

  return (
    <SectionCard style={{ marginBottom: spacing.md }}>
      <View style={[styles.sectionHeader, { marginBottom: spacing.md }]}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Earnings Snapshot
        </Text>
        <Pressable onPress={onOpenEarnings} hitSlop={8}>
          <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
            Wallet &amp; Payouts
          </Text>
        </Pressable>
      </View>

      <View style={[styles.earningsGrid, { gap: spacing.sm }]}>
        <View
          style={[
            styles.earnBox,
            {
              width: tileWidth,
              backgroundColor: colors.background,
              borderRadius: radius.md,
              padding: spacing.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {formatCurrency(earnings?.todayEarnings)}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
            Today
          </Text>
        </View>
        <View
          style={[
            styles.earnBox,
            {
              width: tileWidth,
              backgroundColor: colors.background,
              borderRadius: radius.md,
              padding: spacing.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {formatCurrency(earnings?.weekEarnings)}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
            This Week
          </Text>
        </View>
        <View
          style={[
            styles.earnBox,
            {
              width: tileWidth,
              backgroundColor: colors.background,
              borderRadius: radius.md,
              padding: spacing.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {formatCurrency(earnings?.monthEarnings)}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
            This Month
          </Text>
        </View>
        <View
          style={[
            styles.earnBox,
            {
              width: tileWidth,
              backgroundColor: colors.background,
              borderRadius: radius.md,
              padding: spacing.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.brandRoyal }]}>
            {formatCurrency(earnings?.availableBalance)}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
            Withdrawable
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.subEarningsRow,
          {
            marginTop: spacing.md,
            paddingTop: spacing.sm,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Text style={[typography.caption, tabularNums, { color: colors.textSecondary }]}>
          Incentives: {formatCurrency(earnings?.bonusEarnings)} · Pending:{' '}
          {formatCurrency(earnings?.pendingEarnings)}
        </Text>
        {earnings?.upcomingPayoutDate ? (
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
            Next Payout: {formatShortDate(earnings.upcomingPayoutDate)}
          </Text>
        ) : null}
      </View>
    </SectionCard>
  );
});

interface OperationsQueueProps {
  availableCount: number;
  assignedCount: number;
  activeCount: number;
  completedCount: number;
  returnsCount: number;
  replacementsCount: number;
  onOpenBucket: (bucket: string) => void;
  onOpenReturns: () => void;
  onOpenReplacements: () => void;
}

const HomeOperationsQueue = memo(function HomeOperationsQueue({
  availableCount,
  assignedCount,
  activeCount,
  completedCount,
  returnsCount,
  replacementsCount,
  onOpenBucket,
  onOpenReturns,
  onOpenReplacements,
}: OperationsQueueProps) {
  const { colors, radius, spacing, typography, tabularNums } = useAppTheme();

  return (
    <>
      <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
        Operations Queue
      </Text>
      <View style={[styles.opsGrid, { gap: spacing.sm, marginBottom: spacing.md }]}>
        <Pressable
          onPress={() => onOpenBucket('AVAILABLE')}
          style={[
            styles.opsTile,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {availableCount}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: 2 }]}>
            Available
          </Text>
        </Pressable>
        <Pressable
          onPress={() => onOpenBucket('ASSIGNED')}
          style={[
            styles.opsTile,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {assignedCount}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: 2 }]}>
            Assigned
          </Text>
        </Pressable>
        <Pressable
          onPress={() => onOpenBucket('ACTIVE')}
          style={[
            styles.opsTile,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.dutyOnline }]}>
            {activeCount}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: 2 }]}>
            Active
          </Text>
        </Pressable>
        <Pressable
          onPress={() => onOpenBucket('COMPLETED')}
          style={[
            styles.opsTile,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[typography.h2, tabularNums, { color: colors.textPrimary }]}>
            {completedCount}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: 2 }]}>
            Completed
          </Text>
        </Pressable>
      </View>

      <View style={[styles.quickActionRow, { gap: spacing.sm, marginBottom: spacing.md }]}>
        <Pressable
          onPress={onOpenReturns}
          style={[
            styles.quickPill,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <RotateCcw size={16} color={colors.textPrimary} />
          <Text style={[typography.caption, tabularNums, { fontWeight: '700', color: colors.textPrimary }]}>
            Returns ({returnsCount})
          </Text>
        </Pressable>
        <Pressable
          onPress={onOpenReplacements}
          style={[
            styles.quickPill,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              borderColor: colors.border,
            },
          ]}
        >
          <RefreshCcw size={16} color={colors.brandRoyal} />
          <Text style={[typography.caption, tabularNums, { fontWeight: '700', color: colors.textPrimary }]}>
            Replacements ({replacementsCount})
          </Text>
        </Pressable>
      </View>
    </>
  );
});

const HomePerformanceStrip = memo(function HomePerformanceStrip({
  performance,
  onOpenPerformance,
}: {
  performance: PerformanceMetrics;
  onOpenPerformance: () => void;
}) {
  const { colors, radius, spacing, typography, tabularNums } = useAppTheme();

  return (
    <Pressable
      onPress={onOpenPerformance}
      style={[
        styles.perfStrip,
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          padding: spacing.md,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.perfCol}>
        <Star size={16} color={colors.accentAmber} />
        <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
          {performance.customerRating?.toFixed(1) || '5.0'}
        </Text>
        <Text style={[typography.micro, { color: colors.textMuted }]}>Rating</Text>
      </View>
      <View style={[styles.perfDivider, { backgroundColor: colors.border }]} />
      <View style={styles.perfCol}>
        <MapPin size={16} color={colors.dutyOnline} />
        <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
          {Math.round(performance.onTimeRatePct || 100)}%
        </Text>
        <Text style={[typography.micro, { color: colors.textMuted }]}>On-Time</Text>
      </View>
      <View style={[styles.perfDivider, { backgroundColor: colors.border }]} />
      <View style={styles.perfCol}>
        <Truck size={16} color={colors.brandRoyal} />
        <Text style={[typography.h3, tabularNums, { color: colors.textPrimary }]}>
          {Math.round(performance.acceptanceRatePct || 100)}%
        </Text>
        <Text style={[typography.micro, { color: colors.textMuted }]}>Acceptance</Text>
      </View>
    </Pressable>
  );
});

const ActiveWorkCard = memo(function ActiveWorkCard({
  activeBatch,
  primaryActiveJob,
  onOpenBatch,
  onOpenMap,
  onOpenOrder,
}: {
  activeBatch?: DeliveryBatch;
  primaryActiveJob?: DeliveryJob;
  onOpenBatch: (batchId: string) => void;
  onOpenMap: (orderId: string) => void;
  onOpenOrder: (orderId: string) => void;
}) {
  const { colors, spacing, typography } = useAppTheme();

  if (activeBatch) {
    return (
      <SectionCard elevated tone="brand" style={{ marginBottom: spacing.md }}>
        <View style={[styles.batchHeader, { gap: spacing.sm }]}>
          <Layers size={18} color={colors.brandRoyal} />
          <Text
            style={[typography.body, { fontWeight: '800', color: colors.textPrimary, flex: 1 }]}
          >
            Active Multi-Stop Route ({activeBatch.totalStops || 0} stops)
          </Text>
          <StatusPill label={activeBatch.status} />
        </View>
        <PrimaryButton
          title="Open Optimized Batch Route"
          variant="secondary"
          onPress={() => onOpenBatch(activeBatch._id)}
          style={{ marginTop: spacing.md }}
        />
      </SectionCard>
    );
  }

  if (primaryActiveJob) {
    return (
      <SectionCard elevated tone="success" style={{ marginBottom: spacing.md }}>
        <View style={[styles.batchHeader, { gap: spacing.sm }]}>
          <Truck size={18} color={colors.dutyOnline} />
          <Text
            style={[typography.body, { fontWeight: '800', color: colors.textPrimary, flex: 1 }]}
          >
            Active Delivery in Progress
          </Text>
          <StatusPill label={primaryActiveJob.status} />
        </View>
        <Text
          style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: spacing.sm }]}
          numberOfLines={2}
        >
          {primaryActiveJob.dropAddress}
        </Text>
        <View style={[styles.activeJobBtns, { gap: spacing.sm, marginTop: spacing.md }]}>
          <PrimaryButton
            title="Live Map"
            variant="outline"
            icon={<Navigation size={15} color={colors.textPrimary} />}
            onPress={() => onOpenMap(primaryActiveJob._id)}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title="Continue Order"
            variant="success"
            onPress={() => onOpenOrder(primaryActiveJob._id)}
            style={{ flex: 1.5 }}
          />
        </View>
      </SectionCard>
    );
  }

  return null;
});

export default function DeliveryHomeDashboard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const dispatch = useDispatch();
  const { isDark, colors, radius, spacing, typography, layout, cycleMode } = useAppTheme();

  const authUser = useSelector((s: RootState) => s.auth.user);
  const dutyStatusStore = useSelector((s: RootState) => s.duty.dutyStatus);
  const isOnlineStore = useSelector((s: RootState) => s.duty.isOnline);
  const currentLocation = useSelector((s: RootState) => s.duty.currentLocation);
  const socketConnected = useSelector((s: RootState) => s.duty.socketConnected);
  const unreadCount = useSelector((s: RootState) => s.notifications.unreadCount);

  const { data: profile, refetch: refetchProfile } = useGetProfileQuery();
  const { data: deposit, refetch: refetchDeposit } = useGetSecurityDepositQuery();
  const { data: earnings, refetch: refetchEarnings } = useGetEarningsSummaryQuery();

  const isOnline = profile?.partner?.isOnline ?? isOnlineStore;
  const { data: allOrders, refetch: refetchOrders } = useGetOrdersQuery(
    { bucket: 'ALL' },
    {
      // Socket.IO pushes live updates; only run a calm fallback poll if socket is disconnected
      pollingInterval: isOnline && !socketConnected ? 20000 : 0,
      refetchOnReconnect: true,
    },
  );
  const { data: batches = [] } = useGetBatchesQuery();
  const { data: performance } = useGetPerformanceQuery();

  const [toggleDuty, { isLoading: togglingDuty }] = useToggleDutyMutation();
  const [acceptOrder, { isLoading: acceptingOrder }] = useAcceptOrderMutation();
  const [rejectOrder] = useRejectOrderMutation();
  const seenOfferIdsRef = useRef<Set<string>>(new Set());

  const { refreshing, onRefresh } = useManualRefresh(
    refetchProfile,
    refetchDeposit,
    refetchEarnings,
    refetchOrders,
  );

  const partner = profile?.partner;
  const displayName = partner?.fullName || authUser?.name || 'Delivery Partner';
  const partnerCode = partner?.partnerCode || 'Pending ID';
  const dutyStatus = partner?.dutyStatus || dutyStatusStore || 'OFFLINE';
  const kycStatus = (
    partner?.status ||
    partner?.kycStatus ||
    profile?.application?.status ||
    'PENDING'
  ).toUpperCase();
  const isRejected = kycStatus === 'REJECTED';

  const jobs = useMemo(() => allOrders?.jobs ?? [], [allOrders?.jobs]);
  const availableJobs = useMemo(
    () => jobs.filter((j) => isOfferJobStatus(j.status)),
    [jobs],
  );
  const availableCount = availableJobs.length;
  const assignedCount = useMemo(
    () =>
      jobs.filter((j) =>
        [
          'ASSIGNED',
          'ACCEPTED',
          'ARRIVING_AT_PICKUP',
          'REACHED_PICKUP',
          'RETURN_PICKUP_ASSIGNED',
        ].includes(j.status),
      ).length,
    [jobs],
  );
  const activeJobs = useMemo(
    () => jobs.filter((j) => isActiveDeliveryStatus(j.status)),
    [jobs],
  );
  const returnsCount = useMemo(
    () =>
      jobs.filter((j) => j.jobType === 'REVERSE' && j.taskKind === 'RETURN_PICKUP').length,
    [jobs],
  );
  const replacementsCount = useMemo(
    () => jobs.filter((j) => j.taskKind?.includes('REPLACEMENT')).length,
    [jobs],
  );

  useEffect(() => {
    if (!isOnline || availableJobs.length === 0) return;
    const directOffer = availableJobs.find(
      (j) =>
        (j.status === 'ASSIGNMENT_OFFERED' || j.status === 'OFFERED') &&
        !seenOfferIdsRef.current.has(j._id),
    );
    if (directOffer) {
      seenOfferIdsRef.current.add(directOffer._id);
      dispatch(enqueueOffer(directOffer));
    }
  }, [availableJobs, dispatch, isOnline]);

  const handleOpenNotifications = useCallback(() => {
    router.push('/(tabs)/notifications');
  }, [router]);

  const handleOpenApplicationStatus = useCallback(() => {
    router.push('/onboarding/application-status');
  }, [router]);

  const handleOpenSecurityDeposit = useCallback(() => {
    router.push('/wallet/security-deposit');
  }, [router]);

  const handleOpenEarnings = useCallback(() => {
    router.push('/(tabs)/earnings');
  }, [router]);

  const handleOpenBucket = useCallback(
    (bucket: string) => {
      router.push({ pathname: '/(tabs)/orders', params: { bucket } });
    },
    [router],
  );

  const handleOpenReturns = useCallback(() => {
    router.push('/returns');
  }, [router]);

  const handleOpenReplacements = useCallback(() => {
    router.push('/replacements');
  }, [router]);

  const handleOpenPerformance = useCallback(() => {
    router.push('/performance');
  }, [router]);

  const handleOpenBatch = useCallback(
    (batchId: string) => {
      router.push(`/batches/${batchId}` as never);
    },
    [router],
  );

  const handleOpenMap = useCallback(
    (orderId: string) => {
      router.push(`/orders/${orderId}/map` as never);
    },
    [router],
  );

  const handleOpenOrderById = useCallback(
    (orderId: string) => {
      router.push(`/orders/${orderId}` as never);
    },
    [router],
  );

  const handleOpenOrderCard = useCallback(
    (job: DeliveryJob) => {
      router.push(`/orders/${job._id}` as never);
    },
    [router],
  );

  const handleAcceptHomeOffer = useCallback(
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

  const handleDeclineHomeOffer = useCallback(
    async (job: DeliveryJob) => {
      try {
        await rejectOrder({ deliveryId: job._id, reason: 'Rider declined from Home' }).unwrap();
      } catch (err) {
        Alert.alert('Decline Failed', extractApiErrorMessage(err));
      }
    },
    [rejectOrder],
  );

  const handleDutyAction = useCallback(
    async (action: 'GO_ONLINE' | 'GO_OFFLINE' | 'START_BREAK' | 'END_BREAK') => {
      if (isRejected) {
        Alert.alert(
          'Application Rejected',
          partner?.rejectionReason ||
            'Your delivery rider application has been rejected. Check Application Status for deposit refund updates.',
          [
            { text: 'View Details', onPress: () => router.push('/onboarding/application-status') },
            { text: 'OK', style: 'cancel' },
          ],
        );
        return;
      }
      if (action === 'GO_ONLINE' && deposit?.isBlockingActiveDuty) {
        Alert.alert(
          'Security Deposit Required',
          deposit.bannerAlert ||
            'Your security deposit is pending. Complete payment before switching ON DUTY.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Pay Deposit',
              onPress: () => router.push('/wallet/security-deposit'),
            },
          ],
        );
        return;
      }

      try {
        const coords =
          action === 'GO_ONLINE' ? await captureCurrentCoordinates() : currentLocation;

        if (action === 'GO_ONLINE' && !coords) {
          Alert.alert(
            'Location Permission Needed',
            'Enable device GPS location to switch ON DUTY and receive nearby orders.',
          );
          return;
        }

        const res = await toggleDuty({
          action,
          lat: coords?.lat,
          lng: coords?.lng,
        }).unwrap();

        dispatch(
          setDutyState({
            dutyStatus: res.dutyStatus as DeliveryDutyStatus,
            isOnline: res.isOnline,
            lastHeartbeatAt: res.lastHeartbeatAt ?? new Date().toISOString(),
          }),
        );
      } catch (err) {
        Alert.alert('Duty Status Blocked', extractApiErrorMessage(err));
      }
    },
    [
      currentLocation,
      deposit,
      dispatch,
      isRejected,
      partner?.rejectionReason,
      router,
      toggleDuty,
    ],
  );

  const primaryActiveJob = activeJobs[0];
  const activeBatch = batches[0];

  const statusIndicatorColor = isOnline
    ? colors.dutyOnline
    : dutyStatus === 'ON_BREAK'
      ? colors.dutyBreak
      : colors.dutyOffline;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={[
          styles.topHeader,
          {
            paddingTop: insets.top + spacing.sm,
            paddingHorizontal: layout.horizontalPadding,
            paddingBottom: spacing.md,
            backgroundColor: colors.headerBg,
            borderBottomColor: colors.headerBorder,
          },
        ]}
      >
        <View style={layout.contentContainerStyle}>
          <View style={[styles.headerRow, { gap: spacing.md }]}>
            {partner?.profilePhotoUrl ? (
              <Image source={{ uri: partner.profilePhotoUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: colors.brandNavy }]}>
                <Text style={[typography.h2, { color: colors.white }]}>
                  {displayName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.headerText }]} numberOfLines={1}>
                {displayName}
              </Text>
              <View style={[styles.idBadgeRow, { gap: spacing.sm }]}>
                <Text style={[typography.caption, { color: colors.headerSubtext }]}>
                  {partnerCode}
                </Text>
                <StatusPill label={kycStatus} />
              </View>
            </View>
            <Pressable
              onPress={cycleMode}
              accessibilityLabel="Switch light or dark theme"
              hitSlop={8}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              {isDark ? (
                <Sun size={18} color={colors.accentAmber} />
              ) : (
                <Moon size={18} color={colors.textPrimary} />
              )}
            </Pressable>
            <Pressable
              onPress={handleOpenNotifications}
              accessibilityLabel="Open alerts"
              hitSlop={8}
              style={[
                styles.headerIconBtn,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Bell size={18} color={colors.textPrimary} />
              {unreadCount > 0 ? (
                <View style={[styles.bellDot, { backgroundColor: colors.danger }]} />
              ) : null}
            </Pressable>
          </View>

          <View
            style={[
              styles.dutyControlCard,
              {
                backgroundColor: colors.background,
                borderRadius: radius.lg,
                borderColor: isOnline ? colors.dutyOnline : colors.border,
                padding: spacing.md,
                marginTop: spacing.md,
              },
            ]}
          >
            <View style={[styles.dutyMetaRow, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <View style={styles.liveRow}>
                  <Text style={[typography.micro, { color: colors.textMuted }]}>
                    DUTY STATUS
                  </Text>
                  <View style={styles.socketBadge}>
                    <Radio
                      size={11}
                      color={socketConnected ? colors.dutyOnline : colors.textMuted}
                    />
                    <Text
                      style={[
                        typography.micro,
                        { color: socketConnected ? colors.dutyOnline : colors.textMuted },
                      ]}
                    >
                      {socketConnected ? 'LIVE' : 'SYNC'}
                    </Text>
                  </View>
                </View>

                <View style={[styles.dutyStatusLine, { marginTop: 2 }]}>
                  <View style={[styles.statusCircle, { backgroundColor: statusIndicatorColor }]} />
                  <Text style={[typography.h3, { color: colors.textPrimary }]}>
                    {dutyStatus.replace(/_/g, ' ')}
                  </Text>
                </View>
                {partner?.assignedZoneName ? (
                  <Text
                    style={[typography.caption, { color: colors.brandRoyal, marginTop: 2 }]}
                    numberOfLines={1}
                  >
                    Zone: {partner.assignedZoneName}
                  </Text>
                ) : null}
              </View>

              <Pressable
                disabled={togglingDuty || isRejected}
                onPress={() => void handleDutyAction(isOnline ? 'GO_OFFLINE' : 'GO_ONLINE')}
                style={({ pressed }) => [
                  styles.bigDutyBtn,
                  {
                    borderRadius: radius.md,
                    backgroundColor: isRejected
                      ? colors.borderStrong
                      : isOnline
                        ? colors.danger
                        : colors.dutyOnline,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                {togglingDuty ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <>
                    <Power size={16} color={colors.white} />
                    <Text style={[typography.caption, { fontWeight: '800', color: colors.white }]}>
                      {isOnline ? 'Go Off Duty' : 'Go On Duty'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>

            {isOnline || dutyStatus === 'ON_BREAK' ? (
              <Pressable
                disabled={togglingDuty}
                onPress={() =>
                  void handleDutyAction(dutyStatus === 'ON_BREAK' ? 'END_BREAK' : 'START_BREAK')
                }
                style={[
                  styles.breakRow,
                  {
                    marginTop: spacing.sm,
                    paddingTop: spacing.sm,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                <Coffee size={14} color={colors.brandRoyal} />
                <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                  {dutyStatus === 'ON_BREAK'
                    ? 'Resume ON DUTY from Break'
                    : 'Pause Dispatch (Take Short Break)'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingHorizontal: layout.horizontalPadding,
            paddingTop: spacing.lg,
            paddingBottom: spacing.xxxl,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          {isRejected ? (
            <Pressable
              onPress={handleOpenApplicationStatus}
              style={[
                styles.depositAlert,
                {
                  backgroundColor: colors.dangerSoft,
                  borderColor: colors.dangerBorder,
                  borderRadius: radius.lg,
                  padding: spacing.md,
                  marginBottom: spacing.md,
                },
              ]}
            >
              <AlertTriangle size={20} color={colors.danger} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '800', color: colors.danger }]}>
                  Delivery Rider Application Rejected
                </Text>
                <Text style={[typography.caption, { color: colors.textPrimary, marginTop: 2 }]}>
                  {partner?.rejectionReason ||
                    profile?.rejectionDetails?.rejectionReason ||
                    'Your application was rejected. Tap to view reason and deposit refund updates.'}
                </Text>
                <Text
                  style={[typography.micro, { color: colors.brandRoyal, marginTop: 4 }]}
                >
                  Open Rejection &amp; Deposit Refund Tracker →
                </Text>
              </View>
            </Pressable>
          ) : null}

          {!isRejected && deposit && (deposit.isBlockingActiveDuty || deposit.pendingAmount > 0) ? (
            <Pressable
              onPress={handleOpenSecurityDeposit}
              style={[
                styles.depositAlert,
                {
                  backgroundColor: colors.warningSoft,
                  borderColor: colors.warningBorder,
                  borderRadius: radius.lg,
                  padding: spacing.md,
                  marginBottom: spacing.md,
                },
              ]}
            >
              <AlertTriangle size={20} color={colors.warning} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '800', color: colors.warning }]}>
                  Security Deposit Pending
                </Text>
                <Text style={[typography.caption, { color: colors.textPrimary, marginTop: 2 }]}>
                  {deposit.bannerAlert ||
                    'Complete your security deposit to unlock full dispatch eligibility.'}
                </Text>
                <Text style={[typography.micro, { color: colors.brandRoyal, marginTop: 4 }]}>
                  Paid {formatCurrency(deposit.paidAmount)} · Remaining{' '}
                  {formatCurrency(deposit.pendingAmount)}
                </Text>
              </View>
            </Pressable>
          ) : null}

          {availableJobs.length > 0 ? (
            <View style={{ marginBottom: spacing.md }}>
              <View style={[styles.sectionHeader, { marginBottom: spacing.sm }]}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Incoming Offers ({availableJobs.length})
                </Text>
                <Pressable onPress={() => handleOpenBucket('AVAILABLE')} hitSlop={8}>
                  <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                    View All
                  </Text>
                </Pressable>
              </View>
              <View style={{ gap: spacing.sm }}>
                {availableJobs.slice(0, 3).map((offerJob) => (
                  <OrderListCard
                    key={offerJob._id}
                    job={offerJob}
                    onPress={handleOpenOrderCard}
                    onAccept={(j) => void handleAcceptHomeOffer(j)}
                    onDecline={(j) => void handleDeclineHomeOffer(j)}
                    accepting={acceptingOrder}
                    showCountdown
                  />
                ))}
              </View>
            </View>
          ) : isOnline ? (
            <SectionCard tone="brand" style={{ marginBottom: spacing.md }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>
                On Duty · Waiting for nearest pickup dispatch
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                New delivery offers appear here automatically when sellers mark orders ready.
              </Text>
            </SectionCard>
          ) : null}

          <ActiveWorkCard
            activeBatch={activeBatch}
            primaryActiveJob={primaryActiveJob}
            onOpenBatch={handleOpenBatch}
            onOpenMap={handleOpenMap}
            onOpenOrder={handleOpenOrderById}
          />

          <HomeEarningsCard earnings={earnings} onOpenEarnings={handleOpenEarnings} />

          <HomeOperationsQueue
            availableCount={availableCount}
            assignedCount={assignedCount}
            activeCount={activeJobs.length}
            completedCount={earnings?.completedDeliveries ?? 0}
            returnsCount={returnsCount}
            replacementsCount={replacementsCount}
            onOpenBucket={handleOpenBucket}
            onOpenReturns={handleOpenReturns}
            onOpenReplacements={handleOpenReplacements}
          />

          {performance ? (
            <HomePerformanceStrip
              performance={performance}
              onOpenPerformance={handleOpenPerformance}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  idBadgeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dutyControlCard: {
    borderWidth: 1,
  },
  dutyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  socketBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dutyStatusLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusCircle: { width: 9, height: 9, borderRadius: 5 },
  bigDutyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 42,
  },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderTopWidth: 1,
  },
  scroll: {},
  depositAlert: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  earningsGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  earnBox: {
    borderWidth: 1,
  },
  subEarningsRow: {
    borderTopWidth: 1,
  },
  batchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeJobBtns: { flexDirection: 'row' },
  opsGrid: { flexDirection: 'row' },
  opsTile: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  quickActionRow: { flexDirection: 'row' },
  quickPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: 1,
  },
  perfStrip: {
    flexDirection: 'row',
    borderWidth: 1,
    alignItems: 'center',
  },
  perfCol: { flex: 1, alignItems: 'center', gap: 2 },
  perfDivider: { width: 1, height: 32 },
});
