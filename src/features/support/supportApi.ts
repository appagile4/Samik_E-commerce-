import { baseApi } from '@/services/api/baseApi';
import type { SupportTicket } from '@/types/api';

export interface CreateSupportTicketPayload {
  category: string;
  subject: string;
  description: string;
  orderId?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY';
  attachments?: string[];
}

export interface KnowledgeBaseFaqItem {
  _id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  category: string;
}

export const supportApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCustomerKnowledgeBase: builder.query<KnowledgeBaseFaqItem[], string | void>({
      query: (search) =>
        `/support-ops/kb/public?audience=CUSTOMER&search=${encodeURIComponent(search || '')}`,
    }),
    getMySupportTickets: builder.query<SupportTicket[], void>({
      query: () => '/support/tickets/my',
      providesTags: ['Support'],
    }),
    getSupportTicketById: builder.query<SupportTicket, string>({
      query: (ticketId) => `/support/tickets/${ticketId}`,
      providesTags: (_res, _err, ticketId) => [{ type: 'Support', id: ticketId }],
    }),
    createSupportTicket: builder.mutation<SupportTicket, CreateSupportTicketPayload>({
      query: (body) => ({
        url: '/support/tickets',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Support'],
    }),
    replySupportTicket: builder.mutation<SupportTicket, { ticketId: string; body: string }>({
      query: ({ ticketId, body }) => ({
        url: `/support/tickets/${ticketId}/reply`,
        method: 'POST',
        body: { body },
      }),
      invalidatesTags: (_res, _err, arg) => ['Support', { type: 'Support', id: arg.ticketId }],
    }),
    reopenCustomerTicket: builder.mutation<unknown, { ticketId: string; reason?: string }>({
      query: ({ ticketId, reason }) => ({
        url: `/support-ops/tickets/my/${ticketId}/reopen`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (_res, _err, arg) => ['Support', { type: 'Support', id: arg.ticketId }],
    }),
    rateCustomerTicket: builder.mutation<
      unknown,
      { ticketId: string; rating: number; comment?: string }
    >({
      query: ({ ticketId, rating, comment }) => ({
        url: `/support-ops/tickets/my/${ticketId}/csat`,
        method: 'POST',
        body: { rating, comment },
      }),
      invalidatesTags: (_res, _err, arg) => ['Support', { type: 'Support', id: arg.ticketId }],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetCustomerKnowledgeBaseQuery,
  useGetMySupportTicketsQuery,
  useGetSupportTicketByIdQuery,
  useCreateSupportTicketMutation,
  useReplySupportTicketMutation,
  useReopenCustomerTicketMutation,
  useRateCustomerTicketMutation,
} = supportApi;
