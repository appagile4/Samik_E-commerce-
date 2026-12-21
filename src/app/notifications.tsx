import { router } from 'expo-router';
import {
  Archive,
  Bell,
  CheckCheck,
  CircleDot,
  Lock,
  MailOpen,
  Radio,
  Search,
  SlidersHorizontal,
} from 'lucide-react-native';
import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  useArchiveNotificationMutation,
  useGetNotificationCenterQuery,
  useGetNotificationPreferencesQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useMarkNotificationUnreadMutation,
  useTrackNotificationClickMutation,
  useUpdateNotificationPreferencesMutation,
} from '@/features/notifications/notificationApi';
import {
  resolveNotificationRoute,
  verifyAndNavigateCustomerRoute,
} from '@/services/notifications/realtimeSocket';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { CustomerNotification } from '@/types/api';
import { extractApiErrorMessage, formatDateTime } from '@/utils/formatters';

const CATEGORIES = [
  { key: 'ALL', label: 'All' },
  { key: 'ORDER_UPDATE', label: 'Orders' },
  { key: 'PAYMENT_UPDATE', label: 'Payments' },
  { key: 'DELIVERY_UPDATE', label: 'Delivery' },
  { key: 'RETURN_UPDATE', label: 'Returns' },
  { key: 'REFUND_UPDATE', label: 'Refunds' },
  { key: 'SUPPORT_UPDATE', label: 'Support' },
  { key: 'PROMOTIONAL_OFFER', label: 'Offers' },
  { key: 'SECURITY_ALERT', label: 'Security' },
] as const;

const PREF_CATEGORY_ROWS: { key: string; label: string; locked?: boolean }[] = [
  { key: 'ORDER_UPDATE', label: 'Order & Delivery Updates' },
  { key: 'PAYMENT_UPDATE', label: 'Payments & Refunds' },
  { key: 'ACCOUNT_SECURITY', label: 'Account & Security Alerts', locked: true },
  { key: 'SUPPORT_UPDATE', label: 'Support Ticket Updates' },
  { key: 'GENERAL_ANNOUNCEMENT', label: 'General Announcements' },
  { key: 'PROMOTIONAL_OFFER', label: 'Promotional Offers' },
];

