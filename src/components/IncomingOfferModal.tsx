import { useRouter } from 'expo-router';
import { Clock, MapPin, Navigation, PackageCheck, Wallet } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useState } from 'react';
import { Alert, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import {
  useAcceptOrderMutation,
  useRejectOrderMutation,
} from '@/store/deliveryApi';
import { dismissOffer } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DeliveryJob } from '@/types/delivery';
import {
  extractApiErrorMessage,
  formatCurrency,
  formatDistanceKm,
  formatDurationMin,
} from '@/utils/formatters';
import { PrimaryButton } from './PrimaryButton';
import { StatusPill } from './StatusPill';

const OfferCountdownSheet = memo(function OfferCountdownSheet({
  offer,
}: {
  offer: DeliveryJob;
}) {
  const dispatch = useDispatch();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadows, radius, spacing, typography, tabularNums, layout } =
    useAppTheme();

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

  const progressPct = Math.max(
    0,
    Math.min(100, (secondsLeft / Math.max(1, totalSeconds)) * 100),
  );
  const estPayout = offer.payoutAmount ?? offer.estimatedEarning ?? 0;

  const handleAccept = useCallback(async () => {
    try {
      await acceptOrder(offer._id).unwrap();
      const targetId = offer._id;
      dispatch(dismissOffer(targetId));
      router.push(`/orders/${targetId}` as never);
    } catch (err) {
      Alert.alert('Offer Unavailable', extractApiErrorMessage(err));
      dispatch(dismissOffer(offer._id));
    }
  }, [acceptOrder, dispatch, offer._id, router]);

  const handleReject = useCallback(async () => {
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
  }, [dispatch, offer._id, rejectOrder]);

  return (
    <View
      style={[
        styles.sheet,
        shadows.floating,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          padding: spacing.xl,
          paddingBottom: Math.max(spacing.xxxl, insets.bottom + spacing.md),
          maxWidth: layout.isTablet ? 540 : undefined,
          width: layout.isTablet ? '100%' : undefined,
          alignSelf: 'center',
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.badgeRow, { gap: spacing.xs }]}>
          <StatusPill label={offer.taskKind || offer.jobType || 'NEW ORDER'} tone="info" />
          {offer.batchId ? <StatusPill label="MULTI-STOP BATCH" tone="brand" /> : null}
        </View>
        <View
          style={[
            styles.timerChip,
            {
              backgroundColor: colors.dangerSoft,
              paddingHorizontal: spacing.sm + 2,
              paddingVertical: spacing.xs,
              borderRadius: radius.pill,
            },
          ]}
        >
          <Clock size={14} color={colors.danger} />
          <Text style={[typography.caption, tabularNums, { fontWeight: '800', color: colors.danger }]}>
            {secondsLeft}s
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.progressTrack,
          {
            backgroundColor: colors.surfaceMuted,
            borderRadius: radius.pill,
            marginTop: spacing.md,
          },
        ]}
      >
        <View
          style={[
            styles.progressFill,
            { width: `${progressPct}%`, backgroundColor: colors.dutyOnline },
          ]}
        />
      </View>

      <Text style={[typography.h1, { color: colors.textPrimary, marginTop: spacing.md }]}>
        Incoming Delivery Dispatch
      </Text>
      <Text style={[typography.caption, tabularNums, { color: colors.brandRoyal, fontWeight: '700', marginTop: 2 }]}>
        {offer.deliveryNumber || offer.masterOrderNumber || `Order ${offer.orderId.slice(-6)}`}
      </Text>

      <View style={[styles.metricsRow, { gap: spacing.sm, marginTop: spacing.md }]}>
        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.sm + 2,
            },
          ]}
        >
          <Wallet size={16} color={colors.dutyOnline} />
          <Text
            style={[
              typography.h3,
              tabularNums,
              { color: colors.textPrimary, marginTop: 4 },
            ]}
          >
            {formatCurrency(estPayout)}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted }]}>Est. Earning</Text>
        </View>
        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.sm + 2,
            },
          ]}
        >
          <Navigation size={16} color={colors.brandRoyal} />
          <Text
            style={[
              typography.h3,
              tabularNums,
              { color: colors.textPrimary, marginTop: 4 },
            ]}
          >
            {formatDistanceKm(offer.distanceKm)}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted }]} numberOfLines={1}>
            {offer.partnerTravelMinutes ? `${offer.partnerTravelMinutes}m to Hub` : 'Distance'}
          </Text>
        </View>
        <View
          style={[
            styles.metricBox,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.sm + 2,
            },
          ]}
        >
          <PackageCheck size={16} color={colors.accentAmber} />
          <Text
            style={[
              typography.h3,
              tabularNums,
              { color: colors.textPrimary, marginTop: 4 },
            ]}
          >
            {(offer.codAmountToCollect || 0) > 0
              ? formatCurrency(offer.codAmountToCollect)
              : 'Prepaid'}
          </Text>
          <Text style={[typography.micro, { color: colors.textMuted }]}>
            {(offer.codAmountToCollect || 0) > 0 ? 'COD Collect' : 'Payment'}
          </Text>
        </View>
      </View>

      {offer.packingReadyAt || offer.preparationStatus ? (
        <View
          style={[
            styles.prepBanner,
            {
              marginTop: spacing.sm,
              backgroundColor: colors.brandSky,
              padding: spacing.sm,
              borderRadius: radius.sm,
            },
          ]}
        >
          <Text style={[typography.micro, { color: colors.textPrimary }]}>
            Packing: {offer.preparationStatus || 'PACKING'}
          </Text>
          {offer.packingReadyAt ? (
            <Text style={[typography.micro, tabularNums, { color: colors.brandRoyal }]}>
              Ready ~{' '}
              {new Date(offer.packingReadyAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.routeCard,
          {
            marginTop: spacing.md,
            backgroundColor: colors.background,
            borderRadius: radius.md,
            padding: spacing.md,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={[styles.stopRow, { gap: spacing.sm + 2 }]}>
          <View style={[styles.dot, { backgroundColor: colors.brandRoyal }]} />
          <View style={styles.stopBody}>
            <Text style={[typography.micro, { color: colors.textMuted }]}>
              PICKUP · {offer.sellerName || 'Seller Hub'}
            </Text>
            <Text
              style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 2 }]}
              numberOfLines={2}
            >
              {offer.pickupAddress}
            </Text>
          </View>
        </View>
        <View style={[styles.connector, { backgroundColor: colors.borderStrong }]} />
        <View style={[styles.stopRow, { gap: spacing.sm + 2 }]}>
          <MapPin size={15} color={colors.dutyOnline} />
          <View style={styles.stopBody}>
            <Text style={[typography.micro, { color: colors.textMuted }]}>
              DROP · {offer.customerName || 'Customer'} ({formatDurationMin(offer.estimatedDurationMin)})
            </Text>
            <Text
              style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 2 }]}
              numberOfLines={2}
            >
              {offer.dropAddress}
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.actions, { gap: spacing.md, marginTop: spacing.lg }]}>
        <PrimaryButton
          title="Decline"
          variant="outline"
          onPress={handleReject}
          loading={isRejecting}
          disabled={isAccepting}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          title="Accept Order"
          variant="success"
          onPress={handleAccept}
          loading={isAccepting}
          disabled={isRejecting}
          style={{ flex: 1.6 }}
        />
      </View>
    </View>
  );
});

export const IncomingOfferModal = memo(function IncomingOfferModal() {
  const offer = useSelector((s: RootState) => s.duty.incomingOffer);
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const { colors } = useAppTheme();

  if (!offer || !accessToken) return null;

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <OfferCountdownSheet key={offer._id} offer={offer} />
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  progressTrack: {
    height: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  metricsRow: {
    flexDirection: 'row',
  },
  metricBox: {
    flex: 1,
    borderWidth: 1,
    alignItems: 'center',
  },
  prepBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routeCard: {
    borderWidth: 1,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  connector: {
    width: 2,
    height: 16,
    marginLeft: 4,
    marginVertical: 4,
  },
  stopBody: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
  },
});
