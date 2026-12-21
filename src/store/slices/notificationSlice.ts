import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { logout, sessionExpired } from './authSlice';

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  route?: string;
}

export interface NotificationState {
  unreadCount: number;
  latestToast: ToastNotification | null;
  fcmToken: string | null;
}

const initialState: NotificationState = {
  unreadCount: 0,
  latestToast: null,
  fcmToken: null,
};

const notificationSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    setUnreadCount(state, action: PayloadAction<number>) {
      state.unreadCount = Math.max(0, action.payload);
    },
    incrementUnreadCount(state) {
      state.unreadCount += 1;
    },
    showToast(state, action: PayloadAction<ToastNotification>) {
      state.latestToast = action.payload;
    },
    clearToast(state) {
      state.latestToast = null;
    },
    setFcmToken(state, action: PayloadAction<string | null>) {
      state.fcmToken = action.payload;
    },
    clearNotifications() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(logout, () => initialState);
    builder.addCase(sessionExpired, () => initialState);
  },
});

export const {
  setUnreadCount,
  incrementUnreadCount,
  showToast,
  clearToast,
  setFcmToken,
  clearNotifications,
} = notificationSlice.actions;

export default notificationSlice.reducer;
