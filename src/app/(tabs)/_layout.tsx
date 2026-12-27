import { Tabs } from 'expo-router';
import {
  Bell,
  Home,
  Package,
  User,
  Wallet,
} from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  deliveryApi,
  useGetUnreadNotificationCountQuery,
} from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import { isActiveDeliveryStatus, isOfferJobStatus } from '@/utils/formatters';

function resolveTabColor(color: unknown): string {
  return typeof color === 'string' ? color : '#64748B';
}

function renderHomeIcon({ color, size }: { focused?: boolean; color: unknown; size: number }) {
  return <Home size={size} color={resolveTabColor(color)} />;
}

function renderOrdersIcon({ color, size }: { focused?: boolean; color: unknown; size: number }) {
  return <Package size={size} color={resolveTabColor(color)} />;
}

function renderEarningsIcon({ color, size }: { focused?: boolean; color: unknown; size: number }) {
  return <Wallet size={size} color={resolveTabColor(color)} />;
}

function renderAlertsIcon({ color, size }: { focused?: boolean; color: unknown; size: number }) {
  return <Bell size={size} color={resolveTabColor(color)} />;
}

function renderProfileIcon({ color, size }: { focused?: boolean; color: unknown; size: number }) {
  return <User size={size} color={resolveTabColor(color)} />;
}

const selectAllOrdersCache = deliveryApi.endpoints.getOrders.select({ bucket: 'ALL' });

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { colors, layout } = useAppTheme();

  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const storeUnread = useSelector((s: RootState) => s.notifications.unreadCount);
  const socketConnected = useSelector((s: RootState) => s.duty.socketConnected);
  const cachedAllOrders = useSelector(selectAllOrdersCache);

  const { data: unreadRes } = useGetUnreadNotificationCountQuery(undefined, {
    skip: !accessToken,
    pollingInterval: accessToken && !socketConnected ? 30000 : 0,
  });

  const unreadBadge = Math.max(
    storeUnread,
    unreadRes?.unreadCount ?? unreadRes?.count ?? 0,
  );

  const activeCount = useMemo(() => {
    const jobs = cachedAllOrders?.data?.jobs ?? [];
    let count = 0;
    for (const j of jobs) {
      if (isOfferJobStatus(j.status) || isActiveDeliveryStatus(j.status)) {
        count += 1;
      }
    }
    return count;
  }, [cachedAllOrders?.data?.jobs]);

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      lazy: true,
      freezeOnBlur: true,
      tabBarHideOnKeyboard: Platform.OS !== 'ios',
      sceneStyle: {
        backgroundColor: colors.background,
      },
      tabBarActiveTintColor: colors.tabActive,
      tabBarInactiveTintColor: colors.tabInactive,
      tabBarStyle: {
        backgroundColor: colors.tabBg,
        borderTopColor: colors.tabBorder,
        borderTopWidth: 1,
        height: (layout.isCompact ? 54 : 58) + insets.bottom,
        paddingBottom: Math.max(8, insets.bottom),
        paddingTop: 6,
      },
      tabBarLabelStyle: {
        fontSize: layout.isCompact ? 10 : 11,
        fontWeight: '700' as const,
      },
    }),
    [
      colors.background,
      colors.tabActive,
      colors.tabBg,
      colors.tabBorder,
      colors.tabInactive,
      insets.bottom,
      layout.isCompact,
    ],
  );

  const badgeStyle = useMemo(
    () => ({
      backgroundColor: colors.danger,
      color: colors.white,
      fontSize: 10,
      fontWeight: '800' as const,
    }),
    [colors.danger, colors.white],
  );

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen
        name="home"
        options={{
          title: 'Duty Home',
          tabBarIcon: renderHomeIcon,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarBadge: activeCount > 0 ? activeCount : undefined,
          tabBarBadgeStyle: badgeStyle,
          tabBarIcon: renderOrdersIcon,
        }}
      />
      <Tabs.Screen
        name="earnings"
        options={{
          title: 'Earnings',
          tabBarIcon: renderEarningsIcon,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Alerts',
          tabBarBadge: unreadBadge > 0 ? unreadBadge : undefined,
          tabBarBadgeStyle: badgeStyle,
          tabBarIcon: renderAlertsIcon,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Account',
          tabBarIcon: renderProfileIcon,
        }}
      />
    </Tabs>
  );
}
