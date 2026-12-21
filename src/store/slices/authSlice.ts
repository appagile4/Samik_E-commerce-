import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@/types/delivery';

export interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  hydrated: boolean;
  sessionExpiredReason: string | null;
}

const initialState: AuthState = {
  user: null,
  accessToken: null,
  hydrated: false,
  sessionExpiredReason: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{ user: AuthUser; accessToken: string }>,
    ) {
      state.user = action.payload.user;
      state.accessToken = action.payload.accessToken;
      state.sessionExpiredReason = null;
      state.hydrated = true;
    },
    updateUserProfile(state, action: PayloadAction<Partial<AuthUser>>) {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
      }
    },
    setHydrated(state, action: PayloadAction<boolean>) {
      state.hydrated = action.payload;
    },
    sessionExpired(state, action: PayloadAction<string | undefined>) {
      state.user = null;
      state.accessToken = null;
      state.sessionExpiredReason =
        action.payload || 'Your delivery partner session expired. Please sign in again.';
      state.hydrated = true;
    },
    logout(state) {
      state.user = null;
      state.accessToken = null;
      state.sessionExpiredReason = null;
      state.hydrated = true;
    },
  },
});

export const {
  setCredentials,
  updateUserProfile,
  setHydrated,
  sessionExpired,
  logout,
} = authSlice.actions;

export default authSlice.reducer;
