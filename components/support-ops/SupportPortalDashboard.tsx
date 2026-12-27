'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FilePlus2,
  Headphones,
  Inbox,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Store,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { UniversalNotificationBell } from '@/components/notifications/UniversalNotificationBell';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';
import { SupportKnowledgeBaseHub } from '@/components/support-ops/SupportKnowledgeBaseHub';
import { SupportSecuritySettingsPanel } from '@/components/support-ops/SupportSecuritySettingsPanel';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { formatUserFriendlyErrorMessage } from '@/lib/api-client';
import {
  extractSupportApiError as extractSupportError,
  type SupportKnowledgeBaseItem,
  useAddSupportInternalNoteMutation,
  useAssignSupportTicketMutation,
  useCreateSupportPortalTicketMutation,
  useEscalateSupportTicketMutation,
  useGetPublicSupportDepartmentsQuery,
  useGetSupportPortalOverviewQuery,
  useGetSupportPortalTicketDetailQuery,
  useGetSupportPortalTicketsQuery,
  useLazyLookupSupportEntityQuery,
  useLookupSupportEntityQuery,
  useReplySupportPortalTicketMutation,
  useSignSupportUploadMutation,
  useSubmitSupportInvestigationMutation,
  useUpdateSupportTicketWorkflowMutation,
  validateSupportAttachmentFile,
} from '@/store/supportOpsApi';

type PortalTab =
  | 'OVERVIEW'
  | 'MY_TICKETS'
  | 'DEPARTMENT_TICKETS'
  | 'UNASSIGNED_TICKETS'
  | 'CREATE_TICKET'
  | 'ESCALATED_TICKETS'
  | 'RESOLVED_TICKETS'
  | 'LOOKUP'
  | 'KNOWLEDGE_BASE'
  | 'REPORTS'
  | 'NOTIFICATIONS'
  | 'PROFILE'
  | 'SECURITY';

interface UploadedAttachment {
  url: string;
  publicId?: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

interface LookupCustomerItem {
  userId: string;
  fullName?: string;
  email?: string;
  phone?: string;
  isActive?: boolean;
  isSuspended?: boolean;
  createdAt?: string;
}

interface LookupOrderSuborderItem {
  id: string;
  productTitle?: string;
  variantLabel?: string | null;
  quantity?: number;
  lineTotal?: string | number;
}

interface LookupOrderReturnItem {
  id: string;
  status?: string;
  resolutionType?: string;
  reason?: string;
}

interface LookupOrderSuborder {
  id: string;
  suborderNumber?: string;
  status?: string;
  items?: LookupOrderSuborderItem[];
  returnRequests?: LookupOrderReturnItem[];
}

interface LookupOrderItem {
  id: string;
  orderNumber: string;
  customerId?: string;
  status?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  finalPayableAmount?: string | number;
  currency?: string;
  placedAt?: string;
  createdAt?: string;
  addressSnapshot?: {
    fullName?: string;
    phone?: string;
    municipality?: string;
    district?: string;
  } | null;
  suborders?: LookupOrderSuborder[];
}

interface LookupTicketItem {
  _id: string;
  ticketNumber: string;
  requesterId?: string;
  orderNumber?: string | null;
  category?: string;
  subject?: string;
  priority?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface LookupSellerItem {
  vendorId: string;
  storeName?: string;
  businessName?: string;
  ownerUserId?: string;
  ownerName?: string;
  email?: string;
  phone?: string;
  district?: string;
  panNumber?: string;
  status?: string;
  kycStatus?: string;
  commissionRate?: number;
}

interface LookupDeliveryPartnerItem {
  deliveryPartnerId: string;
  userId?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  partnerCode?: string;
  vehicleType?: string;
  vehicleLabel?: string;
  vehicleRegistrationNumber?: string;
  assignedZoneName?: string;
  dutyStatus?: string;
  activeDeliveriesCount?: number;
  status?: string;
  isOnline?: boolean;
  kycStatus?: string;
}

interface LookupDeliveryJobItem {
  deliveryId: string;
  suborderId?: string;
  orderId?: string;
  status?: string;
  jobType?: string;
  assignedPartnerId?: string;
  customerName?: string;
  sellerName?: string;
  pickupAddress?: string;
  dropAddress?: string;
  codAmountToCollect?: string | number;
  createdAt?: string;
}

interface SupportLookupResult {
  departmentCode?: string;
  query?: string;
  customers?: LookupCustomerItem[];
  orders?: { sqlAvailable?: boolean; items?: LookupOrderItem[] } | null;
  tickets?: LookupTicketItem[];
  sellers?: LookupSellerItem[];
  deliveryPartners?: LookupDeliveryPartnerItem[];
  deliveries?: LookupDeliveryJobItem[];
}

type CreateTicketFieldKey =
  | 'subject'
  | 'category'
  | 'customCategory'
  | 'priority'
  | 'orderNumber'
  | 'relatedUserId'
  | 'assignTo'
  | 'description'
  | 'attachments';

const DEFAULT_DEPARTMENT_CATEGORIES: Record<
  'CUSTOMER_SUPPORT' | 'SELLER_SUPPORT' | 'DELIVERY_SUPPORT',
  string[]
> = {
  CUSTOMER_SUPPORT: [
    'ORDER_ISSUE',
    'PAYMENT_FAILURE',
    'REFUND_STATUS',
    'RETURN_REPLACEMENT',
    'DELIVERY_DELAY',
    'PRODUCT_COMPLAINT',
    'COUPON_DISCOUNT',
    'WALLET_TRANSACTION',
    'ACCOUNT_PROFILE',
    'APP_TECHNICAL',
    'LOGIN_REGISTRATION',
    'GENERAL',
  ],
  SELLER_SUPPORT: [
    'SELLER_ONBOARDING',
    'KYC_VERIFICATION',
    'PRODUCT_LISTING',
    'PRODUCT_MODERATION',
    'INVENTORY_STOCK',
    'SELLER_ORDERS',
    'COMMISSION_QUERY',
    'WALLET_SETTLEMENT',
    'WITHDRAWAL_PAYOUT',
    'RETURN_DISPUTE',
    'ACCOUNT_RESTRICTION',
    'AD_CAMPAIGN',
    'GENERAL',
  ],
  DELIVERY_SUPPORT: [
    'RIDER_REGISTRATION',
    'KYC_DOCUMENTS',
    'ACCOUNT_ACTIVATION',
    'ORDER_ASSIGNMENT',
    'PICKUP_DELIVERY',
    'NAVIGATION_LOCATION',
    'EARNINGS_WALLET',
    'PAYOUT_QUERY',
    'INCENTIVE_BONUS',
    'PENALTY_DISPUTE',
    'CANCELLATION_DISPUTE',
    'APP_TECHNICAL',
    'GENERAL',
  ],
};

function extractSupportFieldErrors(err: unknown): Partial<Record<CreateTicketFieldKey, string>> {
  const errors = (
    err as { data?: { errors?: Array<{ field?: string; constraints?: string[] }> } }
  )?.data?.errors;
  const mapped: Partial<Record<CreateTicketFieldKey, string>> = {};
  if (!Array.isArray(errors)) return mapped;
  for (const item of errors) {
    const first = item.constraints?.[0];
    if (!first) continue;
    const friendly = formatUserFriendlyErrorMessage(first);
    if (item.field === 'subject') mapped.subject = friendly;
    else if (item.field === 'category') mapped.category = friendly;
    else if (item.field === 'priority') mapped.priority = friendly;
    else if (item.field === 'orderNumber') mapped.orderNumber = friendly;
    else if (item.field === 'relatedUserId') mapped.relatedUserId = friendly;
    else if (item.field === 'assignToAgentId') mapped.assignTo = friendly;
    else if (item.field === 'description') mapped.description = friendly;
    else if (item.field === 'attachments') mapped.attachments = friendly;
  }
  return mapped;
}

export function SupportPortalDashboard({
  departmentCode,
}: {
  departmentCode: 'CUSTOMER_SUPPORT' | 'SELLER_SUPPORT' | 'DELIVERY_SUPPORT';
}) {
  const { user, logout, notifications } = useAppContext();
  const perms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);
  const hasPerm = (p: string) => perms.has(p);

