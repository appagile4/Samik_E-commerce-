import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, MapPin, PackageCheck, ShoppingBag } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { BounceIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
import { ShimmerBox } from '@/components/skeletons/ShimmerBox';
import { useGetOrderByIdQuery } from '@/features/orders/orderApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatNPR, formatStatusLabel } from '@/utils/formatters';

export default function OrderSuccessScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const cleanId = String(orderId || '');
  const { colors, radii, shadows, reducedMotion } = useThemeTokens();
  const insets = useSafeAreaInsets();

  const orderQuery = useGetOrderByIdQuery(cleanId, { skip: !cleanId });
  const order = orderQuery.data;
  const payment = order?.payments?.[0];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: insets.top + 28,
            paddingBottom: Math.max(insets.bottom, 28),
          },
        ]}
      >
        {orderQuery.isLoading ? (
          <View style={{ gap: 14 }}>
            <ShimmerBox height={140} borderRadius={18} />
            <ShimmerBox height={120} borderRadius={14} />
          </View>
        ) : orderQuery.isError || !order ? (
          <ErrorStateView
            message={extractApiErrorMessage(orderQuery.error, 'Order details unavailable.')}
            onRetry={() => void orderQuery.refetch()}
          />
        ) : (
          <>
            <View
              style={[
                styles.heroCard,
                shadows.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.xl },
              ]}
            >
              <Animated.View
                entering={reducedMotion ? undefined : BounceIn.duration(520)}
                style={[styles.checkCircle, { backgroundColor: colors.successSoft }]}
              >
                <CheckCircle2 size={46} color={colors.success} />
              </Animated.View>

              <Text style={[styles.title, { color: colors.text }]}>
                Order Placed Successfully!
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13.5, textAlign: 'center' }}>
                Order Number:{' '}
                <Text style={{ color: colors.text, fontWeight: '900' }}>#{order.orderNumber}</Text>
              </Text>

              <View style={styles.badgesRow}>
                <BadgePill
                  label={`${order.paymentMethod} · ${formatStatusLabel(
                    payment?.status || order.paymentStatus || order.status,
                  )}`}
                  tone={payment?.status === 'PAID' ? 'success' : 'primary'}
                />
                <BadgePill label={formatNPR(order.finalPayableAmount)} tone="neutral" />
              </View>
            </View>

            {order.addressSnapshot ? (
              <View
                style={[
                  styles.infoCard,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
              >
                <View style={styles.inline}>
                  <MapPin size={17} color={colors.primary} />
                  <Text style={[styles.cardHead, { color: colors.text }]}>Delivery Address</Text>
                </View>
                <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                  {order.addressSnapshot.fullName} · {order.addressSnapshot.phone}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                  {order.addressSnapshot.street}, Ward {order.addressSnapshot.wardNumber},{' '}
                  {order.addressSnapshot.municipality}, {order.addressSnapshot.province}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.infoCard,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <View style={styles.inline}>
                <PackageCheck size={17} color={colors.primary} />
                <Text style={[styles.cardHead, { color: colors.text }]}>
                  Items Ordered ({order.suborders.flatMap((s) => s.items).length})
                </Text>
              </View>
              {order.suborders.flatMap((s) => s.items).map((item) => (
                <View key={item.id} style={styles.itemLine}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1 }} numberOfLines={1}>
                    {item.quantity} × {item.productTitle}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                    {formatNPR(item.lineTotal || Number(item.unitSellingPrice) * item.quantity)}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.actions}>
              <ShopixoButton
                title="Track Order & View Details"
                size="lg"
                fullWidth
                onPress={() =>
                  router.replace({ pathname: '/orders/[id]', params: { id: order.id } })
                }
              />
              <ShopixoButton
                title="Continue Shopping"
                variant="outline"
                size="lg"
                fullWidth
                icon={<ShoppingBag size={16} color={colors.text} />}
                onPress={() => router.replace('/(tabs)')}
              />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 18, gap: 16 },
  heroCard: {
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  checkCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 21, fontWeight: '900', textAlign: 'center' },
  badgesRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  infoCard: { borderWidth: 1, padding: 16, gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardHead: { fontSize: 15, fontWeight: '800' },
  itemLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  actions: { gap: 10, marginTop: 6 },
});
