import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Layers } from 'lucide-react-native';
import React, { useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSelector } from 'react-redux';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { type MapStopMarker, RouteMapView } from '@/components/RouteMapView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { useGetBatchDetailQuery } from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatDistanceKm, formatDurationMin } from '@/utils/formatters';

export default function BatchRouteScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const riderCoords = useSelector((s: RootState) => s.duty.currentLocation);

  const { data, isLoading, refetch } = useGetBatchDetailQuery(batchId || '', {
    skip: !batchId,
  });

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const batch = data?.batch;
  const jobs = useMemo(() => data?.jobs ?? [], [data?.jobs]);

  const stops = useMemo<MapStopMarker[]>(
    () =>
      batch?.stops
        ?.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
        .map((s, idx) => ({
          id: `${s.deliveryId}-${idx}`,
          lat: Number(s.lat),
          lng: Number(s.lng),
          title: `Stop ${s.stopIndex ?? idx + 1} · ${s.type}`,
          description: s.address,
          pinColor: s.type === 'PICKUP' ? colors.brandRoyal : colors.dutyOnline,
        })) ?? [],
    [batch?.stops, colors.brandRoyal, colors.dutyOnline],
  );

  const stopRows = useMemo(
    () =>
      batch?.stops && batch.stops.length > 0
        ? batch.stops
        : jobs.map((j, idx) => ({
            stopIndex: idx + 1,
            deliveryId: j._id,
            type: 'DROP' as const,
            address: j.dropAddress,
            contactName: j.customerName,
            status: j.status,
          })),
    [batch, jobs],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title={batch?.batchCode || 'Optimized Route Batch'}
        subtitle={`${formatDistanceKm(batch?.totalDistanceKm)} · ${formatDurationMin(batch?.estimatedDurationMin)}`}
        rightSlot={batch ? <StatusPill label={batch.status} /> : null}
      />

      {isLoading && !batch ? (
        <View style={[{ padding: layout.horizontalPadding }, layout.contentContainerStyle]}>
          <LoadingCardSkeleton count={3} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: layout.horizontalPadding,
            paddingTop: spacing.lg,
            paddingBottom: spacing.xxxl,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.brandRoyal}
            />
          }
        >
          <View style={layout.contentContainerStyle}>
            <RouteMapView
              riderLat={riderCoords?.lat}
              riderLng={riderCoords?.lng}
              stops={stops}
              encodedPolyline={batch?.routePolyline}
              height={Math.min(320, Math.round(layout.height * 0.36))}
            />

            <View
              style={[
                styles.sectionHeader,
                { gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
              ]}
            >
              <Layers size={18} color={colors.brandRoyal} />
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Sequential Route Stops ({stopRows.length})
              </Text>
            </View>

            <View style={{ gap: spacing.sm }}>
              {stopRows.map((stop, idx) => (
                <Pressable
                  key={`${stop.deliveryId}-${idx}`}
                  onPress={() => router.push(`/orders/${stop.deliveryId}` as never)}
                >
                  <SectionCard>
                    <View style={[styles.stopRow, { gap: spacing.md }]}>
                      <View style={[styles.indexCircle, { backgroundColor: colors.brandNavy }]}>
                        <Text style={[typography.caption, { fontWeight: '800', color: colors.white }]}>
                          {stop.stopIndex ?? idx + 1}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={[styles.stopTop, { gap: spacing.xs }]}>
                          <StatusPill label={stop.type} tone="info" />
                          <StatusPill label={stop.status} />
                        </View>
                        <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                          {stop.contactName || `Order #${stop.deliveryId.slice(-5)}`}
                        </Text>
                        <Text
                          style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                          numberOfLines={2}
                        >
                          {stop.address}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={colors.textMuted} />
                    </View>
                  </SectionCard>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopRow: { flexDirection: 'row', alignItems: 'center' },
  indexCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopTop: { flexDirection: 'row', marginBottom: 4 },
});
