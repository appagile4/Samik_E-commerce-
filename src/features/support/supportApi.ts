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

export const supportApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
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
  }),
  overrideExisting: false,
});

export const {
  useGetMySupportTicketsQuery,
  useGetSupportTicketByIdQuery,
  useCreateSupportTicketMutation,
  useReplySupportTicketMutation,
} = supportApi;
