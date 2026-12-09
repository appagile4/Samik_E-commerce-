import { baseApi } from '@/services/api/baseApi';
import type { OrderRecord } from '@/types/api';

export const orderApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyOrders: builder.query<OrderRecord[], void>({
      query: () => '/orders/my',
      providesTags: ['Orders'],
    }),
    getOrderById: builder.query<OrderRecord, string>({
      query: (orderId) => `/orders/${orderId}`,
      providesTags: (_res, _err, orderId) => [{ type: 'Orders', id: orderId }],
    }),
    cancelOrder: builder.mutation<
      { cancelled: boolean; orderId: string; suborderId: string | null },
      { orderId: string; reason: string; suborderId?: string }
    >({
      query: ({ orderId, reason, suborderId }) => ({
        url: `/orders/${orderId}/cancel`,
        method: 'POST',
        body: suborderId ? { reason, suborderId } : { reason },
      }),
      invalidatesTags: (_res, _err, arg) => [
        'Orders',
        { type: 'Orders', id: arg.orderId },
        'Payments',
      ],
    }),
  }),
  overrideExisting: false,
});

export const { useGetMyOrdersQuery, useGetOrderByIdQuery, useCancelOrderMutation } = orderApi;
