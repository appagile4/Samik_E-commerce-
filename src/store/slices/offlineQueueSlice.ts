import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface QueuedDeliveryAction {
  id: string;
  type: 'STATUS_UPDATE' | 'LOCATION_PING';
  deliveryId?: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
}

export interface OfflineQueueState {
  isConnected: boolean;
  pendingActions: QueuedDeliveryAction[];
  lastSyncedAt: string | null;
}

const initialState: OfflineQueueState = {
  isConnected: true,
  pendingActions: [],
  lastSyncedAt: null,
};

const offlineQueueSlice = createSlice({
  name: 'offlineQueue',
  initialState,
  reducers: {
    setConnectivity(state, action: PayloadAction<boolean>) {
      state.isConnected = action.payload;
    },
    enqueueOfflineAction(
      state,
      action: PayloadAction<Omit<QueuedDeliveryAction, 'attempts' | 'createdAt'>>,
    ) {
      if (state.pendingActions.length >= 25) {
        state.pendingActions.shift();
      }
      state.pendingActions.push({
        ...action.payload,
        attempts: 0,
        createdAt: new Date().toISOString(),
      });
    },
    removeOfflineAction(state, action: PayloadAction<string>) {
      state.pendingActions = state.pendingActions.filter((a) => a.id !== action.payload);
      state.lastSyncedAt = new Date().toISOString();
    },
    incrementActionAttempt(state, action: PayloadAction<string>) {
      const target = state.pendingActions.find((a) => a.id === action.payload);
      if (target) {
        target.attempts += 1;
      }
      state.pendingActions = state.pendingActions.filter((a) => a.attempts < 5);
    },
    clearOfflineQueue(state) {
      state.pendingActions = [];
    },
  },
});

export const {
  setConnectivity,
  enqueueOfflineAction,
  removeOfflineAction,
  incrementActionAttempt,
  clearOfflineQueue,
} = offlineQueueSlice.actions;

export default offlineQueueSlice.reducer;
