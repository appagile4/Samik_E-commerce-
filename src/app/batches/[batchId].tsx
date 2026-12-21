import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Layers } from 'lucide-react-native';
import React from 'react';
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
import { useGetBatchDetailQuery } from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDistanceKm, formatDurationMin } from '@/utils/formatters';

export default function BatchRouteScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  const router = useRouter();
  const riderCoords = useSelector((s: RootState) => s.duty.currentLocation);

  const { data, isLoading, isFetching, refetch } = useGetBatchDetailQuery(batchId || '', {
    skip: !batchId,
  });

  const batch = data?.batch;
  const jobs = data?.jobs ?? [];

  const stops: MapStopMarker[] =
    batch?.stops
      ?.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s, idx) => ({
        id: `${s.deliveryId}-${idx}`,
        lat: Number(s.lat),
        lng: Number(s.lng),
        title: `Stop ${s.stopIndex ?? idx + 1} · ${s.type}`,
        description: s.address,
        pinColor:
          s.type === 'PICKUP'
            ? SHOPIXO_COLORS.brandRoyal
            : SHOPIXO_COLORS.dutyOnline,
      })) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title={batch?.batchCode || 'Optimized Route Batch'}
        subtitle={`${formatDistanceKm(batch?.totalDistanceKm)} · ${formatDurationMin(batch?.estimatedDurationMin)}`}
        dark
        rightSlot={batch ? <StatusPill label={batch.status} /> : null}
      />

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={3} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
        >
          <RouteMapView
            riderLat={riderCoords?.lat}
            riderLng={riderCoords?.lng}
            stops={stops}
            encodedPolyline={batch?.routePolyline}
            height={260}
          />

          <View style={styles.sectionHeader}>
            <Layers size={18} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.sectionTitle}>
              Sequential Route Stops ({batch?.stops?.length || jobs.length})
            </Text>
          </View>

          <View style={{ gap: SPACING.sm }}>
            {(batch?.stops && batch.stops.length > 0
              ? batch.stops
              : jobs.map((j, idx) => ({
                  stopIndex: idx + 1,
                  deliveryId: j._id,
                  type: 'DROP' as const,
                  address: j.dropAddress,
                  contactName: j.customerName,
                  status: j.status,
                }))
            ).map((stop, idx) => (
              <Pressable
                key={`${stop.deliveryId}-${idx}`}
                onPress={() => router.push(`/orders/${stop.deliveryId}` as never)}
              >
                <SectionCard>
                  <View style={styles.stopRow}>
                    <View style={styles.indexCircle}>
                      <Text style={styles.indexText}>{stop.stopIndex ?? idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.stopTop}>
                        <StatusPill label={stop.type} tone="info" />
                        <StatusPill label={stop.status} />
                      </View>
                      <Text style={styles.stopName}>
                        {stop.contactName || `Order #${stop.deliveryId.slice(-5)}`}
                      </Text>
                      <Text style={styles.stopAddr} numberOfLines={2}>
                        {stop.address}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={SHOPIXO_COLORS.textMuted} />
                  </View>
                </SectionCard>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  indexCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: SHOPIXO_COLORS.brandNavy,
    justifyContent: 'center',
    alignItems: 'center',
  },
  indexText: { ...TYPOGRAPHY.caption, fontWeight: '800', color: SHOPIXO_COLORS.white },
  stopTop: { flexDirection: 'row', gap: SPACING.xs, marginBottom: 4 },
  stopName: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  stopAddr: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
});
