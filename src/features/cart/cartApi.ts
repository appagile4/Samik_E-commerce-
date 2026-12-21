import { baseApi } from '@/services/api/baseApi';
import type { AddCartItemPayload, CartItem, CartResponse, PublicCouponItem } from '@/types/api';
import { getCartItemKey } from './cartSlice';

let activeCartMutationSeq = 0;

export function applyOptimisticQtyUpdate(
  draft: CartResponse,
  payload: { variantId: string; quantity: number; storeId?: string },
): void {
  for (const group of draft.vendorGroups) {
    if (payload.storeId && group.storeId !== payload.storeId) continue;
    const idx = group.items.findIndex((item) => item.variantId === payload.variantId);
    if (idx >= 0) {
      if (payload.quantity <= 0) {
        group.items.splice(idx, 1);
      } else {
        group.items[idx].quantity = payload.quantity;
      }
    }
  }
  draft.vendorGroups = draft.vendorGroups.filter((group) => group.items.length > 0);
}

export function applyOptimisticRemoveItem(
  draft: CartResponse,
  payload: { variantId: string; storeId?: string },
): void {
  for (const group of draft.vendorGroups) {
    if (payload.storeId && group.storeId !== payload.storeId) continue;
    group.items = group.items.filter((item) => item.variantId !== payload.variantId);
  }
  draft.vendorGroups = draft.vendorGroups.filter((group) => group.items.length > 0);
}

export function applyOptimisticAddItem(draft: CartResponse, payload: AddCartItemPayload): void {
  const existingGroup = draft.vendorGroups.find(
    (group) => group.storeId === payload.storeId && group.vendorId === payload.vendorId,
  );
  if (existingGroup) {
    const existingItem = existingGroup.items.find((item) => item.variantId === payload.variantId);
    if (existingItem) {
      existingItem.quantity += payload.quantity;
      existingItem.unitMrp = payload.unitMrp;
      existingItem.unitSellingPrice = payload.unitSellingPrice;
    } else {
      existingGroup.items.push({ ...payload });
    }
    return;
  }
  draft.vendorGroups.push({
    vendorId: payload.vendorId,
    storeId: payload.storeId,
    storeLat: payload.storeLat,
    storeLng: payload.storeLng,
    items: [{ ...payload }],
  });
}

