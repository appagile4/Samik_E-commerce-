import { formatUserFriendlyErrorMessage } from '@/lib/api-client';
import { sellerApi } from './sellerApi';

export function extractSupportApiError(err: unknown, fallback: string): string {
  const rtk = err as {
    status?: number;
    data?: {
      message?: string | string[];
      errors?: Array<{ field?: string; constraints?: string[] }>;
    };
    message?: string;
  };
  const payload = rtk?.data;
  const fieldMsgs = (payload?.errors ?? []).flatMap((item) => item.constraints ?? []).filter(Boolean);
  const statusCode = typeof rtk?.status === 'number' ? rtk.status : undefined;
  if (fieldMsgs.length > 0) {
    return formatUserFriendlyErrorMessage(fieldMsgs.slice(0, 3).join(' '), statusCode, fallback);
  }
  const raw = Array.isArray(payload?.message)
    ? payload.message.join(' ')
    : payload?.message || rtk?.message;
  return formatUserFriendlyErrorMessage(raw, statusCode, fallback);
}

export const ALLOWED_SUPPORT_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

export function validateSupportAttachmentFile(file: File, existingCount: number): string | null {
  if (existingCount >= 6) {
    return 'Maximum 6 attachments are allowed per ticket or message.';
  }
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_SUPPORT_ATTACHMENT_MIMES.has(mime)) {
    return `Unsupported file "${file.name}". Allowed: JPG, PNG, WebP, GIF, PDF, TXT, or CSV.`;
  }
  if (file.size > 10 * 1024 * 1024) {
    return `"${file.name}" exceeds the 10 MB attachment size limit.`;
  }
  if (/\.(exe|bat|cmd|sh|ps1|msi|js|vbs|html|htm|svg)$/i.test(file.name)) {
    return `Executable or script files cannot be attached (${file.name}).`;
  }
  return null;
}

export interface SupportDepartmentItem {
  _id: string;
  code: string;
  name: string;
  description: string;
  portalSlug: string;
  isCore: boolean;
  isActive: boolean;
  autoAssignMode: 'MANUAL' | 'ROUND_ROBIN' | 'WORKLOAD' | 'CATEGORY' | 'PRIORITY';
  categories: string[];
}

export interface SupportStaffItem {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  email: string;
  mobileNumber?: string;
  profileImage?: string;
  departmentCode: string;
  supportRole: string;
  permissions: string[];
  ticketAccessScope: 'ASSIGNED_ONLY' | 'TEAM' | 'DEPARTMENT';
  supervisorId?: string;
  teamName?: string;
  maxActiveTickets: number;
  accountStatus: 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'ARCHIVED';
  joiningDate?: string;
  internalNotes?: string;
  activeTicketCount: number;
  resolvedTicketCount: number;
  lastLoginAt?: string | null;
  lastLoginIp?: string | null;
  hasPassword?: boolean;
  canRevealPassword?: boolean;
}

