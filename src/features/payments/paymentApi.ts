import { baseApi } from '@/services/api/baseApi';
import type { PaymentRecord } from '@/types/api';

export const paymentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyPayments: builder.query<PaymentRecord[], void>({
      query: () => '/payments/my',
      providesTags: ['Payments'],
    }),
    getPaymentById: builder.query<PaymentRecord, string>({
      query: (paymentId) => `/payments/${paymentId}`,
      providesTags: (_res, _err, paymentId) => [{ type: 'Payments', id: paymentId }],
    }),
  }),
  overrideExisting: false,
});

export const { useGetMyPaymentsQuery, useGetPaymentByIdQuery } = paymentApi;
