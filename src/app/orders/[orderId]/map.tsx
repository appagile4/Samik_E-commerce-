import { useLocalSearchParams } from 'expo-router';
import { ExternalLink, MapPin, Navigation } from 'lucide-react-native';
import React, { useCallback, useMemo } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { type MapStopMarker, RouteMapView } from '@/components/RouteMapView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetOrderDetailQuery } from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatDistanceKm, formatDurationMin } from '@/utils/formatters';

export default function OrderLiveMapScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { colors, spacing, typography, layout } = useAppTheme();
  const riderCoords = useSelector((s: RootState) => s.duty.currentLocation);
  const { data: job } = useGetOrderDetailQuery(orderId || '', { skip: !orderId });

  const stops = useMemo<MapStopMarker[]>(() => {
    const out: MapStopMarker[] = [];
    if (job?.pickupLat && job?.pickupLng) {
      out.push({
        id: 'pickup',
        lat: job.pickupLat,
        lng: job.pickupLng,
        title: `Pickup: ${job.sellerName || 'Seller'}`,
        description: job.pickupAddress,
        pinColor: colors.brandRoyal,
      });
    }
    if (job?.dropLat && job?.dropLng) {
      out.push({
        id: 'drop',
        lat: job.dropLat,
        lng: job.dropLng,
        title: `Drop: ${job.customerName || 'Customer'}`,
        description: job.dropAddress,
        pinColor: colors.dutyOnline,
      });
    }
    return out;
  }, [colors.brandRoyal, colors.dutyOnline, job]);

  const isBeforePickup = Boolean(
    job && ['ASSIGNED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP'].includes(job.status),
  );

  const openGoogleMapsNavigation = useCallback(
    (lat?: number, lng?: number, address?: string) => {
      const dest =
        lat && lng ? `${lat},${lng}` : encodeURIComponent(address || '');
      if (!dest) {
        Alert.alert('Destination Missing', 'Coordinates or address unavailable for navigation.');
        return;
      }

      const url =
        Platform.OS === 'android'
          ? `google.navigation:q=${dest}`
          : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;

      void Linking.openURL(url).catch(() => {
        void Linking.openURL(
          `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`,
        );
      });
    },
    [],
  );

  const mapHeight = Math.min(440, Math.max(260, Math.round(layout.height * 0.44)));

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Live Route & GPS"
        subtitle={`${formatDistanceKm(job?.distanceKm)} · ETA ${formatDurationMin(job?.estimatedDurationMin)}`}
      />

      <RouteMapView
        riderLat={riderCoords?.lat}
        riderLng={riderCoords?.lng}
        stops={stops}
        encodedPolyline={job?.routePolyline}
        height={mapHeight}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard>
            <View style={[styles.targetHeader, { gap: spacing.xs + 2 }]}>
              <MapPin
                size={18}
                color={isBeforePickup ? colors.brandRoyal : colors.dutyOnline}
              />
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {isBeforePickup ? 'Next Stop: Pickup Location' : 'Next Stop: Customer Drop'}
              </Text>
            </View>
            <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: spacing.xs }]}>
              {isBeforePickup ? job?.pickupAddress : job?.dropAddress}
            </Text>

            <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
              <PrimaryButton
                title={
                  isBeforePickup
                    ? 'Navigate to Pickup in Google Maps'
                    : 'Navigate to Drop in Google Maps'
                }
                variant="secondary"
                icon={<Navigation size={16} color={colors.white} />}
                onPress={() =>
                  isBeforePickup
                    ? openGoogleMapsNavigation(job?.pickupLat, job?.pickupLng, job?.pickupAddress)
                    : openGoogleMapsNavigation(job?.dropLat, job?.dropLng, job?.dropAddress)
                }
              />
              {job?.pickupLat && job?.dropLat ? (
                <PrimaryButton
                  title="View Full Pickup → Drop Route in Maps"
                  variant="outline"
                  icon={<ExternalLink size={16} color={colors.textPrimary} />}
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/dir/?api=1&origin=${job.pickupLat},${job.pickupLng}&destination=${job.dropLat},${job.dropLng}`,
                    )
                  }
                />
              ) : null}
            </View>
          </SectionCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  targetHeader: { flexDirection: 'row', alignItems: 'center' },
});
