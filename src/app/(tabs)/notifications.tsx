import { useRouter } from 'expo-router';
import {
  Bell,
  CheckCheck,
  MapPin,
  Search,
  Settings,
  Store,
  Wallet,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { OfferCountdownChip } from '@/components/OfferCountdownChip';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { verifyAndNavigateDeliveryRoute } from '@/services/socketAndPushService';
import {
  useAcceptOrderMutation,
  useGetNotificationsQuery,
  useGetOrdersQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useRejectOrderMutation,
} from '@/store/deliveryApi';
import { dismissOffer } from '@/store/slices/dutySlice';
import { setUnreadCount } from '@/store/slices/notificationSlice';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DeliveryJob, NotificationItem } from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
  formatDistanceKm,
  formatDurationMin,
  isActiveDeliveryStatus,
} from '@/utils/formatters';

type RiderNotifTab =
  | 'ALL'
  | 'NEW_REQUESTS'
  | 'ACTIVE_DELIVERY'
  | 'COMPLETED'
  | 'EARNINGS'
  | 'SUPPORT'
  | 'SYSTEM_UPDATES';

const RIDER_TABS: { key: RiderNotifTab; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'NEW_REQUESTS', label: 'New Requests' },
  { key: 'ACTIVE_DELIVERY', label: 'Active Delivery' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'EARNINGS', label: 'Earnings' },
  { key: 'SUPPORT', label: 'Support' },
  { key: 'SYSTEM_UPDATES', label: 'System Updates' },
];

const NotificationRow = memo(function NotificationRow({
  item,
  onPress,
}: {
  item: NotificationItem;
  onPress: (item: NotificationItem) => void;
}) {
  const { colors, spacing, typography, layout } = useAppTheme();

  return (
    <View style={layout.contentContainerStyle}>
      <Pressable onPress={() => onPress(item)}>
        <SectionCard
          style={
            !item.isRead
              ? { borderColor: colors.brandBorder, backgroundColor: colors.brandSky }
              : undefined
          }
        >
          <View style={styles.itemTop}>
            <View style={styles.titleWrap}>
              <Bell
                size={15}
                color={item.isRead ? colors.textMuted : colors.brandRoyal}
              />
              <Text
                style={[
                  typography.body,
                  { color: colors.textPrimary, fontWeight: '700', flex: 1 },
                ]}
                numberOfLines={1}
              >
                {item.title}
              </Text>
            </View>
            <StatusPill label={item.category || 'UPDATE'} />
          </View>
          <Text
            style={[
              typography.bodyRegular,
              { color: colors.textSecondary, marginTop: spacing.xs + 2 },
            ]}
          >
            {item.body || item.message || ''}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted, marginTop: spacing.xs + 2 }]}>
            {formatDateTime(item.createdAt)}
          </Text>
        </SectionCard>
      </Pressable>
    </View>
  );
});

