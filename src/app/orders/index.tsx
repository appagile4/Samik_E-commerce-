import { router } from 'expo-router';
import { ChevronRight, Package, RotateCcw } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView, ToneKind } from '@/components/common/StateViews';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { useGetMyOrdersQuery } from '@/features/orders/orderApi';
import { useGetMyReturnsQuery } from '@/features/returns/returnApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { OrderRecord } from '@/types/api';
import {
  extractApiErrorMessage,
  formatNPR,
  formatShortDate,
  formatStatusLabel,
} from '@/utils/formatters';

const ORDER_TABS = [
  'All',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Returns',
] as const;

type OrderFilterTab = (typeof ORDER_TABS)[number];

function getStatusTone(status?: string): ToneKind {
  const s = (status || '').toUpperCase();
  if (s === 'DELIVERED' || s === 'PAID' || s === 'COMPLETED') return 'success';
  if (s === 'DISPATCHED' || s === 'OUT_FOR_DELIVERY' || s === 'READY_FOR_PICKUP') return 'primary';
  if (s.includes('CANCEL') || s === 'FAILED') return 'danger';
  if (s.includes('RETURN') || s.includes('PENDING')) return 'warning';
  return 'neutral';
}

function matchesTab(order: OrderRecord, tab: OrderFilterTab): boolean {
  if (tab === 'All') return true;
  const statuses = new Set<string>([order.status?.toUpperCase() || '']);
  for (const sub of order.suborders || []) {
    if (sub.status) statuses.add(sub.status.toUpperCase());
  }
  const has = (...vals: string[]) => vals.some((v) => statuses.has(v));
  if (tab === 'Processing') return has('PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'ACCEPTED', 'PROCESSING', 'READY_FOR_PICKUP');
  if (tab === 'Shipped') return has('DISPATCHED', 'PICKED_UP', 'IN_TRANSIT');
  if (tab === 'Out for Delivery') return has('OUT_FOR_DELIVERY', 'REACHED_CUSTOMER');
  if (tab === 'Delivered') return has('DELIVERED');
  if (tab === 'Cancelled') return has('CANCELLED');
  if (tab === 'Returns') return has('RETURN_REQUESTED', 'RETURNED', 'REFUNDED');
  return true;
}

export default function OrdersScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const [selectedTab, setSelectedTab] = useState<OrderFilterTab>('All');

  const ordersQuery = useGetMyOrdersQuery(undefined, { skip: !isAuthenticated });
  const returnsQuery = useGetMyReturnsQuery(undefined, { skip: !isAuthenticated });

  const filteredOrders = useMemo(() => {
    const list = ordersQuery.data || [];
    return list.filter((order) => matchesTab(order, selectedTab));
  }, [ordersQuery.data, selectedTab]);

  if (!isAuthenticated) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="My Orders" subtitle="Track shipments & returns" showBack showCart />
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<Package size={26} color={colors.primary} />}
            title="Sign in to view your orders"
            message="Access your order timeline, invoices, return status, and live updates."
            actionLabel="Sign In"
            onAction={() => router.push({ pathname: '/auth/login', params: { redirect: '/orders' } })}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="My Orders"
        subtitle={`${(ordersQuery.data || []).length} orders placed`}
        showBack
        showCart
        rightAction={
          <Pressable
            onPress={() => router.push('/returns')}
            style={[styles.returnsBtn, { backgroundColor: colors.primarySoft, borderRadius: radii.sm }]}
          >
            <RotateCcw size={14} color={colors.primary} />
            <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '800' }}>
              Returns ({returnsQuery.data?.returns?.length || 0})
            </Text>
          </Pressable>
        }
      />

      <View style={[styles.tabsWrap, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsList}>
          {ORDER_TABS.map((tab) => {
            const active = tab === selectedTab;
            return (
              <Pressable
                key={tab}
                onPress={() => setSelectedTab(tab)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceMuted,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {tab}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {ordersQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : ordersQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(ordersQuery.error)}
            onRetry={() => void ordersQuery.refetch()}
          />
        </View>
      ) : filteredOrders.length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<Package size={26} color={colors.primary} />}
            title={selectedTab === 'All' ? 'No orders yet' : `No ${selectedTab} orders`}
            message={
              selectedTab === 'All'
                ? 'Orders you place will appear here with full tracking and support.'
                : 'Switch tabs or explore products to place a new order.'
            }
            actionLabel={selectedTab === 'All' ? 'Start Shopping' : 'View All Orders'}
            onAction={() => {
              if (selectedTab === 'All') {
                router.push('/products');
              } else {
                setSelectedTab('All');
              }
            }}
          />
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={ordersQuery.isFetching}
              onRefresh={() => {
                void ordersQuery.refetch();
                void returnsQuery.refetch();
              }}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item: order }) => {
            const allItems = order.suborders?.flatMap((s) => s.items || []) || [];
            const firstItem = allItems[0];
            const totalQty = allItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
            const leadSuborder = order.suborders?.[0];
            const effStatus = leadSuborder?.status || order.status;
            const latestPayment = order.payments?.[0];

            return (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/orders/[id]', params: { id: order.id } })
                }
                style={[
                  styles.orderCard,
                  shadows.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.md,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <View>
                    <Text style={[styles.orderNum, { color: colors.text }]}>
                      #{order.orderNumber}
                    </Text>
                    <Text style={[styles.orderDate, { color: colors.textMuted }]}>
                      Placed {formatShortDate(order.placedAt || order.createdAt)} ·{' '}
                      {order.suborders?.length || 1}{' '}
                      {(order.suborders?.length || 1) > 1 ? 'sellers' : 'seller'}
                    </Text>
                  </View>
                  <BadgePill label={formatStatusLabel(effStatus)} tone={getStatusTone(effStatus)} />
                </View>

                <View style={[styles.itemBox, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
                  <View style={[styles.itemIcon, { backgroundColor: colors.primarySoft }]}>
                    <Package size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>
                      {firstItem?.productTitle || 'Order Package'}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {totalQty} item{totalQty === 1 ? '' : 's'}
                      {allItems.length > 1 ? ` · +${allItems.length - 1} more line items` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.totalAmt, { color: colors.text }]}>
                    {formatNPR(order.finalPayableAmount, order.currency || 'NPR')}
                  </Text>
                </View>

                <View style={styles.cardBottom}>
                  <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                    {order.paymentMethod} · Payment:{' '}
                    <Text style={{ fontWeight: '700', color: colors.textSecondary }}>
                      {formatStatusLabel(latestPayment?.status || order.paymentStatus || order.status)}
                    </Text>
                  </Text>
                  <View style={styles.detailsRow}>
                    <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '800' }}>
                      Details &amp; Track
                    </Text>
                    <ChevronRight size={15} color={colors.primary} />
                  </View>
                </View>

                {order.status === 'PENDING_PAYMENT' && order.paymentMethod !== 'COD' ? (
                  <ShopixoButton
                    title={`Complete ${order.paymentMethod} Payment`}
                    variant="accent"
                    size="sm"
                    onPress={() =>
                      router.push({
                        pathname: '/checkout/payment',
                        params: {
                          orderId: order.id,
                          provider: String(order.paymentMethod),
                          paymentId: latestPayment?.id || '',
                        },
                      })
                    }
                  />
                ) : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  returnsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  tabsWrap: { borderBottomWidth: 1 },
  tabsList: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  tabChip: { paddingHorizontal: 13, paddingVertical: 7 },
  listContent: { padding: 16, gap: 12, paddingBottom: 28 },
  orderCard: { borderWidth: 1, padding: 14, gap: 12 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  orderNum: { fontSize: 14.5, fontWeight: '800' },
  orderDate: { fontSize: 11.5, marginTop: 2 },
  itemBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  itemIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 13.5, fontWeight: '700' },
  totalAmt: { fontSize: 14.5, fontWeight: '800' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailsRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
