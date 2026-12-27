import * as Network from 'expo-network';
import { WifiOff } from 'lucide-react-native';
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { deliveryApi } from '@/store/deliveryApi';
import {
  incrementActionAttempt,
  removeOfflineAction,
  setConnectivity,
} from '@/store/slices/offlineQueueSlice';
import type { AppDispatch, RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';

export const OfflineBanner = memo(function OfflineBanner() {
  const dispatch = useDispatch<AppDispatch>();
  const insets = useSafeAreaInsets();
  const isConnected = useSelector((s: RootState) => s.offlineQueue.isConnected);
  const pendingActions = useSelector((s: RootState) => s.offlineQueue.pendingActions);
  const { colors, spacing, typography } = useAppTheme();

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
    const timer = setTimeout(() => {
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
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dispatch, isConnected, pendingActions]);

  if (isConnected && pendingActions.length === 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.accentOrange,
          paddingTop: Math.max(spacing.xs + 2, insets.top > 0 ? insets.top : spacing.xs + 2),
          paddingBottom: spacing.xs + 2,
          paddingHorizontal: spacing.md,
          gap: spacing.xs + 2,
        },
      ]}
    >
      <WifiOff size={15} color={colors.white} />
      <Text style={[typography.caption, { color: colors.white, fontWeight: '700' }]}>
        {!isConnected
          ? 'No internet connection · Queued completions wait for signal'
          : `Syncing ${pendingActions.length} queued update(s)...`}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
