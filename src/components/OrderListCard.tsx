import { ArrowRight, MapPin, Navigation, Package, Wallet } from 'lucide-react-native';
import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusPill } from '@/components/StatusPill';
import { RADIUS, SHADOWS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { DeliveryJob } from '@/types/delivery';
import {
  formatCurrency,
  formatDistanceKm,
  formatDurationMin,
  isOfferJobStatus,
} from '@/utils/formatters';

interface OrderListCardProps {
  job: DeliveryJob;
  onPress: (job: DeliveryJob) => void;
  onAccept?: (job: DeliveryJob) => void;
  onDecline?: (job: DeliveryJob) => void;
  accepting?: boolean;
}

export const OrderListCard = memo(function OrderListCard({
  job,
  onPress,
  onAccept,
  onDecline,
  accepting,
}: OrderListCardProps) {
  const isOffer = isOfferJobStatus(job.status);
  const payout = job.payoutAmount ?? job.estimatedEarning ?? 0;

  return (
    <Pressable
      onPress={() => onPress(job)}
      style={({ pressed }) => [
        styles.card,
        SHADOWS.card,
        pressed && { opacity: 0.92 },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.idRow}>
          <Package size={15} color={SHOPIXO_COLORS.brandNavy} />
          <Text style={styles.orderNum}>
            {job.deliveryNumber || job.masterOrderNumber || `#${job.orderId.slice(-6)}`}
          </Text>
          {job.batchId ? <StatusPill label="BATCH" tone="brand" /> : null}
        </View>
        <StatusPill label={job.status} />
      </View>

      <View style={styles.metaStrip}>
        <View style={styles.metaChip}>
          <Wallet size={13} color={SHOPIXO_COLORS.dutyOnline} />
          <Text style={styles.metaVal}>{formatCurrency(payout)}</Text>
        </View>
        <View style={styles.metaChip}>
          <Navigation size={13} color={SHOPIXO_COLORS.brandRoyal} />
          <Text style={styles.metaText}>{formatDistanceKm(job.distanceKm)}</Text>
        </View>
        <Text style={styles.metaText}>{formatDurationMin(job.estimatedDurationMin)}</Text>
        {(job.codAmountToCollect || 0) > 0 ? (
          <View style={styles.codTag}>
            <Text style={styles.codText}>
              COD {formatCurrency(job.codAmountToCollect)}
            </Text>
          </View>
        ) : (
          <Text style={styles.prepaidText}>Prepaid</Text>
        )}
      </View>

      <View style={styles.routeBlock}>
        <Text style={styles.routeLine} numberOfLines={1}>
          Pickup: {job.pickupAddress}
        </Text>
        <View style={styles.dropLine}>
          <MapPin size={13} color={SHOPIXO_COLORS.dutyOnline} />
          <Text style={styles.routeDrop} numberOfLines={1}>
            Drop: {job.dropAddress}
          </Text>
        </View>
      </View>

      {isOffer && onAccept && onDecline ? (
        <View style={styles.offerActions}>
          <Pressable
            onPress={() => onDecline(job)}
            style={styles.declineBtn}
          >
            <Text style={styles.declineText}>Decline</Text>
          </Pressable>
          <Pressable
            disabled={accepting}
            onPress={() => onAccept(job)}
            style={[styles.acceptBtn, accepting && { opacity: 0.6 }]}
          >
            <Text style={styles.acceptText}>
              {accepting ? 'Accepting...' : 'Accept Order'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.footerLink}>
          <Text style={styles.openText}>Open Route & Details</Text>
          <ArrowRight size={15} color={SHOPIXO_COLORS.brandRoyal} />
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  orderNum: {
    ...TYPOGRAPHY.body,
    fontWeight: '800',
    color: SHOPIXO_COLORS.textPrimary,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.border,
  },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaVal: { ...TYPOGRAPHY.caption, fontWeight: '800', color: SHOPIXO_COLORS.dutyOnline },
  metaText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary },
  codTag: {
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  codText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.warning },
  prepaidText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.success },
  routeBlock: { marginTop: SPACING.sm, gap: 4 },
  routeLine: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary },
  dropLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  routeDrop: {
    ...TYPOGRAPHY.bodyRegular,
    fontWeight: '600',
    color: SHOPIXO_COLORS.textPrimary,
    flex: 1,
  },
  offerActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  declineBtn: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
  },
  declineText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textSecondary },
  acceptBtn: {
    flex: 2,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.dutyOnline,
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptText: { ...TYPOGRAPHY.caption, fontWeight: '800', color: SHOPIXO_COLORS.white },
  footerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: SPACING.sm,
  },
  openText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandRoyal },
});
