'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Filter,
  History,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { getStoredTokens } from '@/lib/api-client';
import {
  useApproveAdminCampaignMutation,
  useArchiveAdminNotificationTemplateMutation,
  useCancelAdminCampaignMutation,
  useCreateAdminBroadcastMutation,
  useDuplicateAdminCampaignMutation,
  useGetAdminCampaignDeliveriesQuery,
  useGetAdminCampaignDetailQuery,
  useGetAdminCampaignsQuery,
  useGetAdminNotificationAnalyticsQuery,
  useGetAdminNotificationAuditLogsQuery,
  useGetAdminNotificationCategoriesQuery,
  useGetAdminNotificationSettingsQuery,
  useGetAdminNotificationTemplatesQuery,
  usePreviewAdminAudienceMutation,
  useRetryAdminCampaignFailedMutation,
  useRetrySingleNotificationDeliveryMutation,
  useSearchAdminRecipientsQuery,
  useSendAdminCampaignMutation,
  useUpdateAdminCampaignMutation,
  useUpdateAdminNotificationSettingsMutation,
  useUpsertAdminNotificationCategoryMutation,
  useUpsertAdminNotificationTemplateMutation,
  type AudienceDefinitionPayload,
  type AudiencePreviewResponse,
  type BroadcastCampaignRecord,
} from '@/store/notificationCenterApi';

type SubTab =
  | 'OVERVIEW'
  | 'COMPOSER'
  | 'CAMPAIGNS'
  | 'DELIVERIES'
  | 'TEMPLATES'
  | 'CATEGORIES'
  | 'SETTINGS'
  | 'AUDIT';

const ROLE_OPTIONS = [
  { key: 'CUSTOMER', label: 'All Customers' },
  { key: 'VENDOR', label: 'All Sellers' },
  { key: 'DELIVERY_PARTNER', label: 'All Delivery Partners' },
  { key: 'STAFF_ADMIN', label: 'All Staff Admins' },
  { key: 'SUPPORT_STAFF', label: 'All Support Staff' },
  { key: 'BLOGGER', label: 'All Bloggers' },
  { key: 'SUPER_ADMIN', label: 'All Super Admins (Permission Required)' },
];

const DEPARTMENT_OPTIONS = [
  { key: 'CUSTOMER_SUPPORT', label: 'Customer Support Department' },
  { key: 'SELLER_SUPPORT', label: 'Seller Support Department' },
  { key: 'DELIVERY_SUPPORT', label: 'Delivery Support Department' },
];

const TEAM_OPTIONS = [
  { key: 'OPERATIONS', label: 'Operations Team' },
  { key: 'FINANCE', label: 'Finance & Settlement Team' },
  { key: 'SELLER_VERIFICATION', label: 'Seller Verification & Management' },
  { key: 'PRODUCT_MODERATION', label: 'Product Moderation Team' },
  { key: 'DELIVERY_OPS', label: 'Delivery Operations Team' },
  { key: 'RETURN_WAREHOUSE', label: 'Returns & Warehouse QC' },
  { key: 'MARKETING_ADS', label: 'Marketing & Ads Team' },
];

const PLACEHOLDER_CHIPS = [
  '{{user_name}}',
  '{{order_id}}',
  '{{seller_name}}',
  '{{ticket_id}}',
  '{{amount}}',
  '{{transaction_id}}',
  '{{delivery_partner_name}}',
  '{{article_title}}',
  '{{scheduled_date}}',
];

const CHANNEL_OPTIONS = ['IN_APP', 'PUSH', 'WEB_PUSH', 'EMAIL'] as const;

