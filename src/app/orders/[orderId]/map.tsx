import { useLocalSearchParams } from 'expo-router';
import { ExternalLink, MapPin, Navigation } from 'lucide-react-native';
import React from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { type MapStopMarker, RouteMapView } from '@/components/RouteMapView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetOrderDetailQuery } from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDistanceKm, formatDurationMin } from '@/utils/formatters';

export default function OrderLiveMapScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const riderCoords = useSelector((s: RootState) => s.duty.currentLocation);
  const { data: job } = useGetOrderDetailQuery(orderId || '', { skip: !orderId });

  const stops: MapStopMarker[] = [];
  if (job?.pickupLat && job?.pickupLng) {
    stops.push({
      id: 'pickup',
      lat: job.pickupLat,
      lng: job.pickupLng,
      title: `Pickup: ${job.sellerName || 'Seller'}`,
      description: job.pickupAddress,
      pinColor: SHOPIXO_COLORS.brandRoyal,
    });
  }
  if (job?.dropLat && job?.dropLng) {
    stops.push({
      id: 'drop',
      lat: job.dropLat,
      lng: job.dropLng,
      title: `Drop: ${job.customerName || 'Customer'}`,
      description: job.dropAddress,
      pinColor: SHOPIXO_COLORS.dutyOnline,
    });
  }

  const isBeforePickup =
    job && ['ASSIGNED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP'].includes(job.status);

  const openGoogleMapsNavigation = (lat?: number, lng?: number, address?: string) => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Live Route & GPS"
        subtitle={`${formatDistanceKm(job?.distanceKm)} · ETA ${formatDurationMin(job?.estimatedDurationMin)}`}
        dark
      />

      <RouteMapView
        riderLat={riderCoords?.lat}
        riderLng={riderCoords?.lng}
        stops={stops}
        encodedPolyline={job?.routePolyline}
        height={390}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard>
          <View style={styles.targetHeader}>
            <MapPin
              size={18}
              color={isBeforePickup ? SHOPIXO_COLORS.brandRoyal : SHOPIXO_COLORS.dutyOnline}
            />
            <Text style={styles.targetTitle}>
              {isBeforePickup ? 'Next Stop: Pickup Location' : 'Next Stop: Customer Drop'}
            </Text>
          </View>
          <Text style={styles.addr}>
            {isBeforePickup ? job?.pickupAddress : job?.dropAddress}
          </Text>

          <View style={{ gap: SPACING.sm, marginTop: SPACING.lg }}>
            <PrimaryButton
              title={
                isBeforePickup
                  ? 'Navigate to Pickup in Google Maps'
                  : 'Navigate to Drop in Google Maps'
              }
              variant="secondary"
              icon={<Navigation size={16} color={SHOPIXO_COLORS.white} />}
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
                icon={<ExternalLink size={16} color={SHOPIXO_COLORS.brandNavy} />}
                onPress={() =>
                  void Linking.openURL(
                    `https://www.google.com/maps/dir/?api=1&origin=${job.pickupLat},${job.pickupLng}&destination=${job.dropLat},${job.dropLng}`,
                  )
                }
              />
            ) : null}
          </View>
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  targetHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2 },
  targetTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  addr: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
});
