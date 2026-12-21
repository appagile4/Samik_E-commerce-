import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Bell,
  Coffee,
  Layers,
  MapPin,
  Navigation,
  Power,
  RefreshCcw,
  RotateCcw,
  Star,
  Truck,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef } from 'react';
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
import { RADIUS, SHADOWS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { DeliveryDutyStatus, DeliveryJob } from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatShortDate,
  isActiveDeliveryStatus,
  isOfferJobStatus,
} from '@/utils/formatters';

export default function DeliveryHomeDashboard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const dispatch = useDispatch();

  const authUser = useSelector((s: RootState) => s.auth.user);
  const duty = useSelector((s: RootState) => s.duty);
  const unreadCount = useSelector((s: RootState) => s.notifications.unreadCount);

  const {
    data: profile,
    refetch: refetchProfile,
    isFetching: fetchingProfile,
  } = useGetProfileQuery();
  const { data: deposit, refetch: refetchDeposit } = useGetSecurityDepositQuery();
  const { data: earnings, refetch: refetchEarnings } = useGetEarningsSummaryQuery();
  const isOnline = profile?.partner?.isOnline ?? duty.isOnline;
  const { data: allOrders, refetch: refetchOrders } = useGetOrdersQuery(
    { bucket: 'ALL' },
    {
      pollingInterval: isOnline ? 8000 : 0,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    },
  );
  const { data: batches = [] } = useGetBatchesQuery();
  const { data: performance } = useGetPerformanceQuery();

  const [toggleDuty, { isLoading: togglingDuty }] = useToggleDutyMutation();
  const [acceptOrder, { isLoading: acceptingOrder }] = useAcceptOrderMutation();
  const [rejectOrder] = useRejectOrderMutation();
  const seenOfferIdsRef = useRef<Set<string>>(new Set());

  const partner = profile?.partner;
  const displayName = partner?.fullName || authUser?.name || 'Delivery Partner';
  const partnerCode = partner?.partnerCode || 'Pending ID';
  const dutyStatus = partner?.dutyStatus || duty.dutyStatus || 'OFFLINE';
  const kycStatus = partner?.kycStatus || profile?.application?.status || 'PENDING';

  const jobs = useMemo(() => allOrders?.jobs ?? [], [allOrders?.jobs]);
  const availableJobs = useMemo(
    () => jobs.filter((j) => isOfferJobStatus(j.status)),
    [jobs],
  );
  const availableCount = availableJobs.length;
  const assignedCount = jobs.filter((j) =>
    ['ASSIGNED', 'ACCEPTED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP', 'RETURN_PICKUP_ASSIGNED'].includes(
      j.status,
    ),
  ).length;
  const activeJobs = jobs.filter((j) => isActiveDeliveryStatus(j.status));
  const returnsCount = jobs.filter((j) => j.jobType === 'REVERSE' && j.taskKind === 'RETURN_PICKUP').length;
  const replacementsCount = jobs.filter((j) => j.taskKind?.includes('REPLACEMENT')).length;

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

  const handleAcceptHomeOffer = async (job: DeliveryJob) => {
    try {
      await acceptOrder(job._id).unwrap();
      void refetchOrders();
      router.push(`/orders/${job._id}` as never);
    } catch (err) {
      Alert.alert('Accept Failed', extractApiErrorMessage(err));
    }
  };

  const handleDeclineHomeOffer = async (job: DeliveryJob) => {
    try {
      await rejectOrder({ deliveryId: job._id, reason: 'Rider declined from Home' }).unwrap();
      void refetchOrders();
    } catch (err) {
      Alert.alert('Decline Failed', extractApiErrorMessage(err));
    }
  };

  const handleRefreshAll = () => {
    void Promise.all([
      refetchProfile(),
      refetchDeposit(),
      refetchEarnings(),
      refetchOrders(),
    ]);
  };

  const handleDutyAction = async (
    action: 'GO_ONLINE' | 'GO_OFFLINE' | 'START_BREAK' | 'END_BREAK',
  ) => {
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
        action === 'GO_ONLINE' ? await captureCurrentCoordinates() : duty.currentLocation;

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
  };

  const primaryActiveJob = activeJobs[0];
  const activeBatch = batches[0];

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <LinearGradient
        colors={[SHOPIXO_COLORS.brandNavy, SHOPIXO_COLORS.brandRoyal]}
        style={[styles.topHeader, { paddingTop: insets.top + SPACING.md }]}
      >
        <View style={styles.headerRow}>
          {partner?.profilePhotoUrl ? (
            <Image source={{ uri: partner.profilePhotoUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitial}>
                {displayName.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.partnerName} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={styles.idBadgeRow}>
              <Text style={styles.partnerCode}>{partnerCode}</Text>
              <StatusPill label={kycStatus} />
            </View>
          </View>
          <Pressable
            onPress={() => router.push('/(tabs)/notifications')}
            style={styles.bellBtn}
          >
            <Bell size={20} color={SHOPIXO_COLORS.white} />
            {unreadCount > 0 ? <View style={styles.bellDot} /> : null}
          </Pressable>
        </View>

        <View style={styles.dutyControlCard}>
          <View style={styles.dutyMetaRow}>
            <View>
              <Text style={styles.dutyLabel}>Current Duty Mode</Text>
              <View style={styles.dutyStatusLine}>
                <View
                  style={[
                    styles.statusCircle,
                    {
                      backgroundColor: isOnline
                        ? SHOPIXO_COLORS.dutyOnline
                        : dutyStatus === 'ON_BREAK'
                          ? SHOPIXO_COLORS.dutyBreak
                          : SHOPIXO_COLORS.dutyOffline,
                    },
                  ]}
                />
                <Text style={styles.dutyStatusText}>
                  {dutyStatus.replace(/_/g, ' ')}
                </Text>
              </View>
              {partner?.assignedZoneName ? (
                <Text style={styles.zoneLabel}>
                  Zone: {partner.assignedZoneName}
                </Text>
              ) : null}
            </View>

            <Pressable
              disabled={togglingDuty}
              onPress={() =>
                void handleDutyAction(isOnline ? 'GO_OFFLINE' : 'GO_ONLINE')
              }
              style={[
                styles.bigDutyBtn,
                {
                  backgroundColor: isOnline
                    ? SHOPIXO_COLORS.danger
                    : SHOPIXO_COLORS.dutyOnline,
                },
              ]}
            >
              {togglingDuty ? (
                <ActivityIndicator color={SHOPIXO_COLORS.white} size="small" />
              ) : (
                <>
                  <Power size={18} color={SHOPIXO_COLORS.white} />
                  <Text style={styles.bigDutyText}>
                    {isOnline ? 'GO OFF DUTY' : 'GO ON DUTY'}
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          {isOnline || dutyStatus === 'ON_BREAK' ? (
            <Pressable
              disabled={togglingDuty}
              onPress={() =>
                void handleDutyAction(
                  dutyStatus === 'ON_BREAK' ? 'END_BREAK' : 'START_BREAK',
                )
              }
              style={styles.breakRow}
            >
              <Coffee size={14} color={SHOPIXO_COLORS.brandNavy} />
              <Text style={styles.breakText}>
                {dutyStatus === 'ON_BREAK'
                  ? 'Resume ON DUTY from Break'
                  : 'Pause Dispatch (Take Short Break)'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={fetchingProfile} onRefresh={handleRefreshAll} />
        }
      >
        {deposit && (deposit.isBlockingActiveDuty || deposit.pendingAmount > 0) ? (
          <Pressable
            onPress={() => router.push('/wallet/security-deposit')}
            style={[styles.depositAlert, SHADOWS.card]}
          >
            <AlertTriangle size={22} color={SHOPIXO_COLORS.warning} />
            <View style={{ flex: 1 }}>
              <Text style={styles.depositAlertTitle}>Security Deposit Pending</Text>
              <Text style={styles.depositAlertBody}>
                {deposit.bannerAlert ||
                  'Your security deposit is pending. Please complete the payment to activate your delivery account.'}
              </Text>
              <Text style={styles.depositBalance}>
                Paid {formatCurrency(deposit.paidAmount)} · Remaining{' '}
                {formatCurrency(deposit.pendingAmount)}
              </Text>
            </View>
          </Pressable>
        ) : null}

        {availableJobs.length > 0 ? (
          <View style={styles.incomingSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Incoming Orders ({availableJobs.length})
              </Text>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/orders', params: { bucket: 'AVAILABLE' } })
                }
              >
                <Text style={styles.linkText}>View All</Text>
              </Pressable>
            </View>
            <View style={{ gap: SPACING.sm }}>
              {availableJobs.slice(0, 3).map((offerJob) => (
                <OrderListCard
                  key={offerJob._id}
                  job={offerJob}
                  onPress={(j) => router.push(`/orders/${j._id}` as never)}
                  onAccept={(j) => void handleAcceptHomeOffer(j)}
                  onDecline={(j) => void handleDeclineHomeOffer(j)}
                  accepting={acceptingOrder}
                />
              ))}
            </View>
          </View>
        ) : isOnline ? (
          <SectionCard style={styles.waitingBanner}>
            <Text style={styles.waitingTitle}>You are ON DUTY · Listening for orders</Text>
            <Text style={styles.waitingSub}>
              New delivery offers will pop up automatically when a seller marks an order ready for pickup.
            </Text>
          </SectionCard>
        ) : null}

        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Earnings Snapshot</Text>
            <Pressable onPress={() => router.push('/(tabs)/earnings')}>
              <Text style={styles.linkText}>Wallet & Payouts</Text>
            </Pressable>
          </View>

          <View style={styles.earningsGrid}>
            <View style={styles.earnBox}>
              <Text style={styles.earnVal}>
                {formatCurrency(earnings?.todayEarnings)}
              </Text>
              <Text style={styles.earnLabel}>Today</Text>
            </View>
            <View style={styles.earnBox}>
              <Text style={styles.earnVal}>
                {formatCurrency(earnings?.weekEarnings)}
              </Text>
              <Text style={styles.earnLabel}>This Week</Text>
            </View>
            <View style={styles.earnBox}>
              <Text style={styles.earnVal}>
                {formatCurrency(earnings?.monthEarnings)}
              </Text>
              <Text style={styles.earnLabel}>This Month</Text>
            </View>
            <View style={styles.earnBox}>
              <Text style={[styles.earnVal, { color: SHOPIXO_COLORS.brandRoyal }]}>
                {formatCurrency(earnings?.availableBalance)}
              </Text>
              <Text style={styles.earnLabel}>Withdrawable</Text>
            </View>
          </View>

          <View style={styles.subEarningsRow}>
            <Text style={styles.subEarningsText}>
              Incentives: {formatCurrency(earnings?.bonusEarnings)} · Pending:{' '}
              {formatCurrency(earnings?.pendingEarnings)}
            </Text>
            {earnings?.upcomingPayoutDate ? (
              <Text style={styles.subEarningsText}>
                Next Payout: {formatShortDate(earnings.upcomingPayoutDate)}
              </Text>
            ) : null}
          </View>
        </SectionCard>

        {activeBatch ? (
          <SectionCard elevated style={styles.activeBatchCard}>
            <View style={styles.batchHeader}>
              <Layers size={18} color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.batchTitle}>
                Active Multi-Stop Route ({activeBatch.totalStops || 0} stops)
              </Text>
              <StatusPill label={activeBatch.status} />
            </View>
            <PrimaryButton
              title="Open Optimized Batch Route"
              variant="secondary"
              onPress={() => router.push(`/batches/${activeBatch._id}` as never)}
              style={{ marginTop: SPACING.md }}
            />
          </SectionCard>
        ) : primaryActiveJob ? (
          <SectionCard elevated style={styles.activeJobCard}>
            <View style={styles.batchHeader}>
              <Truck size={18} color={SHOPIXO_COLORS.dutyOnline} />
              <Text style={styles.batchTitle}>Active Delivery in Progress</Text>
              <StatusPill label={primaryActiveJob.status} />
            </View>
            <Text style={styles.activeJobAddr} numberOfLines={2}>
              {primaryActiveJob.dropAddress}
            </Text>
            <View style={styles.activeJobBtns}>
              <PrimaryButton
                title="Live Map"
                variant="outline"
                icon={<Navigation size={15} color={SHOPIXO_COLORS.brandNavy} />}
                onPress={() =>
                  router.push(`/orders/${primaryActiveJob._id}/map` as never)
                }
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Continue Order"
                variant="success"
                onPress={() =>
                  router.push(`/orders/${primaryActiveJob._id}` as never)
                }
                style={{ flex: 1.5 }}
              />
            </View>
          </SectionCard>
        ) : null}

        <Text style={styles.opsHeading}>Operations Queue</Text>
        <View style={styles.opsGrid}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/orders', params: { bucket: 'AVAILABLE' } })
            }
            style={styles.opsTile}
          >
            <Text style={styles.opsNum}>{availableCount}</Text>
            <Text style={styles.opsLabel}>Available</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/orders', params: { bucket: 'ASSIGNED' } })
            }
            style={styles.opsTile}
          >
            <Text style={styles.opsNum}>{assignedCount}</Text>
            <Text style={styles.opsLabel}>Assigned</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/orders', params: { bucket: 'ACTIVE' } })
            }
            style={styles.opsTile}
          >
            <Text style={[styles.opsNum, { color: SHOPIXO_COLORS.dutyOnline }]}>
              {activeJobs.length}
            </Text>
            <Text style={styles.opsLabel}>Active</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/orders', params: { bucket: 'COMPLETED' } })
            }
            style={styles.opsTile}
          >
            <Text style={styles.opsNum}>{earnings?.completedDeliveries ?? 0}</Text>
            <Text style={styles.opsLabel}>Completed</Text>
          </Pressable>
        </View>

        <View style={styles.quickActionRow}>
          <Pressable
            onPress={() => router.push('/returns')}
            style={styles.quickPill}
          >
            <RotateCcw size={16} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.quickPillText}>Returns ({returnsCount})</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/replacements')}
            style={styles.quickPill}
          >
            <RefreshCcw size={16} color={SHOPIXO_COLORS.brandRoyal} />
            <Text style={styles.quickPillText}>
              Replacements ({replacementsCount})
            </Text>
          </Pressable>
        </View>

        {performance ? (
          <Pressable
            onPress={() => router.push('/performance')}
            style={styles.perfStrip}
          >
            <View style={styles.perfCol}>
              <Star size={16} color={SHOPIXO_COLORS.accentAmber} />
              <Text style={styles.perfVal}>
                {performance.customerRating?.toFixed(1) || '5.0'}
              </Text>
              <Text style={styles.perfLabel}>Rating</Text>
            </View>
            <View style={styles.perfCol}>
              <MapPin size={16} color={SHOPIXO_COLORS.dutyOnline} />
              <Text style={styles.perfVal}>
                {Math.round(performance.onTimeRatePct || 100)}%
              </Text>
              <Text style={styles.perfLabel}>On-Time</Text>
            </View>
            <View style={styles.perfCol}>
              <Truck size={16} color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.perfVal}>
                {Math.round(performance.acceptanceRatePct || 100)}%
              </Text>
              <Text style={styles.perfLabel}>Acceptance</Text>
            </View>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: SHOPIXO_COLORS.white },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.white },
  partnerName: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.white },
  idBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: 2 },
  partnerCode: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.85)' },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SHOPIXO_COLORS.accentAmber,
  },
  dutyControlCard: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  dutyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  dutyLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  dutyStatusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  statusCircle: { width: 10, height: 10, borderRadius: 5 },
  dutyStatusText: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  zoneLabel: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.brandRoyal, marginTop: 2 },
  bigDutyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md + 2,
    height: 46,
    borderRadius: RADIUS.md,
  },
  bigDutyText: { ...TYPOGRAPHY.caption, fontWeight: '800', color: SHOPIXO_COLORS.white },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
  breakText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  depositAlert: {
    flexDirection: 'row',
    gap: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: SPACING.md,
    alignItems: 'center',
  },
  depositAlertTitle: { ...TYPOGRAPHY.body, fontWeight: '800', color: SHOPIXO_COLORS.warning },
  depositAlertBody: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textPrimary, marginTop: 2 },
  depositBalance: {
    ...TYPOGRAPHY.micro,
    color: SHOPIXO_COLORS.brandNavy,
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  linkText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandRoyal },
  earningsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  earnBox: {
    width: '48.5%',
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  earnVal: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary },
  earnLabel: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: 2 },
  subEarningsRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
    gap: 2,
  },
  subEarningsText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary },
  activeBatchCard: {
    marginBottom: SPACING.md,
    borderColor: '#BFDBFE',
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  activeJobCard: {
    marginBottom: SPACING.md,
    borderColor: '#BBF7D0',
  },
  batchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  batchTitle: { ...TYPOGRAPHY.body, fontWeight: '800', color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  activeJobAddr: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, marginTop: SPACING.sm },
  activeJobBtns: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  opsHeading: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  opsGrid: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  opsTile: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  opsNum: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary },
  opsLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: 2 },
  quickActionRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  quickPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  quickPillText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  perfStrip: {
    flexDirection: 'row',
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  perfCol: { flex: 1, alignItems: 'center', gap: 2 },
  perfVal: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  perfLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  incomingSection: {
    marginBottom: SPACING.md,
  },
  waitingBanner: {
    marginBottom: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    borderColor: '#BFDBFE',
  },
  waitingTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '800',
    color: SHOPIXO_COLORS.brandNavy,
  },
  waitingSub: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
});
