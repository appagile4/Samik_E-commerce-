import { baseApi } from '@/services/api/baseApi';
import type { OrderRecord } from '@/types/api';

export interface CustomerTrackingData {
  deliveryId?: string;
  deliveryNumber?: string;
  orderId: string;
  suborderId: string;
  sellerId?: string;
  sellerName?: string;
  status: string;
  preparationStatus?: string;
  estimatedPackingMinutes?: number;
  packingReadyAt?: string;
  packingDelayReason?: string;
  partnerDisplayName?: string;
  partnerVehicleType?: string;
  partnerEstimatedArrivalAt?: string;
  partnerArrivedAtPickupAt?: string;
  waitingAtSellerMinutes?: number;
  pickupOtpVerifiedAt?: string;
  handoverStatus?: string;
  handoverConfirmedBy?: string;
  customerConfirmedAt?: string;
  handoverConfirmedAt?: string;
  handoverIssueReason?: string;
  canConfirmHandover?: boolean;
  liveLocation?: {
    lat?: number;
    lng?: number;
    latitude?: number;
    longitude?: number;
    updatedAt?: string;
  } | null;
  timeline?: {
    status: string;
    timestamp: string;
    note?: string;
  }[];
}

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
    getCustomerOrderTracking: builder.query<
      {
        orderId: string;
        shipments?: CustomerTrackingData[];
        suborders?: CustomerTrackingData[];
      },
      string
    >({
      query: (orderId) => `/deliveries/customer/orders/${orderId}/tracking`,
      providesTags: (_res, _err, orderId) => [{ type: 'Orders', id: orderId }],
    }),
    confirmDeliveryHandover: builder.mutation<
      { confirmed: boolean; status: string; handoverStatus: string },
      { suborderId: string; orderId?: string; confirmationMethod?: string; note?: string }
    >({
      query: ({ suborderId, confirmationMethod, note }) => ({
        url: `/deliveries/customer/suborders/${suborderId}/confirm-handover`,
        method: 'POST',
        body: { confirmationMethod: confirmationMethod || 'IN_APP_BUTTON', note },
      }),
      invalidatesTags: (_res, _err, arg) => [
        'Orders',
        ...(arg.orderId ? [{ type: 'Orders' as const, id: arg.orderId }] : []),
      ],
    }),
    reportDeliveryHandoverIssue: builder.mutation<
      { reported: boolean; ticketId?: string; ticketNumber?: string; handoverStatus: string },
      { suborderId: string; orderId?: string; reason: string; description: string }
    >({
      query: ({ suborderId, reason, description }) => ({
        url: `/deliveries/customer/suborders/${suborderId}/report-handover-issue`,
        method: 'POST',
        body: { reason, description },
      }),
      invalidatesTags: (_res, _err, arg) => [
        'Orders',
        ...(arg.orderId ? [{ type: 'Orders' as const, id: arg.orderId }] : []),
      ],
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

export const {
  useGetMyOrdersQuery,
  useGetOrderByIdQuery,
  useGetCustomerOrderTrackingQuery,
  useConfirmDeliveryHandoverMutation,
  useReportDeliveryHandoverIssueMutation,
  useCancelOrderMutation,
} = orderApi;
