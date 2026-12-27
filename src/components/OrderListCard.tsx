import { ArrowRight, MapPin, Navigation, Package, Wallet } from 'lucide-react-native';
import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { OfferCountdownChip } from '@/components/OfferCountdownChip';
import { StatusPill } from '@/components/StatusPill';
import { useAppTheme } from '@/theme/useAppTheme';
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
  showCountdown?: boolean;
}

export const OrderListCard = memo(function OrderListCard({
  job,
  onPress,
  onAccept,
  onDecline,
  accepting,
  showCountdown = false,
}: OrderListCardProps) {
  const { colors, shadows, radius, spacing, typography, tabularNums } = useAppTheme();
  const isOffer = isOfferJobStatus(job.status);
  const payout = job.payoutAmount ?? job.estimatedEarning ?? 0;

  const handleCardPress = useCallback(() => {
    onPress(job);
  }, [job, onPress]);

  const handleAcceptPress = useCallback(() => {
    onAccept?.(job);
  }, [job, onAccept]);

  const handleDeclinePress = useCallback(() => {
    onDecline?.(job);
  }, [job, onDecline]);

  return (
    <Pressable
      onPress={handleCardPress}
      style={({ pressed }) => [
        styles.card,
        shadows.card,
        {
          backgroundColor: colors.surface,
          borderColor: isOffer ? colors.brandBorder : colors.border,
          borderRadius: radius.lg,
          padding: spacing.md + 2,
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={[styles.topRow, { gap: spacing.sm }]}>
        <View style={styles.idRow}>
          <Package size={15} color={colors.brandRoyal} />
          <Text
            style={[typography.body, tabularNums, { color: colors.textPrimary, fontWeight: '700' }]}
            numberOfLines={1}
          >
            {job.deliveryNumber || job.masterOrderNumber || `#${job.orderId.slice(-6)}`}
          </Text>
          {job.batchId ? <StatusPill label="BATCH" tone="brand" /> : null}
        </View>
        <View style={styles.topRightRow}>
          {showCountdown && isOffer ? <OfferCountdownChip expiresAt={job.offerExpiresAt} /> : null}
          <StatusPill label={job.status} />
        </View>
      </View>

      <View
        style={[
          styles.metaStrip,
          {
            gap: spacing.md,
            marginTop: spacing.sm,
            paddingBottom: spacing.sm,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.metaChip}>
          <Wallet size={13} color={colors.dutyOnline} />
          <Text
            style={[
              typography.caption,
              tabularNums,
              { fontWeight: '800', color: colors.dutyOnline },
            ]}
          >
            {formatCurrency(payout)}
          </Text>
        </View>
        <View style={styles.metaChip}>
          <Navigation size={13} color={colors.brandRoyal} />
          <Text style={[typography.caption, tabularNums, { color: colors.textSecondary }]}>
            {formatDistanceKm(job.distanceKm)}
          </Text>
        </View>
        <Text style={[typography.caption, tabularNums, { color: colors.textSecondary }]}>
          {formatDurationMin(job.estimatedDurationMin)}
        </Text>
        {(job.codAmountToCollect || 0) > 0 ? (
          <View
            style={[
              styles.codTag,
              {
                backgroundColor: colors.warningSoft,
                paddingHorizontal: spacing.sm,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text style={[typography.micro, tabularNums, { color: colors.warning }]}>
              COD {formatCurrency(job.codAmountToCollect)}
            </Text>
          </View>
        ) : (
          <Text style={[typography.micro, { color: colors.success }]}>Prepaid</Text>
        )}
      </View>

      <View style={[styles.routeBlock, { marginTop: spacing.sm }]}>
        <View style={styles.dropLine}>
          <View style={[styles.pickupDot, { backgroundColor: colors.brandRoyal }]} />
          <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1}>
            {job.sellerName ? `${job.sellerName} · ` : ''}
            {job.pickupAddress}
          </Text>
        </View>
        <View style={styles.dropLine}>
          <MapPin size={13} color={colors.dutyOnline} />
          <Text
            style={[typography.bodyRegular, { fontWeight: '600', color: colors.textPrimary, flex: 1 }]}
            numberOfLines={1}
          >
            {job.dropAddress}
          </Text>
        </View>
      </View>

      {isOffer && onAccept && onDecline ? (
        <View style={[styles.offerActions, { gap: spacing.sm, marginTop: spacing.md }]}>
          <Pressable
            onPress={handleDeclinePress}
            style={[
              styles.declineBtn,
              { borderRadius: radius.md, borderColor: colors.borderStrong },
            ]}
          >
            <Text style={[typography.caption, { fontWeight: '700', color: colors.textSecondary }]}>
              Decline
            </Text>
          </Pressable>
          <Pressable
            disabled={accepting}
            onPress={handleAcceptPress}
            style={[
              styles.acceptBtn,
              {
                borderRadius: radius.md,
                backgroundColor: colors.dutyOnline,
                opacity: accepting ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[typography.caption, { fontWeight: '800', color: colors.white }]}>
              {accepting ? 'Accepting...' : 'Accept Order'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.footerLink, { marginTop: spacing.sm }]}>
          <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
            Open Route &amp; Details
          </Text>
          <ArrowRight size={15} color={colors.brandRoyal} />
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    borderBottomWidth: 1,
  },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codTag: {
    paddingVertical: 2,
  },
  routeBlock: { gap: 5 },
  dropLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickupDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginLeft: 2,
  },
  offerActions: {
    flexDirection: 'row',
  },
  declineBtn: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptBtn: {
    flex: 2,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
});