const OfferHeaderCard = memo(function OfferHeaderCard({
  offer,
  accepting,
  rejecting,
  onAccept,
  onReject,
}: {
  offer: DeliveryJob;
  accepting: boolean;
  rejecting: boolean;
  onAccept: (job: DeliveryJob) => void;
  onReject: (job: DeliveryJob) => void;
}) {
  const { colors, radius, spacing, typography, tabularNums } = useAppTheme();
  const estEarn = offer.estimatedEarning ?? offer.payoutAmount ?? 0;
  const travelMin = offer.partnerTravelMinutes ?? offer.estimatedDurationMin ?? 8;

  return (
    <SectionCard tone="brand">
      <View style={styles.itemTop}>
        <Text style={[typography.body, tabularNums, { fontWeight: '800', color: colors.textPrimary }]}>
          {offer.deliveryNumber || `DLV-${offer._id.slice(-6).toUpperCase()}`}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <OfferCountdownChip expiresAt={offer.offerExpiresAt} />
          <StatusPill
            label={(offer.codAmountToCollect || 0) > 0 ? 'COD' : 'PREPAID'}
            tone={(offer.codAmountToCollect || 0) > 0 ? 'warning' : 'success'}
          />
        </View>
      </View>

      <View style={{ gap: 4, marginTop: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Store size={14} color={colors.brandRoyal} />
          <Text
            style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}
            numberOfLines={1}
          >
            Pickup: {offer.sellerName || 'Seller'} · {offer.pickupAddress}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MapPin size={14} color={colors.dutyOnline} />
          <Text
            style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}
            numberOfLines={1}
          >
            Drop Area: {offer.dropAddress}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.metaStrip,
          {
            marginTop: spacing.sm,
            backgroundColor: colors.surface,
            borderRadius: radius.sm,
            padding: spacing.xs + 4,
            borderColor: colors.border,
          },
        ]}
      >
        <Text style={[typography.micro, tabularNums, { color: colors.textSecondary }]}>
          Travel: {formatDurationMin(travelMin)} ({formatDistanceKm(offer.distanceKm)})
        </Text>
        <Text style={[typography.micro, tabularNums, { color: colors.textSecondary }]}>
          Ready:{' '}
          {offer.packingReadyAt
            ? formatDateTime(offer.packingReadyAt)
            : offer.preparationStatus || 'Packing'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Wallet size={12} color={colors.dutyOnline} />
          <Text style={[typography.micro, tabularNums, { color: colors.dutyOnline }]}>
            Est. {formatCurrency(estEarn)}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
        <PrimaryButton
          title="Reject"
          variant="outline"
          disabled={accepting || rejecting}
          onPress={() => onReject(offer)}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          title="Accept Offer"
          variant="success"
          loading={accepting}
          onPress={() => onAccept(offer)}
          style={{ flex: 1.5 }}
        />
      </View>
    </SectionCard>
  );
});

