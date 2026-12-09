import { router } from 'expo-router';
import { Bell, CheckCheck, CircleDot, Radio } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  useGetMyNotificationsQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from '@/features/notifications/notificationApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { CustomerNotification } from '@/types/api';
import { extractApiErrorMessage, formatDateTime } from '@/utils/formatters';

const CATEGORIES = [
  'All',
  'Orders',
  'Payments',
  'Delivery',
  'Returns & Refunds',
  'Support',
  'Offers',
] as const;

function matchesNotifCategory(n: CustomerNotification, cat: (typeof CATEGORIES)[number]): boolean {
  if (cat === 'All') return true;
  const text = `${n.title} ${n.body} ${n.eventId || ''}`.toLowerCase();
  if (cat === 'Orders') return text.includes('order');
  if (cat === 'Payments') return text.includes('payment') || text.includes('paid');
  if (cat === 'Delivery') return text.includes('deliver') || text.includes('dispatch') || text.includes('pickup');
  if (cat === 'Returns & Refunds') return text.includes('return') || text.includes('refund') || text.includes('replace');
  if (cat === 'Support') return text.includes('ticket') || text.includes('support');
  if (cat === 'Offers') return text.includes('promo') || text.includes('offer') || text.includes('deal');
  return true;
}

export default function NotificationsCenterScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { liveItems, socketConnected } = useAppSelector((s) => s.notificationsLive);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');

  const notifQuery = useGetMyNotificationsQuery(undefined, { skip: !isAuthenticated });
  const [markOneRead] = useMarkNotificationReadMutation();
  const [markAllRead, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();

  const mergedNotifications = useMemo(() => {
    const serverList = notifQuery.data || [];
    const seen = new Set(serverList.map((n) => n._id));
    const combined = [...liveItems.filter((l) => !seen.has(l._id)), ...serverList];
    return combined
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((n) => matchesNotifCategory(n, category));
  }, [notifQuery.data, liveItems, category]);

  const unreadCount = mergedNotifications.filter((n) => !n.isRead).length;

  const handleTapNotification = async (item: CustomerNotification) => {
    if (!item.isRead) {
      await markOneRead(item._id).catch(() => undefined);
    }
    const meta = item.metadata as Record<string, string> | undefined;
    if (meta?.orderId) {
      router.push({ pathname: '/orders/[id]', params: { id: meta.orderId } });
    } else if (meta?.returnRequestId) {
      router.push({ pathname: '/returns/[id]', params: { id: meta.returnRequestId } });
    } else if (meta?.ticketId) {
      router.push({ pathname: '/support/[id]', params: { id: meta.ticketId } });
    }
  };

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
        subtitle={socketConnected ? 'Live updates connected' : 'Syncing with notification service'}
        rightAction={
          unreadCount > 0 ? (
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
          )
        }
      />

      <View style={[styles.catBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catList}>
          {CATEGORIES.map((c) => {
            const active = c === category;
            return (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceMuted,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text style={{ color: active ? '#FFFFFF' : colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {notifQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : notifQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(notifQuery.error)}
            onRetry={() => void notifQuery.refetch()}
          />
        </View>
      ) : mergedNotifications.length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<Bell size={24} color={colors.primary} />}
            title="No notifications yet"
            message="Real-time order confirmations, payments, return approvals, and support replies will appear here."
          />
        </View>
      ) : (
        <FlatList
          data={mergedNotifications}
          keyExtractor={(item) => item._id}
          refreshControl={
            <RefreshControl
              refreshing={notifQuery.isFetching}
              onRefresh={() => void notifQuery.refetch()}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void handleTapNotification(item)}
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
                {item.channel ? <BadgePill label={item.channel} tone="neutral" /> : null}
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                {item.body}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {formatDateTime(item.createdAt)}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  liveDotBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  catBar: { borderBottomWidth: 1 },
  catList: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7 },
  listContent: { padding: 16, gap: 10, paddingBottom: 28 },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
});
