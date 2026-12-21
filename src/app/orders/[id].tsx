import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Headphones,
  Info,
  MapPin,
  Package,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  XCircle,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { AnimatedBottomSheet } from '@/components/modals/AnimatedBottomSheet';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { CANCELLATION_REASONS } from '@/constants/nepal';
import {
  useCancelOrderMutation,
  useConfirmDeliveryHandoverMutation,
  useGetCustomerOrderTrackingQuery,
  useGetOrderByIdQuery,
  useReportDeliveryHandoverIssueMutation,
  type CustomerTrackingData,
} from '@/features/orders/orderApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import {
  extractApiErrorMessage,
  formatDateTime,
  formatNPR,
  formatStatusLabel,
} from '@/utils/formatters';

const TRACKING_STAGES = [
  'PLACED',
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_PICKUP',
  'DISPATCHED',
  'DELIVERED',
] as const;

const NON_CANCELLABLE = new Set([
  'DISPATCHED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURN_REQUESTED',
  'RETURNED',
  'REFUNDED',
]);

const HANDOVER_ISSUE_REASONS = [
  'DAMAGED_ITEM',
  'WRONG_ITEM',
  'MISSING_ITEMS',
  'NOT_RECEIVED',
  'RIDER_BEHAVIOUR',
] as const;

