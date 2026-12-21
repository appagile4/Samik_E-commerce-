import { Tabs } from 'expo-router';
import {
  Bell,
  Home,
  Package,
  User,
  Wallet,
} from 'lucide-react-native';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  useGetOrdersQuery,
  useGetUnreadNotificationCountQuery,
} from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { SHOPIXO_COLORS } from '@/theme/tokens';
import { isActiveDeliveryStatus, isOfferJobStatus } from '@/utils/formatters';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const storeUnread = useSelector((s: RootState) => s.notifications.unreadCount);

  const { data: unreadRes } = useGetUnreadNotificationCountQuery(undefined, {
    skip: !accessToken,
  });
  const { data: allOrders } = useGetOrdersQuery(
    { bucket: 'ALL' },
    { skip: !accessToken, pollingInterval: accessToken ? 10000 : 0 },
  );

  const unreadBadge = Math.max(storeUnread, unreadRes?.unreadCount ?? unreadRes?.count ?? 0);
  const activeCount = (allOrders?.jobs ?? []).filter(
    (j) => isOfferJobStatus(j.status) || isActiveDeliveryStatus(j.status),
  ).length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: SHOPIXO_COLORS.brandNavy,
        tabBarInactiveTintColor: SHOPIXO_COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: SHOPIXO_COLORS.surface,
          borderTopColor: SHOPIXO_COLORS.border,
          height: 60 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Duty Home',
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarBadge: activeCount > 0 ? activeCount : undefined,
          tabBarIcon: ({ color, size }) => <Package size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="earnings"
        options={{
          title: 'Earnings',
          tabBarIcon: ({ color, size }) => <Wallet size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Alerts',
          tabBarBadge: unreadBadge > 0 ? unreadBadge : undefined,
          tabBarIcon: ({ color, size }) => <Bell size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
