import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@/types/api';

export interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  sessionRestored: boolean;
  sessionExpired: boolean;
  sessionExpiredReason: string | null;
  hasCompletedOnboarding: boolean;
}

const initialState: AuthState = {
  accessToken: null,
  user: null,
  sessionRestored: false,
  sessionExpired: false,
  sessionExpiredReason: null,
  hasCompletedOnboarding: false,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(state, action: PayloadAction<{ accessToken: string; user: AuthUser }>) {
      state.accessToken = action.payload.accessToken;
      state.user = action.payload.user;
      state.sessionExpired = false;
      state.sessionExpiredReason = null;
      state.sessionRestored = true;
    },
    updateAuthUser(state, action: PayloadAction<Partial<AuthUser>>) {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
      }
    },
    setSessionRestored(state, action: PayloadAction<boolean>) {
      state.sessionRestored = action.payload;
    },
    markOnboardingCompleted(state) {
      state.hasCompletedOnboarding = true;
    },
    dismissSessionExpired(state) {
      state.sessionExpired = false;
      state.sessionExpiredReason = null;
    },
    sessionExpired(state, action: PayloadAction<string | undefined>) {
      state.accessToken = null;
      state.user = null;
      state.sessionExpired = true;
      state.sessionExpiredReason = action.payload || null;
      state.sessionRestored = true;
    },
    clearAuthSession(state) {
      state.accessToken = null;
      state.user = null;
      state.sessionExpired = false;
      state.sessionExpiredReason = null;
      state.sessionRestored = true;
    },
  },
});

export const {
  setCredentials,
  updateAuthUser,
  setSessionRestored,
  markOnboardingCompleted,
  dismissSessionExpired,
  sessionExpired,
  clearAuthSession,
} = authSlice.actions;

export default authSlice.reducer;
