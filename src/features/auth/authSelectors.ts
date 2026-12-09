import type { RootState } from '@/store/store';

export const selectAuthState = (state: RootState) => state.auth;
export const selectAccessToken = (state: RootState) => state.auth.accessToken;
export const selectCurrentUser = (state: RootState) => state.auth.user;
export const selectIsAuthenticated = (state: RootState) =>
  Boolean(state.auth.accessToken && state.auth.user && state.auth.user.role === 'CUSTOMER');
export const selectSessionRestored = (state: RootState) => state.auth.sessionRestored;
export const selectSessionExpired = (state: RootState) => state.auth.sessionExpired;
export const selectHasCompletedOnboarding = (state: RootState) =>
  state.auth.hasCompletedOnboarding;