export default function NotificationsTabScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const socketConnected = useSelector((s: RootState) => s.duty.socketConnected);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UNREAD'>('ALL');
  const [activeTab, setActiveTab] = useState<RiderNotifTab>('ALL');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const apiCategory =
    activeTab === 'EARNINGS'
      ? 'PAYMENT_UPDATE'
      : activeTab === 'SUPPORT'
        ? 'SUPPORT_UPDATE'
        : activeTab === 'SYSTEM_UPDATES'
          ? 'SYSTEM_ANNOUNCEMENT'
          : undefined;

  const { data, isLoading, isFetching, refetch } = useGetNotificationsQuery(
    {
      status: filterStatus === 'UNREAD' ? 'UNREAD' : undefined,
      category: apiCategory,
      search: debouncedSearch || undefined,
      page: 1,
      limit: 50,
    },
    {
      pollingInterval: !socketConnected ? 25000 : 0,
      refetchOnReconnect: true,
    },
  );

  const offeredQuery = useGetOrdersQuery(
    { bucket: 'AVAILABLE' },
    {
      pollingInterval: !socketConnected ? 20000 : 0,
      refetchOnReconnect: true,
    },
  );
  const allTasksQuery = useGetOrdersQuery(
    { bucket: 'ALL' },
    {
      pollingInterval: !socketConnected ? 25000 : 0,
    },
  );

  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead] = useMarkAllNotificationsReadMutation();
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [rejectOrder, { isLoading: rejecting }] = useRejectOrderMutation();

  const { refreshing, onRefresh } = useManualRefresh(
    refetch,
    offeredQuery.refetch,
    allTasksQuery.refetch,
  );

  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const liveOffers = useMemo(() => {
    return (offeredQuery.data?.jobs ?? []).filter((j) =>
      ['ASSIGNMENT_OFFERED', 'OFFERED', 'SEARCHING_PARTNER', 'CREATED'].includes(j.status),
    );
  }, [offeredQuery.data?.jobs]);

  const activeTasks = useMemo(
    () => (allTasksQuery.data?.jobs ?? []).filter((j) => isActiveDeliveryStatus(j.status)),
    [allTasksQuery.data?.jobs],
  );

  useEffect(() => {
    if (typeof data?.unreadCount === 'number') {
      dispatch(setUnreadCount(data.unreadCount));
    }
  }, [data?.unreadCount, dispatch]);

  const filteredItems = useMemo(() => {
    if (
      activeTab === 'ALL' ||
      activeTab === 'EARNINGS' ||
      activeTab === 'SUPPORT' ||
      activeTab === 'SYSTEM_UPDATES'
    ) {
      return items;
    }
    if (activeTab === 'NEW_REQUESTS') {
      return items.filter(
        (n) =>
          String(n.notificationType || n.metadata?.eventName || '').includes(
            'assignment_requested',
          ) || String(n.title || '').toLowerCase().includes('new delivery'),
      );
    }
    if (activeTab === 'ACTIVE_DELIVERY') {
      return items.filter((n) => {
        const evt = String(n.notificationType || n.metadata?.eventName || '').toLowerCase();
        return (
          evt.includes('partner_assigned') ||
          evt.includes('pickup') ||
          evt.includes('packing') ||
          evt.includes('handover') ||
          n.category === 'DELIVERY_UPDATE'
        );
      });
    }
    if (activeTab === 'COMPLETED') {
      return items.filter((n) => {
        const evt = String(n.notificationType || n.metadata?.eventName || '').toLowerCase();
        return evt.includes('completed') || evt.includes('handover_confirmed');
      });
    }
    return items;
  }, [items, activeTab]);

  const handleTapItem = useCallback(
    async (item: NotificationItem) => {
      if (!item.isRead) {
        await markRead(item._id).unwrap().catch(() => null);
      }
      const targetRoute =
        item.deepLink ||
        item.actionUrl ||
        (typeof item.metadata?.deliveryId === 'string'
          ? `/orders/${item.metadata.deliveryId}`
          : null);
      if (targetRoute) {
        await verifyAndNavigateDeliveryRoute(targetRoute, (route) =>
          router.push(route as never),
        );
      }
    },
    [markRead, router],
  );

  const handleAcceptOffer = useCallback(
    async (job: DeliveryJob) => {
      try {
        await acceptOrder(job._id).unwrap();
        dispatch(dismissOffer(job._id));
        setActiveTab('ACTIVE_DELIVERY');
        router.push(`/orders/${job._id}` as never);
      } catch (err) {
        Alert.alert('Offer Unavailable', extractApiErrorMessage(err));
        void offeredQuery.refetch();
      }
    },
    [acceptOrder, dispatch, offeredQuery, router],
  );

  const handleRejectOffer = useCallback(
    async (job: DeliveryJob) => {
      try {
        await rejectOrder({
          deliveryId: job._id,
          reason: 'Declined from Notification Panel',
        }).unwrap();
        dispatch(dismissOffer(job._id));
      } catch (err) {
        Alert.alert('Decline Failed', extractApiErrorMessage(err));
      }
    },
    [dispatch, rejectOrder],
  );

  const keyExtractor = useCallback((item: NotificationItem) => item._id, []);
  const renderItem = useCallback(
    ({ item }: { item: NotificationItem }) => (
      <NotificationRow item={item} onPress={handleTapItem} />
    ),
    [handleTapItem],
  );

  const offerHeader = useMemo(() => {
    if (activeTab === 'NEW_REQUESTS') {
      return (
        <View style={[layout.contentContainerStyle, { gap: spacing.sm, marginBottom: spacing.md }]}>
          {liveOffers.length === 0 ? (
            <SectionCard>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                No Pending Delivery Requests
              </Text>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: 4 }]}>
                Matched delivery offers appear here with live acceptance timers.
              </Text>
            </SectionCard>
          ) : (
            liveOffers.map((offer) => (
              <OfferHeaderCard
                key={offer._id}
                offer={offer}
                accepting={accepting}
                rejecting={rejecting}
                onAccept={handleAcceptOffer}
                onReject={handleRejectOffer}
              />
            ))
          )}
        </View>
      );
    }

    if (activeTab === 'ACTIVE_DELIVERY' && activeTasks.length > 0) {
      return (
        <View style={[layout.contentContainerStyle, { gap: spacing.sm, marginBottom: spacing.md }]}>
          {activeTasks.map((task) => (
            <Pressable
              key={task._id}
              onPress={() => router.push(`/orders/${task._id}` as never)}
            >
              <SectionCard tone="success">
                <View style={styles.itemTop}>
                  <Text style={[typography.body, { fontWeight: '800', color: colors.textPrimary }]}>
                    Active: {task.deliveryNumber || `DLV-${task._id.slice(-6).toUpperCase()}`}
                  </Text>
                  <StatusPill label={task.status} tone="info" />
                </View>
                <Text
                  style={[typography.caption, { color: colors.textPrimary, marginTop: 4 }]}
                  numberOfLines={1}
                >
                  Pickup: {task.sellerName} · Drop: {task.dropAddress}
                </Text>
                <Text style={[typography.micro, { color: colors.textSecondary, marginTop: 4 }]}>
                  Packing: {task.preparationStatus || 'READY'} · Tap to open active workflow
                </Text>
              </SectionCard>
            </Pressable>
          ))}
        </View>
      );
    }

    return undefined;
  }, [
    accepting,
    activeTab,
    activeTasks,
    colors.textPrimary,
    colors.textSecondary,
    handleAcceptOffer,
    handleRejectOffer,
    layout.contentContainerStyle,
    liveOffers,
    rejecting,
    router,
    spacing.md,
    spacing.sm,
    typography.body,
    typography.bodyRegular,
    typography.caption,
    typography.h3,
    typography.micro,
  ]);

  const emptyComponent = useMemo(
    () => (
      <View style={layout.contentContainerStyle}>
        {isLoading && !data ? (
          <LoadingCardSkeleton count={4} />
        ) : (
          <SectionCard>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              No notifications in this tab
            </Text>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: 4 }]}>
              Delivery offers, pickup readiness updates, customer confirmations, and payout credits appear here.
            </Text>
          </SectionCard>
        )}
      </View>
    ),
    [
      colors.textPrimary,
      colors.textSecondary,
      data,
      isLoading,
      layout.contentContainerStyle,
      typography.bodyRegular,
      typography.h3,
    ],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Notifications"
        subtitle="Real-time requests, active tasks & payouts"
        showBack={false}
        rightSlot={
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            {isFetching && !refreshing ? (
              <ActivityIndicator size="small" color={colors.brandRoyal} />
            ) : null}
            <Pressable
              onPress={() => void markAllRead()}
              accessibilityLabel="Mark all read"
              hitSlop={8}
              style={[
                styles.headerActionBtn,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <CheckCheck size={18} color={colors.headerText} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/settings/notifications')}
              accessibilityLabel="Notification preferences"
              hitSlop={8}
              style={[
                styles.headerActionBtn,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Settings size={18} color={colors.headerText} />
            </Pressable>
          </View>
        }
      />

      <View
        style={[
          styles.searchBarWrap,
          {
            backgroundColor: colors.surface,
            paddingHorizontal: layout.horizontalPadding,
            paddingVertical: spacing.md,
            borderBottomColor: colors.border,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={layout.contentContainerStyle}>
          <View
            style={[
              styles.searchBox,
              {
                gap: spacing.sm,
                backgroundColor: colors.background,
                borderRadius: radius.md,
                paddingHorizontal: spacing.md,
                borderColor: colors.border,
              },
            ]}
          >
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search rider alerts..."
              placeholderTextColor={colors.textMuted}
              style={[typography.bodyRegular, { flex: 1, color: colors.textPrimary }]}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chipRow, { gap: spacing.sm, marginTop: spacing.sm }]}
          >
            {RIDER_TABS.map((tab) => {
              const active = activeTab === tab.key;
              const label =
                tab.key === 'NEW_REQUESTS' && liveOffers.length > 0
                  ? `${tab.label} (${liveOffers.length})`
                  : tab.label;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[
                    styles.chip,
                    {
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs + 2,
                      borderRadius: radius.pill,
                      backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                      borderColor: active ? colors.brandNavy : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { fontWeight: '700', color: active ? colors.white : colors.textSecondary },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[styles.chipRow, { gap: spacing.sm, marginTop: spacing.sm }]}>
            {(['ALL', 'UNREAD'] as const).map((s) => {
              const active = filterStatus === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setFilterStatus(s)}
                  style={[
                    styles.chip,
                    {
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs + 2,
                      borderRadius: radius.pill,
                      backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                      borderColor: active ? colors.brandNavy : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { fontWeight: '700', color: active ? colors.white : colors.textSecondary },
                    ]}
                  >
                    {s === 'ALL' ? 'All Alerts' : 'Unread Only'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <FlatList
        data={filteredItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={offerHeader}
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.md,
          paddingBottom: spacing.xxxl,
          gap: spacing.sm + 2,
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
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBarWrap: {
    borderBottomWidth: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderWidth: 1,
  },
  chipRow: { flexDirection: 'row' },
  chip: {
    borderWidth: 1,
  },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  metaStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
});
