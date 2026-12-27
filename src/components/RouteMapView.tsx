import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useAppTheme } from '@/theme/useAppTheme';
import { decodePolyline } from '@/utils/formatters';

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
  riderLat,
  riderLng,
  stops,
  encodedPolyline,
  height = 360,
}: RouteMapViewProps) {
  const { isDark, colors } = useAppTheme();

  const validStops = useMemo(
    () =>
      stops.filter(
        (s) =>
          Number.isFinite(s.lat) &&
          Number.isFinite(s.lng) &&
          (s.lat !== 0 || s.lng !== 0),
      ),
    [stops],
  );

  const initialRegion = useMemo(() => {
    const anchor =
      validStops[0] ||
      (riderLat && riderLng ? { lat: riderLat, lng: riderLng } : { lat: 27.7172, lng: 85.324 });
    return {
      latitude: anchor.lat,
      longitude: anchor.lng,
      latitudeDelta: 0.055,
      longitudeDelta: 0.055,
    };
  }, [riderLat, riderLng, validStops]);

  const routeCoords = useMemo(() => {
    const decoded = decodePolyline(encodedPolyline);
    if (decoded.length > 1) return decoded;
    return validStops.map((s) => ({ latitude: s.lat, longitude: s.lng }));
  }, [encodedPolyline, validStops]);

  return (
    <View style={[styles.container, { height, backgroundColor: colors.surfaceMuted }]}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        userInterfaceStyle={isDark ? 'dark' : 'light'}
        showsUserLocation={Boolean(riderLat && riderLng)}
        showsMyLocationButton
      >
        {riderLat && riderLng ? (
          <Marker
            coordinate={{ latitude: riderLat, longitude: riderLng }}
            title="You (Rider)"
            pinColor={colors.brandRoyal}
          />
        ) : null}

        {validStops.map((stop) => (
          <Marker
            key={stop.id}
            coordinate={{ latitude: stop.lat, longitude: stop.lng }}
            title={stop.title}
            description={stop.description}
            pinColor={stop.pinColor || colors.dutyOnline}
          />
        ))}

        {routeCoords.length > 1 ? (
          <Polyline
            coordinates={routeCoords}
            strokeColor={colors.brandRoyal}
            strokeWidth={4}
          />
        ) : null}
      </MapView>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
  },
});