export const cartApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCart: builder.query<CartResponse, void>({
      query: () => '/cart',
      providesTags: ['Cart'],
    }),
    addCartItem: builder.mutation<CartResponse, AddCartItemPayload>({
      query: (body) => ({
        url: '/cart/items',
        method: 'POST',
        body,
      }),
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        const seq = ++activeCartMutationSeq;
        const patchResult = dispatch(
          cartApi.util.updateQueryData('getCart', undefined, (draft) => {
            applyOptimisticAddItem(draft, arg);
          }),
        );
        try {
          const { data } = await queryFulfilled;
          if (seq === activeCartMutationSeq) {
            if (data && Array.isArray(data.vendorGroups)) {
              dispatch(cartApi.util.upsertQueryData('getCart', undefined, data));
            } else {
              dispatch(cartApi.util.invalidateTags(['Cart']));
            }
          }
        } catch {
          if (seq === activeCartMutationSeq) {
            patchResult.undo();
          } else {
            dispatch(cartApi.util.invalidateTags(['Cart']));
          }
        }
      },
      invalidatesTags: (_res, error) => (error ? ['Cart', 'Checkout'] : ['Checkout']),
    }),
    updateCartItemQty: builder.mutation<
      CartResponse,
      { variantId: string; quantity: number; storeId?: string }
    >({
      query: ({ variantId, quantity, storeId }) => ({
        url: `/cart/items/${variantId}`,
        method: 'PATCH',
        body: storeId ? { quantity, storeId } : { quantity },
      }),
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        const seq = ++activeCartMutationSeq;
        const patchResult = dispatch(
          cartApi.util.updateQueryData('getCart', undefined, (draft) => {
            applyOptimisticQtyUpdate(draft, arg);
          }),
        );
        try {
          const { data } = await queryFulfilled;
          if (seq === activeCartMutationSeq) {
            if (data && Array.isArray(data.vendorGroups)) {
              dispatch(cartApi.util.upsertQueryData('getCart', undefined, data));
            } else {
              dispatch(cartApi.util.invalidateTags(['Cart']));
            }
          }
        } catch {
          if (seq === activeCartMutationSeq) {
            patchResult.undo();
          } else {
            dispatch(cartApi.util.invalidateTags(['Cart']));
          }
        }
      },
      invalidatesTags: (_res, error) => (error ? ['Cart', 'Checkout'] : ['Checkout']),
    }),
    removeCartItem: builder.mutation<CartResponse, { variantId: string; storeId?: string }>({
      query: ({ variantId, storeId }) => ({
        url: `/cart/items/${variantId}`,
        method: 'DELETE',
        params: storeId ? { storeId } : undefined,
      }),
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        const seq = ++activeCartMutationSeq;
        const patchResult = dispatch(
          cartApi.util.updateQueryData('getCart', undefined, (draft) => {
            applyOptimisticRemoveItem(draft, arg);
          }),
        );
        try {
          const { data } = await queryFulfilled;
          if (seq === activeCartMutationSeq) {
            if (data && Array.isArray(data.vendorGroups)) {
              dispatch(cartApi.util.upsertQueryData('getCart', undefined, data));
            } else {
              dispatch(cartApi.util.invalidateTags(['Cart']));
            }
          }
        } catch {
          if (seq === activeCartMutationSeq) {
            patchResult.undo();
          } else {
            dispatch(cartApi.util.invalidateTags(['Cart']));
          }
        }
      },
      invalidatesTags: (_res, error) => (error ? ['Cart', 'Checkout'] : ['Checkout']),
    }),
    clearCart: builder.mutation<{ cleared: boolean }, void>({
      query: () => ({
        url: '/cart',
        method: 'DELETE',
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        const seq = ++activeCartMutationSeq;
        const patchResult = dispatch(
          cartApi.util.updateQueryData('getCart', undefined, (draft) => {
            draft.vendorGroups = [];
            draft.appliedCouponCode = null;
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          if (seq === activeCartMutationSeq) {
            patchResult.undo();
          } else {
            dispatch(cartApi.util.invalidateTags(['Cart']));
          }
        }
      },
      invalidatesTags: (_res, error) => (error ? ['Cart', 'Checkout'] : ['Checkout']),
    }),
    getPublicPromotions: builder.query<PublicCouponItem[], void>({
      query: () => '/promotions/public',
      providesTags: ['Checkout'],
    }),
    replaceCartItems: builder.mutation<CartResponse, CartItem[]>({
      async queryFn(nextItems, _api, _extraOptions, fetchWithBQ) {
        const cleared = await fetchWithBQ({ url: '/cart', method: 'DELETE' });
        if (cleared.error) {
          return { error: cleared.error };
        }
        let latestCart: CartResponse = {
          customerId: '',
          appliedCouponCode: null,
          vendorGroups: [],
        };
        for (const item of nextItems) {
          if (item.quantity <= 0) continue;
          const added = await fetchWithBQ({
            url: '/cart/items',
            method: 'POST',
            body: {
              productId: item.productId,
              variantId: item.variantId,
              vendorId: item.vendorId,
              storeId: item.storeId,
              categoryId: item.categoryId,
              productTitle: item.productTitle,
              variantLabel: item.variantLabel,
              sku: item.sku,
              quantity: item.quantity,
              unitMrp: item.unitMrp,
              unitSellingPrice: item.unitSellingPrice,
              taxRatePct: item.taxRatePct ?? 13,
              storeLat: item.storeLat,
              storeLng: item.storeLng,
            },
          });
          if (added.error) {
            return { error: added.error };
          }
          latestCart = added.data as CartResponse;
        }
        return { data: latestCart };
      },
      invalidatesTags: ['Cart', 'Checkout'],
    }),
  }),
  overrideExisting: false,
});

export function flattenCartItems(cart?: CartResponse | null): CartItem[] {
  if (!cart?.vendorGroups) return [];
  return cart.vendorGroups.flatMap((g) => g.items);
}

export function buildAdjustedCartItems(
  cart: CartResponse | undefined,
  targetItem: CartItem,
  nextQty: number,
): CartItem[] {
  const key = getCartItemKey(targetItem);
  return flattenCartItems(cart)
    .map((item) =>
      getCartItemKey(item) === key ? { ...item, quantity: Math.max(0, nextQty) } : item,
    )
    .filter((item) => item.quantity > 0);
}

export const {
  useGetCartQuery,
  useAddCartItemMutation,
  useUpdateCartItemQtyMutation,
  useRemoveCartItemMutation,
  useClearCartMutation,
  useGetPublicPromotionsQuery,
  useReplaceCartItemsMutation,
} = cartApi;
