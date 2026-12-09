import { baseApi } from '@/services/api/baseApi';
import type {
  CheckoutQuoteRequest,
  CheckoutQuoteResponse,
  InitiatePaymentResponse,
  OrderRecord,
  PaymentGatewayInfo,
  PlaceOrderPayload,
  PublicPlatformSettings,
} from '@/types/api';
import { createIdempotencyKey } from '@/utils/formatters';

export const checkoutApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicSettings: builder.query<PublicPlatformSettings, void>({
      query: () => '/settings/public',
      providesTags: ['Settings'],
    }),

    getCheckoutQuote: builder.mutation<CheckoutQuoteResponse, CheckoutQuoteRequest>({
      query: (body) => ({
        url: '/checkout/quote',
        method: 'POST',
        body,
      }),
    }),

    getActivePaymentGateways: builder.query<PaymentGatewayInfo[], void>({
      query: () => '/payments/gateways/active',
      providesTags: ['Gateways'],
    }),

    placeOrder: builder.mutation<OrderRecord, PlaceOrderPayload>({
      query: (body) => {
        const key = body.idempotencyKey || createIdempotencyKey();
        return {
          url: '/orders',
          method: 'POST',
          headers: {
            'X-Idempotency-Key': key,
          },
          body: { ...body, idempotencyKey: key },
        };
      },
      invalidatesTags: ['Cart', 'Orders', 'Payments', 'Checkout'],
    }),

    initiatePayment: builder.mutation<
      InitiatePaymentResponse,
      { orderId: string; provider: string; idempotencyKey?: string }
    >({
      query: (body) => {
        const key = body.idempotencyKey || createIdempotencyKey();
        return {
          url: '/payments/initiate',
          method: 'POST',
          headers: {
            'X-Idempotency-Key': key,
          },
          body: {
            orderId: body.orderId,
            provider: body.provider,
            idempotencyKey: key,
          },
        };
      },
      invalidatesTags: ['Orders', 'Payments'],
    }),

    retryPayment: builder.mutation<
      InitiatePaymentResponse,
      { paymentId: string; provider: string; idempotencyKey?: string }
    >({
      query: ({ paymentId, provider, idempotencyKey }) => {
        const key = idempotencyKey || createIdempotencyKey();
        return {
          url: `/payments/${paymentId}/retry`,
          method: 'POST',
          headers: {
            'X-Idempotency-Key': key,
          },
          body: { provider, idempotencyKey: key },
        };
      },
      invalidatesTags: ['Orders', 'Payments'],
    }),

    verifyPayment: builder.mutation<
      { alreadyVerified?: boolean; payment?: Record<string, unknown>; status?: string },
      { paymentId: string; providerRef: string; payload?: Record<string, unknown> }
    >({
      query: (body) => ({
        url: '/payments/verify',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Orders', 'Payments', 'Cart'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetPublicSettingsQuery,
  useGetCheckoutQuoteMutation,
  useGetActivePaymentGatewaysQuery,
  usePlaceOrderMutation,
  useInitiatePaymentMutation,
  useRetryPaymentMutation,
  useVerifyPaymentMutation,
} = checkoutApi;
