import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { CustomerNotification } from '@/types/api';
import { clearAuthSession, sessionExpired } from '@/features/auth/authSlice';

export interface NotificationLiveState {
  socketConnected: boolean;
  liveItems: CustomerNotification[];
}

const initialState: NotificationLiveState = {
  socketConnected: false,
  liveItems: [],
};

const notificationSlice = createSlice({
  name: 'notificationsLive',
  initialState,
  reducers: {
    setSocketConnected(state, action: PayloadAction<boolean>) {
      state.socketConnected = action.payload;
    },
    pushLiveNotification(state, action: PayloadAction<CustomerNotification>) {
      const exists = state.liveItems.some((n) => n._id === action.payload._id);
      if (!exists) {
        state.liveItems = [action.payload, ...state.liveItems].slice(0, 30);
      }
    },
    markLiveNotificationsRead(state, action: PayloadAction<string | 'ALL'>) {
      if (action.payload === 'ALL') {
        state.liveItems = state.liveItems.map((n) => ({ ...n, isRead: true }));
      } else {
        state.liveItems = state.liveItems.map((n) =>
          n._id === action.payload ? { ...n, isRead: true } : n,
        );
      }
    },
    clearLiveNotifications(state) {
      state.liveItems = [];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuthSession, () => initialState);
    builder.addCase(sessionExpired, () => initialState);
  },
});

export const {
  setSocketConnected,
  pushLiveNotification,
  markLiveNotificationsRead,
  clearLiveNotifications,
} = notificationSlice.actions;

export default notificationSlice.reducer;
