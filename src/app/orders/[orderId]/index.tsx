import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Layers,
  MapPin,
  Navigation,
  Package,
  Phone,
  Store,
  Wallet,
} from 'lucide-react-native';
import React, { useCallback } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useAcceptOrderMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDateTime,
  formatDistanceKm,
  formatDurationMin,
  isOfferJobStatus,
} from '@/utils/formatters';

export default function OrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();

  const { data: job, isLoading, refetch } = useGetOrderDetailQuery(orderId || '', {
    skip: !orderId,
  });
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const callNumber = useCallback((phone?: string) => {
    if (!phone) {
      Alert.alert('Phone Unavailable', 'Contact phone number was not provided on this order.');
      return;
    }
    void Linking.openURL(`tel:${phone}`);
  }, []);

  const isOffer = job ? isOfferJobStatus(job.status) : false;
  const isBeforePickup = Boolean(
    job &&
      ['ASSIGNED', 'ACCEPTED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP'].includes(job.status),
  );
  const isInDelivery = Boolean(
    job &&
      [
        'PICKED_UP',
        'OUT_FOR_DELIVERY',
        'REACHED_CUSTOMER',
        'DELIVERY_VERIFICATION_PENDING',
      ].includes(job.status),
  );
  const isCompleted = Boolean(
    job && ['DELIVERED', 'COMPLETED', 'RETURNED', 'FAILED'].includes(job.status),
  );

  const handlePrimaryStep = useCallback(async () => {
    if (!job) return;
    try {
      if (isOffer) {
        await acceptOrder(job._id).unwrap();
        void refetch();
        return;
      }
      if (job.taskKind?.includes('REPLACEMENT')) {
        router.push(`/replacements/${job._id}` as never);
        return;
      }
      if (job.jobType === 'REVERSE' || job.taskKind === 'RETURN_PICKUP') {
        router.push(`/returns/${job._id}` as never);
        return;
      }
      if (isBeforePickup) {
        router.push(`/orders/${job._id}/pickup` as never);
        return;
      }
      if (job.status === 'PICKED_UP') {
        await updateStatus({ deliveryId: job._id, status: 'OUT_FOR_DELIVERY' }).unwrap();
        router.push(`/orders/${job._id}/delivery` as never);
        return;
      }
      router.push(`/orders/${job._id}/delivery` as never);
    } catch (err) {
      Alert.alert('Action Failed', extractApiErrorMessage(err));
    }
  }, [acceptOrder, isBeforePickup, isOffer, job, refetch, router, updateStatus]);

  if (isLoading || !job) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenHeader title="Order Details" />
        <View style={[{ padding: layout.horizontalPadding }, layout.contentContainerStyle]}>
          <LoadingCardSkeleton count={3} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title={job.deliveryNumber || job.masterOrderNumber || 'Delivery Task'}
        subtitle={`${job.jobType} · ${formatDistanceKm(job.distanceKm)} · ${formatDurationMin(job.estimatedDurationMin)}`}
        rightSlot={<StatusPill label={job.status} />}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ marginBottom: spacing.md }}>
            <View style={[styles.financeRow, { gap: spacing.md }]}>
              <View
                style={[
                  styles.finCol,
                  {
                    backgroundColor: colors.background,
                    borderRadius: radius.md,
                    padding: spacing.md,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.finIconRow}>
                  <Wallet size={15} color={colors.dutyOnline} />
                  <Text style={[typography.micro, { color: colors.textMuted }]}>Your Payout</Text>
                </View>
                <Text
                  style={[
                    typography.h2,
                    tabularNums,
                    { color: colors.dutyOnline, marginTop: 4 },
                  ]}
                >
                  {formatCurrency(job.payoutAmount ?? job.estimatedEarning)}
                </Text>
              </View>
              <View
                style={[
                  styles.finCol,
                  {
                    backgroundColor: colors.background,
                    borderRadius: radius.md,
                    padding: spacing.md,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[typography.micro, { color: colors.textMuted }]}>
                  Collection Mode
                </Text>
                <Text
                  style={[
                    typography.h2,
                    tabularNums,
                    {
                      marginTop: 4,
                      color:
                        (job.codAmountToCollect || 0) > 0
                          ? colors.accentOrange
                          : colors.textPrimary,
                    },
                  ]}
                >
                  {(job.codAmountToCollect || 0) > 0
                    ? `COD ${formatCurrency(job.codAmountToCollect)}`
                    : 'PREPAID'}
                </Text>
              </View>
            </View>

            {job.handoverStatus ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  padding: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor:
                    job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                      ? colors.successSoft
                      : job.handoverStatus === 'ISSUE_REPORTED'
                        ? colors.dangerSoft
                        : colors.brandSky,
                }}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      fontWeight: '800',
                      color:
                        job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                          ? colors.dutyOnline
                          : job.handoverStatus === 'ISSUE_REPORTED'
                            ? colors.danger
                            : colors.textPrimary,
                    },
                  ]}
                >
                  {job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                    ? 'Customer Confirmed — Package Safely Received.'
                    : job.handoverStatus === 'ISSUE_REPORTED'
                      ? 'Customer Reported a Handover Problem — Check Support'
                      : 'Handover Status: Awaiting Customer Confirmation'}
                </Text>
              </View>
            ) : null}

            <View style={[styles.mapActions, { gap: spacing.sm, marginTop: spacing.md }]}>
              <PrimaryButton
                title="Live Map & Navigation"
                variant="secondary"
                icon={<Navigation size={16} color={colors.white} />}
                onPress={() => router.push(`/orders/${job._id}/map` as never)}
                style={{ flex: 1 }}
              />
              {job.batchId ? (
                <PrimaryButton
                  title="View Batch"
                  variant="outline"
                  icon={<Layers size={16} color={colors.textPrimary} />}
                  onPress={() => router.push(`/batches/${job.batchId}` as never)}
                  style={{ flex: 0.7 }}
                />
              ) : null}
            </View>
          </SectionCard>

          <SectionCard style={{ marginBottom: spacing.md }}>
            <View style={[styles.contactHeader, { gap: spacing.md }]}>
              <View style={[styles.stopIconWrap, { backgroundColor: colors.brandSky }]}>
                <Store size={18} color={colors.brandRoyal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.micro, { color: colors.textMuted }]}>PICKUP POINT</Text>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  {job.sellerName || job.pickupContactName || 'Merchant / Hub'}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {job.pickupAddress}
                </Text>
              </View>
              <Pressable
                onPress={() => callNumber(job.sellerPhone || job.pickupContactPhone)}
                style={[styles.callBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Phone size={18} color={colors.brandRoyal} />
              </Pressable>
            </View>

            <View
              style={{
                height: 1,
                backgroundColor: colors.border,
                marginVertical: spacing.md,
              }}
            />

            <View style={[styles.contactHeader, { gap: spacing.md }]}>
              <View style={[styles.stopIconWrap, { backgroundColor: colors.successSoft }]}>
                <MapPin size={18} color={colors.dutyOnline} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.micro, { color: colors.textMuted }]}>DROP POINT</Text>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  {job.customerName || 'Customer'}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {job.dropAddress}
                </Text>
              </View>
              <Pressable
                onPress={() => callNumber(job.customerPhone)}
                style={[styles.callBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Phone size={18} color={colors.dutyOnline} />
              </Pressable>
            </View>
          </SectionCard>

          <SectionCard style={{ marginBottom: spacing.md }}>
            <View style={[styles.itemsHeader, { gap: spacing.xs + 2 }]}>
              <Package size={17} color={colors.brandRoyal} />
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Package Manifest ({job.items?.length || 1} item(s))
              </Text>
            </View>
            {job.items && job.items.length > 0 ? (
              <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                {job.items.map((item, idx) => (
                  <View
                    key={`${item.sku || idx}`}
                    style={[styles.itemRow, { borderBottomColor: colors.border }]}
                  >
                    <Text style={[typography.bodyRegular, { color: colors.textPrimary, flex: 1 }]}>
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        typography.body,
                        tabularNums,
                        { fontWeight: '700', color: colors.brandRoyal },
                      ]}
                    >
                      x{item.quantity}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: spacing.sm }]}>
                Standard sealed Shopixo package
              </Text>
            )}
          </SectionCard>

          {job.statusHistory && job.statusHistory.length > 0 ? (
            <SectionCard style={{ marginBottom: spacing.lg }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Delivery Activity Timeline
              </Text>
              <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                {job.statusHistory.map((h, i) => {
                  const entryStatus = h.status || h.to || 'UPDATED';
                  const entryTime = h.timestamp || h.at;
                  return (
                    <View key={`${entryStatus}-${i}`} style={styles.historyRow}>
                      <StatusPill label={entryStatus} />
                      <Text style={[typography.caption, tabularNums, { color: colors.textMuted }]}>
                        {formatDateTime(entryTime)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </SectionCard>
          ) : null}

          {!isCompleted ? (
            <PrimaryButton
              title={
                isOffer
                  ? 'Accept Order'
                  : job.taskKind?.includes('REPLACEMENT')
                    ? 'Open 2-Step Replacement Flow'
                    : job.jobType === 'REVERSE'
                      ? 'Open Return Pickup Flow'
                      : isBeforePickup
                        ? job.status === 'REACHED_PICKUP'
                          ? 'Show Pickup OTP to Seller'
                          : 'Arrive at Pickup & Get OTP'
                        : isInDelivery
                          ? 'Complete Delivery / Collect COD'
                          : 'Update Delivery'
              }
              variant="success"
              loading={accepting || updating}
              onPress={handlePrimaryStep}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  financeRow: { flexDirection: 'row' },
  finCol: { flex: 1, borderWidth: 1 },
  finIconRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mapActions: { flexDirection: 'row' },
  contactHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  stopIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemsHeader: { flexDirection: 'row', alignItems: 'center' },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
