import { useRouter } from 'expo-router';
import {
  Bell,
  CheckCheck,
  Clock,
  MapPin,
  Search,
  Settings,
  Store,
  Wallet,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { useDispatch } from 'react-redux';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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

export default function NotificationsTabScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UNREAD'>('ALL');
  const [activeTab, setActiveTab] = useState<RiderNotifTab>('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(
      () => setNowMs(Date.now()),
      activeTab === 'NEW_REQUESTS' ? 1000 : 15000,
    );
    return () => clearInterval(id);
  }, [activeTab]);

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
      search: search.trim() || undefined,
      page: 1,
      limit: 50,
    },
    { pollingInterval: 15000, refetchOnFocus: true, refetchOnReconnect: true },
  );

  const offeredQuery = useGetOrdersQuery(
    { bucket: 'AVAILABLE' },
    { pollingInterval: 8000, refetchOnFocus: true, refetchOnReconnect: true },
  );
  const allTasksQuery = useGetOrdersQuery(
    { bucket: 'ALL' },
    { pollingInterval: 12000, refetchOnFocus: true },
  );

  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead] = useMarkAllNotificationsReadMutation();
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [rejectOrder, { isLoading: rejecting }] = useRejectOrderMutation();

  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const liveOffers = useMemo(() => {
    return (offeredQuery.data?.jobs ?? []).filter((j) => {
      if (j.offerExpiresAt && new Date(j.offerExpiresAt).getTime() <= nowMs) return false;
      return ['ASSIGNMENT_OFFERED', 'OFFERED', 'SEARCHING_PARTNER', 'CREATED'].includes(j.status);
    });
  }, [nowMs, offeredQuery.data?.jobs]);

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
    if (activeTab === 'ALL' || activeTab === 'EARNINGS' || activeTab === 'SUPPORT' || activeTab === 'SYSTEM_UPDATES') {
      return items;
    }
    if (activeTab === 'NEW_REQUESTS') {
      return items.filter(
        (n) =>
          String(n.notificationType || n.metadata?.eventName || '').includes('assignment_requested') ||
          String(n.title || '').toLowerCase().includes('new delivery'),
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

  const handleTapItem = async (item: NotificationItem) => {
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
  };

  const handleAcceptOffer = async (job: DeliveryJob) => {
    try {
      await acceptOrder(job._id).unwrap();
      dispatch(dismissOffer(job._id));
      setActiveTab('ACTIVE_DELIVERY');
      router.push(`/orders/${job._id}` as never);
    } catch (err) {
      Alert.alert('Offer Unavailable', extractApiErrorMessage(err));
      void offeredQuery.refetch();
    }
  };

  const handleRejectOffer = async (job: DeliveryJob) => {
    try {
      await rejectOrder({ deliveryId: job._id, reason: 'Declined from Notification Panel' }).unwrap();
      dispatch(dismissOffer(job._id));
      void offeredQuery.refetch();
    } catch (err) {
      Alert.alert('Decline Failed', extractApiErrorMessage(err));
    }
  };

  const offerHeader =
    activeTab === 'NEW_REQUESTS' ? (
      <View style={{ gap: SPACING.sm, marginBottom: SPACING.md }}>
        {liveOffers.length === 0 ? (
          <SectionCard>
            <Text style={styles.emptyTitle}>No Pending Delivery Requests</Text>
            <Text style={styles.emptySub}>
              When the smart dispatch engine matches an order to your ETA and vehicle, it appears here with a live countdown.
            </Text>
          </SectionCard>
        ) : (
          liveOffers.map((offer) => {
            const estEarn = offer.estimatedEarning ?? offer.payoutAmount ?? 0;
            const travelMin = offer.partnerTravelMinutes ?? offer.estimatedDurationMin ?? 8;
            const expiresInSec = offer.offerExpiresAt
              ? Math.max(0, Math.ceil((new Date(offer.offerExpiresAt).getTime() - nowMs) / 1000))
              : null;
            return (
              <SectionCard
                key={offer._id}
                style={{
                  borderColor: SHOPIXO_COLORS.brandRoyal,
                  borderWidth: 1.5,
                  backgroundColor: '#F5F9FF',
                }}
              >
                <View style={styles.itemTop}>
                  <Text style={styles.offerRef}>
                    {offer.deliveryNumber || `DLV-${offer._id.slice(-6).toUpperCase()}`}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    {expiresInSec !== null ? (
                      <View style={styles.timerChip}>
                        <Clock size={12} color={SHOPIXO_COLORS.danger} />
                        <Text style={styles.timerText}>{expiresInSec}s</Text>
                      </View>
                    ) : null}
                    <StatusPill
                      label={(offer.codAmountToCollect || 0) > 0 ? 'COD' : 'PREPAID'}
                      tone={(offer.codAmountToCollect || 0) > 0 ? 'warning' : 'success'}
                    />
                  </View>
                </View>

                <View style={{ gap: 4, marginTop: SPACING.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Store size={14} color={SHOPIXO_COLORS.brandRoyal} />
                    <Text style={styles.offerLine} numberOfLines={1}>
                      Pickup: {offer.sellerName || 'Seller'} · {offer.pickupAddress}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <MapPin size={14} color={SHOPIXO_COLORS.dutyOnline} />
                    <Text style={styles.offerLine} numberOfLines={1}>
                      Drop Area: {offer.dropAddress}
                    </Text>
                  </View>
                </View>

                <View style={styles.metaStrip}>
                  <Text style={styles.metaText}>
                    Travel: {formatDurationMin(travelMin)} ({formatDistanceKm(offer.distanceKm)})
                  </Text>
                  <Text style={styles.metaText}>
                    Ready:{' '}
                    {offer.packingReadyAt
                      ? formatDateTime(offer.packingReadyAt)
                      : offer.preparationStatus || 'Packing'}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Wallet size={12} color={SHOPIXO_COLORS.dutyOnline} />
                    <Text style={[styles.metaText, { color: SHOPIXO_COLORS.dutyOnline }]}>
                      Est. {formatCurrency(estEarn)}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md }}>
                  <PrimaryButton
                    title="Reject"
                    variant="outline"
                    disabled={accepting || rejecting}
                    onPress={() => void handleRejectOffer(offer)}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    title="Accept Offer"
                    variant="success"
                    loading={accepting}
                    onPress={() => void handleAcceptOffer(offer)}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </SectionCard>
            );
          })
        )}
      </View>
    ) : activeTab === 'ACTIVE_DELIVERY' && activeTasks.length > 0 ? (
      <View style={{ gap: SPACING.sm, marginBottom: SPACING.md }}>
        {activeTasks.map((task) => (
          <Pressable key={task._id} onPress={() => router.push(`/orders/${task._id}` as never)}>
            <SectionCard style={{ borderColor: SHOPIXO_COLORS.dutyOnline, borderWidth: 1.2 }}>
              <View style={styles.itemTop}>
                <Text style={styles.offerRef}>
                  Active: {task.deliveryNumber || `DLV-${task._id.slice(-6).toUpperCase()}`}
                </Text>
                <StatusPill label={task.status} tone="info" />
              </View>
              <Text style={styles.offerLine} numberOfLines={1}>
                Pickup: {task.sellerName} · Drop: {task.dropAddress}
              </Text>
              <Text style={[styles.metaText, { marginTop: 4 }]}>
                Packing: {task.preparationStatus || 'READY'} · Tap to open active workflow
              </Text>
            </SectionCard>
          </Pressable>
        ))}
      </View>
    ) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Notifications"
        subtitle="Real-time requests, active tasks, earnings & support"
        showBack={false}
        dark
        rightSlot={
          <View style={{ flexDirection: 'row', gap: SPACING.md }}>
            <Pressable
              onPress={() => void markAllRead()}
              accessibilityLabel="Mark all read"
              hitSlop={8}
            >
              <CheckCheck size={20} color={SHOPIXO_COLORS.white} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/settings/notifications')}
              accessibilityLabel="Notification preferences"
              hitSlop={8}
            >
              <Settings size={20} color={SHOPIXO_COLORS.white} />
            </Pressable>
          </View>
        }
      />

      <View style={styles.searchBarWrap}>
        <View style={styles.searchBox}>
          <Search size={16} color={SHOPIXO_COLORS.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search rider alerts..."
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            style={styles.searchInput}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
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
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: SHOPIXO_COLORS.white }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.chipRow}>
          {(['ALL', 'UNREAD'] as const).map((s) => (
            <Pressable
              key={s}
              onPress={() => setFilterStatus(s)}
              style={[styles.chip, filterStatus === s && styles.chipActive]}
            >
              <Text
                style={[
                  styles.chipText,
                  filterStatus === s && { color: SHOPIXO_COLORS.white },
                ]}
              >
                {s === 'ALL' ? 'All Alerts' : 'Unread Only'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item._id}
          ListHeaderComponent={offerHeader}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={isFetching || offeredQuery.isFetching}
              onRefresh={() => {
                void refetch();
                void offeredQuery.refetch();
                void allTasksQuery.refetch();
              }}
            />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => void handleTapItem(item)}>
              <SectionCard
                style={
                  !item.isRead
                    ? { borderColor: SHOPIXO_COLORS.brandRoyal, backgroundColor: '#F8FBFF' }
                    : undefined
                }
              >
                <View style={styles.itemTop}>
                  <View style={styles.titleWrap}>
                    <Bell
                      size={15}
                      color={
                        item.isRead
                          ? SHOPIXO_COLORS.textMuted
                          : SHOPIXO_COLORS.brandRoyal
                      }
                    />
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                  </View>
                  <StatusPill label={item.category || 'UPDATE'} />
                </View>
                <Text style={styles.itemBody}>{item.body || item.message || ''}</Text>
                <Text style={styles.itemTime}>{formatDateTime(item.createdAt)}</Text>
              </SectionCard>
            </Pressable>
          )}
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.emptyTitle}>No notifications in this tab</Text>
              <Text style={styles.emptySub}>
                Delivery offers, pickup readiness updates, customer confirmations, and payout credits appear here cleanly.
              </Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchBarWrap: {
    backgroundColor: SHOPIXO_COLORS.surface,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.border,
    gap: SPACING.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 42,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  searchInput: { flex: 1, ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary },
  chipRow: { flexDirection: 'row', gap: SPACING.sm },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
  },
  chipActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  chipText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary },
  listContent: { padding: SPACING.lg, gap: SPACING.sm + 2, paddingBottom: SPACING.xxxl },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  itemTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  itemBody: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
  itemTime: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginTop: SPACING.xs + 2 },
  emptyTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  emptySub: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
  offerRef: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.brandNavy, fontWeight: '800' },
  offerLine: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  metaStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
  metaText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary, fontWeight: '700' },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: SHOPIXO_COLORS.dangerSoft,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  timerText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.danger, fontWeight: '800' },
});
