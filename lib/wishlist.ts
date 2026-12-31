'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './api-client';
import type { ProductItem } from './types';

const LEGACY_WISHLIST_KEY = 'shopixo_wishlist_items';
const GUEST_WISHLIST_KEY = 'shopixo_wishlist_guest';
const USER_STORAGE_KEY = 'shopixo_auth_user';
export const WISHLIST_EVENT = 'shopixo-wishlist-updated';
const EMPTY_LIST: ProductItem[] = [];

let cachedGuestRaw: string | null = null;
let cachedGuestItems: ProductItem[] = EMPTY_LIST;

function getSignedInUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: string } | null;
    return parsed?.id || null;
  } catch {
    return null;
  }
}

function getUserWishlistKey(userId: string): string {
  return `shopixo_wishlist_user_${userId}`;
}

function readStoredList(key: string): ProductItem[] {
  if (typeof window === 'undefined') return EMPTY_LIST;
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : EMPTY_LIST;
    return Array.isArray(parsed) ? parsed : EMPTY_LIST;
  } catch {
    return EMPTY_LIST;
  }
}

function writeStoredList(key: string, items: ProductItem[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function getGuestSnapshot(): ProductItem[] {
  if (typeof window === 'undefined') return EMPTY_LIST;
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY) || '';
    if (raw === cachedGuestRaw) return cachedGuestItems;
    cachedGuestRaw = raw;
    const parsed = raw ? JSON.parse(raw) : EMPTY_LIST;
    cachedGuestItems = Array.isArray(parsed) && parsed.length > 0 ? parsed : EMPTY_LIST;
    return cachedGuestItems;
  } catch {
    return EMPTY_LIST;
  }
}

function getServerGuestSnapshot(): ProductItem[] {
  return EMPTY_LIST;
}

function subscribeGuestStore(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(WISHLIST_EVENT, onStoreChange);
  window.addEventListener('storage', onStoreChange);
  return () => {
    window.removeEventListener(WISHLIST_EVENT, onStoreChange);
    window.removeEventListener('storage', onStoreChange);
  };
}

export function clearSessionWishlistStorage() {
  if (typeof window === 'undefined') return;
  try {
    cachedGuestRaw = '';
    cachedGuestItems = EMPTY_LIST;
    window.localStorage.removeItem(LEGACY_WISHLIST_KEY);
    window.localStorage.removeItem(GUEST_WISHLIST_KEY);
    window.dispatchEvent(new Event(WISHLIST_EVENT));
  } catch {
    // ignore
  }
}

interface ServerWishlistResponse {
  items?: Array<{ productId: string; variantId?: string; addedAt?: string }>;
}

/** Items saved before signing in move to the account; any that fail stay for the next try. */
async function moveGuestItemsToAccount(): Promise<void> {
  const guestItems = readStoredList(GUEST_WISHLIST_KEY);
  if (guestItems.length === 0) return;
  const results = await Promise.allSettled(
    guestItems.map((item) =>
      apiRequest('/wishlist/items', {
        method: 'POST',
        body: JSON.stringify({ productId: item._id }),
      }),
    ),
  );
  writeStoredList(
    GUEST_WISHLIST_KEY,
    guestItems.filter((_, index) => results[index].status === 'rejected'),
  );
  window.dispatchEvent(new Event(WISHLIST_EVENT));
}

async function fetchHydratedUserWishlist(userId: string): Promise<ProductItem[]> {
  await moveGuestItemsToAccount();
  const storageKey = getUserWishlistKey(userId);
  const cachedById = new Map(readStoredList(storageKey).map((p) => [p._id, p]));

  const server = await apiRequest<ServerWishlistResponse>('/wishlist');
  const productIds = Array.from(
    new Set((server.items ?? []).map((item) => item.productId).filter(Boolean)),
  );

  if (productIds.length === 0) {
    writeStoredList(storageKey, EMPTY_LIST);
    return EMPTY_LIST;
  }

  const resolved = await Promise.all(
    productIds.map(async (pid) => {
      const localCached = cachedById.get(pid);
      if (localCached) return localCached;
      try {
        const detail = await apiRequest<{ product: ProductItem }>(`/products/public/${pid}`, {
          skipAuth: true,
        });
        return detail.product ?? null;
      } catch {
        return null;
      }
    }),
  );

  const hydrated = resolved.filter((p): p is ProductItem => Boolean(p && p._id));
  writeStoredList(storageKey, hydrated);
  return hydrated;
}

export function useWishlist(isAuthenticated: boolean) {
  const queryClient = useQueryClient();
  const userId = isAuthenticated ? getSignedInUserId() : null;
  const activeKey = isAuthenticated && userId ? getUserWishlistKey(userId) : GUEST_WISHLIST_KEY;

  const guestItems = useSyncExternalStore(
    subscribeGuestStore,
    getGuestSnapshot,
    getServerGuestSnapshot,
  );

  const userWishlistQuery = useQuery({
    queryKey: ['customer-wishlist', userId],
    queryFn: () => fetchHydratedUserWishlist(userId!),
    enabled: Boolean(isAuthenticated && userId),
    staleTime: 60_000,
    // The copy saved in the browser shows at once, then the account's real list replaces it
    initialDataUpdatedAt: 0,
    initialData: () => {
      if (!isAuthenticated || !userId) return undefined;
      const local = readStoredList(getUserWishlistKey(userId));
      return local.length > 0 ? local : undefined;
    },
  });

  const items = useMemo(
    () => (isAuthenticated && userId ? (userWishlistQuery.data ?? EMPTY_LIST) : guestItems),
    [isAuthenticated, userId, userWishlistQuery.data, guestItems],
  );

  const isWishlisted = useCallback(
    (productId: string) => items.some((item) => item._id === productId),
    [items],
  );

  const toggleWishlist = useCallback(
    async (product: ProductItem) => {
      if (isAuthenticated && userId) {
        const current =
          queryClient.getQueryData<ProductItem[]>(['customer-wishlist', userId]) ??
          readStoredList(activeKey);
        const exists = current.some((i) => i._id === product._id);
        const next = exists
          ? current.filter((i) => i._id !== product._id)
          : [product, ...current];

        writeStoredList(activeKey, next);
        queryClient.setQueryData(['customer-wishlist', userId], next);

        try {
          await apiRequest('/wishlist/toggle', {
            method: 'POST',
            body: JSON.stringify({ productId: product._id }),
          });
        } catch {
          writeStoredList(activeKey, current);
          queryClient.setQueryData(['customer-wishlist', userId], current);
        }
        return;
      }

      const currentGuest = getGuestSnapshot();
      const existsGuest = currentGuest.some((i) => i._id === product._id);
      const nextGuest = existsGuest
        ? currentGuest.filter((i) => i._id !== product._id)
        : [product, ...currentGuest];
      writeStoredList(GUEST_WISHLIST_KEY, nextGuest);
      window.dispatchEvent(new Event(WISHLIST_EVENT));
    },
    [isAuthenticated, userId, activeKey, queryClient],
  );

  const clearWishlist = useCallback(async () => {
    if (isAuthenticated && userId) {
      writeStoredList(activeKey, EMPTY_LIST);
      queryClient.setQueryData(['customer-wishlist', userId], EMPTY_LIST);
      await apiRequest('/wishlist', { method: 'DELETE' }).catch(() => undefined);
      return;
    }

    clearSessionWishlistStorage();
  }, [isAuthenticated, userId, activeKey, queryClient]);

  return {
    items,
    count: items.length,
    loading: isAuthenticated ? userWishlistQuery.isLoading : false,
    isWishlisted,
    toggleWishlist,
    clearWishlist,
  };
}
