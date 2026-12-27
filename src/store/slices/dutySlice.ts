import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { DeliveryDutyStatus, DeliveryJob } from '@/types/delivery';

export interface RiderCoordinates {
  lat: number;
  lng: number;
  heading?: number | null;
  speedKmh?: number | null;
  accuracyMeters?: number | null;
  updatedAt?: string;
}

export interface DutyState {
  dutyStatus: DeliveryDutyStatus;
  isOnline: boolean;
  lastHeartbeatAt: string | null;
  currentLocation: RiderCoordinates | null;
  locationPermission: 'undetermined' | 'granted' | 'denied';
  incomingOffer: DeliveryJob | null;
  offerQueue: DeliveryJob[];
  activeBatchId: string | null;
  soundAlertsEnabled: boolean;
  socketConnected: boolean;
  lastSocketSyncAt: string | null;
}

const initialState: DutyState = {
  dutyStatus: 'OFFLINE',
  isOnline: false,
  lastHeartbeatAt: null,
  currentLocation: null,
  locationPermission: 'undetermined',
  incomingOffer: null,
  offerQueue: [],
  activeBatchId: null,
  soundAlertsEnabled: true,
  socketConnected: false,
  lastSocketSyncAt: null,
};

const dutySlice = createSlice({
  name: 'duty',
  initialState,
  reducers: {
    setDutyState(
      state,
      action: PayloadAction<{
        dutyStatus: DeliveryDutyStatus;
        isOnline: boolean;
        lastHeartbeatAt?: string | null;
      }>,
    ) {
      state.dutyStatus = action.payload.dutyStatus;
      state.isOnline = action.payload.isOnline;
      if (action.payload.lastHeartbeatAt !== undefined) {
        state.lastHeartbeatAt = action.payload.lastHeartbeatAt;
      }
    },
    setCurrentLocation(state, action: PayloadAction<RiderCoordinates>) {
      state.currentLocation = action.payload;
    },
    setLocationPermission(
      state,
      action: PayloadAction<'undetermined' | 'granted' | 'denied'>,
    ) {
      state.locationPermission = action.payload;
    },
    enqueueOffer(state, action: PayloadAction<DeliveryJob>) {
      const incoming = action.payload;
      if (state.incomingOffer?._id === incoming._id) {
        state.incomingOffer = incoming;
        return;
      }
      if (!state.incomingOffer) {
        state.incomingOffer = incoming;
        return;
      }
      const alreadyQueued = state.offerQueue.some((item) => item._id === incoming._id);
      if (!alreadyQueued) {
        state.offerQueue.push(incoming);
      }
    },
    dismissOffer(state, action: PayloadAction<string | undefined>) {
      const targetId = action.payload;
      if (!targetId || state.incomingOffer?._id === targetId) {
        state.incomingOffer = state.offerQueue.shift() ?? null;
      } else {
        state.offerQueue = state.offerQueue.filter((item) => item._id !== targetId);
      }
    },
    setActiveBatchId(state, action: PayloadAction<string | null>) {
      state.activeBatchId = action.payload;
    },
    setSoundAlertsEnabled(state, action: PayloadAction<boolean>) {
      state.soundAlertsEnabled = action.payload;
    },
    setSocketStatus(
      state,
      action: PayloadAction<{ connected: boolean; syncedAt?: string | null }>,
    ) {
      state.socketConnected = action.payload.connected;
      if (action.payload.syncedAt !== undefined) {
        state.lastSocketSyncAt = action.payload.syncedAt;
      } else if (action.payload.connected) {
        state.lastSocketSyncAt = new Date().toISOString();
      }
    },
    resetDutyState(state) {
      state.dutyStatus = 'OFFLINE';
      state.isOnline = false;
      state.lastHeartbeatAt = null;
      state.incomingOffer = null;
      state.offerQueue = [];
      state.activeBatchId = null;
      state.socketConnected = false;
      state.lastSocketSyncAt = null;
    },
  },
});

export const {
  setDutyState,
  setCurrentLocation,
  setLocationPermission,
  enqueueOffer,
  dismissOffer,
  setActiveBatchId,
  setSoundAlertsEnabled,
  setSocketStatus,
  resetDutyState,
} = dutySlice.actions;

export default dutySlice.reducer;
