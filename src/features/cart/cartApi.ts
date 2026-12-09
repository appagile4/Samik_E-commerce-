import { baseApi } from '@/services/api/baseApi';
import type { AddCartItemPayload, CartItem, CartResponse, PublicCouponItem } from '@/types/api';
import { getCartItemKey } from './cartSlice';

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
      invalidatesTags: ['Cart', 'Checkout'],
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
      invalidatesTags: ['Cart', 'Checkout'],
    }),
    removeCartItem: builder.mutation<CartResponse, { variantId: string; storeId?: string }>({
      query: ({ variantId, storeId }) => ({
        url: `/cart/items/${variantId}`,
        method: 'DELETE',
        params: storeId ? { storeId } : undefined,
      }),
      invalidatesTags: ['Cart', 'Checkout'],
    }),
    clearCart: builder.mutation<{ cleared: boolean }, void>({
      query: () => ({
        url: '/cart',
        method: 'DELETE',
      }),
      invalidatesTags: ['Cart', 'Checkout'],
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
