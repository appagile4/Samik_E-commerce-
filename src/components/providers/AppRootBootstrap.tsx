import { router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useToast } from '@/components/common/ToastHost';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ShopixoSplashView } from '@/components/common/ShopixoSplashView';
import { OfflineBanner } from '@/components/common/StateViews';
import { APP_CONFIG } from '@/constants/env';
import {
  selectAccessToken,
  selectCurrentUser,
  selectHasCompletedOnboarding,
  selectSessionExpired,
  selectSessionRestored,
} from '@/features/auth/authSelectors';
import {
  clearAuthSession,
  dismissSessionExpired,
  setCredentials,
  setSessionRestored,
} from '@/features/auth/authSlice';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  attachPushNotificationListeners,
  connectRealtimeNotifications,
  disconnectRealtimeNotifications,
  registerForPushNotificationsAsync,
  requestLocalNotificationPermission,
} from '@/services/notifications/realtimeSocket';
import { useGetMyWishlistQuery } from '@/features/wishlist/wishlistApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { AuthMeResponse, AuthTokensResponse, CustomerProfile } from '@/types/api';
import { secureTokenStorage } from '@/utils/secureStorage';

export function AppRootBootstrap({ children }: { children: React.ReactNode }) {
  const { colors, radii } = useThemeTokens();
  const { showToast } = useToast();
  const dispatch = useAppDispatch();
  const segments = useSegments();
  const accessToken = useAppSelector(selectAccessToken);
  const currentUser = useAppSelector(selectCurrentUser);
  const sessionRestored = useAppSelector(selectSessionRestored);
  const sessionExpiredFlag = useAppSelector(selectSessionExpired);
  const sessionExpiredReason = useAppSelector((s) => s.auth.sessionExpiredReason);
  const hasCompletedOnboarding = useAppSelector(selectHasCompletedOnboarding);
  const pushEnabled = useAppSelector((s) => s.customer.pushNotificationsEnabled);
  const { isOffline, refresh: refreshNetwork } = useNetworkStatus();
  const [showSplashOverlay, setShowSplashOverlay] = useState(true);
  const bootstrappedRef = useRef(false);

  // Hydrate customer's server wishlist cleanly whenever signed in as CUSTOMER
  useGetMyWishlistQuery(undefined, {
    skip: !accessToken || currentUser?.role !== 'CUSTOMER',
  });

  // Restore authentication tokens cleanly from SecureStore on startup
  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    async function bootstrapSession() {
      try {
        const { accessToken: savedAccess, refreshToken: savedRefresh } =
          await secureTokenStorage.getTokens();

        if (!savedAccess && !savedRefresh) {
          dispatch(setSessionRestored(true));
          return;
        }

        const fetchWithTimeout = async (
          input: string,
          init: RequestInit,
          timeoutMs = 8000,
        ): Promise<Response> => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);
          try {
            return await fetch(input, { ...init, signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
        };

        const verifyMe = async (
          token: string,
        ): Promise<{ status: number; data: AuthMeResponse | null }> => {
          try {
            const res = await fetchWithTimeout(`${APP_CONFIG.apiUrl}/auth/me`, {
              headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            });
            if (!res.ok) return { status: res.status, data: null };
            const json = (await res.json()) as { data?: AuthMeResponse };
            return { status: res.status, data: json?.data || null };
          } catch {
            return { status: 0, data: null };
          }
        };

        const activeAccess = savedAccess;
        const meResult = activeAccess ? await verifyMe(activeAccess) : { status: 0, data: null };
        const me = meResult.data;

        if (!me && activeAccess && (meResult.status === 0 || meResult.status >= 500)) {
          // Network offline or transient server outage on startup: avoid false logout.
          dispatch(setSessionRestored(true));
          return;
        }

        if (!me && savedRefresh) {
          let refreshRes: Response;
          try {
            refreshRes = await fetchWithTimeout(`${APP_CONFIG.apiUrl}/auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ refreshToken: savedRefresh }),
            });
          } catch {
            dispatch(setSessionRestored(true));
            return;
          }
          if (refreshRes.ok) {
            const parsed = (await refreshRes.json()) as { data?: AuthTokensResponse };
            if (
              parsed.data?.accessToken &&
              parsed.data?.refreshToken &&
              parsed.data.user?.role === 'CUSTOMER'
            ) {
              await secureTokenStorage.saveTokens(
                parsed.data.accessToken,
                parsed.data.refreshToken,
              );
              dispatch(
                setCredentials({
                  accessToken: parsed.data.accessToken,
                  user: parsed.data.user,
                }),
              );
              return;
            }
          }
          if (
            refreshRes.status === 401 ||
            refreshRes.status === 403 ||
            refreshRes.ok
          ) {
            await secureTokenStorage.clearTokens();
            dispatch(clearAuthSession());
          }
          dispatch(setSessionRestored(true));
          return;
        }

        if (me && me.role !== 'CUSTOMER') {
          await secureTokenStorage.clearTokens();
          dispatch(clearAuthSession());
          dispatch(setSessionRestored(true));
          return;
        }

        if (me && activeAccess) {
          if (me.role !== 'CUSTOMER') {
            await secureTokenStorage.clearTokens();
            dispatch(clearAuthSession());
            dispatch(setSessionRestored(true));
            showToast(
              'Samik Mobile is for Customer accounts only. Signed out non-customer session.',
              'error',
            );
            return;
          }
          // Load full customer profile details when possible
          let profile: CustomerProfile | null = null;
          try {
            const pRes = await fetch(`${APP_CONFIG.apiUrl}/users/me`, {
              headers: { Authorization: `Bearer ${activeAccess}`, Accept: 'application/json' },
            });
            if (pRes.ok) {
              const pJson = (await pRes.json()) as { data?: CustomerProfile };
              profile = pJson?.data || null;
            }
          } catch {
            // Non-blocking fallback to auth/me fields
          }
          dispatch(
            setCredentials({
              accessToken: activeAccess,
              user: {
                id: me.userId,
                email: me.email,
                role: me.role,
                permissions: me.permissions,
                fullName: profile?.fullName,
                phone: profile?.phone,
                avatarUrl: profile?.avatarUrl,
                vendorId: me.vendorId,
                deliveryPartnerId: me.deliveryPartnerId,
                hasPasswordConfigured: me.hasPasswordConfigured,
              },
            }),
          );
          return;
        }

        await secureTokenStorage.clearTokens();
        dispatch(setSessionRestored(true));
      } catch {
        dispatch(setSessionRestored(true));
      } finally {
        await SplashScreen.hideAsync().catch(() => undefined);
        setTimeout(() => setShowSplashOverlay(false), 450);
      }
    }

    void bootstrapSession();
  }, [dispatch, showToast]);

  // First-time onboarding + strict customer route protection
  useEffect(() => {
    if (!sessionRestored) return;
    if (currentUser && currentUser.role !== 'CUSTOMER') {
      void secureTokenStorage.clearTokens();
      dispatch(clearAuthSession());
      showToast(
        'Non-customer accounts cannot access the Customer mobile app.',
        'error',
      );
      router.replace('/auth/login');
      return;
    }

    const inOnboarding = segments[0] === 'onboarding';
    if (!hasCompletedOnboarding && !inOnboarding) {
      router.replace('/onboarding');
      return;
    }

    const protectedCustomerRoots = new Set([
      'checkout',
      'orders',
      'addresses',
      'returns',
      'support',
      'account',
      'notifications',
    ]);
    const isProtectedRoute = protectedCustomerRoots.has(String(segments[0] || ''));
    if (isProtectedRoute && (!accessToken || currentUser?.role !== 'CUSTOMER')) {
      router.replace('/auth/login');
    }
  }, [accessToken, currentUser, dispatch, hasCompletedOnboarding, segments, sessionRestored, showToast]);

  // Real-time Socket.IO + FCM/APNs/Expo Push notification registration & deep-linking
  useEffect(() => {
    const detachPushListeners = attachPushNotificationListeners((route) => {
      router.push(route as never);
    });

    if (!accessToken) {
      disconnectRealtimeNotifications();
      return () => {
        detachPushListeners();
      };
    }
    if (pushEnabled) {
      void registerForPushNotificationsAsync(accessToken);
    } else {
      void requestLocalNotificationPermission();
    }
    const cleanup = connectRealtimeNotifications(accessToken, pushEnabled);
    return () => {
      cleanup();
      detachPushListeners();
    };
  }, [accessToken, pushEnabled]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {isOffline ? <OfflineBanner onRetry={() => void refreshNetwork()} /> : null}
      {children}

      <ShopixoSplashView visible={showSplashOverlay} />

      <Modal
        visible={sessionExpiredFlag}
        transparent
        animationType="fade"
        onRequestClose={() => {
          dispatch(dismissSessionExpired());
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderRadius: radii.lg },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {sessionExpiredReason ? 'Account Notice' : 'Session Expired'}
            </Text>
            <Text style={[styles.modalMsg, { color: colors.textSecondary }]}>
              {sessionExpiredReason ||
                'Your Samik login session expired for security. Sign in again to access orders, saved addresses, and checkout.'}
            </Text>
            <View style={styles.modalActions}>
              <ShopixoButton
                title="Browse First"
                variant="outline"
                size="md"
                style={{ flex: 1 }}
                onPress={() => dispatch(dismissSessionExpired())}
              />
              <ShopixoButton
                title="Sign In"
                size="md"
                style={{ flex: 1 }}
                onPress={() => {
                  dispatch(dismissSessionExpired());
                  router.push('/auth/login');
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalMsg: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
});
