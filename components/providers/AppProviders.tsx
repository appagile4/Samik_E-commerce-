'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BellRing, ExternalLink, X } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { WebPushPermissionPrompt } from '@/components/notifications/WebPushPermissionPrompt';
import {
  ApiClientError,
  apiRequest,
  formatUserFriendlyErrorMessage,
  getStoredTokens,
  refreshAuthSession,
  SESSION_EXPIRED_EVENT,
  setStoredTokens,
} from '@/lib/api-client';
import { resolveSafeNotificationRoute } from '@/lib/firebase/config';
import {
  claimNotificationDisplaySlot,
  subscribeFirebaseForegroundMessages,
} from '@/lib/firebase/messaging';
import {
  syncGrantedBrowserPushSubscription,
  unregisterBrowserPushSubscription,
} from '@/lib/push-notifications';
import { buildPortalUnauthorizedMessage, isCustomerRole } from '@/lib/rbac';
import { clearSessionWishlistStorage } from '@/lib/wishlist';
import type { AuthUser } from '@/lib/types';
import { NEPAL_DELIVERY_HUBS } from '@/lib/utils';
import { useAppDispatch } from '@/store';
import { sellerApi } from '@/store/sellerApi';

export interface DeliveryZoneSelection {
  name: string;
  district: string;
  lat: number;
  lng: number;
}

export interface LiveNotificationItem {
  _id?: string;
  eventId?: string;
  title: string;
  body: string;
  category?: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  actionUrl?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  createdAt?: string;
}

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  deliveryZone: DeliveryZoneSelection;
  setDeliveryZone: (zone: DeliveryZoneSelection) => void;
  setSession: (accessToken: string, refreshToken: string, user: AuthUser) => void;
  clearSession: () => void;
  updateUser: (patch: Partial<AuthUser>) => void;
  refreshSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  notifications: LiveNotificationItem[];
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const USER_STORAGE_KEY = 'shopixo_auth_user';
const ZONE_STORAGE_KEY = 'shopixo_delivery_zone';

