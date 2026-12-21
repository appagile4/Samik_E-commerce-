import { MapPin } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export interface MapStopMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  description?: string;
  pinColor?: string;
}

interface RouteMapViewProps {
  riderLat?: number | null;
  riderLng?: number | null;
  stops: MapStopMarker[];
  encodedPolyline?: string | null;
  height?: number;
}

export function RouteMapView({ stops, height = 240 }: RouteMapViewProps) {
  return (
    <View style={[styles.container, { minHeight: height }]}>
      <MapPin size={24} color={SHOPIXO_COLORS.brandRoyal} />
      <Text style={styles.title}>Route Coordinates Overview (Native Maps on iOS/Android)</Text>
      {stops.map((s) => (
        <Text key={s.id} style={styles.stopLine}>
          • {s.title}: {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    padding: SPACING.lg,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    borderRadius: RADIUS.lg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandNavy,
  },
  stopLine: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
  },
});
