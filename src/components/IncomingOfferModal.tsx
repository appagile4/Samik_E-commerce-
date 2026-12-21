import { useRouter } from 'expo-router';
import { Clock, MapPin, Navigation, PackageCheck, Wallet } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Alert, Modal, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import {
  useAcceptOrderMutation,
  useRejectOrderMutation,
} from '@/store/deliveryApi';
import { dismissOffer } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { RADIUS, SHADOWS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { DeliveryJob } from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDistanceKm,
  formatDurationMin,
} from '@/utils/formatters';
import { PrimaryButton } from './PrimaryButton';
import { StatusPill } from './StatusPill';

function OfferCountdownSheet({ offer }: { offer: DeliveryJob }) {
  const dispatch = useDispatch();
  const router = useRouter();

  const [acceptOrder, { isLoading: isAccepting }] = useAcceptOrderMutation();
  const [rejectOrder, { isLoading: isRejecting }] = useRejectOrderMutation();

  const [totalSeconds, setTotalSeconds] = useState(45);
  const [secondsLeft, setSecondsLeft] = useState(45);

  useEffect(() => {
    const expiresAtMs = offer.offerExpiresAt
      ? new Date(offer.offerExpiresAt).getTime()
      : 0;

    const calcRemaining = () => {
      if (!expiresAtMs || Number.isNaN(expiresAtMs)) return 45;
      const diff = Math.ceil((expiresAtMs - Date.now()) / 1000);
      return Math.max(1, Math.min(90, diff));
    };

    const initTimer = setTimeout(() => {
      const rem = calcRemaining();
      setTotalSeconds(rem);
      setSecondsLeft(rem);
    }, 0);

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        const next = expiresAtMs
          ? Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000))
          : prev - 1;
        if (next <= 0) {
          clearInterval(interval);
          dispatch(dismissOffer(offer._id));
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [dispatch, offer._id, offer.offerExpiresAt]);

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / Math.max(1, totalSeconds)) * 100));
  const estPayout = offer.payoutAmount ?? offer.estimatedEarning ?? 0;

  const handleAccept = async () => {
    try {
      await acceptOrder(offer._id).unwrap();
      const targetId = offer._id;
      dispatch(dismissOffer(targetId));
      router.push(`/orders/${targetId}` as never);
    } catch (err) {
      Alert.alert('Offer Unavailable', extractApiErrorMessage(err));
      dispatch(dismissOffer(offer._id));
    }
  };

  const handleReject = async () => {
    try {
      await rejectOrder({
        deliveryId: offer._id,
        reason: 'Rider declined offer',
      }).unwrap();
    } catch {
      // Dismiss even if offer already expired remotely
    } finally {
      dispatch(dismissOffer(offer._id));
    }
  };

  return (
    <View style={[styles.sheet, SHADOWS.floating]}>
      <View style={styles.topRow}>
        <View style={styles.badgeRow}>
          <StatusPill label={offer.taskKind || offer.jobType || 'NEW ORDER'} tone="info" />
          {offer.batchId ? <StatusPill label="MULTI-STOP BATCH" tone="brand" /> : null}
        </View>
        <View style={styles.timerChip}>
          <Clock size={14} color={SHOPIXO_COLORS.danger} />
          <Text style={styles.timerText}>{secondsLeft}s</Text>
        </View>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
      </View>

      <Text style={styles.heading}>New Delivery Offer</Text>
      <Text style={styles.orderCode}>
        {offer.deliveryNumber || offer.masterOrderNumber || `Order ${offer.orderId.slice(-6)}`}
      </Text>

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Wallet size={16} color={SHOPIXO_COLORS.dutyOnline} />
          <Text style={styles.metricVal}>{formatCurrency(estPayout)}</Text>
          <Text style={styles.metricLabel}>Est. Earning</Text>
        </View>
        <View style={styles.metricBox}>
          <Navigation size={16} color={SHOPIXO_COLORS.brandRoyal} />
          <Text style={styles.metricVal}>{formatDistanceKm(offer.distanceKm)}</Text>
          <Text style={styles.metricLabel}>
            {offer.partnerTravelMinutes
              ? `${offer.partnerTravelMinutes}m to Shop`
              : 'Distance'}
          </Text>
        </View>
        <View style={styles.metricBox}>
          <PackageCheck size={16} color={SHOPIXO_COLORS.accentAmber} />
          <Text style={styles.metricVal}>
            {(offer.codAmountToCollect || 0) > 0
              ? formatCurrency(offer.codAmountToCollect)
              : 'Prepaid'}
          </Text>
          <Text style={styles.metricLabel}>
            {(offer.codAmountToCollect || 0) > 0 ? 'COD Collect' : 'Payment'}
          </Text>
        </View>
      </View>

      {offer.packingReadyAt || offer.preparationStatus ? (
        <View style={{ marginTop: SPACING.sm, flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#F5F9FF', padding: SPACING.sm, borderRadius: RADIUS.sm }}>
          <Text style={{ ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.brandNavy, fontWeight: '700' }}>
            Packing: {offer.preparationStatus || 'PACKING'}
          </Text>
          {offer.packingReadyAt ? (
            <Text style={{ ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.brandRoyal, fontWeight: '700' }}>
              Ready ~ {new Date(offer.packingReadyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.routeCard}>
        <View style={styles.stopRow}>
          <View style={[styles.dot, { backgroundColor: SHOPIXO_COLORS.brandRoyal }]} />
          <View style={styles.stopBody}>
            <Text style={styles.stopLabel}>PICKUP · {offer.sellerName || 'Seller Hub'}</Text>
            <Text style={styles.stopAddress} numberOfLines={2}>
              {offer.pickupAddress}
            </Text>
          </View>
        </View>
        <View style={styles.connector} />
        <View style={styles.stopRow}>
          <MapPin size={16} color={SHOPIXO_COLORS.dutyOnline} />
          <View style={styles.stopBody}>
            <Text style={styles.stopLabel}>
              DROP · {offer.customerName || 'Customer'} ({formatDurationMin(offer.estimatedDurationMin)})
            </Text>
            <Text style={styles.stopAddress} numberOfLines={2}>
              {offer.dropAddress}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <PrimaryButton
          title="Decline"
          variant="outline"
          onPress={() => void handleReject()}
          loading={isRejecting}
          disabled={isAccepting}
          style={styles.rejectBtn}
        />
        <PrimaryButton
          title="Accept Order"
          variant="success"
          onPress={() => void handleAccept()}
          loading={isAccepting}
          disabled={isRejecting}
          style={styles.acceptBtn}
        />
      </View>
    </View>
  );
}

export function IncomingOfferModal() {
  const offer = useSelector((s: RootState) => s.duty.incomingOffer);
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);

  if (!offer || !accessToken) return null;

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent>
      <View style={styles.backdrop}>
        <OfferCountdownSheet key={offer._id} offer={offer} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SHOPIXO_COLORS.dangerSoft,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
  },
  timerText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '800',
    color: SHOPIXO_COLORS.danger,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    marginTop: SPACING.md,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: SHOPIXO_COLORS.dutyOnline,
  },
  heading: {
    ...TYPOGRAPHY.h1,
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
  },
  orderCode: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  metricBox: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  metricVal: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  metricLabel: {
    ...TYPOGRAPHY.micro,
    color: SHOPIXO_COLORS.textMuted,
    marginTop: 2,
  },
  routeCard: {
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
    marginLeft: 2,
  },
  connector: {
    width: 2,
    height: 16,
    backgroundColor: SHOPIXO_COLORS.borderStrong,
    marginLeft: 7,
    marginVertical: 2,
  },
  stopBody: {
    flex: 1,
  },
  stopLabel: {
    ...TYPOGRAPHY.micro,
    color: SHOPIXO_COLORS.textMuted,
  },
  stopAddress: {
    ...TYPOGRAPHY.body,
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xl,
  },
  rejectBtn: {
    flex: 1,
  },
  acceptBtn: {
    flex: 2,
  },
});