const NotificationRowCard = memo(function NotificationRowCard({
  item,
  onPress,
  onMarkUnread,
  onArchive,
}: {
  item: CustomerNotification;
  onPress: (item: CustomerNotification) => void;
  onMarkUnread: (id: string) => void;
  onArchive: (id: string) => void;
}) {
  const { colors, radii, shadows } = useThemeTokens();

  return (
    <Pressable
      onPress={() => onPress(item)}
      style={[
        styles.card,
        shadows.card,
        {
          backgroundColor: item.isRead ? colors.surface : colors.primarySoft,
          borderColor: item.isRead ? colors.border : colors.primary,
          borderRadius: radii.md,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.inline}>
          {!item.isRead ? <CircleDot size={13} color={colors.primary} /> : null}
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '800', flex: 1 }}>
            {item.title}
          </Text>
        </View>
        <BadgePill label={item.customCategory || item.category || item.channel || 'ALERT'} tone="neutral" />
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
        {item.body}
      </Text>
      <View style={styles.cardFooter}>
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
          {formatDateTime(item.createdAt)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {item.isRead ? (
            <Pressable onPress={() => onMarkUnread(item._id)} hitSlop={8}>
              <MailOpen size={14} color={colors.textSecondary} />
            </Pressable>
          ) : null}
          {!item.isArchived ? (
            <Pressable onPress={() => onArchive(item._id)} hitSlop={8}>
              <Archive size={14} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

export default function NotificationsCenterScreen() {
  const { colors, radii } = useThemeTokens();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { liveItems, socketConnected } = useAppSelector((s) => s.notificationsLive);

  const [mode, setMode] = useState<'FEED' | 'PREFERENCES'>('FEED');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNREAD' | 'READ' | 'ARCHIVED'>('ALL');
  const [category, setCategory] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const centerQuery = useGetNotificationCenterQuery(
    {
      status: statusFilter,
      category: category === 'ALL' ? undefined : category,
      search: searchTerm.trim() || undefined,
      page: 1,
      limit: 40,
    },
    { skip: !isAuthenticated || mode !== 'FEED' },
  );
  const prefQuery = useGetNotificationPreferencesQuery(undefined, {
    skip: !isAuthenticated || mode !== 'PREFERENCES',
  });

  const [markOneRead] = useMarkNotificationReadMutation();
  const [markOneUnread] = useMarkNotificationUnreadMutation();
  const [archiveNotif] = useArchiveNotificationMutation();
  const [trackClick] = useTrackNotificationClickMutation();
  const [markAllRead, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const [updatePrefs, { isLoading: savingPrefs }] = useUpdateNotificationPreferencesMutation();

  const mergedNotifications = useMemo(() => {
    const serverList = centerQuery.data?.items || [];
    if (statusFilter === 'ARCHIVED' || statusFilter === 'READ' || searchTerm.trim() || category !== 'ALL') {
      return serverList;
    }
    const seen = new Set(serverList.map((n) => n._id));
    return [...liveItems.filter((l) => !seen.has(l._id)), ...serverList].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [centerQuery.data?.items, liveItems, statusFilter, searchTerm, category]);

  const unreadCount = centerQuery.data?.unreadCount ?? mergedNotifications.filter((n) => !n.isRead).length;

  const handleTapNotification = useCallback(async (item: CustomerNotification) => {
    if (item.actionUrl) {
      await trackClick(item._id).catch(() => undefined);
    } else if (!item.isRead) {
      await markOneRead(item._id).catch(() => undefined);
    }
    const dest = resolveNotificationRoute({
      ...(item.metadata || {}),
      actionUrl: item.actionUrl || undefined,
    });
    if (dest && dest !== '/notifications') {
      await verifyAndNavigateCustomerRoute(dest, (safeRoute) => {
        if (safeRoute && safeRoute !== '/notifications') {
          router.push(safeRoute as never);
        }
      });
    }
  }, [markOneRead, trackClick]);

  const handleMarkUnread = useCallback((id: string) => {
    void markOneUnread(id);
  }, [markOneUnread]);

  const handleArchive = useCallback((id: string) => {
    void archiveNotif(id);
  }, [archiveNotif]);

  const notifKeyExtractor = useCallback((item: CustomerNotification) => item._id, []);
  const renderNotificationItem = useCallback(
    ({ item }: { item: CustomerNotification }) => (
      <NotificationRowCard
        item={item}
        onPress={handleTapNotification}
        onMarkUnread={handleMarkUnread}
        onArchive={handleArchive}
      />
    ),
    [handleTapNotification, handleMarkUnread, handleArchive],
  );

  if (!isAuthenticated) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Notifications" />
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<Bell size={26} color={colors.primary} />}
            title="Sign in to view notifications"
            message="Order updates, verified payment alerts, refunds, and support replies sync here in real time."
            actionLabel="Sign In"
            onAction={() => router.push({ pathname: '/auth/login', params: { redirect: '/notifications' } })}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Notifications"
        subtitle={socketConnected ? `Live sync connected (${unreadCount} unread)` : `${unreadCount} unread notifications`}
        rightAction={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              onPress={() => setMode((m) => (m === 'FEED' ? 'PREFERENCES' : 'FEED'))}
              style={[styles.iconBtn, { backgroundColor: mode === 'PREFERENCES' ? colors.primary : colors.primarySoft }]}
            >
              <SlidersHorizontal size={15} color={mode === 'PREFERENCES' ? '#FFFFFF' : colors.primary} />
            </Pressable>
            {unreadCount > 0 ? (
              <ShopixoButton
                title="Read All"
                size="sm"
                variant="soft"
                loading={markingAll}
                icon={<CheckCheck size={14} color={colors.primary} />}
                onPress={() => {
                  void markAllRead()
                    .unwrap()
                    .then(() => showToast('All notifications marked read.', 'success'))
                    .catch((err) => showToast(extractApiErrorMessage(err), 'error'));
                }}
              />
            ) : (
              <View style={[styles.liveDotBadge, { backgroundColor: colors.primarySoft }]}>
                <Radio size={13} color={socketConnected ? colors.success : colors.textMuted} />
              </View>
            )}
          </View>
        }
      />

      {mode === 'PREFERENCES' ? (
        <ScrollView contentContainerStyle={styles.prefContent}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Category Preferences</Text>
          {PREF_CATEGORY_ROWS.map((row) => {
            const enabled = row.locked || prefQuery.data?.categoryPreferences?.[row.key] !== false;
            return (
              <View
                key={row.key}
                style={[styles.prefRow, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{row.label}</Text>
                    {row.locked ? <Lock size={12} color={colors.textMuted} /> : null}
                  </View>
                  {row.locked ? (
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>Mandatory for account security</Text>
                  ) : null}
                </View>
                <Switch
                  value={enabled}
                  disabled={row.locked || savingPrefs}
                  onValueChange={(nextVal) => {
                    void updatePrefs({
                      categoryPreferences: {
                        ...(prefQuery.data?.categoryPreferences || {}),
                        [row.key]: nextVal,
                      },
                    });
                  }}
                />
              </View>
            );
          })}

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 12 }]}>Delivery Channels &amp; Consent</Text>
          {(['PUSH', 'EMAIL', 'SMS'] as const).map((ch) => {
            const enabled = prefQuery.data?.channelPreferences?.[ch] ?? ch !== 'SMS';
            return (
              <View
                key={ch}
                style={[styles.prefRow, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}
              >
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{ch} Notifications</Text>
                <Switch
                  value={enabled}
                  disabled={savingPrefs}
                  onValueChange={(nextVal) => {
                    void updatePrefs({
                      channelPreferences: {
                        ...(prefQuery.data?.channelPreferences || {}),
                        [ch]: nextVal,
                      },
                    });
                  }}
                />
              </View>
            );
          })}

          <View style={[styles.prefRow, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, flex: 1 }}>Promotional Email Opt-In</Text>
            <Switch
              value={Boolean(prefQuery.data?.marketingConsent?.emailPromotions)}
              disabled={savingPrefs}
              onValueChange={(nextVal) => {
                void updatePrefs({
                  marketingConsent: {
                    ...(prefQuery.data?.marketingConsent || {}),
                    emailPromotions: nextVal,
                  },
                });
              }}
            />
          </View>
          <View style={[styles.prefRow, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, flex: 1 }}>Promotional SMS Opt-In</Text>
            <Switch
              value={Boolean(prefQuery.data?.marketingConsent?.smsPromotions)}
              disabled={savingPrefs}
              onValueChange={(nextVal) => {
                void updatePrefs({
                  marketingConsent: {
                    ...(prefQuery.data?.marketingConsent || {}),
                    smsPromotions: nextVal,
                  },
                });
              }}
            />
          </View>
        </ScrollView>
      ) : (
        <>
          <View style={[styles.catBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <View style={styles.searchWrap}>
              <Search size={14} color={colors.textMuted} />
              <TextInput
                value={searchTerm}
                onChangeText={setSearchTerm}
                placeholder="Search alerts..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
              />
            </View>

            <View style={styles.statusTabs}>
              {(['ALL', 'UNREAD', 'READ', 'ARCHIVED'] as const).map((st) => (
                <Pressable
                  key={st}
                  onPress={() => setStatusFilter(st)}
                  style={[
                    styles.statusTabBtn,
                    {
                      backgroundColor: statusFilter === st ? colors.primarySoft : 'transparent',
                      borderColor: statusFilter === st ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: statusFilter === st ? colors.primary : colors.textSecondary, fontSize: 11, fontWeight: '700' }}>
                    {st}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catList}>
              {CATEGORIES.map((c) => {
                const active = c.key === category;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => setCategory(c.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {centerQuery.isLoading ? (
            <View style={{ padding: 16, gap: 12 }}>
              <OrderCardSkeleton />
              <OrderCardSkeleton />
            </View>
          ) : centerQuery.isError ? (
            <View style={{ padding: 16 }}>
              <ErrorStateView
                message={extractApiErrorMessage(centerQuery.error)}
                onRetry={() => void centerQuery.refetch()}
              />
            </View>
          ) : mergedNotifications.length === 0 ? (
            <View style={{ padding: 18 }}>
              <EmptyStateView
                icon={<Bell size={24} color={colors.primary} />}
                title="No notifications found"
                message="Order confirmations, payments, return approvals, and broadcasts will appear here."
              />
            </View>
          ) : (
            <FlatList
              data={mergedNotifications}
              keyExtractor={notifKeyExtractor}
              renderItem={renderNotificationItem}
              initialNumToRender={10}
              maxToRenderPerBatch={8}
              windowSize={7}
              removeClippedSubviews={Platform.OS === 'android'}
              refreshControl={
                <RefreshControl
                  refreshing={centerQuery.isFetching}
                  onRefresh={() => void centerQuery.refetch()}
                  tintColor={colors.primary}
                />
              }
              contentContainerStyle={styles.listContent}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  liveDotBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  catBar: { borderBottomWidth: 1, paddingTop: 10 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 2 },
  statusTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 },
  statusTabBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  catList: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7 },
  listContent: { padding: 16, gap: 10, paddingBottom: 28 },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  prefContent: { padding: 16, gap: 10, paddingBottom: 32 },
  sectionTitle: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  prefRow: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
