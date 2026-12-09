'use client';

import React, { useMemo, useState } from 'react';
import {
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
  Search,
  Send,
  Shield,
  ShieldAlert,
  Store,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import {
  useAddSupportInternalNoteMutation,
  useAssignSupportTicketMutation,
  useCreateSupportPortalTicketMutation,
  useEscalateSupportTicketMutation,
  useGetSupportPortalKbQuery,
  useGetSupportPortalOverviewQuery,
  useGetSupportPortalTicketDetailQuery,
  useGetSupportPortalTicketsQuery,
  useLookupSupportEntityQuery,
  useReplySupportPortalTicketMutation,
  useSignSupportUploadMutation,
  useSubmitSupportInvestigationMutation,
  useUpdateSupportTicketWorkflowMutation,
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
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Create Ticket state
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState('GENERAL');
  const [newPriority, setNewPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [newRelatedUserId, setNewRelatedUserId] = useState('');
  const [newOrderNumber, setNewOrderNumber] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // Reply / Note / Investigation state
  const [replyText, setReplyText] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<UploadedAttachment[]>([]);
  const [internalNoteText, setInternalNoteText] = useState('');
  const [transferAgentId, setTransferAgentId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [resolutionText, setResolutionText] = useState('');
  const [invType, setInvType] = useState(
    departmentCode === 'SELLER_SUPPORT'
      ? 'SETTLEMENT_INVESTIGATION'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'PENALTY_REVIEW'
        : 'REFUND_APPROVAL',
  );
  const [invSummary, setInvSummary] = useState('');

  // Lookup & KB & Security
  const [lookupTerm, setLookupTerm] = useState('');
  const [submittedLookup, setSubmittedLookup] = useState('');
  const [kbSearch, setKbSearch] = useState('');
  const [curPassword, setCurPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');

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
  const kbQuery = useGetSupportPortalKbQuery(kbSearch || undefined, {
    skip: tab !== 'KNOWLEDGE_BASE',
  });
  const lookupQuery = useLookupSupportEntityQuery(submittedLookup, {
    skip: !submittedLookup.trim() || tab !== 'LOOKUP',
  });

  const [createTicket, createState] = useCreateSupportPortalTicketMutation();
  const [replyTicket, replyState] = useReplySupportPortalTicketMutation();
  const [addNote, noteState] = useAddSupportInternalNoteMutation();
  const [assignTicket] = useAssignSupportTicketMutation();
  const [escalateTicket] = useEscalateSupportTicketMutation();
  const [updateWorkflow] = useUpdateSupportTicketWorkflowMutation();
  const [submitInvestigation, invState] = useSubmitSupportInvestigationMutation();
  const [signUpload] = useSignSupportUploadMutation();

  const notify = (msg: string) => {
    setToast(msg);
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
      (hasPerm('support.seller.view_profile') || hasPerm('support.seller.view_kyc'))) ||
    (departmentCode === 'DELIVERY_SUPPORT' &&
      (hasPerm('support.delivery.view_profile') || hasPerm('support.delivery.view_deliveries')));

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

  const handleFileUpload = async (file: File) => {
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
      const json = (await up.json()) as { secure_url?: string; public_id?: string };
      if (!json.secure_url) throw new Error('Cloudinary upload failed');
      setReplyAttachments((prev) => [
        ...prev,
        {
          url: json.secure_url!,
          publicId: json.public_id,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        },
      ]);
      notify(`Uploaded ${file.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'File upload failed');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createTicket({
        subject: newSubject,
        description: newDesc,
        category: newCategory,
        priority: newPriority,
        relatedUserId: newRelatedUserId || undefined,
        orderNumber: newOrderNumber || undefined,
      }).unwrap();
      setNewSubject('');
      setNewDesc('');
      setNewRelatedUserId('');
      setNewOrderNumber('');
      setSelectedTicketId(created._id);
      setTab('MY_TICKETS');
      notify(`Ticket ${created.ticketNumber} created.`);
    } catch (err) {
      notify((err as { data?: { message?: string } })?.data?.message || 'Unable to create ticket');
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
      notify(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPassword, newPassword: nextPassword }),
      });
      setCurPassword('');
      setNextPassword('');
      notify('Password updated cleanly.');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Failed updating password');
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
            <div className="hidden md:block rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1D4ED8]">
              {toast}
            </div>
          )}
          <Button size="sm" variant="outline" onClick={() => setTab('NOTIFICATIONS')}>
            <Bell className="h-4 w-4" />
            <span className="ml-1">{notifications.length}</span>
          </Button>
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
                            onClick={() => setSelectedTicketId(t._id)}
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
                        <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2">
                          <label className="block text-xs font-bold text-[#0F172A]">
                            Public Reply (Visible to Requester)
                          </label>
                          <textarea
                            rows={3}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Write helpful resolution message..."
                            className="w-full rounded-xl border border-[#CBD5E1] p-2.5 text-xs"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {hasPerm('support.tickets.upload') && (
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold hover:bg-[#F1F5F9]">
                                <Paperclip className="h-3.5 w-3.5" /> Attach File
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleFileUpload(f);
                                  }}
                                />
                              </label>
                            )}
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={replyState.isLoading || !replyText.trim()}
                              onClick={async () => {
                                await replyTicket({
                                  ticketId: detail.ticket._id,
                                  message: replyText,
                                  attachments: replyAttachments,
                                }).unwrap();
                                setReplyText('');
                                setReplyAttachments([]);
                                notify('Public reply sent.');
                              }}
                            >
                              <Send className="h-3.5 w-3.5" /> Send Reply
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
                              <div key={note._id || i} className="rounded bg-white/80 p-2 text-xs">
                                <span className="font-bold text-[#78350F]">{note.authorName}: </span>
                                <span>{note.note}</span>
                              </div>
                            );
                          })}
                        </div>
                        {hasPerm('support.tickets.internal_note') && (
                          <div className="flex gap-2">
                            <input
                              value={internalNoteText}
                              onChange={(e) => setInternalNoteText(e.target.value)}
                              placeholder="Add private staff-only note..."
                              className="flex-1 rounded-xl border border-[#FCD34D] bg-white px-3 py-1.5 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={noteState.isLoading || !internalNoteText.trim()}
                              onClick={async () => {
                                await addNote({
                                  ticketId: detail.ticket._id,
                                  note: internalNoteText,
                                }).unwrap();
                                setInternalNoteText('');
                                notify('Private internal note added.');
                              }}
                            >
                              Add Note
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Workflow Controls */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2">
                          <p className="text-xs font-bold text-[#0F172A]">Status &amp; Resolution</p>
                          <input
                            value={resolutionText}
                            onChange={(e) => setResolutionText(e.target.value)}
                            placeholder="Resolution summary..."
                            className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {['IN_PROGRESS', 'WAITING_FOR_INTERNAL_TEAM', 'RESOLVED'].map((st) => (
                              <Button
                                key={st}
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  await updateWorkflow({
                                    ticketId: detail.ticket._id,
                                    status: st,
                                    resolutionSummary: resolutionText || undefined,
                                  }).unwrap();
                                  notify(`Status updated to ${st}`);
                                }}
                              >
                                {st}
                              </Button>
                            ))}
                            {hasPerm('support.tickets.close') && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={async () => {
                                  await updateWorkflow({
                                    ticketId: detail.ticket._id,
                                    status: 'CLOSED',
                                    resolutionSummary: resolutionText || 'Closed by support',
                                  }).unwrap();
                                  notify('Ticket closed.');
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
                            {(hasPerm('support.tickets.assign') ||
                              hasPerm('support.tickets.transfer')) && (
                              <div className="flex gap-1.5">
                                <select
                                  value={transferAgentId}
                                  onChange={(e) => setTransferAgentId(e.target.value)}
                                  className="flex-1 rounded-lg border border-[#CBD5E1] px-2 py-1 text-xs"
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
                                  disabled={!transferAgentId}
                                  onClick={async () => {
                                    await assignTicket({
                                      ticketId: detail.ticket._id,
                                      agentUserId: transferAgentId,
                                      reason: transferReason || 'Workload transfer',
                                    }).unwrap();
                                    notify('Ticket assigned cleanly.');
                                  }}
                                >
                                  Assign
                                </Button>
                              </div>
                            )}
                            {hasPerm('support.tickets.escalate') && (
                              <div className="flex gap-1.5">
                                <input
                                  value={escalateReason}
                                  onChange={(e) => setEscalateReason(e.target.value)}
                                  placeholder="Escalation reason..."
                                  className="flex-1 rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-xs"
                                />
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={!escalateReason.trim()}
                                  onClick={async () => {
                                    await escalateTicket({
                                      ticketId: detail.ticket._id,
                                      reason: escalateReason,
                                    }).unwrap();
                                    setEscalateReason('');
                                    notify('Ticket escalated.');
                                  }}
                                >
                                  <ArrowUpRight className="h-3.5 w-3.5" /> Escalate
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Supervised Financial/Approval Requests (Never direct mutation) */}
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
                        <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                          <ShieldAlert className="h-3.5 w-3.5 text-[#0049C9]" />
                          Submit Supervised Approval / Investigation Request (Finance / Admin Review)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={invType}
                            onChange={(e) => setInvType(e.target.value)}
                            className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <option value="REFUND_APPROVAL">Refund Approval Request</option>
                            <option value="REPLACEMENT_APPROVAL">Replacement Approval Request</option>
                            <option value="SETTLEMENT_INVESTIGATION">Settlement Investigation</option>
                            <option value="PAYMENT_INVESTIGATION">Payment Investigation</option>
                            <option value="PENALTY_REVIEW">Delivery Penalty Review</option>
                            <option value="PAYOUT_INVESTIGATION">Payout Investigation</option>
                          </select>
                          <input
                            value={invSummary}
                            onChange={(e) => setInvSummary(e.target.value)}
                            placeholder="Explain findings & recommended action (min 8 chars)..."
                            className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={invState.isLoading || invSummary.trim().length < 8}
                            onClick={async () => {
                              try {
                                await submitInvestigation({
                                  ticketId: detail.ticket._id,
                                  requestType: invType,
                                  summary: invSummary,
                                }).unwrap();
                                setInvSummary('');
                                notify('Investigation request queued for Finance/Admin approval.');
                              } catch (err) {
                                notify(
                                  (err as { data?: { message?: string } })?.data?.message ||
                                    'Insufficient permission for that request type',
                                );
                              }
                            }}
                          >
                            Submit Request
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
            <Card className="max-w-2xl">
              <CardHeader
                title={`Create Ticket (${departmentCode})`}
                subtitle="Automatically enforces SLA timer & department routing"
              />
              <CardBody>
                <form onSubmit={handleCreateTicket} className="space-y-4">
                  <input
                    required
                    minLength={4}
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="Ticket Subject"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      placeholder="Category e.g. ORDER_ISSUE"
                      className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                    />
                    <select
                      value={newPriority}
                      onChange={(e) =>
                        setNewPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT')
                      }
                      className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                    <input
                      value={newOrderNumber}
                      onChange={(e) => setNewOrderNumber(e.target.value)}
                      placeholder="Order # (optional)"
                      className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                    />
                  </div>
                  <input
                    value={newRelatedUserId}
                    onChange={(e) => setNewRelatedUserId(e.target.value)}
                    placeholder="Related Customer/Seller/Rider User ID (optional)"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-xs"
                  />
                  <textarea
                    required
                    minLength={5}
                    rows={4}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Detailed issue description..."
                    className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm"
                  />
                  <Button type="submit" variant="primary" disabled={createState.isLoading}>
                    {createState.isLoading ? 'Creating...' : 'Create Ticket'}
                  </Button>
                </form>
              </CardBody>
            </Card>
          )}

          {tab === 'LOOKUP' && (
            <Card>
              <CardHeader
                title={lookupLabel}
                subtitle="Read-only department lookup enforced by your granular backend permissions"
              />
              <CardBody className="space-y-4">
                <div className="flex gap-2 max-w-xl">
                  <input
                    value={lookupTerm}
                    onChange={(e) => setLookupTerm(e.target.value)}
                    placeholder="Search by name, email, phone, store name, or ID..."
                    className="flex-1 rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm"
                  />
                  <Button variant="primary" onClick={() => setSubmittedLookup(lookupTerm)}>
                    <Search className="h-4 w-4" /> Lookup
                  </Button>
                </div>
                {lookupQuery.data && (
                  <pre className="rounded-xl bg-[#0F172A] text-slate-100 p-4 text-xs overflow-auto max-h-96">
                    {JSON.stringify(lookupQuery.data, null, 2)}
                  </pre>
                )}
              </CardBody>
            </Card>
          )}

          {tab === 'KNOWLEDGE_BASE' && (
            <Card>
              <CardHeader
                title="Department Knowledge Base & SOPs"
                subtitle="Search official policies, escalation runbooks & partner help guides"
              />
              <CardBody className="space-y-4">
                <input
                  value={kbSearch}
                  onChange={(e) => setKbSearch(e.target.value)}
                  placeholder="Filter articles by keyword..."
                  className="w-full max-w-md rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm"
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(kbQuery.data ?? []).map((item, idx) => {
                    const art = item as { title?: string; summary?: string; content?: string; category?: string };
                    return (
                      <div key={idx} className="rounded-xl border border-[#E2E8F0] p-4 space-y-1.5">
                        <Badge tone="blue">{art.category || 'GENERAL'}</Badge>
                        <h3 className="text-sm font-bold text-[#0F172A]">{art.title}</h3>
                        <p className="text-xs font-medium text-[#475569]">{art.summary}</p>
                        <p className="text-xs text-[#64748B] pt-1">{art.content}</p>
                      </div>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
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
            <Card>
              <CardHeader title="Real-Time Support Notifications" />
              <CardBody className="space-y-2">
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No recent live notifications.</p>
                ) : (
                  notifications.map((n, i) => (
                    <div key={n._id || i} className="rounded-xl border border-[#E2E8F0] p-3">
                      <p className="text-xs font-bold text-[#0F172A]">{n.title}</p>
                      <p className="text-xs text-[#475569]">{n.body}</p>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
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
            <Card className="max-w-md">
              <CardHeader
                title="Password & Session Security"
                subtitle="All sessions use verified server JWT claims"
              />
              <CardBody>
                <form onSubmit={handlePasswordChange} className="space-y-3">
                  <input
                    type="password"
                    required
                    value={curPassword}
                    onChange={(e) => setCurPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={nextPassword}
                    onChange={(e) => setNextPassword(e.target.value)}
                    placeholder="New strong password"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                  <Button type="submit" variant="primary">
                    <Shield className="h-4 w-4" /> Update Password
                  </Button>
                </form>
              </CardBody>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}
