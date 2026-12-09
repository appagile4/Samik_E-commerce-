'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { SellerStoreProvider } from '@/components/providers/SellerStoreProvider';
import { apiRequest, getStoredTokens, refreshAuthSession, setStoredTokens } from '@/lib/api-client';
import { unregisterBrowserPushSubscription } from '@/lib/push-notifications';
import { buildPortalUnauthorizedMessage, isCustomerRole } from '@/lib/rbac';
import { clearSessionWishlistStorage } from '@/lib/wishlist';
import type { AuthUser } from '@/lib/types';
import { NEPAL_DELIVERY_HUBS } from '@/lib/utils';

export interface DeliveryZoneSelection {
  name: string;
  district: string;
  lat: number;
  lng: number;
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
  notifications: Array<{ _id?: string; title: string; body: string; createdAt?: string }>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const USER_STORAGE_KEY = 'shopixo_auth_user';
const ZONE_STORAGE_KEY = 'shopixo_delivery_zone';

export function AppProviders({ children }: { children: React.ReactNode }) {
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
  const [notifications, setNotifications] = useState<
    Array<{ _id?: string; title: string; body: string; createdAt?: string }>
  >([]);

  const clearSession = useCallback(() => {
    setStoredTokens(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(USER_STORAGE_KEY);
    }
    clearSessionWishlistStorage();
    setNotifications([]);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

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
    } catch {
      clearSession();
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

  useEffect(() => {
    const tokens = getStoredTokens();
    if (!user || !tokens?.accessToken) return;

    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3010/realtime';
    let socket: Socket | null = null;
    try {
      socket = io(wsUrl, {
        auth: { token: tokens.accessToken },
        transports: ['websocket'],
        reconnectionAttempts: 2,
      });
      socket.on('notification', (payload: { _id?: string; title: string; body: string }) => {
        setNotifications((prev) => [payload, ...prev].slice(0, 30));
        void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
      });
    } catch {
      // graceful when realtime ws server is offline
    }

    return () => {
      socket?.disconnect();
    };
  }, [user]);

  const setDeliveryZone = useCallback((zone: DeliveryZoneSelection) => {
    setDeliveryZoneState(zone);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ZONE_STORAGE_KEY, JSON.stringify(zone));
    }
  }, []);

  const oauthExchangeRef = useRef(false);

  const setSession = useCallback((accessToken: string, refreshToken: string, nextUser: AuthUser) => {
    setStoredTokens({ accessToken, refreshToken });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    }
    setUser(nextUser);
    queryClient.invalidateQueries();
  }, [queryClient]);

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
    if (!refreshed?.user) return null;
    setSession(refreshed.accessToken, refreshed.refreshToken, refreshed.user);
    return refreshed.user;
  }, [setSession]);

  useEffect(() => {
    if (typeof window === 'undefined' || oauthExchangeRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const oauthError = params.get('error');

    if (oauthError && state) {
      oauthExchangeRef.current = true;
      window.location.replace(`/auth?google_error=${encodeURIComponent(oauthError)}`);
      return;
    }

    if (!code || !state) return;
    oauthExchangeRef.current = true;

    void apiRequest<{ accessToken: string; refreshToken: string; user: AuthUser }>(
      '/auth/google/exchange-auth-code',
      {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ code, state }),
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
        const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
        window.location.replace(`/customer/login?google_error=${encodeURIComponent(msg)}`);
      });
  }, [clearSession, setSession]);

  const logout = useCallback(async () => {
    try {
      await unregisterBrowserPushSubscription();
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // clear local session regardless
    }
    clearSession();
  }, [clearSession]);

  return (
    <QueryClientProvider client={queryClient}>
      <SellerStoreProvider>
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
        </AppContext.Provider>
      </SellerStoreProvider>
    </QueryClientProvider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProviders');
  return ctx;
}
