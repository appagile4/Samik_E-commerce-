import { MapPin } from 'lucide-react-native';
import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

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

export const RouteMapView = memo(function RouteMapView({
  stops,
  height = 240,
}: RouteMapViewProps) {
  const { colors, radius, spacing, typography, tabularNums } = useAppTheme();

  return (
    <View
      style={[
        styles.container,
        {
          minHeight: height,
          padding: spacing.lg,
          backgroundColor: colors.brandSky,
          borderRadius: radius.lg,
          borderColor: colors.brandBorder,
          borderWidth: 1,
          gap: spacing.xs,
        },
      ]}
    >
      <MapPin size={22} color={colors.brandRoyal} />
      <Text style={[typography.body, { color: colors.textPrimary, textAlign: 'center' }]}>
        Route Coordinates Overview (Native Maps on iOS &amp; Android)
      </Text>
      {stops.map((s) => (
        <Text
          key={s.id}
          style={[typography.caption, tabularNums, { color: colors.textSecondary }]}
        >
          • {s.title}: {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
        </Text>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
