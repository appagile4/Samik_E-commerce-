import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { APP_ENV } from '@/constants/env';
import { deliveryApi } from '@/store/deliveryApi';
import {
  type RiderCoordinates,
  setCurrentLocation,
  setLocationPermission,
} from '@/store/slices/dutySlice';
import { enqueueOfflineAction } from '@/store/slices/offlineQueueSlice';
import { store } from '@/store/store';

let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

export async function ensureForegroundLocationPermission(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.status === 'granted') {
      store.dispatch(setLocationPermission('granted'));
      return true;
    }
    const requested = await Location.requestForegroundPermissionsAsync();
    const granted = requested.status === 'granted';
    store.dispatch(setLocationPermission(granted ? 'granted' : 'denied'));
    return granted;
  } catch {
    store.dispatch(setLocationPermission('denied'));
    return false;
  }
}

export async function captureCurrentCoordinates(): Promise<RiderCoordinates | null> {
  try {
    const granted = await ensureForegroundLocationPermission();
    if (!granted) return null;

    const pos = await Location.getCurrentPositionAsync({
      accuracy:
        Platform.OS === 'android'
          ? Location.Accuracy.Balanced
          : Location.Accuracy.High,
    });

    const coords: RiderCoordinates = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      heading: pos.coords.heading ?? null,
      speedKmh:
        typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
          ? Number((pos.coords.speed * 3.6).toFixed(1))
          : null,
      accuracyMeters: pos.coords.accuracy ?? null,
      updatedAt: new Date().toISOString(),
    };
    store.dispatch(setCurrentLocation(coords));
    return coords;
  } catch {
    return store.getState().duty.currentLocation;
  }
}

async function sendSingleHeartbeat(): Promise<void> {
  const state = store.getState();
  if (!state.auth.accessToken || !state.duty.isOnline) {
    return;
  }
  const coords = await captureCurrentCoordinates();
  if (!coords) return;

  if (!state.offlineQueue.isConnected) {
    store.dispatch(
      enqueueOfflineAction({
        id: `loc_${Date.now()}`,
        type: 'LOCATION_PING',
        payload: {
          lat: coords.lat,
          lng: coords.lng,
          heading: coords.heading ?? undefined,
          speedKmh: coords.speedKmh ?? undefined,
        },
      }),
    );
    return;
  }

  try {
    await store
      .dispatch(
        deliveryApi.endpoints.sendHeartbeat.initiate({
          lat: coords.lat,
          lng: coords.lng,
          heading: coords.heading ?? undefined,
          speedKmh: coords.speedKmh ?? undefined,
        }),
      )
      .unwrap();
  } catch {
    // Heartbeat failures are handled on next tick or watchdog reconciliation
  }
}

export function startDutyHeartbeat(): void {
  if (heartbeatTimer) return;
  void sendSingleHeartbeat();
  heartbeatTimer = setInterval(() => {
    void sendSingleHeartbeat();
  }, APP_ENV.heartbeatIntervalMs);
}

export function stopDutyHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}