export function AdminNotificationManagementSection({
  isSuperAdmin = false,
}: {
  isSuperAdmin?: boolean;
}) {
  const [subTab, setSubTab] = useState<SubTab>('OVERVIEW');
  const [banner, setBanner] = useState<string | null>(null);
  const [errBanner, setErrBanner] = useState<string | null>(null);

  // Composer State
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [campaignName, setCampaignName] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [icon, setIcon] = useState('megaphone');
  const [category, setCategory] = useState('GENERAL_ANNOUNCEMENT');
  const [customCategory, setCustomCategory] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [actionUrl, setActionUrl] = useState('');
  const [channels, setChannels] = useState<string[]>(['IN_APP', 'PUSH']);
  const [audienceType, setAudienceType] = useState<AudienceDefinitionPayload['audienceType']>('ROLE');
  const [includeSuperAdmins, setIncludeSuperAdmins] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<string[]>(['CUSTOMER']);
  const [excludedRoles, setExcludedRoles] = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<
    Array<{ userId: string; fullName: string; role: string }>
  >([]);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [recipientRoleFilter, setRecipientRoleFilter] = useState('ALL');
  const [filters, setFilters] = useState<{
    status: string;
    kycStatus: string;
    city: string;
    state: string;
    category: string;
    lastActiveDays: string;
    registeredFrom: string;
    registeredTo: string;
    marketingOptInOnly: boolean;
  }>({
    status: '',
    kycStatus: '',
    city: '',
    state: '',
    category: '',
    lastActiveDays: '',
    registeredFrom: '',
    registeredTo: '',
    marketingOptInOnly: false,
  });
  const [dispatchMode, setDispatchMode] = useState<'SEND_NOW' | 'SCHEDULE' | 'DRAFT'>('SEND_NOW');
  const [scheduleAt, setScheduleAt] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kathmandu');
  const [confirmHighImpact, setConfirmHighImpact] = useState(false);
  const [previewResult, setPreviewResult] = useState<AudiencePreviewResponse | null>(null);

  // Campaigns & Delivery State
  const [campaignStatusFilter, setCampaignStatusFilter] = useState('ALL');
  const [campaignSearch, setCampaignSearch] = useState('');
  const [campaignPage, setCampaignPage] = useState(1);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [deliveryChannelFilter, setDeliveryChannelFilter] = useState('ALL');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('ALL');
  const [deliveryRoleFilter, setDeliveryRoleFilter] = useState('ALL');
  const [deliveryPage, setDeliveryPage] = useState(1);

  // Templates State
  const [tplEventKey, setTplEventKey] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('GENERAL_ANNOUNCEMENT');
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [tplRoles, setTplRoles] = useState<string[]>(['ALL']);
  const [tplChannels, setTplChannels] = useState<string[]>(['IN_APP', 'EMAIL']);

  // Category & Audit State
  const [newCatKey, setNewCatKey] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  // API Hooks
  const analyticsQuery = useGetAdminNotificationAnalyticsQuery(undefined, {
    skip: subTab !== 'OVERVIEW',
    pollingInterval: 30_000,
  });
  const categoriesQuery = useGetAdminNotificationCategoriesQuery();
  const templatesQuery = useGetAdminNotificationTemplatesQuery({});
  const recipientsQuery = useSearchAdminRecipientsQuery(
    { search: recipientSearch.trim() || undefined, role: recipientRoleFilter, limit: 25 },
    { skip: subTab !== 'COMPOSER' },
  );
  const campaignsQuery = useGetAdminCampaignsQuery(
    {
      status: campaignStatusFilter,
      search: campaignSearch.trim() || undefined,
      page: campaignPage,
      limit: 12,
    },
    { pollingInterval: 15_000 },
  );
  const campaignDetailQuery = useGetAdminCampaignDetailQuery(selectedCampaignId || '', {
    skip: !selectedCampaignId || subTab !== 'DELIVERIES',
    pollingInterval: 8_000,
  });
  const deliveriesQuery = useGetAdminCampaignDeliveriesQuery(
    {
      campaignId: selectedCampaignId || '',
      channel: deliveryChannelFilter,
      status: deliveryStatusFilter,
      role: deliveryRoleFilter,
      page: deliveryPage,
      limit: 20,
    },
    { skip: !selectedCampaignId || subTab !== 'DELIVERIES', pollingInterval: 8_000 },
  );
  const settingsQuery = useGetAdminNotificationSettingsQuery(undefined, {
    skip: subTab !== 'SETTINGS',
  });
  const auditQuery = useGetAdminNotificationAuditLogsQuery(
    { page: auditPage, limit: 25 },
    { skip: subTab !== 'AUDIT' },
  );

  // Mutations
  const [previewAudience, { isLoading: previewing }] = usePreviewAdminAudienceMutation();
  const [createBroadcast, { isLoading: creatingBroadcast }] = useCreateAdminBroadcastMutation();
  const [updateCampaign] = useUpdateAdminCampaignMutation();
  const [sendCampaign] = useSendAdminCampaignMutation();
  const [approveCampaign] = useApproveAdminCampaignMutation();
  const [cancelCampaign] = useCancelAdminCampaignMutation();
  const [duplicateCampaign] = useDuplicateAdminCampaignMutation();
  const [retryCampaignFailed] = useRetryAdminCampaignFailedMutation();
  const [retrySingleDelivery] = useRetrySingleNotificationDeliveryMutation();
  const [upsertTemplate] = useUpsertAdminNotificationTemplateMutation();
  const [archiveTemplate] = useArchiveAdminNotificationTemplateMutation();
  const [upsertCategory] = useUpsertAdminNotificationCategoryMutation();
  const [updateSettings] = useUpdateAdminNotificationSettingsMutation();

  const buildAudiencePayload = (): AudienceDefinitionPayload => {
    const cleanFilters: Record<string, unknown> = {};
    if (filters.status) cleanFilters.status = filters.status;
    if (filters.kycStatus) cleanFilters.kycStatus = filters.kycStatus;
    if (filters.city.trim()) cleanFilters.city = filters.city.trim();
    if (filters.state.trim()) cleanFilters.state = filters.state.trim();
    if (filters.category.trim()) cleanFilters.category = filters.category.trim();
    if (filters.lastActiveDays) cleanFilters.lastActiveDays = Number(filters.lastActiveDays);
    if (filters.registeredFrom) cleanFilters.registeredFrom = filters.registeredFrom;
    if (filters.registeredTo) cleanFilters.registeredTo = filters.registeredTo;
    if (filters.marketingOptInOnly) cleanFilters.marketingOptInOnly = true;

    return {
      audienceType,
      includeSuperAdmins,
      selectedRoles:
        audienceType === 'ROLE' || audienceType === 'MULTIPLE_ROLES' || audienceType === 'FILTERS'
          ? selectedRoles
          : [],
      excludedRoles,
      selectedDepartments: audienceType === 'DEPARTMENT' ? selectedDepartments : [],
      selectedTeams: audienceType === 'TEAM' ? selectedTeams : [],
      selectedUserIds:
        audienceType === 'INDIVIDUALS' ? selectedUsers.map((u) => u.userId) : [],
      filters: cleanFilters,
    };
  };

  const resetMessages = () => {
    setBanner(null);
    setErrBanner(null);
  };

  const handlePreviewAudience = async () => {
    resetMessages();
    try {
      const res = await previewAudience({
        audience: buildAudiencePayload(),
        channels,
      }).unwrap();
      setPreviewResult(res);
    } catch (err) {
      setErrBanner(
        (err as { data?: { message?: string } })?.data?.message || 'Could not resolve audience preview',
      );
    }
  };

  const handleSubmitBroadcast = async () => {
    resetMessages();
    try {
      const audience = buildAudiencePayload();
      if (editingCampaignId) {
        await updateCampaign({
          id: editingCampaignId,
          body: {
            campaignName,
            title,
            message,
            description: description || undefined,
            imageUrl: imageUrl || undefined,
            icon: icon || undefined,
            category,
            customCategory: customCategory || undefined,
            priority,
            actionUrl: actionUrl || undefined,
            channels,
            audience,
            scheduleAt: dispatchMode === 'SCHEDULE' && scheduleAt ? new Date(scheduleAt).toISOString() : undefined,
            timezone,
          },
        }).unwrap();
        if (dispatchMode === 'SEND_NOW') {
          await sendCampaign({ id: editingCampaignId, confirmHighImpact }).unwrap();
        }
        setBanner('Broadcast campaign updated successfully.');
      } else {
        const created = await createBroadcast({
          campaignName: campaignName || title,
          title,
          message,
          description: description || undefined,
          imageUrl: imageUrl || undefined,
          icon: icon || undefined,
          category,
          customCategory: category === 'CUSTOM' ? customCategory : undefined,
          priority,
          actionUrl: actionUrl || undefined,
          channels,
          audience,
          dispatchMode,
          scheduleAt:
            dispatchMode === 'SCHEDULE' && scheduleAt
              ? new Date(scheduleAt).toISOString()
              : undefined,
          timezone,
          confirmHighImpact,
        }).unwrap();
        setBanner(
          `Broadcast "${created.campaignName}" (${created.status}) created cleanly for ${created.stats?.estimatedRecipients ?? 0} recipient(s).`,
        );
        setSelectedCampaignId(created._id);
      }
      setEditingCampaignId(null);
      setSubTab('CAMPAIGNS');
    } catch (err) {
      setErrBanner(
        (err as { data?: { message?: string } })?.data?.message || 'Broadcast submission failed',
      );
    }
  };

  const loadCampaignIntoComposer = (c: BroadcastCampaignRecord) => {
    resetMessages();
    setEditingCampaignId(c._id);
    setCampaignName(c.campaignName);
    setTitle(c.title);
    setMessage(c.message);
    setDescription(c.description || '');
    setImageUrl(c.imageUrl || '');
    setIcon(c.icon || 'megaphone');
    setCategory(c.category);
    setCustomCategory(c.customCategory || '');
    setPriority(c.priority);
    setActionUrl(c.actionUrl || '');
    setChannels(c.channels);
    setAudienceType((c.audienceType as AudienceDefinitionPayload['audienceType']) || 'ROLE');
    setSelectedRoles(c.selectedRoles || []);
    setExcludedRoles(c.excludedRoles || []);
    setSelectedDepartments(c.selectedDepartments || []);
    setSelectedTeams(c.selectedTeams || []);
    setDispatchMode(c.status === 'SCHEDULED' ? 'SCHEDULE' : 'DRAFT');
    if (c.scheduleAt) {
      setScheduleAt(new Date(c.scheduleAt).toISOString().slice(0, 16));
    }
    setSubTab('COMPOSER');
  };

  const handleExportDeliveriesCsv = async (campaignId: string) => {
    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
      const tokens = getStoredTokens();
      const resp = await fetch(
        `${apiBase}/admin/notifications/campaigns/${campaignId}/deliveries/export`,
        {
          headers: tokens?.accessToken
            ? { Authorization: `Bearer ${tokens.accessToken}` }
            : {},
        },
      );
      const raw = await resp.json();
      const csvText = raw?.data?.csv || raw?.csv || '';
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shopixo-campaign-${campaignId}-deliveries.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrBanner('Failed to download delivery report CSV.');
    }
  };

  const kpis = analyticsQuery.data?.kpis;
  const charts = analyticsQuery.data?.charts;

  const statusTone = (status: string): 'blue' | 'emerald' | 'amber' | 'danger' | 'neutral' => {
    if (status === 'COMPLETED' || status === 'DELIVERED' || status === 'READ' || status === 'CLICKED') {
      return 'emerald';
    }
    if (status === 'FAILED' || status === 'CANCELLED') return 'danger';
    if (status === 'PARTIAL_FAILED' || status === 'PENDING_APPROVAL' || status === 'SKIPPED') {
      return 'amber';
    }
    return 'blue';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0049C9] text-white">
              <Megaphone className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-[#0B235B]">
                Notification &amp; Broadcast Management
              </h2>
              <p className="text-xs text-slate-500">
                Centralized audience targeting, RabbitMQ broadcast queues, scheduling, multi-channel delivery &amp; audit reporting
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setEditingCampaignId(null);
              setSubTab('COMPOSER');
            }}
          >
            <Plus className="h-4 w-4" /> Create Broadcast
          </Button>
          <Button size="sm" variant="outline" onClick={() => setSubTab('CAMPAIGNS')}>
            <CalendarClock className="h-4 w-4" /> Campaigns &amp; Schedule
          </Button>
        </div>
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { key: 'OVERVIEW', label: 'Overview & Charts', icon: BarChart3 },
            { key: 'COMPOSER', label: editingCampaignId ? 'Edit Broadcast' : 'Create Notification', icon: Send },
            { key: 'CAMPAIGNS', label: 'Broadcasts & Campaigns', icon: Megaphone },
            { key: 'DELIVERIES', label: 'Delivery Reports', icon: Activity },
            { key: 'TEMPLATES', label: 'Templates', icon: FileText },
            { key: 'CATEGORIES', label: 'Categories', icon: Tag },
            { key: 'SETTINGS', label: 'Settings & Providers', icon: Settings },
            { key: 'AUDIT', label: 'Audit Logs', icon: History },
          ] as Array<{ key: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <Button
              key={item.key}
              size="sm"
              variant={subTab === item.key ? 'primary' : 'secondary'}
              onClick={() => setSubTab(item.key)}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </Button>
          );
        })}
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {banner}
        </div>
      )}
      {errBanner && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {errBanner}
        </div>
      )}

      {/* ===================== 1. OVERVIEW & CHARTS ===================== */}
      {subTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {[
              { label: 'Total Stored Sent', value: kpis?.totalNotificationsSent ?? 0, tone: 'text-[#0049C9]' },
              { label: 'Campaigns Run', value: kpis?.totalBroadcastCampaigns ?? 0, tone: 'text-slate-900' },
              { label: 'Recipients Reached', value: kpis?.totalRecipientsReached ?? 0, tone: 'text-emerald-700' },
              { label: 'Confirmed Delivered', value: kpis?.successfullyDelivered ?? 0, tone: 'text-emerald-600' },
              { label: 'Provider Accepted', value: kpis?.providerAccepted ?? 0, tone: 'text-indigo-600' },
              { label: 'Push Sent', value: kpis?.pushNotificationsSent ?? 0, tone: 'text-sky-600' },
              { label: 'Email Sent', value: kpis?.emailNotificationsSent ?? 0, tone: 'text-violet-600' },
              { label: 'SMS Sent', value: kpis?.smsNotificationsSent ?? 0, tone: 'text-amber-600' },
              { label: 'Failed Jobs', value: kpis?.failedNotifications ?? 0, tone: 'text-rose-600' },
              { label: 'Pending / Queued', value: kpis?.pendingNotifications ?? 0, tone: 'text-amber-600' },
              { label: 'Scheduled', value: kpis?.scheduledNotifications ?? 0, tone: 'text-blue-600' },
              { label: 'Read', value: kpis?.readNotifications ?? 0, tone: 'text-emerald-700' },
              { label: 'Unread', value: kpis?.unreadNotifications ?? 0, tone: 'text-slate-600' },
              { label: 'CTR %', value: `${kpis?.clickThroughRatePct ?? 0}%`, tone: 'text-[#0049C9]' },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardBody className="p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {stat.label}
                  </p>
                  <p className={`mt-1 text-xl font-extrabold ${stat.tone}`}>{stat.value}</p>
                </CardBody>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Daily Notifications Chart */}
            <Card>
              <CardHeader title="Daily Notification Activity (Last 30 Days)" subtitle="Live database delivery volume" />
              <CardBody className="space-y-2">
                {(charts?.dailySent ?? []).slice(-10).map((row) => {
                  const max = Math.max(1, ...(charts?.dailySent ?? []).map((r) => r.sent));
                  return (
                    <div key={row._id} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono text-slate-600">{row._id}</span>
                        <span className="font-bold text-slate-800">
                          {row.sent} sent {row.failed > 0 ? `(${row.failed} failed)` : ''}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0049C9]"
                          style={{ width: `${Math.max(4, (row.sent / max) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {(charts?.dailySent ?? []).length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No campaign delivery activity recorded yet. Create a broadcast to view daily volume.
                  </p>
                )}
              </CardBody>
            </Card>

            {/* Weekly & Monthly Activity */}
            <Card>
              <CardHeader title="Weekly Notification Resolution & Volume" subtitle="Aggregated by ISO week" />
              <CardBody className="space-y-2.5">
                {(charts?.weeklyActivity ?? []).map((w) => {
                  const max = Math.max(1, ...(charts?.weeklyActivity ?? []).map((r) => r.sent));
                  return (
                    <div key={w.week} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-slate-700">Week of {w.week}</span>
                        <span className="font-bold text-slate-900">{w.sent} total</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600"
                          style={{ width: `${Math.max(4, (w.sent / max) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {(charts?.weeklyActivity ?? []).length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Weekly trends appear automatically once broadcasts are sent.
                  </p>
                )}
              </CardBody>
            </Card>

            {/* Role Distribution */}
            <Card>
              <CardHeader title="Role-Wise Notification Distribution" subtitle="Customers, Sellers, Riders, Support, Bloggers & Admins" />
              <CardBody className="space-y-2">
                {(charts?.roleDistribution ?? []).map((r) => {
                  const total = Math.max(
                    1,
                    (charts?.roleDistribution ?? []).reduce((acc, x) => acc + x.count, 0),
                  );
                  return (
                    <div key={r.role} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-slate-700">{r.role}</span>
                        <span className="font-bold text-slate-900">{r.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600"
                          style={{ width: `${Math.max(4, (r.count / total) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardBody>
            </Card>

            {/* Channel Performance */}
            <Card>
              <CardHeader
                title="Channel-Wise Delivery Performance"
                subtitle="Provider acceptance is tracked separately from confirmed device delivery"
              />
              <CardBody className="space-y-2.5">
                {(charts?.channelPerformance ?? []).map((ch) => (
                  <div
                    key={ch.channel}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-extrabold text-[#0B235B]">{ch.channel}</span>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone="emerald">Delivered: {ch.delivered}</Badge>
                      <Badge tone="blue">Provider Accepted: {ch.accepted}</Badge>
                      <Badge tone="amber">Skipped: {ch.skipped}</Badge>
                      <Badge tone="danger">Failed: {ch.failed}</Badge>
                    </div>
                  </div>
                ))}
                {(charts?.channelPerformance ?? []).length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Channel performance breakdown populates as campaigns dispatch.
                  </p>
                )}
              </CardBody>
            </Card>

            {/* Read vs Unread + Failed vs Successful */}
            <Card>
              <CardHeader title="Read vs Unread In-App Notifications" />
              <CardBody className="grid grid-cols-2 gap-3">
                {(charts?.readVsUnread ?? []).map((r) => (
                  <div key={r.label} className="rounded-xl border border-slate-200 p-4 text-center">
                    <p className="text-xs font-semibold text-slate-500">{r.label}</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#0B235B]">{r.count}</p>
                  </div>
                ))}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Provider Connectivity Diagnostics"
                subtitle="Live backend status across FCM Web/Mobile Push, VAPID, Email, SMS & Socket.IO"
              />
              <CardBody className="grid gap-2 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>In-App &amp; Socket.IO</span>
                  <Badge tone="emerald">READY</Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>
                    Firebase FCM{' '}
                    {analyticsQuery.data?.providers?.push?.fcmProjectId
                      ? `(${String(analyticsQuery.data.providers.push.fcmProjectId)})`
                      : ''}
                  </span>
                  <Badge tone={analyticsQuery.data?.providers?.push?.fcmConfigured ? 'emerald' : 'amber'}>
                    {analyticsQuery.data?.providers?.push?.fcmConfigured ? 'READY' : 'NOT SET'}
                  </Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>Web Push (FCM / VAPID)</span>
                  <Badge tone={analyticsQuery.data?.providers?.push?.webPushReady ? 'emerald' : 'amber'}>
                    {analyticsQuery.data?.providers?.push?.fcmWebPushReady
                      ? 'FCM WEB READY'
                      : analyticsQuery.data?.providers?.push?.webPushReady
                        ? 'VAPID READY'
                        : 'NOT SET'}
                  </Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>Mobile Push (Expo / APNs)</span>
                  <Badge tone={analyticsQuery.data?.providers?.push?.expoPushReady ? 'emerald' : 'amber'}>
                    {analyticsQuery.data?.providers?.push?.apnsDirectReady
                      ? 'EXPO + APNS'
                      : 'EXPO + FCM'}
                  </Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>SMTP Email</span>
                  <Badge tone={analyticsQuery.data?.providers?.emailConfigured ? 'emerald' : 'amber'}>
                    {analyticsQuery.data?.providers?.emailConfigured ? 'CONFIGURED' : 'NOT SET'}
                  </Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5 flex justify-between items-center">
                  <span>NestSMS (OTP codes only)</span>
                  <Badge tone={analyticsQuery.data?.providers?.smsConfigured ? 'emerald' : 'amber'}>
                    {analyticsQuery.data?.providers?.smsConfigured ? 'CONFIGURED' : 'NOT SET'}
                  </Badge>
                </div>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* ===================== 2. COMPOSER & AUDIENCE BUILDER ===================== */}
      {subTab === 'COMPOSER' && (
        <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-5">
            <Card>
              <CardHeader
                title={editingCampaignId ? 'Edit Broadcast Campaign' : 'Step 1: Notification Content & Channels'}
                subtitle="Craft announcement, select category, priority, deep link & multi-channel delivery"
              />
              <CardBody className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Campaign Name *</label>
                    <Input
                      value={campaignName}
                      onChange={(e) => setCampaignName(e.target.value)}
                      placeholder="e.g. Dashain Mega Offer Alert"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Load Reusable Template</label>
                    <select
                      onChange={(e) => {
                        const found = (templatesQuery.data ?? []).find((t) => t._id === e.target.value);
                        if (!found) return;
                        setTitle(found.titleTemplate);
                        setMessage(found.bodyTemplate);
                        setCategory(found.category || 'GENERAL_ANNOUNCEMENT');
                        if (found.channels?.length) setChannels(found.channels);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">-- Choose saved template --</option>
                      {(templatesQuery.data ?? []).map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.name || t.eventKey} ({t.category})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Notification Title *</label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Concise headline shown on banner & push"
                    className="mt-1"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Notification Message *</label>
                  <textarea
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Primary message body. Supports validated variables like {{user_name}}"
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs focus:border-[#0049C9] focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-semibold text-slate-500">Insert variable:</span>
                    {PLACEHOLDER_CHIPS.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        onClick={() => setMessage((prev) => `${prev} ${ph}`.trim())}
                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-[#0049C9] hover:bg-blue-100 cursor-pointer"
                      >
                        {ph}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Extended Description (Optional)</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detailed campaign notes or policy details shown when user expands the alert"
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    >
                      {(categoriesQuery.data ?? []).map((cat) => (
                        <option key={cat.key} value={cat.key}>
                          {cat.name}
                        </option>
                      ))}
                      <option value="CUSTOM">Custom Category</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Priority</label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as typeof priority)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="LOW">LOW</option>
                      <option value="NORMAL">NORMAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Action Deep Link URL</label>
                    <Input
                      value={actionUrl}
                      onChange={(e) => setActionUrl(e.target.value)}
                      placeholder="/deals or /account?tab=orders"
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                {category === 'CUSTOM' && (
                  <div>
                    <label className="text-xs font-bold text-slate-700">Custom Category Label</label>
                    <Input
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      placeholder="e.g. Festival Campaign"
                      className="mt-1"
                    />
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Notification Image URL (Optional)</label>
                    <Input
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://res.cloudinary.com/..."
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Icon Identifier</label>
                    <Input
                      value={icon}
                      onChange={(e) => setIcon(e.target.value)}
                      placeholder="megaphone / bell / shield-alert"
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Delivery Channels *</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {CHANNEL_OPTIONS.map((ch) => {
                      const active = channels.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() =>
                            setChannels((prev) =>
                              prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch],
                            )
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'border-[#0049C9] bg-[#0049C9] text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {ch.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Step 2: Advanced Audience Targeting"
                subtitle="Target everyone, single/multiple roles, support departments, staff teams, specific individuals or filtered segments"
              />
              <CardBody className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'EVERYONE', label: 'All Shopixo Users' },
                      { key: 'ROLE', label: 'Single Role' },
                      { key: 'MULTIPLE_ROLES', label: 'Multiple Roles' },
                      { key: 'DEPARTMENT', label: 'Support Department' },
                      { key: 'TEAM', label: 'Staff Team' },
                      { key: 'INDIVIDUALS', label: 'Specific Individuals' },
                      { key: 'FILTERS', label: 'Advanced Filters' },
                    ] as const
                  ).map((mode) => (
                    <Button
                      key={mode.key}
                      size="sm"
                      variant={audienceType === mode.key ? 'primary' : 'outline'}
                      onClick={() => setAudienceType(mode.key)}
                    >
                      {mode.label}
                    </Button>
                  ))}
                </div>

                {audienceType === 'EVERYONE' && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
                    <p className="font-bold text-amber-900 flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4" /> Platform-Wide Broadcast Mode
                    </p>
                    <p className="text-amber-800">
                      Includes all active non-suspended accounts across Shopixo. Suspended accounts are automatically excluded.
                    </p>
                    {isSuperAdmin && (
                      <label className="flex items-center gap-2 font-semibold text-amber-900">
                        <input
                          type="checkbox"
                          checked={includeSuperAdmins}
                          onChange={(e) => setIncludeSuperAdmins(e.target.checked)}
                        />
                        Also include Super Admin accounts
                      </label>
                    )}
                    <div>
                      <p className="font-semibold text-slate-700 mb-1">Optional Role Exclusions:</p>
                      <div className="flex flex-wrap gap-2">
                        {ROLE_OPTIONS.filter((r) => r.key !== 'SUPER_ADMIN').map((r) => (
                          <label key={r.key} className="inline-flex items-center gap-1.5 rounded bg-white px-2 py-1 border border-slate-200">
                            <input
                              type="checkbox"
                              checked={excludedRoles.includes(r.key)}
                              onChange={(e) =>
                                setExcludedRoles((prev) =>
                                  e.target.checked
                                    ? [...prev, r.key]
                                    : prev.filter((x) => x !== r.key),
                                )
                              }
                            />
                            Exclude {r.label}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {(audienceType === 'ROLE' || audienceType === 'MULTIPLE_ROLES' || audienceType === 'FILTERS') && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">
                      {audienceType === 'FILTERS' ? 'Limit Filter Segment by Role (Optional)' : 'Select Target Role(s)'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ROLE_OPTIONS.filter((r) => isSuperAdmin || r.key !== 'SUPER_ADMIN').map((r) => {
                        const checked = selectedRoles.includes(r.key);
                        return (
                          <button
                            key={r.key}
                            type="button"
                            onClick={() => {
                              if (audienceType === 'ROLE') {
                                setSelectedRoles([r.key]);
                              } else {
                                setSelectedRoles((prev) =>
                                  prev.includes(r.key)
                                    ? prev.filter((x) => x !== r.key)
                                    : [...prev, r.key],
                                );
                              }
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                              checked
                                ? 'border-[#0049C9] bg-blue-50 text-[#0049C9]'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {audienceType === 'DEPARTMENT' && (
                  <div className="flex flex-wrap gap-2">
                    {DEPARTMENT_OPTIONS.map((dept) => {
                      const active = selectedDepartments.includes(dept.key);
                      return (
                        <button
                          key={dept.key}
                          type="button"
                          onClick={() =>
                            setSelectedDepartments((prev) =>
                              prev.includes(dept.key)
                                ? prev.filter((x) => x !== dept.key)
                                : [...prev, dept.key],
                            )
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? 'border-[#0049C9] bg-blue-50 text-[#0049C9]'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {dept.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {audienceType === 'TEAM' && (
                  <div className="flex flex-wrap gap-2">
                    {TEAM_OPTIONS.map((team) => {
                      const active = selectedTeams.includes(team.key);
                      return (
                        <button
                          key={team.key}
                          type="button"
                          onClick={() =>
                            setSelectedTeams((prev) =>
                              prev.includes(team.key)
                                ? prev.filter((x) => x !== team.key)
                                : [...prev, team.key],
                            )
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? 'border-[#0049C9] bg-blue-50 text-[#0049C9]'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {team.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {audienceType === 'INDIVIDUALS' && (
                  <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={recipientRoleFilter}
                        onChange={(e) => setRecipientRoleFilter(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <option value="ALL">All Roles</option>
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.key} value={r.key}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <Input
                          value={recipientSearch}
                          onChange={(e) => setRecipientSearch(e.target.value)}
                          placeholder="Search by Name, User ID, Employee ID, Blogger ID, Email, or Mobile..."
                          className="pl-8 text-xs"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const list = recipientsQuery.data ?? [];
                          setSelectedUsers((prev) => {
                            const existing = new Set(prev.map((p) => p.userId));
                            const added = list
                              .filter((u) => !existing.has(u.userId))
                              .map((u) => ({ userId: u.userId, fullName: u.fullName, role: u.role }));
                            return [...prev, ...added];
                          });
                        }}
                      >
                        Select All Matches
                      </Button>
                    </div>

                    {selectedUsers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedUsers.map((sel) => (
                          <span
                            key={sel.userId}
                            className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-[#0049C9]"
                          >
                            {sel.fullName} ({sel.role})
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedUsers((prev) => prev.filter((x) => x.userId !== sel.userId))
                              }
                              className="hover:text-rose-600 cursor-pointer"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {(recipientsQuery.data ?? []).map((u) => {
                        const already = selectedUsers.some((s) => s.userId === u.userId);
                        return (
                          <div
                            key={u.userId}
                            onClick={() => {
                              setSelectedUsers((prev) =>
                                already
                                  ? prev.filter((x) => x.userId !== u.userId)
                                  : [...prev, { userId: u.userId, fullName: u.fullName, role: u.role }],
                              );
                            }}
                            className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <div>
                              <p className="font-bold text-slate-900">
                                {u.fullName}{' '}
                                <span className="font-mono text-[10px] text-slate-500">
                                  {u.employeeId || u.bloggerId || u.userId.slice(-6)}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {u.role} {u.department ? `• ${u.department}` : ''} • {u.maskedEmail || 'no email'}
                              </p>
                            </div>
                            <input type="checkbox" checked={already} readOnly />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Optional Advanced Role-Specific Filters */}
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-[#0049C9]" /> Optional Audience Segment Filters
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                    <Input
                      value={filters.city}
                      onChange={(e) => setFilters((f) => ({ ...f, city: e.target.value }))}
                      placeholder="City / District (e.g. Kathmandu)"
                    />
                    <Input
                      value={filters.state}
                      onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value }))}
                      placeholder="Province / State (e.g. Bagmati)"
                    />
                    <Input
                      value={filters.kycStatus}
                      onChange={(e) => setFilters((f) => ({ ...f, kycStatus: e.target.value }))}
                      placeholder="KYC / Seller Status (e.g. APPROVED)"
                    />
                    <Input
                      value={filters.category}
                      onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                      placeholder="Seller Category"
                    />
                    <Input
                      type="number"
                      value={filters.lastActiveDays}
                      onChange={(e) => setFilters((f) => ({ ...f, lastActiveDays: e.target.value }))}
                      placeholder="Active in last N days"
                    />
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={filters.marketingOptInOnly}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, marketingOptInOnly: e.target.checked }))
                        }
                      />
                      Promo Opt-In Users Only
                    </label>
                  </div>
                </div>
              </CardBody>
            </Card>
          </div>

          {/* RIGHT SIDEBAR: AUDIENCE PREVIEW & SCHEDULE / CONFIRMATION */}
          <div className="space-y-5">
            <Card>
              <CardHeader
                title="Channel Live Preview"
                subtitle="How recipients will see this broadcast"
              />
              <CardBody className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#0049C9]">
                    <span>{category === 'CUSTOM' && customCategory ? customCategory : category}</span>
                    <span>{priority}</span>
                  </div>
                  <p className="mt-1 text-sm font-extrabold text-slate-900">
                    {title || 'Notification Title Preview'}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 whitespace-pre-line">
                    {message || 'Your message body preview appears here as you compose...'}
                  </p>
                  {actionUrl && (
                    <p className="mt-2 text-[11px] font-bold text-[#0049C9]">
                      Action link: {actionUrl}
                    </p>
                  )}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Step 3: Masked Audience Preview"
                subtitle="Preview recipient counts before sending"
              />
              <CardBody className="space-y-3 text-xs">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={previewing}
                  onClick={() => void handlePreviewAudience()}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {previewing ? 'Calculating Audience...' : 'Resolve & Preview Audience'}
                </Button>

                {previewResult && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-center">
                        <p className="text-[10px] font-bold text-emerald-700">ELIGIBLE RECIPIENTS</p>
                        <p className="text-xl font-extrabold text-emerald-800">
                          {previewResult.eligibleCount}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-100 border border-slate-200 p-2.5 text-center">
                        <p className="text-[10px] font-bold text-slate-600">EXCLUDED ACCOUNTS</p>
                        <p className="text-xl font-extrabold text-slate-800">
                          {previewResult.excludedCount}
                        </p>
                      </div>
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-center">
                        <p className="text-[10px] font-bold text-amber-700">INVALID CONTACTS</p>
                        <p className="text-lg font-extrabold text-amber-800">
                          {previewResult.invalidContactCount}
                        </p>
                      </div>
                      <div className="rounded-lg bg-blue-50 border border-blue-200 p-2.5 text-center">
                        <p className="text-[10px] font-bold text-[#0049C9]">DUPLICATES REMOVED</p>
                        <p className="text-lg font-extrabold text-[#0049C9]">
                          {previewResult.duplicateCount}
                        </p>
                      </div>
                    </div>

                    {previewResult.samplePreview.length > 0 && (
                      <div className="rounded-lg border border-slate-200 p-2 space-y-1">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          Privacy-Safe Masked Sample
                        </p>
                        {previewResult.samplePreview.slice(0, 5).map((s) => (
                          <div key={s.userId} className="flex justify-between text-[11px] text-slate-700">
                            <span>
                              {s.displayName} ({s.role})
                            </span>
                            <span className="font-mono text-slate-500">{s.maskedEmail || s.maskedPhone || 'In-App'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Step 4: Dispatch & Schedule" />
              <CardBody className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-1.5">
                  {(['SEND_NOW', 'SCHEDULE', 'DRAFT'] as const).map((m) => (
                    <Button
                      key={m}
                      size="sm"
                      variant={dispatchMode === m ? 'primary' : 'outline'}
                      onClick={() => setDispatchMode(m)}
                    >
                      {m === 'SEND_NOW' ? 'Send Now' : m === 'SCHEDULE' ? 'Schedule' : 'Save Draft'}
                    </Button>
                  ))}
                </div>

                {dispatchMode === 'SCHEDULE' && (
                  <div className="grid gap-2">
                    <Input
                      type="datetime-local"
                      value={scheduleAt}
                      onChange={(e) => setScheduleAt(e.target.value)}
                    />
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="Asia/Kathmandu">Asia/Kathmandu (NPT)</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </div>
                )}

                {audienceType === 'EVERYONE' && (
                  <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 font-semibold text-rose-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmHighImpact}
                      onChange={(e) => setConfirmHighImpact(e.target.checked)}
                      className="mt-0.5"
                    />
                    Confirm global platform-wide broadcast across all active Shopixo roles.
                  </label>
                )}

                <Button
                  className="w-full"
                  disabled={creatingBroadcast || !title.trim() || !message.trim() || channels.length === 0}
                  onClick={() => void handleSubmitBroadcast()}
                >
                  <Send className="h-4 w-4" />
                  {creatingBroadcast
                    ? 'Submitting Broadcast...'
                    : editingCampaignId
                      ? 'Save Broadcast Changes'
                      : dispatchMode === 'SEND_NOW'
                        ? 'Confirm & Dispatch Broadcast'
                        : dispatchMode === 'SCHEDULE'
                          ? 'Confirm & Schedule Broadcast'
                          : 'Save as Draft Campaign'}
                </Button>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* ===================== 3. CAMPAIGNS & SCHEDULES ===================== */}
      {subTab === 'CAMPAIGNS' && (
        <Card>
          <CardHeader
            title="Broadcast Campaigns History & Schedule"
            subtitle="Monitor queued, scheduled, draft, sent, partial-failed & cancelled campaigns"
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'ALL',
                  'SCHEDULED',
                  'DRAFT',
                  'PROCESSING',
                  'COMPLETED',
                  'PARTIAL_FAILED',
                  'FAILED',
                  'CANCELLED',
                  'PENDING_APPROVAL',
                ].map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={campaignStatusFilter === st ? 'primary' : 'outline'}
                    onClick={() => {
                      setCampaignStatusFilter(st);
                      setCampaignPage(1);
                    }}
                  >
                    {st.replace('_', ' ')}
                  </Button>
                ))}
              </div>
              <Input
                value={campaignSearch}
                onChange={(e) => {
                  setCampaignSearch(e.target.value);
                  setCampaignPage(1);
                }}
                placeholder="Search campaign title..."
                className="w-60 text-xs"
              />
            </div>

            <DataTable
              data={campaignsQuery.data?.items ?? []}
              keyExtractor={(c) => c._id}
              emptyTitle="No broadcast campaigns match the active filter."
              columns={[
                {
                  key: 'campaign',
                  header: 'Campaign',
                  render: (c) => (
                    <div>
                      <p className="font-bold text-slate-900">{c.campaignName}</p>
                      <p className="text-xs text-slate-500 line-clamp-1">{c.title}</p>
                      <p className="text-[10px] text-slate-400">
                        {c.category} • {c.channels.join(', ')}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'audience',
                  header: 'Audience',
                  render: (c) => (
                    <div className="text-xs">
                      <Badge tone="neutral">{c.audienceType}</Badge>
                      <p className="mt-1 text-slate-600">
                        {c.stats?.estimatedRecipients ?? 0} recipients
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (c) => (
                    <div className="text-xs space-y-1">
                      <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                      {c.scheduleAt && (
                        <p className="text-[10px] text-slate-500">
                          Sched: {new Date(c.scheduleAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'stats',
                  header: 'Delivery Funnel',
                  render: (c) => (
                    <div className="text-[11px] space-y-0.5">
                      <p>
                        Delivered: <strong>{c.stats?.deliveredCount ?? 0}</strong> | Accepted:{' '}
                        <strong>{c.stats?.providerAcceptedCount ?? 0}</strong>
                      </p>
                      <p>
                        Read: <strong>{c.stats?.readCount ?? 0}</strong> | Failed:{' '}
                        <span className="text-rose-600 font-bold">{c.stats?.failedCount ?? 0}</span>
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (c) => (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedCampaignId(c._id);
                          setSubTab('DELIVERIES');
                        }}
                      >
                        <Activity className="h-3.5 w-3.5" /> Report
                      </Button>
                      {(c.status === 'DRAFT' || c.status === 'SCHEDULED') && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => loadCampaignIntoComposer(c)}
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              void sendCampaign({ id: c._id, confirmHighImpact: true })
                            }
                          >
                            <Send className="h-3.5 w-3.5" /> Send
                          </Button>
                        </>
                      )}
                      {c.status === 'PENDING_APPROVAL' && isSuperAdmin && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void approveCampaign(c._id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                      )}
                      {(c.status === 'SCHEDULED' || c.status === 'PROCESSING' || c.status === 'QUEUED') && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void cancelCampaign(c._id)}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      )}
                      {(c.stats?.failedCount ?? 0) > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void retryCampaignFailed(c._id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Retry Failed
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void duplicateCampaign(c._id)}
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </Button>
                    </div>
                  ),
                },
              ]}
            />

            {campaignsQuery.data?.meta && campaignsQuery.data.meta.totalPages > 1 && (
              <PaginationBar
                page={campaignsQuery.data.meta.page}
                totalPages={campaignsQuery.data.meta.totalPages}
                total={campaignsQuery.data.meta.total}
                limit={campaignsQuery.data.meta.limit}
                onPageChange={(p) => setCampaignPage(p)}
                itemLabel="campaigns"
              />
            )}
          </CardBody>
        </Card>
      )}

      {/* ===================== 4. CAMPAIGN DELIVERY REPORTS ===================== */}
      {subTab === 'DELIVERIES' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Campaign Delivery Report & Failure Diagnostics"
              subtitle={
                campaignDetailQuery.data
                  ? `${campaignDetailQuery.data.campaignName} (${campaignDetailQuery.data.status})`
                  : 'Select a campaign to inspect recipient-level channel delivery tracking'
              }
            />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={selectedCampaignId || ''}
                  onChange={(e) => {
                    setSelectedCampaignId(e.target.value || null);
                    setDeliveryPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold min-w-[260px]"
                >
                  <option value="">-- Select Broadcast Campaign --</option>
                  {(campaignsQuery.data?.items ?? []).map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.campaignName} ({c.status})
                    </option>
                  ))}
                </select>
                {selectedCampaignId && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void retryCampaignFailed(selectedCampaignId)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry All Failed
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void handleExportDeliveriesCsv(selectedCampaignId)}
                    >
                      <Download className="h-3.5 w-3.5" /> Export CSV
                    </Button>
                  </div>
                )}
              </div>

              {campaignDetailQuery.data && (
                <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8 text-center text-xs">
                  {[
                    { k: 'Eligible', v: campaignDetailQuery.data.stats.estimatedRecipients },
                    { k: 'Queued', v: campaignDetailQuery.data.stats.queuedCount },
                    { k: 'Processing', v: campaignDetailQuery.data.stats.processingCount },
                    { k: 'Provider Accepted', v: campaignDetailQuery.data.stats.providerAcceptedCount },
                    { k: 'Delivered', v: campaignDetailQuery.data.stats.deliveredCount },
                    { k: 'Failed', v: campaignDetailQuery.data.stats.failedCount },
                    { k: 'Skipped', v: campaignDetailQuery.data.stats.skippedCount },
                    { k: 'Read / Clicked', v: `${campaignDetailQuery.data.stats.readCount} / ${campaignDetailQuery.data.stats.clickedCount}` },
                  ].map((item) => (
                    <div key={item.k} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <p className="text-[10px] font-bold uppercase text-slate-500">{item.k}</p>
                      <p className="mt-1 text-base font-extrabold text-slate-900">{item.v}</p>
                    </div>
                  ))}
                </div>
              )}

              {selectedCampaignId && (
                <>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <select
                      value={deliveryChannelFilter}
                      onChange={(e) => {
                        setDeliveryChannelFilter(e.target.value);
                        setDeliveryPage(1);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="ALL">All Channels</option>
                      {CHANNEL_OPTIONS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                    <select
                      value={deliveryStatusFilter}
                      onChange={(e) => {
                        setDeliveryStatusFilter(e.target.value);
                        setDeliveryPage(1);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="ALL">All Statuses</option>
                      {[
                        'QUEUED',
                        'PROCESSING',
                        'PROVIDER_ACCEPTED',
                        'DELIVERED',
                        'FAILED',
                        'SKIPPED',
                        'READ',
                        'CLICKED',
                      ].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={deliveryRoleFilter}
                      onChange={(e) => {
                        setDeliveryRoleFilter(e.target.value);
                        setDeliveryPage(1);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="ALL">All Roles</option>
                      <option value="CUSTOMER">CUSTOMER</option>
                      <option value="VENDOR">VENDOR</option>
                      <option value="DELIVERY_PARTNER">DELIVERY_PARTNER</option>
                      <option value="BLOGGER">BLOGGER</option>
                      <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
                      <option value="STAFF_ADMIN">STAFF_ADMIN</option>
                    </select>
                  </div>

                  <DataTable
                    data={deliveriesQuery.data?.items ?? []}
                    keyExtractor={(d) => d._id}
                    emptyTitle="No delivery job records match the active filter."
                    columns={[
                      {
                        key: 'user',
                        header: 'Recipient & Role',
                        render: (d) => (
                          <div className="text-xs">
                            <p className="font-mono font-bold text-slate-900">{d.recipientUserId}</p>
                            <p className="text-[11px] text-slate-500">
                              {d.recipientRole}
                              {d.recipientDepartment ? ` • ${d.recipientDepartment}` : ''}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'channel',
                        header: 'Channel / Provider',
                        render: (d) => (
                          <div className="text-xs">
                            <Badge tone="neutral">{d.channel}</Badge>
                            <p className="mt-0.5 text-[10px] text-slate-500">{d.provider}</p>
                          </div>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status & Attempts',
                        render: (d) => (
                          <div className="text-xs">
                            <Badge tone={statusTone(d.status)}>{d.status}</Badge>
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              Attempts: {d.attemptCount}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'reason',
                        header: 'Failure / Note',
                        render: (d) => (
                          <span className="text-[11px] text-slate-600">
                            {d.failureReason || d.providerMessageId || '—'}
                          </span>
                        ),
                      },
                      {
                        key: 'retry',
                        header: 'Action',
                        render: (d) =>
                          d.status === 'FAILED' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void retrySingleDelivery(d._id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" /> Retry
                            </Button>
                          ) : null,
                      },
                    ]}
                  />

                  {deliveriesQuery.data?.meta && deliveriesQuery.data.meta.totalPages > 1 && (
                    <PaginationBar
                      page={deliveriesQuery.data.meta.page}
                      totalPages={deliveriesQuery.data.meta.totalPages}
                      total={deliveriesQuery.data.meta.total}
                      limit={deliveriesQuery.data.meta.limit}
                      onPageChange={(p) => setDeliveryPage(p)}
                      itemLabel="deliveries"
                    />
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ===================== 5. TEMPLATES ===================== */}
      {subTab === 'TEMPLATES' && (
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <Card>
            <CardHeader
              title="Create / Update Reusable Template"
              subtitle="Validate {{placeholders}} before saving"
            />
            <CardBody className="space-y-3 text-xs">
              <Input
                value={tplEventKey}
                onChange={(e) => setTplEventKey(e.target.value)}
                placeholder="Template Key (e.g. TPL_FLASH_SALE)"
              />
              <Input
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Template Display Name"
              />
              <select
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                {(categoriesQuery.data ?? []).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Input
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="Title Template (e.g. Hi {{user_name}}, Order {{order_id}} Update)"
              />
              <textarea
                rows={4}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="Body Template..."
                className="w-full rounded-lg border border-slate-200 p-2.5"
              />
              <div className="flex flex-wrap gap-1">
                {PLACEHOLDER_CHIPS.map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => setTplBody((b) => `${b} ${ph}`.trim())}
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-[#0049C9] cursor-pointer"
                  >
                    {ph}
                  </button>
                ))}
              </div>
              <Button
                className="w-full"
                onClick={() => {
                  resetMessages();
                  void upsertTemplate({
                    eventKey: tplEventKey,
                    name: tplName,
                    category: tplCategory,
                    roleScope: tplRoles,
                    titleTemplate: tplTitle,
                    bodyTemplate: tplBody,
                    channels: tplChannels,
                    status: 'ACTIVE',
                  })
                    .unwrap()
                    .then(() => {
                      setBanner('Notification template saved.');
                      setTplEventKey('');
                      setTplName('');
                      setTplTitle('');
                      setTplBody('');
                    })
                    .catch((err) =>
                      setErrBanner(
                        (err as { data?: { message?: string } })?.data?.message ||
                          'Template validation failed',
                      ),
                    );
                }}
              >
                <Sparkles className="h-3.5 w-3.5" /> Save Template
              </Button>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Saved Notification Templates" />
            <CardBody className="space-y-2.5">
              {(templatesQuery.data ?? []).map((t) => (
                <div
                  key={t._id}
                  className="rounded-xl border border-slate-200 p-3 text-xs flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900">
                      {t.name || t.eventKey}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge tone="blue">{t.category}</Badge>
                      <Badge tone={t.status === 'ACTIVE' ? 'emerald' : 'neutral'}>
                        {t.status}
                      </Badge>
                    </div>
                  </div>
                  <p className="font-semibold text-slate-700">{t.titleTemplate}</p>
                  <p className="text-slate-500">{t.bodyTemplate}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[10px] text-slate-400">{t.eventKey}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(t.titleTemplate);
                          setMessage(t.bodyTemplate);
                          setCategory(t.category || 'GENERAL_ANNOUNCEMENT');
                          setCampaignName(t.name || t.eventKey);
                          setSubTab('COMPOSER');
                        }}
                        className="font-bold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        Use in Composer
                      </button>
                      <button
                        type="button"
                        onClick={() => void archiveTemplate(t._id)}
                        className="font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3 inline" /> Archive
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ===================== 6. CATEGORIES ===================== */}
      {subTab === 'CATEGORIES' && (
        <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <Card>
            <CardHeader title="Create Custom Notification Category" />
            <CardBody className="space-y-3 text-xs">
              <Input
                value={newCatKey}
                onChange={(e) => setNewCatKey(e.target.value)}
                placeholder="Category Key (e.g. FESTIVAL_FLASH)"
              />
              <Input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Display Name"
              />
              <Input
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Description"
              />
              <Button
                className="w-full"
                onClick={() =>
                  void upsertCategory({
                    key: newCatKey,
                    name: newCatName,
                    description: newCatDesc,
                    isActive: true,
                  })
                    .unwrap()
                    .then(() => {
                      setBanner('Category saved.');
                      setNewCatKey('');
                      setNewCatName('');
                      setNewCatDesc('');
                    })
                }
              >
                Save Category
              </Button>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Configured Notification Categories" />
            <CardBody className="grid gap-2.5 sm:grid-cols-2">
              {(categoriesQuery.data ?? []).map((cat) => (
                <div key={cat._id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{cat.name}</span>
                    {cat.isMandatory ? (
                      <Badge tone="amber">Mandatory</Badge>
                    ) : (
                      <Badge tone="neutral">Optional</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-slate-500">{cat.description}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">{cat.key}</p>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ===================== 7. SETTINGS ===================== */}
      {subTab === 'SETTINGS' && (
        <Card>
          <CardHeader
            title="Broadcast Governance, Rate Limits & Provider Controls"
            subtitle="Protect platform stability and enforce dual-approval safety thresholds"
          />
          <CardBody className="space-y-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-3.5">
                <p className="font-bold text-slate-700">Batch Processing Chunk Size</p>
                <p className="mt-1 text-lg font-extrabold text-[#0B235B]">
                  {String(settingsQuery.data?.settings?.batchSize ?? 100)} jobs/batch
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5">
                <p className="font-bold text-slate-700">Dual Approval Threshold (Global)</p>
                <p className="mt-1 text-lg font-extrabold text-[#0B235B]">
                  {String(settingsQuery.data?.settings?.highImpactThresholdRecipients ?? 1000)} recipients
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5">
                <p className="font-bold text-slate-700">Max Campaigns / Hour / Staff</p>
                <p className="mt-1 text-lg font-extrabold text-[#0B235B]">
                  {String(settingsQuery.data?.settings?.maxCampaignsPerHourPerActor ?? 25)} / hour
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void updateSettings({
                    enableAutoRetries: !(settingsQuery.data?.settings?.enableAutoRetries ?? true),
                  })
                }
              >
                Toggle Auto Exponential Backoff Retries (Currently:{' '}
                {settingsQuery.data?.settings?.enableAutoRetries === false ? 'OFF' : 'ON'})
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void updateSettings({
                    requireDualApprovalForHighImpactGlobal: !(
                      settingsQuery.data?.settings?.requireDualApprovalForHighImpactGlobal ?? true
                    ),
                  })
                }
              >
                Toggle Dual-Approval Guard (Currently:{' '}
                {settingsQuery.data?.settings?.requireDualApprovalForHighImpactGlobal === false
                  ? 'OFF'
                  : 'ON'}
                )
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* ===================== 8. AUDIT LOGS ===================== */}
      {subTab === 'AUDIT' && (
        <Card>
          <CardHeader
            title="Append-Only Notification & Broadcast Audit Logs"
            subtitle="Immutable log of campaign creation, scheduling, edits, approvals & cancellations"
          />
          <CardBody className="space-y-3">
            <DataTable
              data={auditQuery.data?.items ?? []}
              keyExtractor={(a) => a._id}
              emptyTitle="No notification audit logs yet."
              columns={[
                {
                  key: 'time',
                  header: 'Timestamp',
                  render: (a) => (
                    <span className="text-xs text-slate-500">
                      {new Date(a.createdAt).toLocaleString()}
                    </span>
                  ),
                },
                {
                  key: 'actor',
                  header: 'Actor',
                  render: (a) => (
                    <span className="text-xs font-mono">
                      {a.actorId} ({a.actorRole})
                    </span>
                  ),
                },
                {
                  key: 'action',
                  header: 'Action',
                  render: (a) => <Badge tone="blue">{a.action}</Badge>,
                },
                {
                  key: 'campaign',
                  header: 'Campaign / Target',
                  render: (a) => (
                    <span className="text-xs font-mono text-slate-600">
                      {a.campaignId || a.targetId || '—'}
                    </span>
                  ),
                },
              ]}
            />
            {auditQuery.data?.meta && auditQuery.data.meta.totalPages > 1 && (
              <PaginationBar
                page={auditQuery.data.meta.page}
                totalPages={auditQuery.data.meta.totalPages}
                total={auditQuery.data.meta.total}
                limit={auditQuery.data.meta.limit}
                onPageChange={(p) => setAuditPage(p)}
                itemLabel="audit logs"
              />
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
