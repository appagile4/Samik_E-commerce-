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
import React from 'react';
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
import {
  useAcceptOrderMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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

  const { data: job, isLoading, isFetching, refetch } = useGetOrderDetailQuery(orderId || '', {
    skip: !orderId,
  });
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();

  const callNumber = (phone?: string) => {
    if (!phone) {
      Alert.alert('Phone Unavailable', 'Contact phone number was not provided on this order.');
      return;
    }
    void Linking.openURL(`tel:${phone}`);
  };

  if (isLoading || !job) {
    return (
      <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
        <ScreenHeader title="Order Details" dark />
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={3} />
        </View>
      </View>
    );
  }

  const isOffer = isOfferJobStatus(job.status);
  const isBeforePickup = ['ASSIGNED', 'ACCEPTED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP'].includes(
    job.status,
  );
  const isInDelivery = [
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'REACHED_CUSTOMER',
    'DELIVERY_VERIFICATION_PENDING',
  ].includes(job.status);
  const isCompleted = ['DELIVERED', 'COMPLETED', 'RETURNED', 'FAILED'].includes(job.status);

  const handlePrimaryStep = async () => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title={job.deliveryNumber || job.masterOrderNumber || 'Delivery Task'}
        subtitle={`${job.jobType} · ${formatDistanceKm(job.distanceKm)} · ${formatDurationMin(job.estimatedDurationMin)}`}
        dark
        rightSlot={<StatusPill label={job.status} />}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.financeRow}>
            <View style={styles.finCol}>
              <View style={styles.finIconRow}>
                <Wallet size={15} color={SHOPIXO_COLORS.dutyOnline} />
                <Text style={styles.finLabel}>Your Payout</Text>
              </View>
              <Text style={[styles.finVal, { color: SHOPIXO_COLORS.dutyOnline }]}>
                {formatCurrency(job.payoutAmount ?? job.estimatedEarning)}
              </Text>
            </View>
            <View style={styles.finCol}>
              <Text style={styles.finLabel}>Collection Mode</Text>
              <Text
                style={[
                  styles.finVal,
                  {
                    color:
                      (job.codAmountToCollect || 0) > 0
                        ? SHOPIXO_COLORS.accentOrange
                        : SHOPIXO_COLORS.brandNavy,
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
                marginTop: SPACING.sm,
                padding: SPACING.sm,
                borderRadius: RADIUS.md,
                backgroundColor:
                  job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                    ? SHOPIXO_COLORS.successSoft
                    : job.handoverStatus === 'ISSUE_REPORTED'
                      ? SHOPIXO_COLORS.dangerSoft
                      : '#F5F9FF',
              }}
            >
              <Text
                style={{
                  ...TYPOGRAPHY.caption,
                  fontWeight: '800',
                  color:
                    job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                      ? SHOPIXO_COLORS.dutyOnline
                      : job.handoverStatus === 'ISSUE_REPORTED'
                        ? SHOPIXO_COLORS.danger
                        : SHOPIXO_COLORS.brandNavy,
                }}
              >
                {job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                  ? 'Customer Confirmed — Package Safely Received.'
                  : job.handoverStatus === 'ISSUE_REPORTED'
                    ? 'Customer Reported a Handover Problem — Check Support'
                    : 'Handover Status: Awaiting Customer Confirmation'}
              </Text>
            </View>
          ) : null}

          <View style={styles.mapActions}>
            <PrimaryButton
              title="Live Map & Navigation"
              variant="secondary"
              icon={<Navigation size={16} color={SHOPIXO_COLORS.white} />}
              onPress={() => router.push(`/orders/${job._id}/map` as never)}
              style={{ flex: 1 }}
            />
            {job.batchId ? (
              <PrimaryButton
                title="View Batch"
                variant="outline"
                icon={<Layers size={16} color={SHOPIXO_COLORS.brandNavy} />}
                onPress={() => router.push(`/batches/${job.batchId}` as never)}
                style={{ flex: 0.7 }}
              />
            ) : null}
          </View>
        </SectionCard>

        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.contactHeader}>
            <View style={styles.stopIconWrap}>
              <Store size={18} color={SHOPIXO_COLORS.brandRoyal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopKind}>PICKUP POINT</Text>
              <Text style={styles.stopName}>
                {job.sellerName || job.pickupContactName || 'Merchant / Hub'}
              </Text>
              <Text style={styles.stopAddr}>{job.pickupAddress}</Text>
            </View>
            <Pressable
              onPress={() => callNumber(job.sellerPhone || job.pickupContactPhone)}
              style={styles.callBtn}
            >
              <Phone size={18} color={SHOPIXO_COLORS.brandRoyal} />
            </Pressable>
          </View>

          <View style={styles.divider} />

          <View style={styles.contactHeader}>
            <View style={[styles.stopIconWrap, { backgroundColor: SHOPIXO_COLORS.successSoft }]}>
              <MapPin size={18} color={SHOPIXO_COLORS.dutyOnline} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopKind}>DROP POINT</Text>
              <Text style={styles.stopName}>{job.customerName || 'Customer'}</Text>
              <Text style={styles.stopAddr}>{job.dropAddress}</Text>
            </View>
            <Pressable
              onPress={() => callNumber(job.customerPhone)}
              style={styles.callBtn}
            >
              <Phone size={18} color={SHOPIXO_COLORS.dutyOnline} />
            </Pressable>
          </View>
        </SectionCard>

        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.itemsHeader}>
            <Package size={17} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.sectionTitle}>
              Package Manifest ({job.items?.length || 1} item(s))
            </Text>
          </View>
          {job.items && job.items.length > 0 ? (
            <View style={{ gap: SPACING.sm, marginTop: SPACING.sm }}>
              {job.items.map((item, idx) => (
                <View key={`${item.sku || idx}`} style={styles.itemRow}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.itemQty}>x{item.quantity}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.mutedLine}>Standard sealed Shopixo package</Text>
          )}
        </SectionCard>

        {job.statusHistory && job.statusHistory.length > 0 ? (
          <SectionCard style={{ marginBottom: SPACING.lg }}>
            <Text style={styles.sectionTitle}>Delivery Activity Timeline</Text>
            <View style={{ gap: SPACING.sm, marginTop: SPACING.sm }}>
              {job.statusHistory.map((h, i) => {
                const entryStatus = h.status || h.to || 'UPDATED';
                const entryTime = h.timestamp || h.at;
                return (
                  <View key={`${entryStatus}-${i}`} style={styles.historyRow}>
                    <StatusPill label={entryStatus} />
                    <Text style={styles.historyTime}>{formatDateTime(entryTime)}</Text>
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
            onPress={() => void handlePrimaryStep()}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  financeRow: { flexDirection: 'row', gap: SPACING.md },
  finCol: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  finIconRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  finLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  finVal: { ...TYPOGRAPHY.h2, marginTop: 4 },
  mapActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  contactHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  stopIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopKind: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  stopName: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  stopAddr: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: SHOPIXO_COLORS.border,
    marginVertical: SPACING.md,
  },
  itemsHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2 },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.surfaceMuted,
  },
  itemTitle: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  itemQty: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  mutedLine: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: SPACING.sm },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyTime: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted },
});