export interface SupportTicketOpsItem {
  _id: string;
  ticketNumber: string;
  requesterId: string;
  requesterType: string;
  requesterRole?: string;
  departmentCode: string;
  orderId?: string | null;
  orderNumber?: string | null;
  category: string;
  subcategory?: string;
  subject: string;
  description: string;
  attachments?: string[];
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | 'EMERGENCY';
  status: string;
  assignedAgentId?: string | null;
  assignedTeam?: string | null;
  escalationLevel?: number;
  slaFirstResponseDueAt?: string | null;
  slaResolutionDueAt?: string | null;
  slaBreached?: boolean;
  resolutionSummary?: string | null;
  csatRating?: number | null;
  csatComment?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupportKnowledgeBaseItem {
  _id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  audience: 'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL';
  departmentCode?: string;
  category: string;
  tags: string[];
  steps?: string[];
  replyTemplate?: string;
  escalationCriteria?: string;
  slaHint?: string;
  isPublished?: boolean;
  viewCount?: number;
  helpfulCount?: number;
  hasVotedHelpful?: boolean;
  createdBy?: string;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupportOverviewMetrics {
  totalTickets: number;
  newTickets: number;
  openTickets: number;
  inProgress: number;
  waitingForCustomer: number;
  waitingForInternalTeam: number;
  escalatedTickets: number;
  resolvedTickets: number;
  closedTickets: number;
  reopenedTickets: number;
  overdueTickets: number;
  avgFirstResponseMinutes: number;
  avgResolutionMinutes: number;
  csatScore: number;
  slaCompliancePct: number;
  byStatus: Array<{ status: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  dailyVolume: Array<{ date: string; created: number; resolved: number }>;
  myAssignedCount?: number;
  myAssignedActive?: number;
  departmentCode?: string;
  staffProfile?: SupportStaffItem | null;
  totalEmployees?: number;
  activeEmployees?: number;
  suspendedEmployees?: number;
  pendingActivationEmployees?: number;
  unassignedTickets?: number;
  pendingInvestigations?: number;
  departmentWorkload?: Array<{
    departmentCode: string;
    total: number;
    open: number;
    escalated: number;
  }>;
  employeePerformance?: Array<{
    userId: string;
    employeeId: string;
    fullName: string;
    departmentCode: string;
    supportRole: string;
    accountStatus: string;
    activeTicketCount: number;
    maxActiveTickets: number;
    totalHandled: number;
    resolvedCount: number;
    reopenCount: number;
    avgFirstResponseMinutes: number;
    avgResolutionMinutes: number;
    slaCompliancePct: number;
    csatScore: number;
  }>;
}

const enhanced = sellerApi.enhanceEndpoints({
  addTagTypes: [
    'SupportOpsOverview',
    'SupportOpsStaff',
    'SupportOpsTickets',
    'SupportOpsMeta',
    'SupportOpsLogs',
  ],
});

export const supportOpsApi = enhanced.injectEndpoints({
  endpoints: (builder) => ({
    // Public KB & Departments
    getPublicSupportKb: builder.query<
      Array<{ _id: string; slug: string; title: string; summary: string; content: string; category: string }>,
      { audience: 'CUSTOMER' | 'SELLER' | 'DELIVERY'; search?: string; category?: string }
    >({
      query: ({ audience, search, category }) =>
        `/support-ops/kb/public?audience=${encodeURIComponent(audience)}&search=${encodeURIComponent(search || '')}&category=${encodeURIComponent(category || '')}`,
    }),
    getPublicSupportDepartments: builder.query<SupportDepartmentItem[], void>({
      query: () => '/support-ops/departments/public',
      providesTags: ['SupportOpsMeta'],
    }),

    // Requester Tickets (Customer / Seller / Delivery)
    getMySupportOpsTickets: builder.query<SupportTicketOpsItem[], void>({
      query: () => '/support-ops/tickets/my',
      providesTags: ['SupportOpsTickets'],
    }),
    getMySupportOpsTicketDetail: builder.query<
      { ticket: SupportTicketOpsItem; messages: Array<Record<string, unknown>> },
      string
    >({
      query: (id) => `/support-ops/tickets/my/${id}`,
      providesTags: ['SupportOpsTickets'],
    }),
    createMySupportOpsTicket: builder.mutation<SupportTicketOpsItem, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/tickets', method: 'POST', body }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    replyMySupportOpsTicket: builder.mutation<
      unknown,
      { ticketId: string; message: string; attachments?: Array<Record<string, unknown>> }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/tickets/my/${ticketId}/reply`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets'],
    }),
    reopenMySupportOpsTicket: builder.mutation<unknown, { ticketId: string; reason?: string }>({
      query: ({ ticketId, reason }) => ({
        url: `/support-ops/tickets/my/${ticketId}/reopen`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['SupportOpsTickets'],
    }),
    submitSupportCsat: builder.mutation<unknown, { ticketId: string; rating: number; comment?: string }>({
      query: ({ ticketId, rating, comment }) => ({
        url: `/support-ops/tickets/my/${ticketId}/csat`,
        method: 'POST',
        body: { rating, comment },
      }),
      invalidatesTags: ['SupportOpsTickets'],
    }),
    signSupportUpload: builder.mutation<
      {
        cloudName: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
        type: string;
      },
      { mimeType?: string; sizeBytes?: number } | void
    >({
      query: (body) => ({ url: '/support-ops/media/signed-upload', method: 'POST', body: body || {} }),
    }),

    // Department Support Staff Portal
    getSupportPortalOverview: builder.query<SupportOverviewMetrics, void>({
      query: () => '/support-ops/portal/overview',
      providesTags: ['SupportOpsOverview'],
    }),
    getSupportPortalTickets: builder.query<
      {
        items: SupportTicketOpsItem[];
        total: number;
        page: number;
        limit: number;
        departmentCode: string;
        scope: string;
        departmentAgents: SupportStaffItem[];
      },
      { view?: string; status?: string; priority?: string; search?: string; page?: number }
    >({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params.view) sp.set('view', params.view);
        if (params.status) sp.set('status', params.status);
        if (params.priority) sp.set('priority', params.priority);
        if (params.search) sp.set('search', params.search);
        if (params.page) sp.set('page', String(params.page));
        return `/support-ops/portal/tickets?${sp.toString()}`;
      },
      providesTags: ['SupportOpsTickets'],
    }),
    createSupportPortalTicket: builder.mutation<SupportTicketOpsItem, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/portal/tickets', method: 'POST', body }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    getSupportPortalTicketDetail: builder.query<
      {
        ticket: SupportTicketOpsItem;
        messages: Array<Record<string, unknown>>;
        internalNotes: Array<Record<string, unknown>>;
        assignments: Array<Record<string, unknown>>;
        investigations: Array<Record<string, unknown>>;
      },
      string
    >({
      query: (id) => `/support-ops/portal/tickets/${id}`,
      providesTags: ['SupportOpsTickets'],
    }),
    replySupportPortalTicket: builder.mutation<
      unknown,
      {
        ticketId: string;
        message: string;
        nextStatus?: string;
        attachments?: Array<Record<string, unknown>>;
      }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/reply`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    addSupportInternalNote: builder.mutation<
      unknown,
      { ticketId: string; note: string; attachments?: Array<Record<string, unknown>> }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/internal-note`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets'],
    }),
    assignSupportTicket: builder.mutation<
      unknown,
      { ticketId: string; agentUserId: string; reason?: string; overrideLimit?: boolean }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/assign`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    escalateSupportTicket: builder.mutation<
      unknown,
      { ticketId: string; reason: string; escalationLevel?: number; escalateToAgentId?: string }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/escalate`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    updateSupportTicketWorkflow: builder.mutation<
      unknown,
      {
        ticketId: string;
        status?: string;
        priority?: string;
        resolutionSummary?: string;
        reason?: string;
      }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/workflow`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview'],
    }),
    submitSupportInvestigation: builder.mutation<
      unknown,
      { ticketId: string; requestType: string; summary: string; metadata?: Record<string, unknown> }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/portal/tickets/${ticketId}/investigations`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets'],
    }),
    lookupSupportEntity: builder.query<Record<string, unknown>, string>({
      query: (q) => `/support-ops/portal/lookup?q=${encodeURIComponent(q)}`,
    }),
    getSupportPortalKb: builder.query<
      SupportKnowledgeBaseItem[],
      | {
          search?: string;
          category?: string;
          audience?: string;
          sort?: 'helpful' | 'popular' | 'recent';
        }
      | string
      | void
    >({
      query: (arg) => {
        if (typeof arg === 'string') {
          return `/support-ops/portal/kb${arg ? `?search=${encodeURIComponent(arg)}` : ''}`;
        }
        const sp = new URLSearchParams();
        if (arg?.search?.trim()) sp.set('search', arg.search.trim());
        if (arg?.category && arg.category !== 'ALL') sp.set('category', arg.category);
        if (arg?.audience && arg.audience !== 'ALL') sp.set('audience', arg.audience);
        if (arg?.sort) sp.set('sort', arg.sort);
        const qs = sp.toString();
        return `/support-ops/portal/kb${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['SupportOpsMeta'],
    }),
    upsertSupportPortalKb: builder.mutation<
      SupportKnowledgeBaseItem,
      {
        slug?: string;
        title: string;
        summary: string;
        content: string;
        audience: 'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL';
        departmentCode?: string;
        category?: string;
        tags?: string[];
        steps?: string[];
        replyTemplate?: string;
        escalationCriteria?: string;
        slaHint?: string;
        isPublished?: boolean;
      }
    >({
      query: (body) => ({ url: '/support-ops/portal/kb', method: 'PUT', body }),
      invalidatesTags: ['SupportOpsMeta'],
    }),
    recordSupportPortalKbView: builder.mutation<
      { _id: string; slug: string; viewCount: number; helpfulCount: number },
      string
    >({
      query: (id) => ({ url: `/support-ops/portal/kb/${encodeURIComponent(id)}/view`, method: 'POST' }),
    }),
    toggleSupportPortalKbHelpful: builder.mutation<
      {
        _id: string;
        slug: string;
        viewCount: number;
        helpfulCount: number;
        hasVotedHelpful: boolean;
      },
      string
    >({
      query: (id) => ({
        url: `/support-ops/portal/kb/${encodeURIComponent(id)}/helpful`,
        method: 'POST',
      }),
      invalidatesTags: ['SupportOpsMeta'],
    }),

    // Super Admin Support Management
    getAdminSupportOverview: builder.query<SupportOverviewMetrics, string | void>({
      query: (dept) =>
        `/support-ops/admin/overview${dept && dept !== 'ALL' ? `?departmentCode=${encodeURIComponent(dept)}` : ''}`,
      providesTags: ['SupportOpsOverview'],
    }),
    getAdminSupportStaff: builder.query<
      SupportStaffItem[],
      { departmentCode?: string; status?: string; search?: string } | void
    >({
      query: (q) => {
        const sp = new URLSearchParams();
        if (q?.departmentCode) sp.set('departmentCode', q.departmentCode);
        if (q?.status) sp.set('status', q.status);
        if (q?.search) sp.set('search', q.search);
        return `/support-ops/admin/staff?${sp.toString()}`;
      },
      providesTags: ['SupportOpsStaff'],
    }),
    createAdminSupportStaff: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/admin/staff', method: 'POST', body }),
      invalidatesTags: ['SupportOpsStaff', 'SupportOpsOverview', 'SupportOpsLogs'],
    }),
    getAdminSupportStaffDetail: builder.query<Record<string, unknown>, string>({
      query: (userId) => `/support-ops/admin/staff/${userId}`,
      providesTags: ['SupportOpsStaff', 'SupportOpsLogs'],
    }),
    updateAdminSupportStaff: builder.mutation<
      unknown,
      { userId: string; body: Record<string, unknown> }
    >({
      query: ({ userId, body }) => ({
        url: `/support-ops/admin/staff/${userId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsStaff', 'SupportOpsOverview', 'SupportOpsLogs'],
    }),
    resendSupportInvite: builder.mutation<unknown, string>({
      query: (userId) => ({
        url: `/support-ops/admin/staff/${userId}/resend-invite`,
        method: 'POST',
      }),
      invalidatesTags: ['SupportOpsStaff', 'SupportOpsLogs'],
    }),
    getAdminSupportStaffPassword: builder.query<
      {
        userId: string;
        employeeId: string;
        fullName: string;
        email: string;
        hasPassword: boolean;
        password: string | null;
        activationPending: boolean;
        accountStatus: string;
      },
      string
    >({
      query: (userId) => `/support-ops/admin/staff/${userId}/password`,
      providesTags: ['SupportOpsStaff'],
    }),
    updateAdminSupportStaffPassword: builder.mutation<
      {
        updated: boolean;
        userId: string;
        accountStatus: string;
        sessionsRevoked: boolean;
        hasPassword: boolean;
      },
      { userId: string; password: string; confirmPassword?: string; revokeSessions?: boolean }
    >({
      query: ({ userId, ...body }) => ({
        url: `/support-ops/admin/staff/${userId}/password`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsStaff', 'SupportOpsLogs'],
    }),
    getAdminSupportDepartments: builder.query<SupportDepartmentItem[], void>({
      query: () => '/support-ops/admin/departments',
      providesTags: ['SupportOpsMeta'],
    }),
    upsertAdminSupportDepartment: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/admin/departments', method: 'PUT', body }),
      invalidatesTags: ['SupportOpsMeta', 'SupportOpsLogs'],
    }),
    getAdminSupportRoles: builder.query<
      Array<{ _id: string; code: string; name: string; description: string; permissions: string[]; isActive: boolean }>,
      void
    >({
      query: () => '/support-ops/admin/roles',
      providesTags: ['SupportOpsMeta'],
    }),
    upsertAdminSupportRole: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/admin/roles', method: 'PUT', body }),
      invalidatesTags: ['SupportOpsMeta', 'SupportOpsLogs'],
    }),
    getAdminSupportPermissions: builder.query<
      Array<{ key: string; label: string; group: string; description: string }>,
      void
    >({
      query: () => '/support-ops/admin/permissions',
      providesTags: ['SupportOpsMeta'],
    }),
    getAdminSlaRules: builder.query<Array<Record<string, unknown>>, string | void>({
      query: (dept) =>
        `/support-ops/admin/sla-rules${dept ? `?departmentCode=${encodeURIComponent(dept)}` : ''}`,
      providesTags: ['SupportOpsMeta'],
    }),
    upsertAdminSlaRule: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/admin/sla-rules', method: 'PUT', body }),
      invalidatesTags: ['SupportOpsMeta', 'SupportOpsLogs'],
    }),
    getAdminSupportTickets: builder.query<
      { items: SupportTicketOpsItem[]; total: number; page: number; limit: number },
      { departmentCode?: string; status?: string; priority?: string; search?: string; page?: number }
    >({
      query: (p) => {
        const sp = new URLSearchParams();
        if (p.departmentCode) sp.set('departmentCode', p.departmentCode);
        if (p.status) sp.set('status', p.status);
        if (p.priority) sp.set('priority', p.priority);
        if (p.search) sp.set('search', p.search);
        if (p.page) sp.set('page', String(p.page));
        return `/support-ops/admin/tickets?${sp.toString()}`;
      },
      providesTags: ['SupportOpsTickets'],
    }),
    getAdminSupportTicketDetail: builder.query<Record<string, unknown>, string>({
      query: (ticketId) => `/support-ops/admin/tickets/${ticketId}`,
      providesTags: ['SupportOpsTickets'],
    }),
    overrideAssignTicket: builder.mutation<
      unknown,
      { ticketId: string; agentUserId: string; reason?: string }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/support-ops/admin/tickets/${ticketId}/assign`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview', 'SupportOpsLogs'],
    }),
    adminEscalateTicket: builder.mutation<unknown, { ticketId: string; reason: string }>({
      query: ({ ticketId, reason }) => ({
        url: `/support-ops/admin/tickets/${ticketId}/escalate`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview', 'SupportOpsLogs'],
    }),
    getAdminInvestigations: builder.query<Array<Record<string, unknown>>, string | void>({
      query: (dept) =>
        `/support-ops/admin/investigations${dept ? `?departmentCode=${encodeURIComponent(dept)}` : ''}`,
      providesTags: ['SupportOpsTickets'],
    }),
    reviewInvestigation: builder.mutation<
      unknown,
      { id: string; status: 'IN_REVIEW' | 'APPROVED' | 'REJECTED'; reviewNote?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/support-ops/admin/investigations/${id}/review`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SupportOpsTickets', 'SupportOpsOverview', 'SupportOpsLogs'],
    }),
    getAdminKb: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/support-ops/admin/kb',
      providesTags: ['SupportOpsMeta'],
    }),
    upsertAdminKb: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/support-ops/admin/kb', method: 'PUT', body }),
      invalidatesTags: ['SupportOpsMeta'],
    }),
    getAdminSupportLogs: builder.query<Array<Record<string, unknown>>, { limit?: number } | void>({
      query: (q) => `/support-ops/admin/activity-logs?limit=${q?.limit ?? 80}`,
      providesTags: ['SupportOpsLogs'],
    }),
  }),
  overrideExisting: true,
});

export const {
  useGetPublicSupportKbQuery,
  useGetPublicSupportDepartmentsQuery,
  useGetMySupportOpsTicketsQuery,
  useGetMySupportOpsTicketDetailQuery,
  useCreateMySupportOpsTicketMutation,
  useReplyMySupportOpsTicketMutation,
  useReopenMySupportOpsTicketMutation,
  useSubmitSupportCsatMutation,
  useSignSupportUploadMutation,
  useGetSupportPortalOverviewQuery,
  useGetSupportPortalTicketsQuery,
  useCreateSupportPortalTicketMutation,
  useGetSupportPortalTicketDetailQuery,
  useReplySupportPortalTicketMutation,
  useAddSupportInternalNoteMutation,
  useAssignSupportTicketMutation,
  useEscalateSupportTicketMutation,
  useUpdateSupportTicketWorkflowMutation,
  useSubmitSupportInvestigationMutation,
  useLookupSupportEntityQuery,
  useLazyLookupSupportEntityQuery,
  useGetSupportPortalKbQuery,
  useUpsertSupportPortalKbMutation,
  useRecordSupportPortalKbViewMutation,
  useToggleSupportPortalKbHelpfulMutation,
  useGetAdminSupportOverviewQuery,
  useGetAdminSupportStaffQuery,
  useCreateAdminSupportStaffMutation,
  useGetAdminSupportStaffDetailQuery,
  useUpdateAdminSupportStaffMutation,
  useResendSupportInviteMutation,
  useGetAdminSupportStaffPasswordQuery,
  useLazyGetAdminSupportStaffPasswordQuery,
  useUpdateAdminSupportStaffPasswordMutation,
  useGetAdminSupportDepartmentsQuery,
  useUpsertAdminSupportDepartmentMutation,
  useGetAdminSupportRolesQuery,
  useUpsertAdminSupportRoleMutation,
  useGetAdminSupportPermissionsQuery,
  useGetAdminSlaRulesQuery,
  useUpsertAdminSlaRuleMutation,
  useGetAdminSupportTicketsQuery,
  useGetAdminSupportTicketDetailQuery,
  useOverrideAssignTicketMutation,
  useAdminEscalateTicketMutation,
  useGetAdminInvestigationsQuery,
  useReviewInvestigationMutation,
  useGetAdminKbQuery,
  useUpsertAdminKbMutation,
  useGetAdminSupportLogsQuery,
} = supportOpsApi;