export function AppProviders({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [deliveryZone, setDeliveryZoneState] = useState<DeliveryZoneSelection>({
    ...NEPAL_DELIVERY_HUBS[0],
  });
  const [notifications, setNotifications] = useState<LiveNotificationItem[]>([]);
  const [foregroundBanner, setForegroundBanner] = useState<LiveNotificationItem | null>(null);

  const pushIncomingNotification = useCallback(
    (raw: LiveNotificationItem) => {
      const dedupeKey = raw.eventId || raw._id;
      if (!claimNotificationDisplaySlot(dedupeKey)) {
        return;
      }

      const normalized: LiveNotificationItem = {
        ...raw,
        actionUrl: raw.actionUrl ? resolveSafeNotificationRoute(raw.actionUrl) : raw.actionUrl,
        createdAt: raw.createdAt || new Date().toISOString(),
      };

      setNotifications((prev) => {
        const filtered = normalized._id ? prev.filter((item) => item._id !== normalized._id) : prev;
        return [normalized, ...filtered].slice(0, 30);
      });
      setForegroundBanner(normalized);
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
      dispatch(sellerApi.util.invalidateTags(['NotificationCenter']));
    },
    [dispatch, queryClient],
  );

  useEffect(() => {
    if (!foregroundBanner) return;
    const timer = window.setTimeout(() => {
      setForegroundBanner(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [foregroundBanner]);

  const clearSession = useCallback(() => {
    // A guest has nothing to sign out of, so their saved items stay
    const wasSignedIn =
      typeof window !== 'undefined' &&
      Boolean(getStoredTokens() || window.localStorage.getItem(USER_STORAGE_KEY));
    setStoredTokens(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(USER_STORAGE_KEY);
    }
    if (wasSignedIn) clearSessionWishlistStorage();
    setNotifications([]);
    setForegroundBanner(null);
    setUser(null);
    queryClient.clear();
    dispatch(sellerApi.util.resetApiState());
  }, [dispatch, queryClient]);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, clearSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clearSession);
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const tokens = getStoredTokens();
    if (!tokens?.accessToken) {
      clearSession();
      setAuthLoading(false);
      return;
    }
    try {
      const me = await apiRequest<AuthUser & { userId?: string }>('/auth/me');
      const normalized: AuthUser = {
        id: me.id || me.userId || '',
        email: me.email,
        fullName: me.fullName || (me.email ? me.email.split('@')[0] : 'Samik User'),
        phone: me.phone,
        avatarUrl: me.avatarUrl ?? null,
        role: me.role,
        permissions: Array.isArray(me.permissions) ? me.permissions : [],
        vendorId: me.vendorId ?? null,
        deliveryPartnerId: me.deliveryPartnerId ?? null,
        sellerOnboardingStatus: me.sellerOnboardingStatus ?? null,
        employeeId: me.employeeId ?? null,
        supportDepartment: me.supportDepartment ?? null,
        supportRole: me.supportRole ?? null,
        ticketAccessScope: me.ticketAccessScope ?? null,
        bloggerId: me.bloggerId ?? null,
        bloggerRole: me.bloggerRole ?? null,
        username: me.username ?? null,
        assignedBlogCategories: Array.isArray(me.assignedBlogCategories)
          ? me.assignedBlogCategories
          : [],
        accountStatus: me.accountStatus ?? 'ACTIVE',
        emailVerified: me.emailVerified ?? true,
        phoneVerified: me.phoneVerified ?? false,
      };
      setUser(normalized);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch (err) {
      if (!(err instanceof ApiClientError && err.isNetworkError)) {
        clearSession();
      }
    } finally {
      setAuthLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const savedZone = window.localStorage.getItem(ZONE_STORAGE_KEY);
        if (savedZone) setDeliveryZoneState(JSON.parse(savedZone) as DeliveryZoneSelection);
      } catch {
        // ignore corrupted storage
      }
      void refreshUser();
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshUser]);

  // Socket.IO + Firebase Web SDK foreground listener + SW click/rotation sync
  useEffect(() => {
    const tokens = getStoredTokens();
    if (!user?.id || !tokens?.accessToken) return;

    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3010/realtime';
    let socket: Socket | null = null;
    try {
      socket = io(wsUrl, {
        auth: { token: tokens.accessToken },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1500,
        reconnectionAttempts: 8,
      });
      socket.on('notification', (payload: LiveNotificationItem) => {
        if (!payload?.title) return;
        pushIncomingNotification(payload);
      });
    } catch {
      // graceful when realtime ws server is offline
    }

    let unsubscribeFcm: (() => void) | null = null;
    let active = true;

    void syncGrantedBrowserPushSubscription();
    void subscribeFirebaseForegroundMessages((item) => {
      if (!active) return;
      pushIncomingNotification({
        _id: item.notificationId,
        eventId: item.eventId,
        title: item.title,
        body: item.body,
        actionUrl: item.actionUrl,
        category: item.category,
        priority: item.priority as LiveNotificationItem['priority'],
        imageUrl: item.imageUrl,
      });
    }).then((unsub) => {
      if (active) unsubscribeFcm = unsub;
      else unsub();
    });

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type?: string; notificationId?: string; actionUrl?: string }
        | undefined;
      if (!msg?.type) return;

      if (msg.type === 'SHOPIXO_NOTIFICATION_CLICK') {
        const target = resolveSafeNotificationRoute(msg.actionUrl, '/notifications');
        if (msg.notificationId) {
          void apiRequest(`/notifications/${encodeURIComponent(msg.notificationId)}/click`, {
            method: 'POST',
          }).catch(() => undefined);
        }
        dispatch(sellerApi.util.invalidateTags(['NotificationCenter']));
        router.push(target);
      } else if (msg.type === 'SHOPIXO_PUSH_SUBSCRIPTION_CHANGED') {
        void syncGrantedBrowserPushSubscription();
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    }

    return () => {
      active = false;
      socket?.disconnect();
      unsubscribeFcm?.();
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
      }
    };
  }, [dispatch, pushIncomingNotification, router, user?.id]);

  const setDeliveryZone = useCallback((zone: DeliveryZoneSelection) => {
    setDeliveryZoneState(zone);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ZONE_STORAGE_KEY, JSON.stringify(zone));
    }
  }, []);

  const oauthExchangeRef = useRef(false);

  const setSession = useCallback(
    (accessToken: string, refreshToken: string, nextUser: AuthUser) => {
      setStoredTokens({ accessToken, refreshToken });
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
      }
      setUser(nextUser);
      queryClient.invalidateQueries();
      dispatch(sellerApi.util.invalidateTags(['NotificationCenter', 'NotificationPreferences']));
    },
    [dispatch, queryClient],
  );

  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const merged = { ...prev, ...patch };
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged));
      }
      return merged;
    });
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    const refreshed = await refreshAuthSession<AuthUser>();
    if (!refreshed?.user) {
      if (!getStoredTokens()?.refreshToken) {
        clearSession();
      }
      return null;
    }
    setSession(refreshed.accessToken, refreshed.refreshToken, refreshed.user);
    return refreshed.user;
  }, [clearSession, setSession]);

  useEffect(() => {
    if (typeof window === 'undefined' || oauthExchangeRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const oauthError = params.get('error');

    if (oauthError && state) {
      oauthExchangeRef.current = true;
      const friendlyErr = formatUserFriendlyErrorMessage(
        oauthError,
        undefined,
        'Unable to complete Google Sign-In. Please try again.',
      );
      window.location.replace(`/auth?google_error=${encodeURIComponent(friendlyErr)}`);
      return;
    }

    if (!code || !state) return;
    oauthExchangeRef.current = true;

    void apiRequest<{ accessToken: string; refreshToken: string; user: AuthUser }>(
      '/auth/google/exchange-auth-code',
      {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          code,
          state,
          redirectUri: window.location.origin,
        }),
      },
    )
      .then((res) => {
        if (!isCustomerRole(res.user.role)) {
          clearSession();
          const deniedMsg = buildPortalUnauthorizedMessage(res.user.role, 'CUSTOMER');
          window.location.replace(`/customer/login?google_error=${encodeURIComponent(deniedMsg)}`);
          return;
        }
        setSession(res.accessToken, res.refreshToken, res.user);
        if (window.location.pathname === '/auth' || window.location.pathname === '/customer/login') {
          window.location.replace('/');
          return;
        }
        window.history.replaceState({}, '', window.location.pathname || '/');
      })
      .catch((err) => {
        const msg = formatUserFriendlyErrorMessage(
          err instanceof Error ? err.message : '',
          err instanceof ApiClientError ? err.statusCode : undefined,
          'Unable to complete Google Sign-In. Please try again.',
        );
        window.location.replace(`/customer/login?google_error=${encodeURIComponent(msg)}`);
      });
  }, [clearSession, setSession]);

  const logout = useCallback(async () => {
    try {
      await unregisterBrowserPushSubscription(false);
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // clear local session regardless
    }
    clearSession();
  }, [clearSession]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider
        value={{
          user,
          authLoading,
          deliveryZone,
          setDeliveryZone,
          setSession,
          clearSession,
          updateUser,
          refreshSession,
          logout,
          refreshUser,
          notifications,
        }}
      >
        {children}

        {foregroundBanner && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-4 top-4 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[#BFDBFE] bg-white p-3.5 shadow-2xl"
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FC] text-[#0049C9]">
                <BellRing className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold text-[#0B235B]">
                  {foregroundBanner.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-[#475569]">
                  {foregroundBanner.body}
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const notifId = foregroundBanner._id;
                      const target = resolveSafeNotificationRoute(
                        foregroundBanner.actionUrl,
                        '/notifications',
                      );
                      setForegroundBanner(null);
                      if (notifId) {
                        void apiRequest(`/notifications/${encodeURIComponent(notifId)}/click`, {
                          method: 'POST',
                        }).catch(() => undefined);
                        dispatch(sellerApi.util.invalidateTags(['NotificationCenter']));
                      }
                      router.push(target);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0049C9] hover:underline cursor-pointer"
                  >
                    View Details <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForegroundBanner(null)}
                aria-label="Dismiss notification toast"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <WebPushPermissionPrompt
          userId={user?.id}
          onSubscribed={() => {
            dispatch(sellerApi.util.invalidateTags(['NotificationCenter', 'NotificationPreferences']));
          }}
        />
      </AppContext.Provider>
    </QueryClientProvider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProviders');
  return ctx;
}