  const [tab, setTab] = useState<PortalTab>('OVERVIEW');
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const reqTab = new URLSearchParams(window.location.search).get('tab')?.toUpperCase();
      if (reqTab === 'NOTIFICATIONS') {
        setTab('NOTIFICATIONS');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  // Create Ticket state
  const defaultCategory =
    departmentCode === 'SELLER_SUPPORT'
      ? 'WALLET_SETTLEMENT'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'PICKUP_DELIVERY'
        : 'ORDER_ISSUE';
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState(defaultCategory);
  const [newCustomCategory, setNewCustomCategory] = useState('');
  const [newPriority, setNewPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [newRelatedUserId, setNewRelatedUserId] = useState('');
  const [newOrderNumber, setNewOrderNumber] = useState('');
  const [newAssignTo, setNewAssignTo] = useState('SELF');
  const [newDesc, setNewDesc] = useState('');
  const [newTicketAttachments, setNewTicketAttachments] = useState<UploadedAttachment[]>([]);
  const [createFormErr, setCreateFormErr] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Partial<Record<CreateTicketFieldKey, string>>
  >({});
  const [lastCreatedBanner, setLastCreatedBanner] = useState<{
    id: string;
    ticketNumber: string;
  } | null>(null);
  const [inlineLookupQuery, setInlineLookupQuery] = useState('');
  const [inlineLookupErr, setInlineLookupErr] = useState<string | null>(null);
  const [showInlineLookup, setShowInlineLookup] = useState(false);

  // Reply / Note / Investigation state & inline feedback
  const [replyText, setReplyText] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<UploadedAttachment[]>([]);
  const [replyFeedback, setReplyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [internalNoteText, setInternalNoteText] = useState('');
  const [noteFeedback, setNoteFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [transferAgentId, setTransferAgentId] = useState('');
  const [transferReason] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [assignEscalateFeedback, setAssignEscalateFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [workflowFeedback, setWorkflowFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [invType, setInvType] = useState(
    departmentCode === 'SELLER_SUPPORT'
      ? 'SETTLEMENT_INVESTIGATION'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'PENALTY_REVIEW'
        : 'REFUND_APPROVAL',
  );
  const [invSummary, setInvSummary] = useState('');
  const [invFeedback, setInvFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Lookup
  const [lookupTerm, setLookupTerm] = useState('');
  const [submittedLookup, setSubmittedLookup] = useState('');
  const [lookupValidationErr, setLookupValidationErr] = useState<string | null>(null);

  const viewParam =
    tab === 'MY_TICKETS'
      ? 'MY'
      : tab === 'UNASSIGNED_TICKETS'
        ? 'UNASSIGNED'
        : tab === 'ESCALATED_TICKETS'
          ? 'ESCALATED'
          : tab === 'RESOLVED_TICKETS'
            ? 'RESOLVED'
            : 'DEPARTMENT';

  const overviewQuery = useGetSupportPortalOverviewQuery(undefined, { pollingInterval: 30_000 });
  const ticketsQuery = useGetSupportPortalTicketsQuery(
    {
      view: viewParam,
      priority: priorityFilter === 'ALL' ? undefined : priorityFilter,
      search: searchTerm || undefined,
    },
    { pollingInterval: 20_000 },
  );
  const detailQuery = useGetSupportPortalTicketDetailQuery(selectedTicketId || '', {
    skip: !selectedTicketId,
    pollingInterval: 12_000,
  });
  const lookupQuery = useLookupSupportEntityQuery(submittedLookup, {
    skip: !submittedLookup.trim() || tab !== 'LOOKUP',
  });
  const departmentsQuery = useGetPublicSupportDepartmentsQuery();
  const [triggerInlineLookup, inlineLookupState] = useLazyLookupSupportEntityQuery();

  const [createTicket, createState] = useCreateSupportPortalTicketMutation();
  const [replyTicket, replyState] = useReplySupportPortalTicketMutation();
  const [addNote, noteState] = useAddSupportInternalNoteMutation();
  const [assignTicket, assignState] = useAssignSupportTicketMutation();
  const [escalateTicket, escalateState] = useEscalateSupportTicketMutation();
  const [updateWorkflow, workflowState] = useUpdateSupportTicketWorkflowMutation();
  const [submitInvestigation, invState] = useSubmitSupportInvestigationMutation();
  const [signUpload] = useSignSupportUploadMutation();

  const notify = (text: string, type: 'info' | 'error' = 'info') => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const deptLabel =
    departmentCode === 'SELLER_SUPPORT'
      ? 'Seller Support Portal'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'Delivery Partner Support Portal'
        : 'Customer Support Portal';

  const lookupLabel =
    departmentCode === 'SELLER_SUPPORT'
      ? 'Seller Lookup'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'Delivery Partner Lookup'
        : 'Customer Lookup';

  const canSeeDepartment =
    hasPerm('support.tickets.view_department') ||
    hasPerm('support.tickets.view_team') ||
    user?.ticketAccessScope !== 'ASSIGNED_ONLY';

  const canSeeLookup =
    (departmentCode === 'CUSTOMER_SUPPORT' &&
      (hasPerm('support.customer.view_profile') || hasPerm('support.customer.view_orders'))) ||
    (departmentCode === 'SELLER_SUPPORT' &&
      (hasPerm('support.seller.view_profile') ||
        hasPerm('support.seller.view_kyc') ||
        hasPerm('support.seller.view_orders'))) ||
    (departmentCode === 'DELIVERY_SUPPORT' &&
      (hasPerm('support.delivery.view_profile') ||
        hasPerm('support.delivery.view_kyc') ||
        hasPerm('support.delivery.view_deliveries')));

  const sidebarItems: Array<{
    key: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { key: 'OVERVIEW', label: 'Overview', icon: BarChart3, visible: true },
    { key: 'MY_TICKETS', label: 'My Tickets', icon: Inbox, visible: true },
    { key: 'DEPARTMENT_TICKETS', label: 'Department Tickets', icon: ClipboardList, visible: canSeeDepartment },
    { key: 'UNASSIGNED_TICKETS', label: 'Unassigned Queue', icon: Users, visible: canSeeDepartment },
    { key: 'CREATE_TICKET', label: 'Create Ticket', icon: FilePlus2, visible: hasPerm('support.tickets.create') },
    { key: 'ESCALATED_TICKETS', label: 'Escalated Tickets', icon: AlertTriangle, visible: true },
    { key: 'RESOLVED_TICKETS', label: 'Resolved Tickets', icon: CheckCircle2, visible: true },
    { key: 'LOOKUP', label: lookupLabel, icon: Search, visible: canSeeLookup },
    { key: 'KNOWLEDGE_BASE', label: 'Knowledge Base', icon: BookOpen, visible: true },
    { key: 'REPORTS', label: 'Reports & Export', icon: Download, visible: hasPerm('support.analytics.view') || hasPerm('support.reports.export') },
    { key: 'NOTIFICATIONS', label: 'Notifications', icon: Bell, visible: true },
    { key: 'PROFILE', label: 'My Profile', icon: User, visible: true },
    { key: 'SECURITY', label: 'Security Settings', icon: KeyRound, visible: true },
  ];

  const availableCategories = useMemo(() => {
    const apiCats =
      departmentsQuery.data?.find((d) => d.code === departmentCode)?.categories ?? [];
    const fallbackCats = DEFAULT_DEPARTMENT_CATEGORIES[departmentCode] ?? [];
    return Array.from(new Set([...apiCats, ...fallbackCats]));
  }, [departmentsQuery.data, departmentCode]);

  const clearCreateFieldError = (field: CreateTicketFieldKey) => {
    setCreateFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (createFormErr) setCreateFormErr(null);
  };

  const resetCreateTicketForm = () => {
    setNewSubject('');
    setNewDesc('');
    setNewRelatedUserId('');
    setNewOrderNumber('');
    setNewCategory(defaultCategory);
    setNewCustomCategory('');
    setNewPriority('MEDIUM');
    setNewAssignTo('SELF');
    setNewTicketAttachments([]);
    setCreateFormErr(null);
    setCreateFieldErrors({});
  };

  const handleFileUpload = async (file: File, target: 'reply' | 'create' = 'reply') => {
    const currentList = target === 'create' ? newTicketAttachments : replyAttachments;
    const validationErr = validateSupportAttachmentFile(file, currentList.length);
    if (validationErr) {
      if (target === 'create') {
        setCreateFieldErrors((prev) => ({ ...prev, attachments: validationErr }));
      } else {
        setReplyFeedback({ type: 'err', text: validationErr });
      }
      notify(validationErr, 'error');
      return;
    }
    const mime = (file.type || '').toLowerCase();
    try {
      const signed = await signUpload({ mimeType: file.type, sizeBytes: file.size }).unwrap();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signed.apiKey);
      fd.append('timestamp', String(signed.timestamp));
      fd.append('signature', signed.signature);
      fd.append('folder', signed.folder);
      fd.append('type', signed.type);
      const up = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/auto/upload`, {
        method: 'POST',
        body: fd,
      });
      const json = (await up.json()) as {
        secure_url?: string;
        public_id?: string;
        error?: { message?: string };
      };
      if (!json.secure_url) {
        throw new Error(json.error?.message || 'File upload service could not save this file.');
      }
      const nextAtt: UploadedAttachment = {
        url: json.secure_url,
        publicId: json.public_id,
        name: file.name,
        mimeType: mime || 'application/octet-stream',
        sizeBytes: file.size,
      };
      if (target === 'create') {
        setNewTicketAttachments((prev) => [...prev, nextAtt]);
        clearCreateFieldError('attachments');
      } else {
        setReplyAttachments((prev) => [...prev, nextAtt]);
        if (replyFeedback?.type === 'err') setReplyFeedback(null);
      }
      notify(`Uploaded ${file.name}`);
    } catch (err) {
      const msg = extractSupportError(err, 'Unable to upload attachment right now.');
      if (target === 'create') {
        setCreateFieldErrors((prev) => ({ ...prev, attachments: msg }));
      } else {
        setReplyFeedback({ type: 'err', text: msg });
      }
      notify(msg, 'error');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFormErr(null);
    setLastCreatedBanner(null);

    const nextErrors: Partial<Record<CreateTicketFieldKey, string>> = {};
    const cleanSubject = newSubject.trim();
    const cleanDesc = newDesc.trim();
    const cleanOrder = newOrderNumber.trim().toUpperCase();
    const cleanRelatedUser = newRelatedUserId.trim();
    const resolvedCategory =
      newCategory === 'OTHER' ? newCustomCategory.trim().toUpperCase() : newCategory.trim().toUpperCase();

    if (!cleanSubject) {
      nextErrors.subject = 'Please enter a clear ticket subject.';
    } else if (cleanSubject.length < 4) {
      nextErrors.subject = 'Ticket subject must be at least 4 characters long (excluding spaces).';
    } else if (cleanSubject.length > 160) {
      nextErrors.subject = 'Ticket subject cannot exceed 160 characters.';
    }

    if (!newCategory) {
      nextErrors.category = 'Please choose a ticket category.';
    } else if (newCategory === 'OTHER') {
      if (!resolvedCategory) {
        nextErrors.customCategory = 'Please enter a custom category name.';
      } else if (!/^[A-Z0-9_ -]{2,60}$/.test(resolvedCategory)) {
        nextErrors.customCategory =
          'Custom category must be 2–60 letters, numbers, spaces, hyphens, or underscores.';
      }
    }

    if (cleanOrder && !/^[A-Z0-9-]{4,40}$/.test(cleanOrder)) {
      nextErrors.orderNumber =
        'Order number must be 4–40 characters using letters, numbers, or hyphens (e.g. SHP-1001).';
    }

    if (cleanRelatedUser) {
      const isObjId = /^[a-f0-9]{24}$/i.test(cleanRelatedUser);
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanRelatedUser);
      const isPartnerCode =
        departmentCode === 'DELIVERY_SUPPORT' && /^DLV-[A-Z0-9-]+$/i.test(cleanRelatedUser);
      if (!isObjId && !isEmail && !isPartnerCode) {
        nextErrors.relatedUserId =
          departmentCode === 'SELLER_SUPPORT'
            ? 'Enter a valid 24-character Seller/Vendor ID or email address, or use Find User / Order.'
            : departmentCode === 'DELIVERY_SUPPORT'
              ? 'Enter a valid 24-character Rider/Partner ID, DLV code, or email address.'
              : 'Enter a valid 24-character User ID or email address, or use Lookup to pick a user.';
      }
    }

    if (!cleanDesc) {
      nextErrors.description = 'Please describe the issue before creating a ticket.';
    } else if (cleanDesc.length < 5) {
      nextErrors.description = 'Issue description must be at least 5 characters long (excluding spaces).';
    } else if (cleanDesc.length > 4000) {
      nextErrors.description = 'Description cannot exceed 4000 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setCreateFieldErrors(nextErrors);
      setCreateFormErr('Please fix the highlighted fields below before submitting.');
      return;
    }

    setCreateFieldErrors({});
    try {
      const created = await createTicket({
        subject: cleanSubject,
        description: cleanDesc,
        category: resolvedCategory,
        priority: newPriority,
        relatedUserId: cleanRelatedUser || undefined,
        orderNumber: cleanOrder || undefined,
        assignToAgentId: newAssignTo || 'SELF',
        attachments: newTicketAttachments.length > 0 ? newTicketAttachments : undefined,
      }).unwrap();

      resetCreateTicketForm();
      setLastCreatedBanner({ id: created._id, ticketNumber: created.ticketNumber });
      setSelectedTicketId(created._id);
      if (created.assignedAgentId === user?.id) {
        setTab('MY_TICKETS');
      } else if (!created.assignedAgentId && canSeeDepartment) {
        setTab('UNASSIGNED_TICKETS');
      } else if (canSeeDepartment) {
        setTab('DEPARTMENT_TICKETS');
      }
      void ticketsQuery.refetch();
      notify(`Ticket ${created.ticketNumber} created.`);
    } catch (err) {
      const msg = extractSupportError(err, 'Unable to create support ticket right now.');
      const serverFields = extractSupportFieldErrors(err);
      if (Object.keys(serverFields).length > 0) {
        setCreateFieldErrors(serverFields);
      }
      setCreateFormErr(msg);
      notify(msg, 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const tokens = window.localStorage.getItem('shopixo_auth_tokens');
      const parsed = tokens ? (JSON.parse(tokens) as { accessToken?: string }) : null;
      const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
      const res = await fetch(`${base}/support-ops/portal/reports/export`, {
        headers: parsed?.accessToken ? { Authorization: `Bearer ${parsed.accessToken}` } : {},
      });
      if (!res.ok) throw new Error('Export unauthorized or unavailable');
      const csv = await res.text();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shopixo-${departmentCode.toLowerCase()}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'CSV export failed', 'error');
    }
  };

  const ov = overviewQuery.data;
  const tickets = ticketsQuery.data?.items ?? [];
  const agents = ticketsQuery.data?.departmentAgents ?? [];
  const detail = detailQuery.data;

  const isQueueTab = [
    'MY_TICKETS',
    'DEPARTMENT_TICKETS',
    'UNASSIGNED_TICKETS',
    'ESCALATED_TICKETS',
    'RESOLVED_TICKETS',
  ].includes(tab);

  const deptIcon =
    departmentCode === 'SELLER_SUPPORT' ? (
      <Store className="h-5 w-5" />
    ) : departmentCode === 'DELIVERY_SUPPORT' ? (
      <Truck className="h-5 w-5" />
    ) : (
      <Headphones className="h-5 w-5" />
    );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white px-4 lg:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenu((v) => !v)}
            className="lg:hidden rounded-lg p-2 text-[#475569] hover:bg-[#F1F5F9]"
          >
            {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0049C9] text-white">
            {deptIcon}
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#0F172A]">{deptLabel}</p>
            <p className="text-[11px] text-[#64748B]">
              {user?.fullName} • {user?.employeeId || 'EMP'} • {user?.supportRole || 'AGENT'} • Scope:{' '}
              {user?.ticketAccessScope || 'DEPARTMENT'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          {toast && (
            <div
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={
                toast.type === 'error'
                  ? 'rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700'
                  : 'rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1D4ED8]'
              }
            >
              {toast.text}
            </div>
          )}
          <UniversalNotificationBell
            onOpenCenter={() => setTab('NOTIFICATIONS')}
            label={notifications.length > 0 ? 'Alerts' : 'Alerts'}
          />
          <Button size="sm" variant="danger" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" /> Sign Out
          </Button>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenu ? 'fixed inset-y-16 left-0 z-20 block' : 'hidden'
          } lg:block w-64 shrink-0 border-r border-[#E2E8F0] bg-white p-3 space-y-1`}
        >
          {sidebarItems
            .filter((i) => i.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTab(item.key);
                    setMobileMenu(false);
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#EFF6FF] text-[#0049C9]'
                      : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 p-4 lg:p-6 space-y-5 overflow-x-hidden">
          {tab === 'OVERVIEW' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-3">
                {[
                  ['Assigned to Me', ov?.myAssignedCount ?? 0, 'text-[#0049C9]'],
                  ['New Tickets', ov?.newTickets ?? 0, 'text-[#0284C7]'],
                  ['Open / Assigned', ov?.openTickets ?? 0, 'text-[#2563EB]'],
                  ['In Progress', ov?.inProgress ?? 0, 'text-[#7C3AED]'],
                  ['Waiting User', ov?.waitingForCustomer ?? 0, 'text-[#D97706]'],
                  ['Waiting Internal', ov?.waitingForInternalTeam ?? 0, 'text-[#EA580C]'],
                  ['Escalated', ov?.escalatedTickets ?? 0, 'text-[#DC2626]'],
                  ['Resolved', ov?.resolvedTickets ?? 0, 'text-[#059669]'],
                  ['Closed', ov?.closedTickets ?? 0, 'text-[#475569]'],
                  ['Overdue SLA', ov?.overdueTickets ?? 0, 'text-[#B91C1C]'],
                  ['Avg First Resp', `${ov?.avgFirstResponseMinutes ?? 0}m`, 'text-[#0F172A]'],
                  ['CSAT Score', `${ov?.csatScore ?? 0}/5`, 'text-[#047857]'],
                ].map(([label, val, tone]) => (
                  <Card key={String(label)}>
                    <CardBody className="p-3.5">
                      <p className="text-[11px] font-semibold text-[#64748B]">{label}</p>
                      <p className={`mt-1 text-xl font-black ${tone}`}>{val}</p>
                    </CardBody>
                  </Card>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                  <CardHeader
                    title="Tickets by Status"
                    subtitle={`Live workload distribution • SLA compliance ${ov?.slaCompliancePct ?? 100}%`}
                  />
                  <CardBody className="space-y-2.5">
                    {(ov?.byStatus ?? []).length === 0 ? (
                      <p className="text-xs text-[#64748B]">No ticket metrics recorded yet.</p>
                    ) : (
                      (ov?.byStatus ?? []).map((row) => {
                        const pct = ov?.totalTickets
                          ? Math.round((row.count / ov.totalTickets) * 100)
                          : 0;
                        return (
                          <div key={row.status} className="space-y-1">
                            <div className="flex justify-between text-xs font-semibold">
                              <span>{row.status}</span>
                              <span>
                                {row.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#0049C9]"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title="Tickets by Category & Daily Volume"
                    subtitle={`Avg resolution time: ${ov?.avgResolutionMinutes ?? 0} mins`}
                  />
                  <CardBody className="space-y-3">
                    {(ov?.byCategory ?? []).slice(0, 6).map((row) => (
                      <div key={row.category} className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#334155]">{row.category}</span>
                        <Badge tone="blue">{row.count}</Badge>
                      </div>
                    ))}
                    <div className="pt-2 border-t border-[#E2E8F0]">
                      <p className="text-[11px] font-bold text-[#64748B] mb-2">
                        Recent 7-Day Activity
                      </p>
                      <div className="flex items-end gap-2 h-24">
                        {(ov?.dailyVolume ?? []).slice(-7).map((d) => (
                          <div key={d.date} className="flex-1 flex flex-col items-center gap-1">
                            <div
                              className="w-full rounded-t bg-[#2563EB]/80"
                              style={{ height: `${Math.min(72, Math.max(8, d.created * 12))}px` }}
                              title={`${d.date}: ${d.created} created, ${d.resolved} resolved`}
                            />
                            <span className="text-[10px] text-[#64748B]">{d.date.slice(5)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardBody>
                </Card>
              </div>
            </div>
          )}

          {isQueueTab && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Ticket Queue List */}
              <div className="xl:col-span-5 space-y-3">
                <Card>
                  <CardBody className="p-3.5 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search Ticket #, subject, order..."
                        className="flex-1 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                      />
                      <select
                        value={priorityFilter}
                        onChange={(e) => setPriorityFilter(e.target.value)}
                        className="rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-xs font-semibold"
                      >
                        <option value="ALL">All Priority</option>
                        <option value="URGENT">URGENT</option>
                        <option value="HIGH">HIGH</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="LOW">LOW</option>
                      </select>
                    </div>

                    <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-1">
                      {ticketsQuery.isLoading ? (
                        <p className="py-8 text-center text-xs text-[#64748B]">Loading tickets...</p>
                      ) : tickets.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[#64748B]">
                          No tickets match this queue filter.
                        </p>
                      ) : (
                        tickets.map((t) => (
                          <button
                            key={t._id}
                            type="button"
                            onClick={() => {
                              setSelectedTicketId(t._id);
                              setReplyFeedback(null);
                              setNoteFeedback(null);
                              setWorkflowFeedback(null);
                              setAssignEscalateFeedback(null);
                              setInvFeedback(null);
                            }}
                            className={`w-full text-left rounded-xl border p-3 transition ${
                              selectedTicketId === t._id
                                ? 'border-[#0049C9] bg-[#EFF6FF]/60'
                                : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold text-[#0049C9]">
                                {t.ticketNumber}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {t.slaBreached && <Badge tone="danger">SLA OVERDUE</Badge>}
                                <Badge tone={t.priority === 'URGENT' ? 'danger' : 'blue'}>
                                  {t.priority}
                                </Badge>
                              </div>
                            </div>
                            <p className="mt-1 text-xs font-bold text-[#0F172A] line-clamp-1">
                              {t.subject}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#64748B]">
                              <span>{t.category}</span>
                              <span>{t.status}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </CardBody>
                </Card>
              </div>

              {/* Ticket Workspace Detail */}
              <div className="xl:col-span-7">
                {!selectedTicketId || !detail ? (
                  <Card>
                    <CardBody className="py-20 text-center space-y-2">
                      <Headphones className="mx-auto h-9 w-9 text-[#94A3B8]" />
                      <p className="text-sm font-bold text-[#0F172A]">Select a Ticket to Work On</p>
                      <p className="text-xs text-[#64748B]">
                        Inspect conversation threads, private internal notes, SLA deadlines &amp; workflow actions.
                      </p>
                    </CardBody>
                  </Card>
                ) : (
                  <Card>
                    <CardHeader
                      title={`${detail.ticket.ticketNumber} — ${detail.ticket.subject}`}
                      subtitle={`Department: ${detail.ticket.departmentCode} • Status: ${detail.ticket.status} • Priority: ${detail.ticket.priority}`}
                    />
                    <CardBody className="space-y-4">
                      {/* Conversation Thread */}
                      <div className="space-y-2 max-h-72 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        {detail.messages.map((m, i) => {
                          const msg = m as {
                            _id?: string;
                            senderName?: string;
                            senderRole?: string;
                            messageType?: string;
                            body?: string;
                            createdAt?: string;
                            attachments?: Array<{ url: string; name: string }>;
                          };
                          return (
                            <div
                              key={msg._id || i}
                              className={`rounded-lg p-2.5 text-xs ${
                                msg.messageType === 'SYSTEM_EVENT'
                                  ? 'bg-[#EEF2FF] text-[#3730A3] italic'
                                  : msg.messageType === 'AGENT_REPLY'
                                    ? 'bg-[#DBEAFE] text-[#0F172A] ml-6'
                                    : 'bg-white border border-[#E2E8F0] mr-6'
                              }`}
                            >
                              <div className="flex justify-between text-[10px] font-bold text-[#475569] mb-1">
                                <span>
                                  {msg.senderName} ({msg.senderRole})
                                </span>
                                <span>
                                  {msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ''}
                                </span>
                              </div>
                              <p className="whitespace-pre-wrap">{msg.body}</p>
                              {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {msg.attachments.map((att, idx) => (
                                    <a
                                      key={idx}
                                      href={att.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded border bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0049C9]"
                                    >
                                      <Paperclip className="h-3 w-3" /> {att.name}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Public Reply Form */}
                      {hasPerm('support.tickets.reply') && (
                        <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="block text-xs font-bold text-[#0F172A]">
                              Public Reply (Visible to Requester)
                            </label>
                            <span className="text-[11px] tabular-nums text-[#64748B]">
                              {replyText.trim().length}/4000
                            </span>
                          </div>
                          {replyFeedback && (
                            <p
                              role={replyFeedback.type === 'err' ? 'alert' : 'status'}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                                replyFeedback.type === 'err'
                                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                  : 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                              }`}
                            >
                              {replyFeedback.text}
                            </p>
                          )}
                          <textarea
                            rows={3}
                            maxLength={4000}
                            value={replyText}
                            onChange={(e) => {
                              setReplyText(e.target.value);
                              if (replyFeedback) setReplyFeedback(null);
                            }}
                            placeholder="Write helpful resolution message..."
                            className="w-full rounded-xl border border-[#CBD5E1] p-2.5 text-xs outline-none focus:border-[#0049C9]"
                          />
                          {replyAttachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {replyAttachments.map((att, idx) => (
                                <span
                                  key={`${att.url}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]"
                                >
                                  <Paperclip className="h-3 w-3 text-[#0049C9]" />
                                  {att.name}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${att.name}`}
                                    onClick={() =>
                                      setReplyAttachments((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {hasPerm('support.tickets.upload') && (
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold hover:bg-[#F1F5F9]">
                                <Paperclip className="h-3.5 w-3.5" /> Attach File ({replyAttachments.length}/6)
                                <input
                                  type="file"
                                  className="hidden"
                                  accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.csv"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.currentTarget.value = '';
                                    if (f) void handleFileUpload(f, 'reply');
                                  }}
                                />
                              </label>
                            )}
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={replyState.isLoading}
                              onClick={async () => {
                                if (replyText.trim().length < 2 && replyAttachments.length === 0) {
                                  setReplyFeedback({
                                    type: 'err',
                                    text: 'Please write a reply message (at least 2 characters) or attach a file.',
                                  });
                                  return;
                                }
                                setReplyFeedback(null);
                                try {
                                  await replyTicket({
                                    ticketId: detail.ticket._id,
                                    message: replyText.trim() || 'Shared supporting attachment.',
                                    attachments: replyAttachments as unknown as Array<
                                      Record<string, unknown>
                                    >,
                                  }).unwrap();
                                  setReplyText('');
                                  setReplyAttachments([]);
                                  setReplyFeedback({ type: 'ok', text: 'Public reply sent to requester.' });
                                  notify('Public reply sent.');
                                } catch (err) {
                                  const msg = extractSupportError(err, 'Unable to send reply.');
                                  setReplyFeedback({ type: 'err', text: msg });
                                  notify(msg, 'error');
                                }
                              }}
                            >
                              <Send className="h-3.5 w-3.5" />{' '}
                              {replyState.isLoading ? 'Sending...' : 'Send Reply'}
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Private Internal Notes */}
                      <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 space-y-2">
                        <p className="text-xs font-extrabold text-[#92400E] flex items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5" /> Private Internal Staff Notes (Hidden from Users)
                        </p>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {detail.internalNotes.map((n, i) => {
                            const note = n as { _id?: string; authorName?: string; note?: string; createdAt?: string };
                            return (
                              <div key={note._id || i} className="rounded bg-white/85 p-2 text-xs space-y-0.5">
                                <div className="flex items-center justify-between gap-2 text-[10px] text-[#78350F]/80">
                                  <span className="font-bold text-[#78350F]">{note.authorName}</span>
                                  {note.createdAt && (
                                    <span>{new Date(note.createdAt).toLocaleString()}</span>
                                  )}
                                </div>
                                <p className="text-[#1E293B]">{note.note}</p>
                              </div>
                            );
                          })}
                        </div>
                        {noteFeedback && (
                          <p
                            role={noteFeedback.type === 'err' ? 'alert' : 'status'}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              noteFeedback.type === 'err'
                                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                : 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                            }`}
                          >
                            {noteFeedback.text}
                          </p>
                        )}
                        {hasPerm('support.tickets.internal_note') && (
                          <div className="flex gap-2">
                            <input
                              value={internalNoteText}
                              onChange={(e) => {
                                setInternalNoteText(e.target.value);
                                if (noteFeedback) setNoteFeedback(null);
                              }}
                              placeholder="Add private staff-only note..."
                              className="flex-1 rounded-xl border border-[#FCD34D] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#D97706]"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={noteState.isLoading}
                              onClick={async () => {
                                if (internalNoteText.trim().length < 2) {
                                  setNoteFeedback({
                                    type: 'err',
                                    text: 'Please enter an internal note (at least 2 characters).',
                                  });
                                  return;
                                }
                                setNoteFeedback(null);
                                try {
                                  await addNote({
                                    ticketId: detail.ticket._id,
                                    note: internalNoteText.trim(),
                                  }).unwrap();
                                  setInternalNoteText('');
                                  setNoteFeedback({ type: 'ok', text: 'Private internal note saved.' });
                                  notify('Private internal note added.');
                                } catch (err) {
                                  const msg = extractSupportError(err, 'Unable to add internal note.');
                                  setNoteFeedback({ type: 'err', text: msg });
                                  notify(msg, 'error');
                                }
                              }}
                            >
                              {noteState.isLoading ? 'Saving...' : 'Add Note'}
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Workflow Controls */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2">
                          <p className="text-xs font-bold text-[#0F172A]">Status &amp; Resolution</p>
                          {workflowFeedback && (
                            <p
                              role={workflowFeedback.type === 'err' ? 'alert' : 'status'}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                workflowFeedback.type === 'err'
                                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                  : 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                              }`}
                            >
                              {workflowFeedback.text}
                            </p>
                          )}
                          <input
                            value={resolutionText}
                            onChange={(e) => {
                              setResolutionText(e.target.value);
                              if (workflowFeedback) setWorkflowFeedback(null);
                            }}
                            placeholder="Resolution notes / summary (optional for in-progress)..."
                            className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs outline-none focus:border-[#0049C9]"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              ['IN_PROGRESS', 'In Progress'],
                              ['WAITING_FOR_INTERNAL_TEAM', 'Waiting Internal'],
                              ['RESOLVED', 'Resolved'],
                            ].map(([st, label]) => (
                              <Button
                                key={st}
                                size="sm"
                                variant="outline"
                                disabled={workflowState.isLoading}
                                onClick={async () => {
                                  if (st === 'RESOLVED' && resolutionText.trim().length < 3) {
                                    setWorkflowFeedback({
                                      type: 'err',
                                      text: 'Please add a brief resolution summary (min 3 characters) before marking Resolved.',
                                    });
                                    return;
                                  }
                                  setWorkflowFeedback(null);
                                  try {
                                    await updateWorkflow({
                                      ticketId: detail.ticket._id,
                                      status: st,
                                      resolutionSummary: resolutionText.trim() || undefined,
                                    }).unwrap();
                                    setWorkflowFeedback({
                                      type: 'ok',
                                      text: `Ticket status updated to ${label}.`,
                                    });
                                    notify(`Status updated to ${label}.`);
                                  } catch (err) {
                                    const msg = extractSupportError(err, 'Unable to update status.');
                                    setWorkflowFeedback({ type: 'err', text: msg });
                                    notify(msg, 'error');
                                  }
                                }}
                              >
                                {label}
                              </Button>
                            ))}
                            {hasPerm('support.tickets.close') && (
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={workflowState.isLoading}
                                onClick={async () => {
                                  if (resolutionText.trim().length < 3) {
                                    setWorkflowFeedback({
                                      type: 'err',
                                      text: 'Please enter a closing resolution summary (min 3 characters).',
                                    });
                                    return;
                                  }
                                  setWorkflowFeedback(null);
                                  try {
                                    await updateWorkflow({
                                      ticketId: detail.ticket._id,
                                      status: 'CLOSED',
                                      resolutionSummary: resolutionText.trim(),
                                    }).unwrap();
                                    setWorkflowFeedback({ type: 'ok', text: 'Ticket closed successfully.' });
                                    notify('Ticket closed.');
                                  } catch (err) {
                                    const msg = extractSupportError(err, 'Unable to close ticket.');
                                    setWorkflowFeedback({ type: 'err', text: msg });
                                    notify(msg, 'error');
                                  }
                                }}
                              >
                                Close Ticket
                              </Button>
                            )}
                          </div>
                        </div>

                        {(hasPerm('support.tickets.assign') ||
                          hasPerm('support.tickets.transfer') ||
                          hasPerm('support.tickets.escalate')) && (
                          <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2">
                            <p className="text-xs font-bold text-[#0F172A]">Assign / Escalate</p>
                            {assignEscalateFeedback && (
                              <p
                                role={assignEscalateFeedback.type === 'err' ? 'alert' : 'status'}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                  assignEscalateFeedback.type === 'err'
                                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                    : 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                                }`}
                              >
                                {assignEscalateFeedback.text}
                              </p>
                            )}
                            {(hasPerm('support.tickets.assign') ||
                              hasPerm('support.tickets.transfer')) && (
                              <div className="flex gap-1.5">
                                <select
                                  value={transferAgentId}
                                  onChange={(e) => {
                                    setTransferAgentId(e.target.value);
                                    if (assignEscalateFeedback) setAssignEscalateFeedback(null);
                                  }}
                                  className="flex-1 rounded-lg border border-[#CBD5E1] px-2 py-1 text-xs outline-none focus:border-[#0049C9]"
                                >
                                  <option value="">Select active agent...</option>
                                  {agents.map((ag) => (
                                    <option key={ag.userId} value={ag.userId}>
                                      {ag.fullName} ({ag.activeTicketCount}/{ag.maxActiveTickets})
                                    </option>
                                  ))}
                                </select>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={assignState.isLoading}
                                  onClick={async () => {
                                    if (!transferAgentId) {
                                      setAssignEscalateFeedback({
                                        type: 'err',
                                        text: 'Please select an active agent to assign.',
                                      });
                                      return;
                                    }
                                    setAssignEscalateFeedback(null);
                                    try {
                                      await assignTicket({
                                        ticketId: detail.ticket._id,
                                        agentUserId: transferAgentId,
                                        reason: transferReason || 'Workload transfer',
                                      }).unwrap();
                                      setAssignEscalateFeedback({
                                        type: 'ok',
                                        text: 'Ticket assigned successfully.',
                                      });
                                      notify('Ticket assigned cleanly.');
                                    } catch (err) {
                                      const msg = extractSupportError(err, 'Unable to assign ticket.');
                                      setAssignEscalateFeedback({ type: 'err', text: msg });
                                      notify(msg, 'error');
                                    }
                                  }}
                                >
                                  {assignState.isLoading ? 'Assigning...' : 'Assign'}
                                </Button>
                              </div>
                            )}
                            {hasPerm('support.tickets.escalate') && (
                              <div className="flex gap-1.5">
                                <input
                                  value={escalateReason}
                                  onChange={(e) => {
                                    setEscalateReason(e.target.value);
                                    if (assignEscalateFeedback) setAssignEscalateFeedback(null);
                                  }}
                                  placeholder="Escalation reason (min 4 chars)..."
                                  className="flex-1 rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-xs outline-none focus:border-[#0049C9]"
                                />
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={escalateState.isLoading}
                                  onClick={async () => {
                                    if (escalateReason.trim().length < 4) {
                                      setAssignEscalateFeedback({
                                        type: 'err',
                                        text: 'Please enter a clear escalation reason (min 4 characters).',
                                      });
                                      return;
                                    }
                                    setAssignEscalateFeedback(null);
                                    try {
                                      await escalateTicket({
                                        ticketId: detail.ticket._id,
                                        reason: escalateReason.trim(),
                                      }).unwrap();
                                      setEscalateReason('');
                                      setAssignEscalateFeedback({
                                        type: 'ok',
                                        text: 'Ticket escalated to Team Lead / Supervisor.',
                                      });
                                      notify('Ticket escalated.');
                                    } catch (err) {
                                      const msg = extractSupportError(err, 'Unable to escalate ticket.');
                                      setAssignEscalateFeedback({ type: 'err', text: msg });
                                      notify(msg, 'error');
                                    }
                                  }}
                                >
                                  <ArrowUpRight className="h-3.5 w-3.5" />{' '}
                                  {escalateState.isLoading ? 'Escalating...' : 'Escalate'}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Supervised Financial/Approval Requests (Department-scoped permissions) */}
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
                        <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                          <ShieldAlert className="h-3.5 w-3.5 text-[#0049C9]" />
                          Submit Supervised Approval / Investigation Request (Finance / Admin Review)
                        </p>
                        {invFeedback && (
                          <p
                            role={invFeedback.type === 'err' ? 'alert' : 'status'}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              invFeedback.type === 'err'
                                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                : 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                            }`}
                          >
                            {invFeedback.text}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={invType}
                            onChange={(e) => {
                              setInvType(e.target.value);
                              if (invFeedback) setInvFeedback(null);
                            }}
                            className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-[#0049C9]"
                          >
                            {departmentCode === 'SELLER_SUPPORT' ? (
                              <>
                                <option value="SETTLEMENT_INVESTIGATION">Settlement Investigation</option>
                                <option value="PAYMENT_INVESTIGATION">Payment Investigation</option>
                              </>
                            ) : departmentCode === 'DELIVERY_SUPPORT' ? (
                              <>
                                <option value="PENALTY_REVIEW">Delivery Penalty Review</option>
                                <option value="PAYOUT_INVESTIGATION">Payout Investigation</option>
                              </>
                            ) : (
                              <>
                                <option value="REFUND_APPROVAL">Refund Approval Request</option>
                                <option value="REPLACEMENT_APPROVAL">Replacement Approval Request</option>
                              </>
                            )}
                          </select>
                          <input
                            value={invSummary}
                            onChange={(e) => {
                              setInvSummary(e.target.value);
                              if (invFeedback) setInvFeedback(null);
                            }}
                            placeholder="Explain findings & recommended action (min 8 chars)..."
                            className="flex-1 min-w-[200px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#0049C9]"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={invState.isLoading}
                            onClick={async () => {
                              if (invSummary.trim().length < 8) {
                                setInvFeedback({
                                  type: 'err',
                                  text: 'Please summarize your findings in at least 8 characters.',
                                });
                                return;
                              }
                              setInvFeedback(null);
                              try {
                                const createdInv = (await submitInvestigation({
                                  ticketId: detail.ticket._id,
                                  requestType: invType,
                                  summary: invSummary.trim(),
                                }).unwrap()) as { requestNumber?: string } | undefined;
                                setInvSummary('');
                                const ref = createdInv?.requestNumber
                                  ? ` (${createdInv.requestNumber})`
                                  : '';
                                setInvFeedback({
                                  type: 'ok',
                                  text: `Investigation request${ref} queued for Finance/Admin review.`,
                                });
                                notify(`Investigation request${ref} submitted.`);
                              } catch (err) {
                                const msg = extractSupportError(
                                  err,
                                  'Unable to submit investigation request for this account permission scope.',
                                );
                                setInvFeedback({ type: 'err', text: msg });
                                notify(msg, 'error');
                              }
                            }}
                          >
                            {invState.isLoading ? 'Submitting...' : 'Submit Request'}
                          </Button>
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                )}
              </div>
            </div>
          )}

          {tab === 'CREATE_TICKET' && (
            <Card className="max-w-3xl">
              <CardHeader
                title={`Create Support Ticket (${deptLabel})`}
                subtitle={
                  departmentCode === 'SELLER_SUPPORT'
                    ? 'Validates fields, resolves seller & store references, sets SLA timers & routes cleanly'
                    : departmentCode === 'DELIVERY_SUPPORT'
                      ? 'Validates fields, resolves rider & delivery references, sets SLA timers & routes cleanly'
                      : 'Validates fields, resolves customer & order references, sets SLA timers & routes cleanly'
                }
              />
              <CardBody className="space-y-4">
                {lastCreatedBanner && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]"
                  >
                    <span>
                      Ticket <span className="font-mono font-bold">{lastCreatedBanner.ticketNumber}</span>{' '}
                      was created successfully.
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedTicketId(lastCreatedBanner.id);
                        setTab('MY_TICKETS');
                      }}
                    >
                      Open Ticket
                    </Button>
                  </div>
                )}

                {createFormErr && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{createFormErr}</span>
                  </div>
                )}

                <form noValidate onSubmit={handleCreateTicket} className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="support-create-subject"
                        className="text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Ticket Subject <span className="text-[#DC2626]">*</span>
                      </label>
                      <span className="text-[11px] tabular-nums text-[#64748B]">
                        {newSubject.trim().length}/160 (min 4)
                      </span>
                    </div>
                    <input
                      id="support-create-subject"
                      maxLength={160}
                      value={newSubject}
                      aria-invalid={Boolean(createFieldErrors.subject)}
                      onChange={(e) => {
                        setNewSubject(e.target.value);
                        clearCreateFieldError('subject');
                      }}
                      placeholder={
                        departmentCode === 'SELLER_SUPPORT'
                          ? 'Brief summary of seller issue (e.g. Settlement payout variance for suborder)'
                          : departmentCode === 'DELIVERY_SUPPORT'
                            ? 'Brief summary of rider issue (e.g. Dispute unfair SLA cancellation penalty)'
                            : 'Brief summary of customer issue (e.g. Refund pending for delayed order)'
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition-colors ${
                        createFieldErrors.subject
                          ? 'border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]'
                          : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                      }`}
                    />
                    {createFieldErrors.subject && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                        {createFieldErrors.subject}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="support-create-category"
                        className="block text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Category <span className="text-[#DC2626]">*</span>
                      </label>
                      <select
                        id="support-create-category"
                        value={newCategory}
                        aria-invalid={Boolean(createFieldErrors.category)}
                        onChange={(e) => {
                          setNewCategory(e.target.value);
                          clearCreateFieldError('category');
                          clearCreateFieldError('customCategory');
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${
                          createFieldErrors.category
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      >
                        {availableCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat.replace(/_/g, ' ')}
                          </option>
                        ))}
                        <option value="OTHER">OTHER (Custom Category)</option>
                      </select>
                      {createFieldErrors.category && (
                        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                          {createFieldErrors.category}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="support-create-priority"
                        className="block text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Priority
                      </label>
                      <select
                        id="support-create-priority"
                        value={newPriority}
                        onChange={(e) =>
                          setNewPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT')
                        }
                        className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#0049C9]"
                      >
                        <option value="LOW">LOW (Standard SLA)</option>
                        <option value="MEDIUM">MEDIUM (Default)</option>
                        <option value="HIGH">HIGH (Priority SLA)</option>
                        <option value="URGENT">URGENT (Escalated SLA)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="support-create-assign"
                        className="block text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Assign Ticket To
                      </label>
                      <select
                        id="support-create-assign"
                        value={newAssignTo}
                        onChange={(e) => {
                          setNewAssignTo(e.target.value);
                          clearCreateFieldError('assignTo');
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${
                          createFieldErrors.assignTo
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      >
                        <option value="SELF">Assign to Me ({user?.fullName || 'Current Agent'})</option>
                        <option value="AUTO">Auto-Assign (Department Rule)</option>
                        {canSeeDepartment && <option value="UNASSIGNED">Leave in Unassigned Queue</option>}
                        {(hasPerm('support.tickets.assign') || hasPerm('support.tickets.transfer')) &&
                          agents
                            .filter((ag) => ag.userId !== user?.id)
                            .map((ag) => (
                              <option key={ag.userId} value={ag.userId}>
                                {ag.fullName} ({ag.activeTicketCount}/{ag.maxActiveTickets})
                              </option>
                            ))}
                      </select>
                      {createFieldErrors.assignTo && (
                        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                          {createFieldErrors.assignTo}
                        </p>
                      )}
                    </div>
                  </div>

                  {newCategory === 'OTHER' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="support-create-custom-cat"
                        className="block text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Custom Category Code <span className="text-[#DC2626]">*</span>
                      </label>
                      <input
                        id="support-create-custom-cat"
                        value={newCustomCategory}
                        onChange={(e) => {
                          setNewCustomCategory(e.target.value);
                          clearCreateFieldError('customCategory');
                        }}
                        placeholder="e.g. VOUCHER_EXPIRED"
                        className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${
                          createFieldErrors.customCategory
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      />
                      {createFieldErrors.customCategory && (
                        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                          {createFieldErrors.customCategory}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="support-create-order"
                        className="block text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Order / Suborder Number (Optional)
                      </label>
                      <input
                        id="support-create-order"
                        value={newOrderNumber}
                        onChange={(e) => {
                          setNewOrderNumber(e.target.value);
                          clearCreateFieldError('orderNumber');
                        }}
                        placeholder="e.g. SHP-2026-0041"
                        className={`w-full rounded-xl border px-3.5 py-2 text-xs outline-none ${
                          createFieldErrors.orderNumber
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      />
                      {createFieldErrors.orderNumber && (
                        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                          {createFieldErrors.orderNumber}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="support-create-related-user"
                          className="block whitespace-nowrap text-xs font-bold uppercase tracking-wide text-[#334155]"
                        >
                          {departmentCode === 'SELLER_SUPPORT'
                            ? 'Seller ID / Email (Optional)'
                            : departmentCode === 'DELIVERY_SUPPORT'
                              ? 'Rider ID / Email (Optional)'
                              : 'Customer ID / Email (Optional)'}
                        </label>
                        {canSeeLookup && (
                          <button
                            type="button"
                            onClick={() => setShowInlineLookup((v) => !v)}
                            className="whitespace-nowrap text-[11px] font-bold text-[#0049C9] hover:underline cursor-pointer"
                          >
                            {showInlineLookup ? 'Hide Search' : 'Find User / Order'}
                          </button>
                        )}
                      </div>
                      <input
                        id="support-create-related-user"
                        value={newRelatedUserId}
                        onChange={(e) => {
                          setNewRelatedUserId(e.target.value);
                          clearCreateFieldError('relatedUserId');
                        }}
                        placeholder={
                          departmentCode === 'SELLER_SUPPORT'
                            ? 'Seller email or 24-char User ID'
                            : departmentCode === 'DELIVERY_SUPPORT'
                              ? 'Rider email or 24-char User ID'
                              : 'customer@example.com or 24-char User ID'
                        }
                        className={`w-full rounded-xl border px-3.5 py-2 text-xs outline-none ${
                          createFieldErrors.relatedUserId
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      />
                      {createFieldErrors.relatedUserId && (
                        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                          {createFieldErrors.relatedUserId}
                        </p>
                      )}
                    </div>
                  </div>

                  {showInlineLookup && canSeeLookup && (
                    <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2">
                      <div className="flex gap-2">
                        <input
                          value={inlineLookupQuery}
                          onChange={(e) => {
                            setInlineLookupQuery(e.target.value);
                            if (inlineLookupErr) setInlineLookupErr(null);
                          }}
                          placeholder={
                            departmentCode === 'SELLER_SUPPORT'
                              ? 'Search store name, seller email, phone, or PAN...'
                              : departmentCode === 'DELIVERY_SUPPORT'
                                ? 'Search rider name, email, phone, DLV code, or plate...'
                                : 'Search by customer name, email, or order #...'
                          }
                          className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#0049C9]"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={inlineLookupState.isFetching}
                          onClick={() => {
                            const clean = inlineLookupQuery.trim();
                            if (clean.length < 2) {
                              setInlineLookupErr('Enter at least 2 characters to search.');
                              return;
                            }
                            setInlineLookupErr(null);
                            void triggerInlineLookup(clean);
                          }}
                        >
                          <Search className="h-3.5 w-3.5" />{' '}
                          {inlineLookupState.isFetching ? 'Searching...' : 'Search'}
                        </Button>
                      </div>
                      {inlineLookupErr && (
                        <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
                          {inlineLookupErr}
                        </p>
                      )}
                      {inlineLookupState.isError && (
                        <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
                          {extractSupportError(
                            inlineLookupState.error,
                            'Unable to search directory right now.',
                          )}
                        </p>
                      )}
                      {(() => {
                        const inlineData = inlineLookupState.data as SupportLookupResult | undefined;
                        if (!inlineData) return null;
                        const custs = inlineData.customers ?? [];
                        const ords = inlineData.orders?.items ?? [];
                        const sellers = inlineData.sellers ?? [];
                        const riders = inlineData.deliveryPartners ?? [];
                        const dels = inlineData.deliveries ?? [];
                        if (
                          !inlineLookupState.isFetching &&
                          custs.length === 0 &&
                          ords.length === 0 &&
                          sellers.length === 0 &&
                          riders.length === 0 &&
                          dels.length === 0
                        ) {
                          return (
                            <p className="text-[11px] text-[#64748B]">
                              No matching records found for &ldquo;{inlineData.query || inlineLookupQuery}&rdquo;.
                            </p>
                          );
                        }
                        return (
                          <div className="space-y-2">
                            {custs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {custs.map((cust) => (
                                  <button
                                    key={cust.userId}
                                    type="button"
                                    onClick={() => {
                                      setNewRelatedUserId(cust.userId);
                                      clearCreateFieldError('relatedUserId');
                                      notify(`Linked customer ${cust.fullName || cust.email || cust.userId}`);
                                    }}
                                    className="rounded-lg border border-[#BAE6FD] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-[#EFF6FF] cursor-pointer"
                                  >
                                    {cust.fullName || 'Customer'} ({cust.email || cust.userId})
                                  </button>
                                ))}
                              </div>
                            )}
                            {sellers.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {sellers.map((s) => (
                                  <button
                                    key={s.vendorId}
                                    type="button"
                                    onClick={() => {
                                      const linked = s.ownerUserId || s.email || s.vendorId;
                                      setNewRelatedUserId(linked);
                                      clearCreateFieldError('relatedUserId');
                                      notify(`Linked seller ${s.storeName || s.businessName || linked}`);
                                    }}
                                    className="rounded-lg border border-[#BAE6FD] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-[#EFF6FF] cursor-pointer"
                                  >
                                    {s.storeName || s.businessName || 'Seller'} (
                                    {s.email || s.ownerUserId || s.vendorId})
                                  </button>
                                ))}
                              </div>
                            )}
                            {riders.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {riders.map((r) => (
                                  <button
                                    key={r.deliveryPartnerId}
                                    type="button"
                                    onClick={() => {
                                      const linked = r.userId || r.email || r.partnerCode || r.deliveryPartnerId;
                                      setNewRelatedUserId(linked);
                                      clearCreateFieldError('relatedUserId');
                                      notify(`Linked rider ${r.fullName || linked}`);
                                    }}
                                    className="rounded-lg border border-[#BAE6FD] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-[#EFF6FF] cursor-pointer"
                                  >
                                    {r.fullName || 'Rider'} (
                                    {r.partnerCode || r.email || r.phone || r.deliveryPartnerId})
                                  </button>
                                ))}
                              </div>
                            )}
                            {dels.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {dels.slice(0, 5).map((d) => (
                                  <button
                                    key={d.deliveryId}
                                    type="button"
                                    onClick={() => {
                                      if (d.suborderId) {
                                        setNewOrderNumber(d.suborderId);
                                        clearCreateFieldError('orderNumber');
                                      }
                                      notify(`Linked delivery ${d.suborderId || d.deliveryId}`);
                                    }}
                                    className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0049C9] hover:bg-[#EFF6FF] cursor-pointer"
                                  >
                                    Delivery {d.suborderId || d.deliveryId.slice(-8)} ({d.status})
                                  </button>
                                ))}
                              </div>
                            )}
                            {ords.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {ords.slice(0, 5).map((ord) => (
                                  <button
                                    key={ord.id}
                                    type="button"
                                    onClick={() => {
                                      setNewOrderNumber(ord.orderNumber);
                                      clearCreateFieldError('orderNumber');
                                      if (ord.customerId) {
                                        setNewRelatedUserId(ord.customerId);
                                        clearCreateFieldError('relatedUserId');
                                      }
                                      notify(`Linked order ${ord.orderNumber}`);
                                    }}
                                    className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0049C9] hover:bg-[#EFF6FF] cursor-pointer"
                                  >
                                    Order {ord.orderNumber} ({ord.status})
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="support-create-description"
                        className="text-xs font-bold uppercase tracking-wide text-[#334155]"
                      >
                        Detailed Issue Description <span className="text-[#DC2626]">*</span>
                      </label>
                      <span className="text-[11px] tabular-nums text-[#64748B]">
                        {newDesc.trim().length}/4000 (min 5)
                      </span>
                    </div>
                    <textarea
                      id="support-create-description"
                      maxLength={4000}
                      rows={5}
                      value={newDesc}
                      aria-invalid={Boolean(createFieldErrors.description)}
                      onChange={(e) => {
                        setNewDesc(e.target.value);
                        clearCreateFieldError('description');
                      }}
                      placeholder={
                        departmentCode === 'SELLER_SUPPORT'
                          ? "Describe the seller's issue, KYC/settlement findings, and requested resolution..."
                          : departmentCode === 'DELIVERY_SUPPORT'
                            ? "Describe the delivery partner's issue, trip/penalty findings, and requested action..."
                            : "Describe the customer's issue, verification findings, and requested resolution..."
                      }
                      className={`w-full rounded-xl border p-3 text-sm outline-none transition-colors ${
                        createFieldErrors.description
                          ? 'border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]'
                          : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                      }`}
                    />
                    {createFieldErrors.description && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                        {createFieldErrors.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]">
                        <Paperclip className="h-3.5 w-3.5" /> Attach Proof / Screenshot ({newTicketAttachments.length}/6)
                        <input
                          type="file"
                          className="hidden"
                          accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.csv"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.currentTarget.value = '';
                            if (f) void handleFileUpload(f, 'create');
                          }}
                        />
                      </label>
                      <span className="text-[11px] text-[#64748B]">
                        JPG, PNG, WebP, GIF, PDF, TXT or CSV (max 10 MB)
                      </span>
                    </div>
                    {newTicketAttachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {newTicketAttachments.map((att, idx) => (
                          <span
                            key={`${att.url}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#0F172A]"
                          >
                            <Paperclip className="h-3 w-3 text-[#0049C9]" />
                            {att.name}
                            <button
                              type="button"
                              aria-label={`Remove ${att.name}`}
                              onClick={() =>
                                setNewTicketAttachments((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    {createFieldErrors.attachments && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                        {createFieldErrors.attachments}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button type="submit" variant="primary" disabled={createState.isLoading}>
                      <FilePlus2 className="h-4 w-4" />
                      {createState.isLoading ? 'Creating Ticket...' : 'Create Ticket'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={createState.isLoading}
                      onClick={resetCreateTicketForm}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Form
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          )}

          {tab === 'LOOKUP' && (() => {
            const lookupResult = (
              submittedLookup && !lookupQuery.isFetching
                ? (lookupQuery.currentData ?? lookupQuery.data ?? null)
                : null
            ) as SupportLookupResult | null;
            const customersList = lookupResult?.customers ?? [];
            const ordersList = lookupResult?.orders?.items ?? [];
            const ticketsList = lookupResult?.tickets ?? [];
            const sellersList = lookupResult?.sellers ?? [];
            const ridersList = lookupResult?.deliveryPartners ?? [];
            const deliveriesList = lookupResult?.deliveries ?? [];
            const hasAnyResults =
              customersList.length > 0 ||
              ordersList.length > 0 ||
              ticketsList.length > 0 ||
              sellersList.length > 0 ||
              ridersList.length > 0 ||
              deliveriesList.length > 0;

            const handleLookupSubmit = (e: React.FormEvent) => {
              e.preventDefault();
              const clean = lookupTerm.trim();
              if (clean.length < 2) {
                setLookupValidationErr(
                  departmentCode === 'SELLER_SUPPORT'
                    ? 'Enter at least 2 characters (store name, email, PAN/VAT, or ID) to search.'
                    : departmentCode === 'DELIVERY_SUPPORT'
                      ? 'Enter at least 2 characters (rider name, email, phone, DLV code, plate #, or ID) to search.'
                      : 'Enter at least 2 characters (name, email, phone, order #, or ID) to search.',
                );
                return;
              }
              setLookupValidationErr(null);
              if (clean === submittedLookup) {
                void lookupQuery.refetch();
              } else {
                setSubmittedLookup(clean);
              }
            };

            return (
              <Card>
                <CardHeader
                  title={lookupLabel}
                  subtitle={
                    departmentCode === 'SELLER_SUPPORT'
                      ? 'Search seller stores, business PAN/VAT, KYC status & past seller tickets with permission enforcement'
                      : departmentCode === 'DELIVERY_SUPPORT'
                        ? 'Search delivery partners, vehicle details, recent assignments & rider disputes with permission enforcement'
                        : 'Search customer profiles, order details, payment status & past tickets with permission enforcement'
                  }
                />
                <CardBody className="space-y-5">
                  <form noValidate onSubmit={handleLookupSubmit} className="space-y-2 max-w-2xl">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={lookupTerm}
                        onChange={(e) => {
                          setLookupTerm(e.target.value);
                          if (lookupValidationErr) setLookupValidationErr(null);
                        }}
                        placeholder={
                          departmentCode === 'SELLER_SUPPORT'
                            ? 'Search store name, business name, seller email, phone, PAN, or Vendor ID...'
                            : departmentCode === 'DELIVERY_SUPPORT'
                              ? 'Search rider name, phone, email, DLV code, plate #, or vehicle type...'
                              : 'Search customer name, email, +977 phone, order # (SHP-...), or User ID...'
                        }
                        aria-invalid={Boolean(lookupValidationErr)}
                        className={`flex-1 min-w-[240px] rounded-xl border px-3.5 py-2 text-sm outline-none ${
                          lookupValidationErr
                            ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                            : 'border-[#CBD5E1] bg-white focus:border-[#0049C9]'
                        }`}
                      />
                      <Button type="submit" variant="primary" disabled={lookupQuery.isFetching}>
                        <Search className="h-4 w-4" />
                        {lookupQuery.isFetching ? 'Searching...' : 'Lookup'}
                      </Button>
                      {(lookupTerm || submittedLookup) && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setLookupTerm('');
                            setSubmittedLookup('');
                            setLookupValidationErr(null);
                          }}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                    {lookupValidationErr && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                        {lookupValidationErr}
                      </p>
                    )}
                  </form>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[#64748B]">Active Lookup Scopes:</span>
                    {(departmentCode === 'SELLER_SUPPORT'
                      ? [
                          ['Profile', hasPerm('support.seller.view_profile')],
                          ['KYC / PAN', hasPerm('support.seller.view_kyc')],
                          ['Products', hasPerm('support.seller.view_products')],
                          ['Orders', hasPerm('support.seller.view_orders')],
                          ['Settlements', hasPerm('support.seller.view_settlements')],
                          ['Commissions', hasPerm('support.seller.view_commissions')],
                        ]
                      : departmentCode === 'DELIVERY_SUPPORT'
                        ? [
                            ['Profile', hasPerm('support.delivery.view_profile')],
                            ['KYC', hasPerm('support.delivery.view_kyc')],
                            ['Deliveries', hasPerm('support.delivery.view_deliveries')],
                            ['Earnings', hasPerm('support.delivery.view_earnings')],
                            ['Payouts', hasPerm('support.delivery.view_payouts')],
                            ['Disputes', hasPerm('support.delivery.view_disputes')],
                          ]
                        : [
                            ['Profile', hasPerm('support.customer.view_profile')],
                            ['Contact', hasPerm('support.customer.view_contact')],
                            ['Orders', hasPerm('support.customer.view_orders')],
                            ['Order Details', hasPerm('support.customer.view_order_details')],
                            ['Payments', hasPerm('support.customer.view_payment')],
                            ['Returns', hasPerm('support.customer.view_returns')],
                          ]
                    ).map(([label, allowed]) => (
                      <Badge key={String(label)} tone={allowed ? 'emerald' : 'neutral'}>
                        {String(label)}: {allowed ? 'Enabled' : 'Restricted'}
                      </Badge>
                    ))}
                  </div>

                  {lookupQuery.isError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        {extractSupportError(
                          lookupQuery.error,
                          'Unable to complete lookup right now. Please try again.',
                        )}
                      </span>
                    </div>
                  )}

                  {lookupQuery.isFetching && (
                    <p className="text-xs font-medium text-[#64748B]">
                      Searching records across directory, orders &amp; support history...
                    </p>
                  )}

                  {!lookupQuery.isFetching && submittedLookup && lookupResult && !hasAnyResults && (
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center space-y-1">
                      <p className="text-sm font-bold text-[#0F172A]">
                        No records matched &ldquo;{submittedLookup}&rdquo;
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {departmentCode === 'SELLER_SUPPORT'
                          ? 'Try a store name, legal business name, seller email, mobile digits, PAN/VAT number, or Vendor ID.'
                          : departmentCode === 'DELIVERY_SUPPORT'
                            ? 'Try a rider name, email, +977 phone digits, DLV partner code, vehicle plate number, or Delivery ID.'
                            : 'Try a full or partial name, email address, Nepal phone digits, or order number (e.g. SHP-...).'}
                      </p>
                    </div>
                  )}

                  {/* Customers */}
                  {customersList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Matched Customers ({customersList.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {customersList.map((cust) => (
                          <div
                            key={cust.userId}
                            className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-[#0F172A]">
                                  {cust.fullName || 'Customer'}
                                </p>
                                <p className="text-[11px] font-mono text-[#64748B]">{cust.userId}</p>
                              </div>
                              <Badge
                                tone={
                                  cust.isSuspended
                                    ? 'danger'
                                    : cust.isActive === false
                                      ? 'amber'
                                      : 'emerald'
                                }
                              >
                                {cust.isSuspended
                                  ? 'SUSPENDED'
                                  : cust.isActive === false
                                    ? 'INACTIVE'
                                    : 'ACTIVE'}
                              </Badge>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#475569]">
                              <p>
                                <span className="font-semibold text-[#0F172A]">Email:</span>{' '}
                                {cust.email || '—'}
                              </p>
                              <p>
                                <span className="font-semibold text-[#0F172A]">Phone:</span>{' '}
                                {cust.phone || 'Restricted'}
                              </p>
                            </div>
                            {hasPerm('support.tickets.create') && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setNewRelatedUserId(cust.userId);
                                    clearCreateFieldError('relatedUserId');
                                    setTab('CREATE_TICKET');
                                  }}
                                >
                                  <FilePlus2 className="h-3.5 w-3.5" /> Create Ticket for Customer
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Orders */}
                  {ordersList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Customer Orders ({ordersList.length})
                      </h3>
                      <div className="space-y-3">
                        {ordersList.map((ord) => (
                          <div
                            key={ord.id}
                            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-extrabold text-[#0049C9]">
                                  {ord.orderNumber}
                                </span>
                                <Badge tone={ord.status === 'CANCELLED' ? 'danger' : 'blue'}>
                                  {ord.status || 'UNKNOWN'}
                                </Badge>
                                <Badge
                                  tone={ord.paymentStatus === 'PAID' ? 'emerald' : 'neutral'}
                                >
                                  {ord.paymentMethod || 'N/A'} • {ord.paymentStatus || 'N/A'}
                                </Badge>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-extrabold tabular-nums text-[#0F172A]">
                                  {ord.currency || 'NPR'} {Number(ord.finalPayableAmount || 0).toLocaleString()}
                                </p>
                                <p className="text-[11px] text-[#64748B]">
                                  {ord.placedAt || ord.createdAt
                                    ? new Date(ord.placedAt || ord.createdAt || '').toLocaleString()
                                    : ''}
                                </p>
                              </div>
                            </div>

                            {ord.addressSnapshot && (
                              <p className="text-xs text-[#475569]">
                                <span className="font-semibold text-[#0F172A]">Delivery:</span>{' '}
                                {ord.addressSnapshot.fullName}
                                {ord.addressSnapshot.phone ? ` (${ord.addressSnapshot.phone})` : ''} —{' '}
                                {ord.addressSnapshot.municipality}, {ord.addressSnapshot.district}
                              </p>
                            )}

                            {Array.isArray(ord.suborders) && ord.suborders.length > 0 && (
                              <div className="space-y-1.5 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs">
                                {ord.suborders.map((sub) => (
                                  <div key={sub.id} className="space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-mono font-bold text-[#334155]">
                                        {sub.suborderNumber}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <Badge tone="neutral">{sub.status || 'UNKNOWN'}</Badge>
                                        {(sub.returnRequests ?? []).map((ret) => (
                                          <Badge key={ret.id} tone="amber">
                                            {ret.resolutionType || 'RETURN'}: {ret.status}
                                          </Badge>
                                        ))}
                                      </div>
                                    </div>
                                    {Array.isArray(sub.items) && sub.items.length > 0 && (
                                      <p className="text-[11px] text-[#64748B]">
                                        {sub.items
                                          .map(
                                            (it) =>
                                              `${it.productTitle || 'Item'}${it.variantLabel ? ` (${it.variantLabel})` : ''} × ${it.quantity ?? 1}`,
                                          )
                                          .join(' • ')}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {hasPerm('support.tickets.create') && (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setNewOrderNumber(ord.orderNumber);
                                    clearCreateFieldError('orderNumber');
                                    if (ord.customerId) {
                                      setNewRelatedUserId(ord.customerId);
                                      clearCreateFieldError('relatedUserId');
                                    }
                                    setNewCategory('ORDER_ISSUE');
                                    setTab('CREATE_TICKET');
                                  }}
                                >
                                  <FilePlus2 className="h-3.5 w-3.5" /> Create Ticket for {ord.orderNumber}
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tickets */}
                  {ticketsList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Related Support Tickets ({ticketsList.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {ticketsList.map((t) => (
                          <div
                            key={t._id}
                            className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 flex items-start justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-[#0049C9]">
                                  {t.ticketNumber}
                                </span>
                                <Badge tone={t.priority === 'URGENT' ? 'danger' : 'blue'}>
                                  {t.priority || 'MEDIUM'}
                                </Badge>
                                <Badge tone="neutral">{t.status || 'OPEN'}</Badge>
                              </div>
                              <p className="text-xs font-bold text-[#0F172A] truncate">
                                {t.subject}
                              </p>
                              <p className="text-[11px] text-[#64748B]">
                                {t.category}
                                {t.orderNumber ? ` • Order ${t.orderNumber}` : ''}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedTicketId(t._id);
                                setTab(canSeeDepartment ? 'DEPARTMENT_TICKETS' : 'MY_TICKETS');
                              }}
                            >
                              Open Ticket
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Seller Support Results */}
                  {sellersList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Matched Sellers ({sellersList.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {sellersList.map((s) => (
                          <div
                            key={s.vendorId}
                            className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-[#0F172A]">
                                  {s.storeName || s.businessName || 'Seller Store'}
                                </p>
                                {s.businessName && s.businessName !== s.storeName && (
                                  <p className="text-[11px] text-[#475569]">{s.businessName}</p>
                                )}
                                <p className="font-mono text-[11px] text-[#64748B]">
                                  Vendor ID: {s.vendorId}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1 justify-end">
                                <Badge tone={s.status === 'SUSPENDED' ? 'danger' : 'emerald'}>
                                  {s.status || 'APPROVED'}
                                </Badge>
                                <Badge tone={s.kycStatus === 'RESTRICTED' ? 'neutral' : 'blue'}>
                                  KYC: {s.kycStatus || 'PENDING'}
                                </Badge>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[#475569]">
                              {s.ownerName && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Owner:</span>{' '}
                                  {s.ownerName}
                                </p>
                              )}
                              {s.email && (
                                <p className="truncate">
                                  <span className="font-semibold text-[#0F172A]">Email:</span>{' '}
                                  {s.email}
                                </p>
                              )}
                              {s.phone && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Phone:</span>{' '}
                                  {s.phone}
                                </p>
                              )}
                              {s.district && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Location:</span>{' '}
                                  {s.district}
                                </p>
                              )}
                              {s.panNumber && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">PAN/VAT:</span>{' '}
                                  {s.panNumber}
                                </p>
                              )}
                              {typeof s.commissionRate === 'number' && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Commission:</span>{' '}
                                  {s.commissionRate}%
                                </p>
                              )}
                            </div>
                            {hasPerm('support.tickets.create') && (s.ownerUserId || s.vendorId) && (
                              <div className="pt-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setNewRelatedUserId(s.ownerUserId || s.vendorId);
                                    clearCreateFieldError('relatedUserId');
                                    setTab('CREATE_TICKET');
                                  }}
                                >
                                  <FilePlus2 className="h-3.5 w-3.5" /> Create Seller Ticket
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Delivery Partner Results */}
                  {ridersList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Matched Delivery Partners ({ridersList.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {ridersList.map((r) => (
                          <div
                            key={r.deliveryPartnerId}
                            className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-[#0F172A]">
                                  {r.fullName || 'Delivery Partner'}
                                </p>
                                <p className="font-mono text-[11px] text-[#64748B]">
                                  {r.partnerCode ? `${r.partnerCode} • ` : ''}
                                  {r.userId || r.deliveryPartnerId}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1 justify-end">
                                <Badge tone={r.isOnline ? 'emerald' : 'neutral'}>
                                  {r.dutyStatus || (r.isOnline ? 'ONLINE' : 'OFFLINE')}
                                </Badge>
                                <Badge tone={r.kycStatus === 'APPROVED' ? 'blue' : 'amber'}>
                                  KYC: {r.kycStatus || r.status || 'PENDING'}
                                </Badge>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[#475569]">
                              <p>
                                <span className="font-semibold text-[#0F172A]">Vehicle:</span>{' '}
                                {r.vehicleType || 'Vehicle'}
                                {r.vehicleLabel ? ` (${r.vehicleLabel})` : ''}
                              </p>
                              {r.vehicleRegistrationNumber && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Plate #:</span>{' '}
                                  {r.vehicleRegistrationNumber}
                                </p>
                              )}
                              {r.phone && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Phone:</span>{' '}
                                  {r.phone}
                                </p>
                              )}
                              {r.email && (
                                <p className="truncate">
                                  <span className="font-semibold text-[#0F172A]">Email:</span>{' '}
                                  {r.email}
                                </p>
                              )}
                              {r.assignedZoneName && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Zone:</span>{' '}
                                  {r.assignedZoneName}
                                </p>
                              )}
                              {typeof r.activeDeliveriesCount === 'number' && (
                                <p>
                                  <span className="font-semibold text-[#0F172A]">Active Jobs:</span>{' '}
                                  {r.activeDeliveriesCount}
                                </p>
                              )}
                            </div>
                            {hasPerm('support.tickets.create') && (r.userId || r.deliveryPartnerId) && (
                              <div className="pt-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setNewRelatedUserId(r.userId || r.deliveryPartnerId);
                                    clearCreateFieldError('relatedUserId');
                                    setTab('CREATE_TICKET');
                                  }}
                                >
                                  <FilePlus2 className="h-3.5 w-3.5" /> Create Rider Ticket
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent Deliveries (Delivery Support) */}
                  {deliveriesList.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Delivery Jobs ({deliveriesList.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {deliveriesList.map((del) => (
                          <div
                            key={del.deliveryId}
                            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3.5 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-[#0049C9]">
                                {del.suborderId || del.deliveryId}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <Badge tone="blue">{del.jobType || 'FORWARD'}</Badge>
                                <Badge tone={del.status === 'DELIVERED' ? 'emerald' : 'amber'}>
                                  {del.status || 'ACTIVE'}
                                </Badge>
                              </div>
                            </div>
                            {del.sellerName && (
                              <p className="text-[#334155]">
                                <span className="font-semibold">Pickup:</span> {del.sellerName}
                                {del.pickupAddress ? ` — ${del.pickupAddress}` : ''}
                              </p>
                            )}
                            {del.customerName && (
                              <p className="text-[#334155]">
                                <span className="font-semibold">Drop:</span> {del.customerName}
                                {del.dropAddress ? ` — ${del.dropAddress}` : ''}
                              </p>
                            )}
                            {del.codAmountToCollect && (
                              <p className="font-semibold text-[#0F172A]">
                                COD Amount: NPR {del.codAmountToCollect}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })()}

          {tab === 'KNOWLEDGE_BASE' && (
            <SupportKnowledgeBaseHub
              departmentCode={departmentCode}
              canManageKb={
                user?.role === 'SUPER_ADMIN' ||
                user?.role === 'SUPPORT_MANAGER' ||
                user?.supportRole === 'SUPPORT_MANAGER' ||
                user?.supportRole === 'SUPPORT_TEAM_LEADER' ||
                hasPerm('support.admin.manage') ||
                hasPerm('support.assign') ||
                hasPerm('support.tickets.assign')
              }
              activeTicketNumber={detail?.ticket?.ticketNumber ?? null}
              onUseTemplateInActiveTicket={(templateText, article) => {
                setReplyText(templateText);
                setTab(canSeeDepartment ? 'DEPARTMENT_TICKETS' : 'MY_TICKETS');
                notify(`Inserted reply script from "${article.title}".`);
              }}
              onStartTicketFromArticle={(article: SupportKnowledgeBaseItem) => {
                const upperCat = String(article.category || '').toUpperCase();
                if (upperCat && availableCategories.includes(upperCat)) {
                  setNewCategory(upperCat);
                  setNewCustomCategory('');
                } else if (upperCat) {
                  setNewCategory('CUSTOM');
                  setNewCustomCategory(upperCat);
                }
                setNewSubject(article.title.slice(0, 160));
                clearCreateFieldError('subject');
                clearCreateFieldError('category');
                setTab('CREATE_TICKET');
                notify(`Pre-filled Create Ticket with "${article.title}".`);
              }}
              onNotify={notify}
            />
          )}

          {tab === 'REPORTS' && (
            <Card>
              <CardHeader
                title="Department SLA & Ticket Export"
                subtitle={`Real-time compliance rate: ${ov?.slaCompliancePct ?? 100}%`}
              />
              <CardBody className="space-y-4">
                <p className="text-xs text-[#475569]">
                  Export all authorized tickets inside <strong>{departmentCode}</strong> as UTF-8 CSV.
                </p>
                {hasPerm('support.reports.export') ? (
                  <Button variant="primary" onClick={handleExportCsv}>
                    <Download className="h-4 w-4" /> Download Department CSV Report
                  </Button>
                ) : (
                  <p className="text-xs font-semibold text-[#B91C1C]">
                    Export permission (`support.reports.export`) has not been granted by Super Admin.
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          {tab === 'NOTIFICATIONS' && (
            <UniversalNotificationCenter portalLabel={deptLabel} />
          )}

          {tab === 'PROFILE' && user && (
            <Card className="max-w-xl">
              <CardHeader title="Support Staff Profile & Assigned Permissions" />
              <CardBody className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[#64748B]">Name</span>
                    <p className="font-bold text-[#0F172A]">{user.fullName}</p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Employee ID</span>
                    <p className="font-mono font-bold text-[#0049C9]">{user.employeeId || 'N/A'}</p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Department</span>
                    <p className="font-bold">{user.supportDepartment || departmentCode}</p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Role Template</span>
                    <p className="font-bold">{user.supportRole || user.role}</p>
                  </div>
                </div>
                <div>
                  <span className="text-[#64748B] block mb-1.5">Active Server-Enforced Permissions</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(user.permissions || []).map((p) => (
                      <Badge key={p} tone="blue">
                        {p}
                      </Badge>
                    ))}
                  </div>
                </div>
              </CardBody>
            </Card>
          )}

          {tab === 'SECURITY' && (
            <SupportSecuritySettingsPanel departmentCode={departmentCode} onNotify={notify} />
          )}
        </main>
      </div>
    </div>
  );
}
