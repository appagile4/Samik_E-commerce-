import * as Network from 'expo-network';
import { WifiOff } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { deliveryApi } from '@/store/deliveryApi';
import {
  incrementActionAttempt,
  removeOfflineAction,
  setConnectivity,
} from '@/store/slices/offlineQueueSlice';
import type { AppDispatch, RootState } from '@/store/store';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export function OfflineBanner() {
  const dispatch = useDispatch<AppDispatch>();
  const isConnected = useSelector((s: RootState) => s.offlineQueue.isConnected);
  const pendingActions = useSelector((s: RootState) => s.offlineQueue.pendingActions);

  useEffect(() => {
    let active = true;

    const checkInitial = async () => {
      try {
        const net = await Network.getNetworkStateAsync();
        if (!active) return;
        const connected = Boolean(net.isConnected && net.isInternetReachable !== false);
        dispatch(setConnectivity(connected));
      } catch {
        // Ignore transient network state lookup errors
      }
    };

    void checkInitial();

    const sub = Network.addNetworkStateListener((state) => {
      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false,
      );
      dispatch(setConnectivity(connected));
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [dispatch]);

  useEffect(() => {
    if (!isConnected || pendingActions.length === 0) return;

    let cancelled = false;
    const flushQueue = async () => {
      for (const action of pendingActions) {
        if (cancelled) break;
        try {
          if (action.type === 'STATUS_UPDATE' && action.deliveryId) {
            await dispatch(
              deliveryApi.endpoints.updateOrderStatus.initiate({
                deliveryId: action.deliveryId,
                status: String(action.payload.status || ''),
              }),
            ).unwrap();
          } else if (action.type === 'LOCATION_PING') {
            await dispatch(
              deliveryApi.endpoints.sendHeartbeat.initiate({
                lat: Number(action.payload.lat || 0),
                lng: Number(action.payload.lng || 0),
                heading:
                  typeof action.payload.heading === 'number'
                    ? action.payload.heading
                    : undefined,
                speedKmh:
                  typeof action.payload.speedKmh === 'number'
                    ? action.payload.speedKmh
                    : undefined,
              }),
            ).unwrap();
          }
          dispatch(removeOfflineAction(action.id));
        } catch {
          dispatch(incrementActionAttempt(action.id));
        }
      }
    };

    void flushQueue();
    return () => {
      cancelled = true;
    };
  }, [dispatch, isConnected, pendingActions]);

  if (isConnected && pendingActions.length === 0) {
    return null;
  }

  return (
    <View style={styles.bar}>
      <WifiOff size={15} color={SHOPIXO_COLORS.white} />
      <Text style={styles.text}>
        {!isConnected
          ? 'No internet connection · Critical completions wait for signal'
          : `Syncing ${pendingActions.length} queued update(s)...`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: SHOPIXO_COLORS.accentOrange,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
  },
  text: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.white,
    fontWeight: '700',
  },
});