export default function OrderDetailAndTrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id || '');
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();

  const [cancelSheetOpen, setCancelSheetOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState<string>(CANCELLATION_REASONS[0]);
  const [customReason, setCustomReason] = useState('');

  const [issueSheetOpen, setIssueSheetOpen] = useState(false);
  const [issueSuborderId, setIssueSuborderId] = useState<string>('');
  const [issueReason, setIssueReason] = useState<string>(HANDOVER_ISSUE_REASONS[0]);
  const [issueDescription, setIssueDescription] = useState('');

  // Controlled polling while order screen is open
  const orderQuery = useGetOrderByIdQuery(orderId, {
    skip: !orderId,
    pollingInterval: 20000,
  });
  const trackingQuery = useGetCustomerOrderTrackingQuery(orderId, {
    skip: !orderId,
    pollingInterval: 12000,
  });
  const [cancelOrder, { isLoading: cancelling }] = useCancelOrderMutation();
  const [confirmHandover, { isLoading: confirmingHandover }] = useConfirmDeliveryHandoverMutation();
  const [reportIssue, { isLoading: reportingIssue }] = useReportDeliveryHandoverIssueMutation();

  const order = orderQuery.data;
  const trackingBySuborder = useMemo(() => {
    const map = new Map<string, CustomerTrackingData>();
    const list = trackingQuery.data?.shipments || trackingQuery.data?.suborders || [];
    for (const item of list) {
      if (item.suborderId) map.set(String(item.suborderId), item);
    }
    return map;
  }, [trackingQuery.data?.shipments, trackingQuery.data?.suborders]);

  const cancellableSuborder = useMemo(
    () =>
      (order?.suborders || []).find(
        (s) => !NON_CANCELLABLE.has((s.status || '').toUpperCase()),
      ),
    [order],
  );

  const deliveredSuborders = useMemo(
    () => (order?.suborders || []).filter((s) => (s.status || '').toUpperCase() === 'DELIVERED'),
    [order],
  );

  const latestPayment = order?.payments?.[0];

  const handleConfirmCancel = async () => {
    if (!order) return;
    const reasonText = customReason.trim() || selectedReason;
    if (reasonText.length < 3) {
      showToast('Select or enter a cancellation reason.', 'error');
      return;
    }
    try {
      await cancelOrder({
        orderId: order.id,
        reason: reasonText,
      }).unwrap();
      setCancelSheetOpen(false);
      showToast('Order cancellation recorded.', 'info');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Cancellation rejected by backend.'), 'error');
    }
  };

  const handleConfirmHandover = async (suborderId: string) => {
    try {
      await confirmHandover({
        suborderId,
        orderId,
        confirmationMethod: 'IN_APP_BUTTON',
      }).unwrap();
      void trackingQuery.refetch();
      void orderQuery.refetch();
      showToast('Delivery receipt confirmed! Thank you for shopping with Samik.', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to confirm delivery right now.'), 'error');
    }
  };

  const handleOpenIssueSheet = (suborderId: string) => {
    setIssueSuborderId(suborderId);
    setIssueReason(HANDOVER_ISSUE_REASONS[0]);
    setIssueDescription('');
    setIssueSheetOpen(true);
  };

  const handleSubmitHandoverIssue = async () => {
    if (!issueSuborderId) return;
    const desc = issueDescription.trim();
    if (desc.length < 5) {
      showToast('Please briefly describe the issue (min 5 characters).', 'error');
      return;
    }
    try {
      const res = await reportIssue({
        suborderId: issueSuborderId,
        orderId,
        reason: issueReason,
        description: desc,
      }).unwrap();
      setIssueSheetOpen(false);
      void trackingQuery.refetch();
      showToast(
        res.ticketNumber
          ? `Issue reported to Customer Support (Ticket #${res.ticketNumber}).`
          : 'Issue reported to Customer Support.',
        'info',
      );
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Failed to report delivery problem.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={order ? `#${order.orderNumber}` : 'Order Details'}
        subtitle={order ? `Placed ${formatDateTime(order.placedAt || order.createdAt)}` : undefined}
      />

      {orderQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : orderQuery.isError || !order ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(orderQuery.error, 'Could not load order.')}
            onRetry={() => void orderQuery.refetch()}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={orderQuery.isFetching || trackingQuery.isFetching}
              onRefresh={() => {
                void orderQuery.refetch();
                void trackingQuery.refetch();
              }}
              tintColor={colors.primary}
            />
          }
        >
          {/* Status Header */}
          <Animated.View
            entering={FadeInDown.duration(220)}
            style={[
              styles.card,
              shadows.card,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Order Overview</Text>
              <BadgePill
                label={formatStatusLabel(order.status)}
                tone={
                  order.status === 'DELIVERED'
                    ? 'success'
                    : order.status === 'CANCELLED'
                      ? 'danger'
                      : 'primary'
                }
              />
            </View>

            {order.status === 'PENDING_PAYMENT' && order.paymentMethod !== 'COD' ? (
              <ShopixoButton
                title={`Retry / Complete ${order.paymentMethod} Payment`}
                variant="accent"
                size="md"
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

            {/* Live Predictive Dispatch & Packing Transparency */}
            <View style={[styles.noticeBox, { backgroundColor: colors.primarySoft, borderRadius: radii.sm }]}>
              <Info size={15} color={colors.primary} />
              <Text style={{ color: colors.primaryDark, fontSize: 11.5, flex: 1, lineHeight: 17 }}>
                Live preparation, smart rider assignment, GPS location updates, and secure handover
                status sync automatically every 12 seconds.
              </Text>
            </View>
          </Animated.View>

          {/* Suborders + Tracking Timeline */}
          {order.suborders.map((sub, sIdx) => {
            const currentStageIdx = TRACKING_STAGES.indexOf(
              sub.status?.toUpperCase() as (typeof TRACKING_STAGES)[number],
            );
            const history = sub.statusHistory || [];
            const liveTrack = trackingBySuborder.get(String(sub.id));
            const trackStatus = (liveTrack?.status || sub.status || '').toUpperCase();
            const canConfirmHandover =
              (trackStatus === 'DELIVERED' ||
                trackStatus === 'REACHED_CUSTOMER' ||
                sub.status?.toUpperCase() === 'DELIVERED') &&
              liveTrack?.handoverStatus !== 'CUSTOMER_CONFIRMED_RECEIVED' &&
              liveTrack?.handoverStatus !== 'ISSUE_REPORTED';

            return (
              <View
                key={sub.id}
                style={[
                  styles.card,
                  shadows.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.inline}>
                    <Store size={16} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Shipment #{sIdx + 1} {sub.suborderNumber ? `(${sub.suborderNumber})` : ''}
                    </Text>
                  </View>
                  <BadgePill
                    label={formatStatusLabel(sub.status)}
                    tone={
                      sub.status === 'DELIVERED'
                        ? 'success'
                        : sub.status === 'CANCELLED'
                          ? 'danger'
                          : 'primary'
                    }
                  />
                </View>

                {/* Timeline */}
                {sub.status !== 'CANCELLED' ? (
                  <View style={styles.timeline}>
                    {TRACKING_STAGES.map((stage, idx) => {
                      const reached = currentStageIdx >= idx;
                      const matchedEvent = history.find((h) => h.toStatus?.toUpperCase() === stage);
                      return (
                        <View key={stage} style={styles.timelineRow}>
                          <View style={styles.timelineTrack}>
                            <View
                              style={[
                                styles.timelineDot,
                                {
                                  backgroundColor: reached ? colors.success : colors.surfaceMuted,
                                  borderColor: reached ? colors.success : colors.borderStrong,
                                },
                              ]}
                            >
                              {reached ? <CheckCircle2 size={12} color="#FFFFFF" /> : null}
                            </View>
                            {idx < TRACKING_STAGES.length - 1 ? (
                              <View
                                style={[
                                  styles.timelineLine,
                                  {
                                    backgroundColor:
                                      currentStageIdx > idx ? colors.success : colors.border,
                                  },
                                ]}
                              />
                            ) : null}
                          </View>
                          <View style={styles.timelineBody}>
                            <Text
                              style={{
                                color: reached ? colors.text : colors.textMuted,
                                fontSize: 12.5,
                                fontWeight: reached ? '800' : '600',
                              }}
                            >
                              {formatStatusLabel(stage)}
                            </Text>
                            {matchedEvent?.createdAt ? (
                              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                                {formatDateTime(matchedEvent.createdAt)}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* Items */}
                <View style={[styles.itemsDivider, { borderTopColor: colors.border }]}>
                  {sub.items.map((item) => (
                    <View key={item.id} style={styles.itemRow}>
                      <View style={[styles.itemIcon, { backgroundColor: colors.surfaceMuted }]}>
                        <Package size={16} color={colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                          {item.productTitle}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {item.variantLabel || 'Standard'} · Qty {item.quantity}
                        </Text>
                      </View>
                      <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '800' }}>
                        {formatNPR(item.lineTotal || Number(item.unitSellingPrice) * item.quantity)}
                      </Text>
                    </View>
                  ))}
                </View>

                {liveTrack ? (
                  <View
                    style={[
                      styles.noticeBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: radii.md,
                        flexDirection: 'column',
                        gap: 4,
                      },
                    ]}
                  >
                    <View style={[styles.rowBetween, { width: '100%' }]}>
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '800' }}>
                        Live Dispatch: {formatStatusLabel(liveTrack.status)}
                      </Text>
                      {liveTrack.preparationStatus ? (
                        <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>
                          Prep: {formatStatusLabel(liveTrack.preparationStatus)}
                        </Text>
                      ) : null}
                    </View>
                    {liveTrack.packingReadyAt ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                        Estimated Ready: {formatDateTime(liveTrack.packingReadyAt)}
                        {liveTrack.packingDelayReason ? ` (${liveTrack.packingDelayReason})` : ''}
                      </Text>
                    ) : null}
                    {liveTrack.partnerDisplayName ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                        Rider: {liveTrack.partnerDisplayName}
                        {liveTrack.partnerVehicleType
                          ? ` (${formatStatusLabel(liveTrack.partnerVehicleType)})`
                          : ''}
                        {liveTrack.partnerEstimatedArrivalAt
                          ? ` · ETA ${formatDateTime(liveTrack.partnerEstimatedArrivalAt)}`
                          : ''}
                      </Text>
                    ) : null}
                    {(() => {
                      const gpsLat = liveTrack.liveLocation?.lat ?? liveTrack.liveLocation?.latitude;
                      const gpsLng = liveTrack.liveLocation?.lng ?? liveTrack.liveLocation?.longitude;
                      return gpsLat != null && gpsLng != null ? (
                        <Text style={{ color: colors.primary, fontSize: 11 }}>
                          Live GPS: {gpsLat.toFixed(4)}, {gpsLng.toFixed(4)}
                        </Text>
                      ) : null;
                    })()}
                  </View>
                ) : null}

                {liveTrack?.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED' ? (
                  <View
                    style={[
                      styles.noticeBox,
                      { backgroundColor: '#ECFDF5', borderRadius: radii.md, alignItems: 'center' },
                    ]}
                  >
                    <ShieldCheck size={16} color="#059669" />
                    <Text style={{ color: '#047857', fontSize: 12, fontWeight: '800', flex: 1 }}>
                      Confirmed: Package safely received
                      {liveTrack.customerConfirmedAt || liveTrack.handoverConfirmedAt
                        ? ` · ${formatDateTime((liveTrack.customerConfirmedAt || liveTrack.handoverConfirmedAt)!)}`
                        : ''}
                    </Text>
                  </View>
                ) : liveTrack?.handoverStatus === 'ISSUE_REPORTED' ? (
                  <View
                    style={[
                      styles.noticeBox,
                      { backgroundColor: '#FEF2F2', borderRadius: radii.md, alignItems: 'center' },
                    ]}
                  >
                    <AlertTriangle size={16} color="#DC2626" />
                    <Text style={{ color: '#B91C1C', fontSize: 12, fontWeight: '700', flex: 1 }}>
                      Problem Reported ({formatStatusLabel(liveTrack.handoverIssueReason || 'ISSUE')}) — Support notified
                    </Text>
                  </View>
                ) : canConfirmHandover ? (
                  <View style={{ gap: 8 }}>
                    <ShopixoButton
                      title="Confirm Product Received"
                      variant="primary"
                      size="sm"
                      loading={confirmingHandover}
                      icon={<ShieldCheck size={15} color="#FFFFFF" />}
                      onPress={() => void handleConfirmHandover(sub.id)}
                    />
                    <ShopixoButton
                      title="Report a Problem"
                      variant="outline"
                      size="sm"
                      icon={<AlertTriangle size={14} color={colors.danger || '#DC2626'} />}
                      onPress={() => handleOpenIssueSheet(sub.id)}
                    />
                  </View>
                ) : null}

                {sub.status === 'DELIVERED' ? (
                  <ShopixoButton
                    title="Request Return, Replacement or Exchange"
                    variant="soft"
                    size="sm"
                    icon={<RotateCcw size={14} color={colors.primary} />}
                    onPress={() =>
                      router.push({
                        pathname: '/returns/new',
                        params: { orderId: order.id, suborderId: sub.id },
                      })
                    }
                  />
                ) : null}
              </View>
            );
          })}

          {/* Delivery Address */}
          {order.addressSnapshot ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <View style={styles.inline}>
                <MapPin size={16} color={colors.primary} />
                <Text style={[styles.cardTitle, { color: colors.text }]}>Delivery Address</Text>
              </View>
              <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                {order.addressSnapshot.fullName} · {order.addressSnapshot.phone}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
                {order.addressSnapshot.houseNumber ? `${order.addressSnapshot.houseNumber}, ` : ''}
                {order.addressSnapshot.street}, Ward {order.addressSnapshot.wardNumber},{' '}
                {order.addressSnapshot.municipality}, {order.addressSnapshot.district},{' '}
                {order.addressSnapshot.province}
              </Text>
            </View>
          ) : null}

          {/* Payment Breakdown */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            ]}
          >
            <View style={styles.inline}>
              <CreditCard size={16} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Payment Summary</Text>
            </View>
            <SummaryLine label="Payment Method" value={String(order.paymentMethod)} />
            <SummaryLine
              label="Payment Status"
              value={formatStatusLabel(latestPayment?.status || order.paymentStatus || order.status)}
            />
            {latestPayment?.providerRef ? (
              <SummaryLine label="Transaction Ref" value={latestPayment.providerRef} />
            ) : null}
            <SummaryLine label="Items Subtotal" value={formatNPR(order.productSubtotal)} />
            {Number(order.deliveryFee || 0) > 0 ? (
              <SummaryLine label="Delivery Charges" value={formatNPR(order.deliveryFee)} />
            ) : null}
            {Number(order.taxAmount || 0) > 0 ? (
              <SummaryLine label="Tax" value={formatNPR(order.taxAmount)} />
            ) : null}
            {Number(order.codFee || 0) > 0 ? (
              <SummaryLine label="COD Fee" value={formatNPR(order.codFee)} />
            ) : null}
            <View style={[styles.totalDivider, { borderTopColor: colors.border }]}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>
                Final Amount
              </Text>
              <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '900' }}>
                {formatNPR(order.finalPayableAmount)}
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actionsBox}>
            {cancellableSuborder ? (
              <ShopixoButton
                title="Cancel Order"
                variant="danger"
                size="md"
                icon={<XCircle size={16} color="#FFFFFF" />}
                onPress={() => setCancelSheetOpen(true)}
              />
            ) : null}

            {deliveredSuborders.length > 0 ? (
              <ShopixoButton
                title="Return / Exchange Order"
                variant="soft"
                size="md"
                icon={<Truck size={16} color={colors.primary} />}
                onPress={() =>
                  router.push({
                    pathname: '/returns/new',
                    params: { orderId: order.id, suborderId: deliveredSuborders[0].id },
                  })
                }
              />
            ) : null}

            <ShopixoButton
              title="Contact Support About This Order"
              variant="outline"
              size="md"
              icon={<Headphones size={16} color={colors.text} />}
              onPress={() =>
                router.push({ pathname: '/support/new', params: { orderId: order.id } })
              }
            />
          </View>
        </ScrollView>
      )}

      {/* Cancel Confirmation Bottom Sheet */}
      <AnimatedBottomSheet
        visible={cancelSheetOpen}
        onClose={() => setCancelSheetOpen(false)}
        title="Request Order Cancellation"
        subtitle="Only eligible items before dispatch can be cancelled"
      >
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
          Note: If you paid online and cancel this order, verify refund initiation under Payment
          History or contact support if backend auto-refund webhook is pending.
        </Text>

        {CANCELLATION_REASONS.map((reason) => {
          const active = selectedReason === reason;
          return (
            <Pressable
              key={reason}
              onPress={() => setSelectedReason(reason)}
              style={[
                styles.reasonRow,
                {
                  backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                  borderColor: active ? colors.primary : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.text,
                  fontSize: 13,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {reason}
              </Text>
            </Pressable>
          );
        })}

        <ShopixoInput
          label="Additional Details (Optional)"
          value={customReason}
          onChangeText={setCustomReason}
          placeholder="Optional note..."
        />

        <ShopixoButton
          title="Confirm Cancellation"
          variant="danger"
          size="lg"
          fullWidth
          loading={cancelling}
          onPress={() => void handleConfirmCancel()}
        />
      </AnimatedBottomSheet>

      {/* Report Handover Problem Bottom Sheet */}
      <AnimatedBottomSheet
        visible={issueSheetOpen}
        onClose={() => setIssueSheetOpen(false)}
        title="Report Delivery Problem"
        subtitle="Creates a Customer Support ticket and notifies dispatch"
      >
        {HANDOVER_ISSUE_REASONS.map((reason) => {
          const active = issueReason === reason;
          return (
            <Pressable
              key={reason}
              onPress={() => setIssueReason(reason)}
              style={[
                styles.reasonRow,
                {
                  backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                  borderColor: active ? colors.primary : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.text,
                  fontSize: 13,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {formatStatusLabel(reason)}
              </Text>
            </Pressable>
          );
        })}

        <ShopixoInput
          label="Describe What Happened"
          value={issueDescription}
          onChangeText={setIssueDescription}
          placeholder="e.g. Package was damaged or missing an item..."
        />

        <ShopixoButton
          title="Submit Issue Report"
          variant="danger"
          size="lg"
          fullWidth
          loading={reportingIssue}
          onPress={() => void handleSubmitHandoverIssue()}
        />
      </AnimatedBottomSheet>
    </View>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  const { colors } = useThemeTokens();
  return (
    <View style={styles.rowBetween}>
      <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 34 },
  card: { borderWidth: 1, padding: 14, gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10 },
  timeline: { marginTop: 4, paddingLeft: 4 },
  timelineRow: { flexDirection: 'row', gap: 10, minHeight: 34 },
  timelineTrack: { alignItems: 'center', width: 20 },
  timelineDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineLine: { width: 2, flex: 1, marginVertical: 2 },
  timelineBody: { flex: 1, paddingBottom: 10 },
  itemsDivider: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 10 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  totalDivider: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 4,
  },
  actionsBox: { gap: 10, marginTop: 4 },
  reasonRow: { borderWidth: 1, padding: 12 },
});
