import { baseApi } from '@/services/api/baseApi';
import type { WishlistResponse } from '@/types/api';
import { syncWishlistFromServer } from './wishlistSlice';

export const wishlistApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyWishlist: builder.query<WishlistResponse, void>({
      query: () => '/wishlist',
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (Array.isArray(data?.items)) {
            dispatch(syncWishlistFromServer(data.items));
          }
        } catch {
          // ignored
        }
      },
      providesTags: ['Wishlist'],
    }),
    toggleServerWishlist: builder.mutation<
      WishlistResponse,
      { productId: string; variantId?: string }
    >({
      query: (body) => ({
        url: '/wishlist/toggle',
        method: 'POST',
        body,
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (Array.isArray(data?.items)) {
            dispatch(syncWishlistFromServer(data.items));
          }
        } catch {
          // ignored; fallback error toast shown by screen
        }
      },
      invalidatesTags: ['Wishlist'],
    }),
    removeWishlistItem: builder.mutation<WishlistResponse, string>({
      query: (productId) => ({
        url: `/wishlist/items/${productId}`,
        method: 'DELETE',
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (Array.isArray(data?.items)) {
            dispatch(syncWishlistFromServer(data.items));
          }
        } catch {
          // ignored
        }
      },
      invalidatesTags: ['Wishlist'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetMyWishlistQuery,
  useToggleServerWishlistMutation,
  useRemoveWishlistItemMutation,
} = wishlistApi;
