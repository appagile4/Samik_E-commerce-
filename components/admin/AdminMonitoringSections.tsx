'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Banknote,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Headphones,
  Layers,
  MapPin,
  RefreshCw,
  ScrollText,
  Settings2,
  ShieldAlert,
  Star,
  Trash2,
  Truck,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import {
  PaginationBar,
  paginateSlice,
  type PaginationMeta,
} from '@/components/ui/PaginationBar';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { formatNpr } from '@/lib/utils';

export type AdminSectionKey =
  | 'OVERVIEW'
  | 'SELLERS_KYC'
  | 'ACTIVE_SELLERS'
  | 'PRODUCTS'
  | 'REVIEWS'
  | 'BRANDS'
  | 'WEBSITE_BANNER'
  | 'APP_BANNER'
  | 'ORDERS_RETURNS'
  | 'DELIVERIES_RIDERS'
  | 'DUES_COD'
  | 'PAYOUTS'
  | 'SUPPORT'
  | 'SETTINGS'
  | 'AUDIT'
  | 'GL_GATEWAYS'
  | 'RETURNS_QC'
  | 'DELIVERY_COMP'
  | 'ADS_ADMIN'
  | 'POLICIES_GOVERNANCE'
  | 'SUPPORT_MANAGEMENT'
  | 'BLOGGER_MANAGEMENT'
  | 'NOTIFICATION_MANAGEMENT'
  | 'ADMIN_NOTIFICATIONS';

interface GatewayHealthResp {
  services: Array<{ service: string; status: 'UP' | 'DEGRADED' | 'DOWN' }>;
}

interface AnalyticsOverviewResp {
  currency: string;
  timezone: string;
  sqlAvailable: boolean;
  orders: { total: number; completed: number; cancelled: number };
  gmv: string;
  commissionRevenue: string;
  deliveryPartnerEarningsTotal: string;
  openSupportTickets: number;
}

interface AdminProductsResp {
  items: Array<{
    _id: string;
    name: string;
    sku: string;
    vendorId: string;
    basePrice: number;
    discountPrice?: number | null;
    mainImageUrl?: string;
    approvalStatus: string;
    createdAt?: string;
  }>;
  countsByStatus: Record<string, number>;
  meta?: PaginationMeta;
}

interface AdminFinanceOverviewResp {
  sqlAvailable: boolean;
  payments: Array<{
    id: string;
    orderId: string;
    provider: string;
    status: string;
    amount: string;
    createdAt: string;
  }>;
  vendorWallets: Array<{
    id: string;
    vendorId: string;
    pendingBalance: string;
    availableBalance: string;
    reservedBalance: string;
    withdrawnBalance: string;
  }>;
  vendorWithdrawals: Array<{
    id: string;
    vendorId: string;
    amount: string;
    status: string;
    createdAt: string;
  }>;
  deliveryWallets: Array<{
    id: string;
    partnerId: string;
    totalEarnings: string;
    availableBalance: string;
    paidBalance: string;
  }>;
  deliveryWithdrawals?: Array<{
    id: string;
    partnerId: string;
    amount: string;
    status: string;
    createdAt: string;
  }>;
  codReconciliations: Array<{
    id: string;
    suborderId: string;
    partnerId: string;
    expectedAmount: string;
    collectedAmount: string;
    settledAmount: string;
    status: string;
  }>;
  activeFareRule: {
    name: string;
    baseEarning: string;
    minGuaranteedEarning: string;
  } | null;
  sellerBankAccounts: Array<{
    id: string;
    sellerId: string;
    accountHolderName: string;
    bankName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    verificationStatus: string;
    verificationReference: string | null;
  }>;
}

export function SqlDegradedNotice({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
      <div>
        <p className="font-bold">PostgreSQL transactional ledger temporarily offline</p>
        <p className="mt-0.5">
          MongoDB seller onboarding, catalog, logistics, and engagement monitoring remain live. Update
          PostgreSQL credentials and run migrations to enable SQL settlements and order totals.
        </p>
      </div>
    </div>
  );
}

export function OverviewMonitoringSection({
  pendingSellersCount,
  approvedSellersCount,
}: {
  pendingSellersCount: number;
  approvedSellersCount: number;
}) {
  const healthQuery = useQuery({
    queryKey: ['admin-services-health'],
    queryFn: () => apiRequest<GatewayHealthResp>('/gateway/services-health', { skipAuth: true }),
  });

  const analyticsQuery = useQuery({
    queryKey: ['admin-superadmin-analytics'],
    queryFn: () => apiRequest<AnalyticsOverviewResp>('/analytics/superadmin/overview'),
  });

  const productsQuery = useQuery({
    queryKey: ['admin-products-summary'],
    queryFn: () => apiRequest<AdminProductsResp>('/admin/products?limit=5'),
  });

  const storesQuery = useQuery({
    queryKey: ['admin-public-stores-summary'],
    queryFn: () =>
      apiRequest<{ meta?: { total?: number } }>('/stores/public?limit=1', { skipAuth: true }),
  });

  const logisticsQuery = useQuery({
    queryKey: ['admin-logistics-overview-mini'],
    queryFn: () =>
      apiRequest<{
        summary?: {
          totalPartners: number;
          onlinePartners: number;
          deliveringPartners: number;
          activeDeliveriesCount: number;
          deliveredToday: number;
          pendingApplicationsCount: number;
        };
      }>('/admin/logistics/overview'),
  });

  const activeStoresCount = storesQuery.data?.meta?.total ?? 0;

  return (
    <div className="space-y-5">
      <SqlDegradedNotice visible={analyticsQuery.data?.sqlAvailable === false} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardBody className="p-4">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
              Pending Seller Approvals
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#B47B00]">{pendingSellersCount}</p>
            <p className="text-[11px] text-[var(--ink-muted)]">Awaiting Admin KYC sign-off</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
              Live Approved Sellers
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#16A34A]">
              {Math.max(approvedSellersCount, activeStoresCount)}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              KYC approved: {approvedSellersCount} · Active stores: {activeStoresCount}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
              Pending Product Reviews
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#0049C9]">
              {productsQuery.data?.countsByStatus?.PENDING ?? 0}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Approved catalog: {productsQuery.data?.countsByStatus?.APPROVED ?? 0}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
              Gross GMV &amp; Support Open
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--ink-primary)]">
              {formatNpr(analyticsQuery.data?.gmv ?? 0)}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Open tickets: {analyticsQuery.data?.openSupportTickets ?? 0}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
              Delivery Fleet Online
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#0049C9]">
              {logisticsQuery.data?.summary?.onlinePartners ?? 0} / {logisticsQuery.data?.summary?.totalPartners ?? 0}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Active drops: {logisticsQuery.data?.summary?.activeDeliveriesCount ?? 0} · Delivered today: {logisticsQuery.data?.summary?.deliveredToday ?? 0}
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Microservices Cluster Health Monitor"
          subtitle="Live gateway heartbeat across ports 3001 - 3010"
          action={
            <Button size="sm" variant="outline" onClick={() => void healthQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh Health
            </Button>
          }
        />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(healthQuery.data?.services ?? []).map((svc) => (
              <div
                key={svc.service}
                className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#0049C9]" />
                  <span className="text-xs font-semibold">{svc.service}</span>
                </div>
                <Badge
                  tone={
                    svc.status === 'UP' ? 'emerald' : svc.status === 'DEGRADED' ? 'amber' : 'danger'
                  }
                >
                  {svc.status}
                </Badge>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

export function ProductModerationSection() {
  const queryClient = useQueryClient();
  const PAGE_SIZE = 15;
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: ['admin-products-list', statusFilter, search, page],
    queryFn: () =>
      apiRequest<AdminProductsResp>(
        `/admin/products?approvalStatus=${statusFilter}&search=${encodeURIComponent(search)}&page=${page}&limit=${PAGE_SIZE}`,
      ),
  });

  const moderate = async (productId: string, approvalStatus: 'APPROVED' | 'REJECTED') => {
    setBusyId(productId);
    setFeedback(null);
    try {
      await apiRequest(`/products/${productId}/moderation`, {
        method: 'PATCH',
        body: JSON.stringify({
          approvalStatus,
          reason: approvalStatus === 'REJECTED' ? 'Listing guidelines mismatch' : 'Approved by admin',
        }),
      });
      setFeedback(`Product updated to ${approvalStatus}.`);
      const currentItems = productsQuery.data?.items ?? [];
      if (statusFilter !== 'ALL' && page > 1 && currentItems.length <= 1) {
        setPage((p) => Math.max(1, p - 1));
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-products-list'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-products-summary'] });
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : 'Moderation failed');
    } finally {
      setBusyId(null);
    }
  };

  const counts = productsQuery.data?.countsByStatus ?? {};
  const totalAllStatuses = Object.values(counts).reduce((sum, count) => sum + Number(count || 0), 0);
  const meta = productsQuery.data?.meta;

  return (
    <Card>
      <CardHeader
        title="Product Catalog Moderation"
        subtitle="Inspect vendor listings and control marketplace visibility"
        action={<Boxes className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody className="space-y-4">
        {feedback && (
          <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
            {feedback}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => {
              const count =
                st === 'ALL'
                  ? totalAllStatuses || meta?.total || productsQuery.data?.items.length || 0
                  : counts[st] ?? 0;
              return (
                <Button
                  key={st}
                  size="sm"
                  variant={statusFilter === st ? 'primary' : 'outline'}
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                >
                  {st} ({count})
                </Button>
              );
            })}
          </div>
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, SKU or vendorId..."
            className="h-9 w-64 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs"
          />
        </div>
        <DataTable
          data={productsQuery.data?.items ?? []}
          loading={productsQuery.isLoading}
          keyExtractor={(r) => r._id}
          columns={[
            {
              key: 'name',
              header: 'Product',
              render: (r) => (
                <div className="flex items-center gap-2.5">
                  {r.mainImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.mainImageUrl}
                      alt={r.name}
                      className="h-9 w-9 shrink-0 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] object-cover"
                    />
                  ) : null}
                  <span className="font-semibold text-xs text-[#0F172A]">{r.name}</span>
                </div>
              ),
            },
            {
              key: 'sku',
              header: 'SKU / Vendor',
              render: (r) => (
                <span className="font-mono text-xs">
                  {r.sku} · {r.vendorId.slice(-6)}
                </span>
              ),
            },
            {
              key: 'price',
              header: 'Base Price',
              align: 'right',
              render: (r) => formatNpr(r.discountPrice ?? r.basePrice),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <Badge
                  tone={
                    r.approvalStatus === 'APPROVED'
                      ? 'emerald'
                      : r.approvalStatus === 'REJECTED' || r.approvalStatus === 'SUSPENDED'
                        ? 'danger'
                        : 'amber'
                  }
                >
                  {r.approvalStatus}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) => {
                const isApproved = r.approvalStatus === 'APPROVED';
                const isRejected =
                  r.approvalStatus === 'REJECTED' || r.approvalStatus === 'SUSPENDED';
                return (
                  <div className="flex gap-2">
                    {!isApproved && (
                      <Button
                        size="sm"
                        loading={busyId === r._id}
                        onClick={() => void moderate(r._id, 'APPROVED')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                    )}
                    {!isRejected && (
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyId === r._id}
                        onClick={() => void moderate(r._id, 'REJECTED')}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
        <PaginationBar
          page={meta?.page ?? page}
          totalPages={meta?.totalPages ?? 1}
          total={meta?.total ?? productsQuery.data?.items.length ?? 0}
          limit={meta?.limit ?? PAGE_SIZE}
          loading={productsQuery.isFetching}
          onPageChange={setPage}
          itemLabel="products"
        />
      </CardBody>
    </Card>
  );
}

export function OrdersReturnsSection() {
  const PAGE_SIZE = 15;
  const [ordersPage, setOrdersPage] = useState(1);
  const [returnsPage, setReturnsPage] = useState(1);

  const ordersQuery = useQuery({
    queryKey: ['admin-orders-list', ordersPage],
    queryFn: () =>
      apiRequest<{
        sqlAvailable: boolean;
        items: Array<{
          id: string;
          orderNumber: string;
          status: string;
          paymentStatus: string;
          paymentMethod: string;
          finalPayableAmount: string;
          createdAt: string;
        }>;
        meta?: PaginationMeta;
      }>(`/admin/orders?page=${ordersPage}&limit=${PAGE_SIZE}`),
  });

  const returnsQuery = useQuery({
    queryKey: ['admin-returns-list'],
    queryFn: () =>
      apiRequest<{
        sqlAvailable: boolean;
        items: Array<{
          id: string;
          suborderId: string;
          reason: string;
          status: string;
          requestedAmount: string;
          createdAt: string;
        }>;
      }>('/admin/returns'),
  });

  const pagedReturns = paginateSlice(returnsQuery.data?.items ?? [], returnsPage, PAGE_SIZE);
  const ordersMeta = ordersQuery.data?.meta;

  return (
    <div className="space-y-5">
      <SqlDegradedNotice visible={ordersQuery.data?.sqlAvailable === false} />
      <Card>
        <CardHeader title="Orders & Suborder Pipeline" action={<ClipboardCheck className="h-5 w-5 text-[#0049C9]" />} />
        <DataTable
          data={ordersQuery.data?.items ?? []}
          loading={ordersQuery.isLoading}
          keyExtractor={(r) => r.id}
          emptyTitle="No orders found"
          columns={[
            { key: 'num', header: 'Order #', render: (r) => <span className="font-mono text-xs font-bold">{r.orderNumber}</span> },
            { key: 'method', header: 'Method', render: (r) => <span className="text-xs">{r.paymentMethod}</span> },
            { key: 'pay', header: 'Payment', render: (r) => <Badge tone={r.paymentStatus === 'PAID' ? 'emerald' : 'amber'}>{r.paymentStatus}</Badge> },
            { key: 'status', header: 'Status', render: (r) => <Badge tone="blue">{r.status}</Badge> },
            { key: 'total', header: 'Total', align: 'right', render: (r) => formatNpr(r.finalPayableAmount) },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={ordersMeta?.page ?? ordersPage}
            totalPages={ordersMeta?.totalPages ?? 1}
            total={ordersMeta?.total ?? ordersQuery.data?.items.length ?? 0}
            limit={ordersMeta?.limit ?? PAGE_SIZE}
            loading={ordersQuery.isFetching}
            onPageChange={setOrdersPage}
            itemLabel="orders"
          />
        </div>
      </Card>
      <Card>
        <CardHeader title="Customer Return & Refund Requests" />
        <DataTable
          data={pagedReturns.pageItems}
          loading={returnsQuery.isLoading}
          keyExtractor={(r) => r.id}
          emptyTitle="No return requests found"
          columns={[
            { key: 'sub', header: 'Suborder', render: (r) => <span className="font-mono text-xs">{r.suborderId}</span> },
            { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs">{r.reason}</span> },
            { key: 'st', header: 'Status', render: (r) => <Badge tone="amber">{r.status}</Badge> },
            { key: 'amt', header: 'Requested', align: 'right', render: (r) => formatNpr(r.requestedAmount) },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={pagedReturns.safePage}
            totalPages={pagedReturns.totalPages}
            total={pagedReturns.total}
            limit={PAGE_SIZE}
            loading={returnsQuery.isFetching}
            onPageChange={setReturnsPage}
            itemLabel="return requests"
          />
        </div>
      </Card>
    </div>
  );
}

export function DeliveriesRidersSection() {
  const queryClient = useQueryClient();
  const PAGE_SIZE = 15;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deliveriesPage, setDeliveriesPage] = useState(1);
  const [partnersPage, setPartnersPage] = useState(1);
  const [warehousesPage, setWarehousesPage] = useState(1);
  const [opsMsg, setOpsMsg] = useState<string | null>(null);
  const [cfgForm, setCfgForm] = useState<{
    defaultPackingMinutes: number;
    offerCountdownSeconds: number;
    maxAssignmentMinutes: number;
    gpsFreshnessMaxSeconds: number;
    maxConcurrentDeliveriesPerPartner: number;
    maxActiveOffersPerPartner: number;
    customerHandoverWindowMinutes: number;
    recalculateOnPackingDelay: boolean;
  } | null>(null);

  const opsConfigQuery = useQuery({
    queryKey: ['admin-logistics-ops-config'],
    queryFn: () =>
      apiRequest<{
        defaultPackingMinutes: number;
        offerCountdownSeconds: number;
        maxAssignmentMinutes: number;
        gpsFreshnessMaxSeconds: number;
        maxConcurrentDeliveriesPerPartner: number;
        maxActiveOffersPerPartner: number;
        customerHandoverWindowMinutes: number;
        recalculateOnPackingDelay: boolean;
      }>('/admin/logistics/config'),
  });

  const predictiveDashQuery = useQuery({
    queryKey: ['admin-predictive-dashboard'],
    queryFn: () =>
      apiRequest<{
        summary?: {
          awaitingAssignmentCount?: number;
          activeOffersCount?: number;
          availablePartnersCount?: number;
          busyPartnersCount?: number;
          delayedPickupsCount?: number;
          pendingConfirmationsCount?: number;
          completedHandoversCount?: number;
        };
      }>('/admin/logistics/predictive-dashboard'),
    refetchInterval: 15000,
  });

  const effectiveCfg = cfgForm ?? opsConfigQuery.data;

  const [inspectPartner, setInspectPartner] = useState<{
    _id: string;
    fullName: string;
    phone: string;
    vehicleType: string;
    status: string;
    partnerCode?: string;
    assignedZoneId?: string;
    assignedZoneName?: string;
    securityDepositStatus?: string;
    customerRating?: number;
    completedDeliveriesCount?: number;
    documents?: Array<{ docType: string; cloudinaryPublicId: string; uploadedAt: string }>;
  } | null>(null);
  const [previewDocUrl, setPreviewDocUrl] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [selectedJobIds, setSelectedJobIds] = useState<string[]>([]);
  const [batchPartnerId, setBatchPartnerId] = useState('');
  const [manualAssignMap, setManualAssignMap] = useState<Record<string, string>>({});

  const opsOverviewQuery = useQuery({
    queryKey: ['admin-logistics-overview'],
    refetchInterval: 15000,
    queryFn: () =>
      apiRequest<{
        summary: {
          totalPartners: number;
          onlinePartners: number;
          deliveringPartners: number;
          onBreakPartners: number;
          activeDeliveriesCount: number;
          deliveredToday: number;
          failedToday: number;
          returnsActive: number;
          batchesActive: number;
        };
        liveFleetLocations: Array<{
          _id: string;
          fullName: string;
          vehicleType: string;
          dutyStatus?: string;
          lastLat: number;
          lastLng: number;
          lastHeartbeatAt?: string;
          assignedZoneName?: string;
          activeDeliveriesCount?: number;
        }>;
      }>('/admin/logistics/overview'),
  });

  const zonesQuery = useQuery({
    queryKey: ['admin-logistics-zones'],
    queryFn: () =>
      apiRequest<Array<{ _id: string; name: string; code: string; city: string }>>(
        '/admin/logistics/zones',
      ),
  });

  const batchesQuery = useQuery({
    queryKey: ['admin-logistics-batches'],
    queryFn: () =>
      apiRequest<
        Array<{
          _id: string;
          batchCode: string;
          partnerId?: string;
          deliveryIds: string[];
          totalDistanceKm: number;
          estimatedDurationMin: number;
          status: string;
        }>
      >('/admin/logistics/batches'),
  });

  const deliveriesQuery = useQuery({
    queryKey: ['admin-deliveries', deliveriesPage],
    queryFn: () =>
      apiRequest<{
        items: Array<{
          _id: string;
          orderId: string;
          suborderId: string;
          status: string;
          jobType?: string;
          taskKind?: string;
          distanceKm: number;
          codAmountToCollect: string;
          assignedPartnerId: string | null;
          handoverStatus?: string | null;
          waitingAtSellerMinutes?: number | null;
          preparationStatus?: string | null;
          batchId?: string | null;
        }>;
        meta?: PaginationMeta;
      }>(`/admin/deliveries?page=${deliveriesPage}&limit=${PAGE_SIZE}`),
  });

  const partnersQuery = useQuery({
    queryKey: ['admin-delivery-partners', partnersPage],
    queryFn: () =>
      apiRequest<{
        items: Array<{
          _id: string;
          fullName: string;
          phone: string;
          vehicleType: string;
          status: string;
          isOnline: boolean;
          dutyStatus?: string;
          partnerCode?: string;
          assignedZoneId?: string;
          assignedZoneName?: string;
          securityDepositStatus?: string;
          customerRating?: number;
          completedDeliveriesCount?: number;
          documents?: Array<{ docType: string; cloudinaryPublicId: string; uploadedAt: string }>;
        }>;
        meta?: PaginationMeta;
      }>(`/admin/delivery-partners?page=${partnersPage}&limit=${PAGE_SIZE}`),
  });

  const warehousesQuery = useQuery({
    queryKey: ['admin-warehouses', warehousesPage],
    queryFn: () =>
      apiRequest<{
        items: Array<{
          _id: string;
          warehouseName: string;
          contactPerson: string;
          mobileNumber: string;
          city: string;
          state: string;
          pinCode: string;
          warehouseType: string;
        }>;
        meta?: PaginationMeta;
      }>(`/admin/warehouses?page=${warehousesPage}&limit=${PAGE_SIZE}`),
  });

  const reviewRider = async (
    partnerId: string,
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'RESUBMISSION_REQUIRED',
    zoneId?: string,
  ) => {
    setBusyId(partnerId);
    setOpsMsg(null);
    try {
      const zoneObj = (zonesQuery.data ?? []).find((z) => z._id === zoneId);
      await apiRequest(`/delivery-partners/admin/${partnerId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reason:
            status === 'REJECTED'
              ? 'KYC documents incomplete'
              : status === 'SUSPENDED'
                ? 'Suspended by delivery operations admin'
                : status === 'RESUBMISSION_REQUIRED'
                  ? 'Please re-upload clearer vehicle / ID document photos'
                  : 'Approved by ops admin',
          assignedZoneId: zoneObj?._id ?? zoneId ?? undefined,
          assignedZoneName: zoneObj?.name ?? undefined,
        }),
      });
      setOpsMsg(`Partner updated to ${status}`);
      setInspectPartner(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-delivery-partners'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-logistics-overview'] }),
      ]);
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Unable to review rider');
    } finally {
      setBusyId(null);
    }
  };

  const openSignedPreview = async (publicId: string) => {
    try {
      const res = await apiRequest<{ signedUrl: string }>(
        `/admin/logistics/kyc-document-preview?publicId=${encodeURIComponent(publicId)}`,
      );
      setPreviewDocUrl(res.signedUrl);
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Failed to load signed document URL');
    }
  };

  const handleManualAssign = async (deliveryId: string) => {
    const targetPartner = manualAssignMap[deliveryId];
    if (!targetPartner) return;
    setBusyId(deliveryId);
    setOpsMsg(null);
    try {
      await apiRequest(`/admin/logistics/deliveries/${deliveryId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ partnerId: targetPartner, reason: 'Ops manual dispatch' }),
      });
      setOpsMsg(`Assigned delivery ${deliveryId.slice(-6)} cleanly.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-deliveries'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-logistics-overview'] }),
      ]);
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Manual assignment failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBatch = async () => {
    if (selectedJobIds.length === 0) return;
    setBusyId('batch-create');
    setOpsMsg(null);
    try {
      await apiRequest('/admin/logistics/batches', {
        method: 'POST',
        body: JSON.stringify({
          deliveryIds: selectedJobIds,
          partnerId: batchPartnerId || undefined,
        }),
      });
      setSelectedJobIds([]);
      setOpsMsg('Multi-order delivery route batch optimized and created.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-logistics-batches'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-deliveries'] }),
      ]);
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Batch creation failed');
    } finally {
      setBusyId(null);
    }
  };

  const saveOpsConfig = async () => {
    if (!effectiveCfg) return;
    setBusyId('ops-config');
    setOpsMsg(null);
    try {
      await apiRequest('/admin/logistics/config', {
        method: 'PUT',
        body: JSON.stringify(effectiveCfg),
      });
      setCfgForm(null);
      setOpsMsg('Predictive dispatch & handover policy updated.');
      await queryClient.invalidateQueries({ queryKey: ['admin-logistics-ops-config'] });
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Unable to save dispatch config');
    } finally {
      setBusyId(null);
    }
  };

  const triggerHandoverFallback = async (deliveryId: string) => {
    setBusyId(deliveryId);
    setOpsMsg(null);
    try {
      await apiRequest(`/admin/logistics/deliveries/${deliveryId}/handover-fallback`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Super Admin fallback close after verification' }),
      });
      setOpsMsg('Handover fallback verification closed.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-deliveries'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-predictive-dashboard'] }),
      ]);
    } catch (err) {
      setOpsMsg(err instanceof ApiClientError ? err.message : 'Unable to fallback close handover');
    } finally {
      setBusyId(null);
    }
  };

  const partnersMeta = partnersQuery.data?.meta;
  const warehousesMeta = warehousesQuery.data?.meta;
  const deliveriesMeta = deliveriesQuery.data?.meta;
  const summary = opsOverviewQuery.data?.summary;

  return (
    <div className="space-y-5">
      {opsMsg && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">
          {opsMsg}
        </div>
      )}

      {/* Real-Time Fleet KPIs */}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">Total Fleet</p>
            <p className="mt-1 text-xl font-extrabold">{summary?.totalPartners ?? 0}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">On Duty / Online</p>
            <p className="mt-1 text-xl font-extrabold text-[#16A34A]">{summary?.onlinePartners ?? 0}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">Delivering Now</p>
            <p className="mt-1 text-xl font-extrabold text-[#0049C9]">{summary?.deliveringPartners ?? 0}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">Active Jobs</p>
            <p className="mt-1 text-xl font-extrabold text-[#B47B00]">{summary?.activeDeliveriesCount ?? 0}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">Delivered Today</p>
            <p className="mt-1 text-xl font-extrabold text-[#16A34A]">{summary?.deliveredToday ?? 0}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-3.5">
            <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">Returns / Batches</p>
            <p className="mt-1 text-xl font-extrabold">
              {summary?.returnsActive ?? 0} / {summary?.batchesActive ?? 0}
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Live Fleet Coordinates & Heartbeat Map Table */}
      <Card>
        <CardHeader
          title="Live Delivery Fleet Tracking &amp; Heartbeats (15s Sync)"
          subtitle="Redis Geo + MongoDB heartbeat coordinates for active partners"
          action={<MapPin className="h-5 w-5 text-[#0049C9]" />}
        />
        <CardBody>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(opsOverviewQuery.data?.liveFleetLocations ?? []).map((p) => (
              <div key={p._id} className="rounded-lg border border-[var(--border-hairline)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{p.fullName}</span>
                  <Badge tone={p.dutyStatus === 'DELIVERING' ? 'blue' : p.dutyStatus === 'ONLINE' ? 'emerald' : 'neutral'}>
                    {p.dutyStatus || 'OFFLINE'}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                  {p.vehicleType} {p.assignedZoneName ? `· ${p.assignedZoneName}` : ''}
                </p>
                <p className="mt-1 font-mono text-[11px]">
                  {p.lastLat.toFixed(4)}, {p.lastLng.toFixed(4)}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${p.lastLat},${p.lastLng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block text-[11px] font-semibold text-[#0049C9] hover:underline"
                >
                  Open Live Pin on Map →
                </a>
              </div>
            ))}
            {(opsOverviewQuery.data?.liveFleetLocations?.length ?? 0) === 0 && (
              <p className="text-xs text-[var(--ink-muted)]">No partners have streamed live GPS locations yet.</p>
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Delivery Partner Fleet, KYC Inspection &amp; Zone Assignment" action={<Truck className="h-5 w-5 text-[#0049C9]" />} />
        <DataTable
          data={partnersQuery.data?.items ?? []}
          loading={partnersQuery.isLoading}
          keyExtractor={(r) => r._id}
          columns={[
            {
              key: 'name',
              header: 'Rider / ID',
              render: (r) => (
                <div>
                  <span className="text-xs font-semibold">{r.fullName}</span>
                  {r.partnerCode && <p className="font-mono text-[10px] text-[var(--ink-muted)]">{r.partnerCode}</p>}
                </div>
              ),
            },
            { key: 'phone', header: 'Phone', render: (r) => <span className="font-mono text-xs">{r.phone}</span> },
            { key: 'veh', header: 'Vehicle / Zone', render: (r) => <span className="text-xs">{r.vehicleType}{r.assignedZoneName ? ` · ${r.assignedZoneName}` : ''}</span> },
            {
              key: 'dep',
              header: 'Deposit',
              render: (r) => (
                <Badge tone={r.securityDepositStatus === 'PAID' || r.securityDepositStatus === 'NOT_REQUIRED' ? 'emerald' : 'amber'}>
                  {r.securityDepositStatus || 'PENDING'}
                </Badge>
              ),
            },
            {
              key: 'online',
              header: 'Duty',
              render: (r) => <Badge tone={r.isOnline ? 'emerald' : 'neutral'}>{r.dutyStatus || (r.isOnline ? 'ONLINE' : 'OFFLINE')}</Badge>,
            },
            { key: 'st', header: 'Status', render: (r) => <Badge tone={r.status === 'APPROVED' || r.status === 'ACTIVE' ? 'emerald' : r.status === 'REJECTED' || r.status === 'SUSPENDED' ? 'danger' : 'amber'}>{r.status}</Badge> },
            {
              key: 'act',
              header: 'Actions',
              render: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setInspectPartner(r);
                      setSelectedZoneId(r.assignedZoneId || '');
                      setPreviewDocUrl(null);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" /> Inspect
                  </Button>
                  {r.status !== 'APPROVED' && r.status !== 'ACTIVE' && (
                    <Button size="sm" loading={busyId === r._id} onClick={() => void reviewRider(r._id, 'APPROVED')}>
                      Approve
                    </Button>
                  )}
                  {r.status !== 'SUSPENDED' && (
                    <Button size="sm" variant="danger" loading={busyId === r._id} onClick={() => void reviewRider(r._id, 'SUSPENDED')}>
                      Suspend
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={partnersMeta?.page ?? partnersPage}
            totalPages={partnersMeta?.totalPages ?? 1}
            total={partnersMeta?.total ?? partnersQuery.data?.items.length ?? 0}
            limit={partnersMeta?.limit ?? PAGE_SIZE}
            loading={partnersQuery.isFetching}
            onPageChange={setPartnersPage}
            itemLabel="delivery partners"
          />
        </div>
      </Card>

      {inspectPartner && (
        <Card className="border-2 border-[#0049C9]">
          <CardHeader
            title={`KYC & Zone Inspection: ${inspectPartner.fullName}`}
            subtitle={`Phone: ${inspectPartner.phone} · Vehicle: ${inspectPartner.vehicleType} · Deposit: ${inspectPartner.securityDepositStatus || 'PENDING'}`}
            action={
              <Button size="sm" variant="outline" onClick={() => setInspectPartner(null)}>
                Close
              </Button>
            }
          />
          <CardBody className="space-y-4 text-xs">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="font-bold uppercase text-[11px] text-[var(--ink-secondary)]">Uploaded Private KYC Documents</p>
                {(inspectPartner.documents ?? []).map((doc) => (
                  <div key={doc.cloudinaryPublicId} className="flex items-center justify-between rounded border border-[var(--border-hairline)] p-2">
                    <div>
                      <p className="font-semibold">{doc.docType}</p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">{doc.cloudinaryPublicId}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void openSignedPreview(doc.cloudinaryPublicId)}>
                      Signed Preview
                    </Button>
                  </div>
                ))}
                {(inspectPartner.documents?.length ?? 0) === 0 && (
                  <p className="text-[var(--ink-muted)]">No private KYC documents uploaded on record yet.</p>
                )}
              </div>
              <div className="space-y-3">
                <p className="font-bold uppercase text-[11px] text-[var(--ink-secondary)]">Assign Operational Zone &amp; Review Decision</p>
                <select
                  value={selectedZoneId}
                  onChange={(e) => setSelectedZoneId(e.target.value)}
                  className="h-10 w-full rounded-md border border-[var(--border-hairline)] px-3 text-xs"
                >
                  <option value="">-- Select Delivery Zone --</option>
                  {(zonesQuery.data ?? []).map((z) => (
                    <option key={z._id} value={z._id}>
                      {z.name} ({z.code} · {z.city})
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" loading={busyId === inspectPartner._id} onClick={() => void reviewRider(inspectPartner._id, 'APPROVED', selectedZoneId)}>
                    Approve &amp; Assign Zone
                  </Button>
                  <Button size="sm" variant="outline" loading={busyId === inspectPartner._id} onClick={() => void reviewRider(inspectPartner._id, 'RESUBMISSION_REQUIRED', selectedZoneId)}>
                    Request Resubmission
                  </Button>
                  <Button size="sm" variant="danger" loading={busyId === inspectPartner._id} onClick={() => void reviewRider(inspectPartner._id, 'REJECTED')}>
                    Reject Application
                  </Button>
                </div>
                {previewDocUrl && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-2">
                    <p className="mb-1 text-[11px] font-bold text-[#0049C9]">10-Minute Signed Cloudinary Preview</p>
                    <a href={previewDocUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#0049C9] underline">
                      Open KYC File in New Tab →
                    </a>
                  </div>
                )}
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Synced Seller Pickup Warehouses" action={<Warehouse className="h-5 w-5 text-[#0049C9]" />} />
        <DataTable
          data={warehousesQuery.data?.items ?? []}
          loading={warehousesQuery.isLoading}
          keyExtractor={(r) => r._id}
          columns={[
            { key: 'name', header: 'Warehouse', render: (r) => <span className="text-xs font-semibold">{r.warehouseName} ({r.warehouseType})</span> },
            { key: 'contact', header: 'Contact', render: (r) => <span className="text-xs">{r.contactPerson} · {r.mobileNumber}</span> },
            { key: 'loc', header: 'Location', render: (r) => <span className="text-xs">{r.city}, {r.state} - {r.pinCode}</span> },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={warehousesMeta?.page ?? warehousesPage}
            totalPages={warehousesMeta?.totalPages ?? 1}
            total={warehousesMeta?.total ?? warehousesQuery.data?.items.length ?? 0}
            limit={warehousesMeta?.limit ?? PAGE_SIZE}
            loading={warehousesQuery.isFetching}
            onPageChange={setWarehousesPage}
            itemLabel="warehouses"
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Predictive Dispatch Engine &amp; Operations Config"
          subtitle="Live matching metrics, packing SLA buffers, 15-min timeout protection &amp; single-offer enforcement"
          action={<Settings2 className="h-5 w-5 text-[#0049C9]" />}
        />
        <CardBody className="space-y-4">
          {opsMsg && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
              {opsMsg}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[#64748B]">Searching / Active Offers</p>
              <p className="text-lg font-extrabold text-[#0F172A]">
                {(predictiveDashQuery.data?.summary?.awaitingAssignmentCount ?? 0) +
                  (predictiveDashQuery.data?.summary?.activeOffersCount ?? 0)}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[#64748B]">Online Idle / Busy Riders</p>
              <p className="text-lg font-extrabold text-[#0F172A]">
                {predictiveDashQuery.data?.summary?.availablePartnersCount ?? 0} /{' '}
                {predictiveDashQuery.data?.summary?.busyPartnersCount ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[#64748B]">Confirmed Handovers</p>
              <p className="text-lg font-extrabold text-emerald-700">
                {predictiveDashQuery.data?.summary?.completedHandoversCount ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[#64748B]">Delayed Pickups / Pending Confirm</p>
              <p className="text-lg font-extrabold text-rose-700">
                {predictiveDashQuery.data?.summary?.delayedPickupsCount ?? 0} /{' '}
                {predictiveDashQuery.data?.summary?.pendingConfirmationsCount ?? 0}
              </p>
            </div>
          </div>

          {effectiveCfg && (
            <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <Input
                  label="Default Packing (min)"
                  type="number"
                  value={String(effectiveCfg.defaultPackingMinutes)}
                  onChange={(e) =>
                    setCfgForm({
                      ...effectiveCfg,
                      defaultPackingMinutes: Number(e.target.value) || 15,
                    })
                  }
                />
                <Input
                  label="Offer Window (sec)"
                  type="number"
                  value={String(effectiveCfg.offerCountdownSeconds)}
                  onChange={(e) =>
                    setCfgForm({
                      ...effectiveCfg,
                      offerCountdownSeconds: Number(e.target.value) || 45,
                    })
                  }
                />
                <Input
                  label="Max Assignment Window (min)"
                  type="number"
                  value={String(effectiveCfg.maxAssignmentMinutes)}
                  onChange={(e) =>
                    setCfgForm({
                      ...effectiveCfg,
                      maxAssignmentMinutes: Number(e.target.value) || 15,
                    })
                  }
                />
                <Input
                  label="Max Concurrent Active / Rider"
                  type="number"
                  value={String(effectiveCfg.maxConcurrentDeliveriesPerPartner)}
                  onChange={(e) =>
                    setCfgForm({
                      ...effectiveCfg,
                      maxConcurrentDeliveriesPerPartner: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={effectiveCfg.recalculateOnPackingDelay}
                    onChange={(e) =>
                      setCfgForm({
                        ...effectiveCfg,
                        recalculateOnPackingDelay: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                  Auto-recalculate rider dispatch on seller packing delays
                </label>
                <Button
                  size="sm"
                  loading={busyId === 'ops-config'}
                  onClick={() => void saveOpsConfig()}
                >
                  Save Predictive Config
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Delivery Dispatches, Manual Reassignment &amp; Multi-Order Batching"
          subtitle="Select orders to batch onto one optimized route or reassign manually"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchPartnerId}
                onChange={(e) => setBatchPartnerId(e.target.value)}
                className="h-9 rounded-md border border-[var(--border-hairline)] px-2 text-xs"
              >
                <option value="">Auto / Unassigned Batch</option>
                {(partnersQuery.data?.items ?? []).map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.fullName} ({p.vehicleType})
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={selectedJobIds.length === 0} loading={busyId === 'batch-create'} onClick={() => void handleCreateBatch()}>
                <Layers className="h-3.5 w-3.5" /> Create Batch ({selectedJobIds.length})
              </Button>
            </div>
          }
        />
        <DataTable
          data={deliveriesQuery.data?.items ?? []}
          loading={deliveriesQuery.isLoading}
          keyExtractor={(r) => r._id}
          columns={[
            {
              key: 'sel',
              header: 'Batch',
              render: (r) => (
                <input
                  type="checkbox"
                  checked={selectedJobIds.includes(r._id)}
                  onChange={(e) =>
                    setSelectedJobIds((prev) =>
                      e.target.checked ? [...prev, r._id] : prev.filter((id) => id !== r._id),
                    )
                  }
                />
              ),
            },
            {
              key: 'sub',
              header: 'Suborder / Type',
              render: (r) => (
                <div>
                  <span className="font-mono text-xs">{r.suborderId}</span>
                  <p className="text-[10px] text-[var(--ink-muted)]">{r.taskKind || r.jobType || 'FORWARD'}</p>
                </div>
              ),
            },
            { key: 'dist', header: 'Distance', render: (r) => <span className="text-xs">{r.distanceKm} km</span> },
            { key: 'cod', header: 'COD Due', align: 'right', render: (r) => formatNpr(r.codAmountToCollect) },
            {
              key: 'st',
              header: 'State & Handover',
              render: (r) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="blue">{r.status}</Badge>
                  {r.handoverStatus && (
                    <Badge
                      tone={
                        r.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                          ? 'emerald'
                          : r.handoverStatus === 'ISSUE_REPORTED'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {r.handoverStatus}
                    </Badge>
                  )}
                </div>
              ),
            },
            {
              key: 'ops',
              header: 'Handover Ops',
              render: (r) =>
                (r.status === 'DELIVERED' || r.status === 'REACHED_CUSTOMER') &&
                r.handoverStatus !== 'CUSTOMER_CONFIRMED_RECEIVED' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === r._id}
                    onClick={() => void triggerHandoverFallback(r._id)}
                  >
                    Verify Fallback
                  </Button>
                ) : (
                  <span className="text-[11px] text-[#64748B]">—</span>
                ),
            },
            {
              key: 'assign',
              header: 'Manual Assign',
              render: (r) => (
                <div className="flex items-center gap-1.5">
                  <select
                    value={manualAssignMap[r._id] ?? r.assignedPartnerId ?? ''}
                    onChange={(e) => setManualAssignMap((m) => ({ ...m, [r._id]: e.target.value }))}
                    className="h-8 rounded border border-[var(--border-hairline)] px-1.5 text-[11px]"
                  >
                    <option value="">Select Rider...</option>
                    {(partnersQuery.data?.items ?? []).map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="outline" loading={busyId === r._id} onClick={() => void handleManualAssign(r._id)}>
                    Assign
                  </Button>
                </div>
              ),
            },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={deliveriesMeta?.page ?? deliveriesPage}
            totalPages={deliveriesMeta?.totalPages ?? 1}
            total={deliveriesMeta?.total ?? deliveriesQuery.data?.items.length ?? 0}
            limit={deliveriesMeta?.limit ?? PAGE_SIZE}
            loading={deliveriesQuery.isFetching}
            onPageChange={setDeliveriesPage}
            itemLabel="deliveries"
          />
        </div>
      </Card>

      {(batchesQuery.data?.length ?? 0) > 0 && (
        <Card>
          <CardHeader title="Multi-Order Route Batches" />
          <DataTable
            data={batchesQuery.data ?? []}
            keyExtractor={(b) => b._id}
            columns={[
              { key: 'code', header: 'Batch Code', render: (b) => <span className="font-mono text-xs font-bold">{b.batchCode}</span> },
              { key: 'orders', header: 'Orders', render: (b) => <span className="text-xs">{b.deliveryIds.length} stops</span> },
              { key: 'km', header: 'Route Distance', render: (b) => <span className="text-xs">{b.totalDistanceKm} km (~{b.estimatedDurationMin} min)</span> },
              { key: 'st', header: 'Status', render: (b) => <Badge tone={b.status === 'COMPLETED' ? 'emerald' : 'blue'}>{b.status}</Badge> },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

export function FinanceAdminSection({ mode }: { mode: 'DUES_COD' | 'PAYOUTS' }) {
  const queryClient = useQueryClient();
  const PAGE_SIZE = 15;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [walletsPage, setWalletsPage] = useState(1);
  const [banksPage, setBanksPage] = useState(1);
  const [codPage, setCodPage] = useState(1);
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);

  const financeQuery = useQuery({
    queryKey: ['admin-finance-overview'],
    queryFn: () => apiRequest<AdminFinanceOverviewResp>('/admin/finance/overview'),
  });

  const approvePayout = async (withdrawalId: string, kind: 'vendor' | 'delivery' = 'vendor') => {
    setBusyId(withdrawalId);
    setMsg(null);
    try {
      await apiRequest(`/payouts/${kind}/${withdrawalId}/approve`, { method: 'POST' });
      setMsg(`${kind === 'delivery' ? 'Delivery partner' : 'Vendor'} withdrawal payout approved cleanly.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to approve withdrawal');
    } finally {
      setBusyId(null);
    }
  };

  const rejectDeliveryWithdrawal = async (withdrawalId: string) => {
    setBusyId(withdrawalId);
    setMsg(null);
    try {
      await apiRequest(`/payouts/delivery/${withdrawalId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Rejected during finance verification' }),
      });
      setMsg('Delivery partner withdrawal rejected and wallet balance refunded.');
      await queryClient.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to reject withdrawal');
    } finally {
      setBusyId(null);
    }
  };

  const verifyCod = async (reconciliationId: string, approved: boolean) => {
    setBusyId(reconciliationId);
    setMsg(null);
    try {
      await apiRequest(`/admin/finance/cod/${reconciliationId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          approved,
          note: approved ? 'Verified by finance admin' : 'Disputed cash mismatch',
        }),
      });
      setMsg(`COD reconciliation marked as ${approved ? 'SETTLED' : 'DISPUTED'}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to verify COD record');
    } finally {
      setBusyId(null);
    }
  };

  if (mode === 'DUES_COD') {
    const pagedWallets = paginateSlice(financeQuery.data?.vendorWallets ?? [], walletsPage, PAGE_SIZE);
    const pagedBanks = paginateSlice(financeQuery.data?.sellerBankAccounts ?? [], banksPage, PAGE_SIZE);
    const pagedCod = paginateSlice(financeQuery.data?.codReconciliations ?? [], codPage, PAGE_SIZE);
    return (
      <div className="space-y-5">
        <SqlDegradedNotice visible={financeQuery.data?.sqlAvailable === false} />
        {msg && (
          <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
            {msg}
          </div>
        )}
        <Card>
          <CardHeader title="Vendor Settlement Wallets & Dues" action={<Banknote className="h-5 w-5 text-[#0049C9]" />} />
          <DataTable
            data={pagedWallets.pageItems}
            loading={financeQuery.isLoading}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'vid', header: 'Vendor ID', render: (r) => <span className="font-mono text-xs">{r.vendorId}</span> },
              { key: 'pend', header: 'Pending', align: 'right', render: (r) => formatNpr(r.pendingBalance) },
              { key: 'avail', header: 'Available', align: 'right', render: (r) => formatNpr(r.availableBalance) },
              { key: 'with', header: 'Withdrawn', align: 'right', render: (r) => formatNpr(r.withdrawnBalance) },
            ]}
          />
          <div className="px-4 pb-4">
            <PaginationBar
              page={pagedWallets.safePage}
              totalPages={pagedWallets.totalPages}
              total={pagedWallets.total}
              limit={PAGE_SIZE}
              onPageChange={setWalletsPage}
              itemLabel="wallets"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Verified Seller Bank Accounts (Masked)" />
          <DataTable
            data={pagedBanks.pageItems}
            loading={financeQuery.isLoading}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'holder', header: 'Holder', render: (r) => <span className="text-xs font-semibold">{r.accountHolderName}</span> },
              { key: 'bank', header: 'Bank & IFSC', render: (r) => <span className="text-xs">{r.bankName} · {r.ifscCode}</span> },
              { key: 'acct', header: 'Masked A/C', render: (r) => <span className="font-mono text-xs">{r.maskedAccountNumber}</span> },
              { key: 'st', header: 'Status', render: (r) => <Badge tone={r.verificationStatus === 'VERIFIED' ? 'emerald' : 'amber'}>{r.verificationStatus}</Badge> },
            ]}
          />
          <div className="px-4 pb-4">
            <PaginationBar
              page={pagedBanks.safePage}
              totalPages={pagedBanks.totalPages}
              total={pagedBanks.total}
              limit={PAGE_SIZE}
              onPageChange={setBanksPage}
              itemLabel="bank accounts"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="COD Cash-On-Delivery Reconciliations" />
          <DataTable
            data={pagedCod.pageItems}
            loading={financeQuery.isLoading}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'sub', header: 'Suborder / Partner', render: (r) => <span className="font-mono text-xs">{r.suborderId} · {r.partnerId.slice(-6)}</span> },
              { key: 'exp', header: 'Expected', align: 'right', render: (r) => formatNpr(r.expectedAmount) },
              { key: 'col', header: 'Collected', align: 'right', render: (r) => formatNpr(r.collectedAmount) },
              { key: 'st', header: 'Status', render: (r) => <Badge tone={r.status === 'SETTLED' ? 'emerald' : r.status === 'DISPUTED' ? 'danger' : 'blue'}>{r.status}</Badge> },
              {
                key: 'act',
                header: 'Verify',
                render: (r) =>
                  r.status !== 'SETTLED' ? (
                    <div className="flex gap-1.5">
                      <Button size="sm" loading={busyId === r.id} onClick={() => void verifyCod(r.id, true)}>
                        Settle
                      </Button>
                      <Button size="sm" variant="danger" loading={busyId === r.id} onClick={() => void verifyCod(r.id, false)}>
                        Dispute
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">Verified</span>
                  ),
              },
            ]}
          />
          <div className="px-4 pb-4">
            <PaginationBar
              page={pagedCod.safePage}
              totalPages={pagedCod.totalPages}
              total={pagedCod.total}
              limit={PAGE_SIZE}
              onPageChange={setCodPage}
              itemLabel="COD reconciliations"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Delivery Partner Earnings Wallets" />
          <DataTable
            data={financeQuery.data?.deliveryWallets ?? []}
            loading={financeQuery.isLoading}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'pid', header: 'Partner ID', render: (r) => <span className="font-mono text-xs">{r.partnerId}</span> },
              { key: 'tot', header: 'Lifetime Earnings', align: 'right', render: (r) => formatNpr(r.totalEarnings) },
              { key: 'avail', header: 'Available', align: 'right', render: (r) => formatNpr(r.availableBalance) },
              { key: 'paid', header: 'Paid Out', align: 'right', render: (r) => formatNpr(r.paidBalance) },
            ]}
          />
        </Card>
      </div>
    );
  }

  const pagedWithdrawals = paginateSlice(financeQuery.data?.vendorWithdrawals ?? [], withdrawalsPage, PAGE_SIZE);
  const pagedPayments = paginateSlice(financeQuery.data?.payments ?? [], paymentsPage, PAGE_SIZE);

  return (
    <div className="space-y-5">
      <SqlDegradedNotice visible={financeQuery.data?.sqlAvailable === false} />
      {msg && (
        <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
          {msg}
        </div>
      )}
      <Card>
        <CardHeader title="Vendor Withdrawal Requests" />
        <DataTable
          data={pagedWithdrawals.pageItems}
          loading={financeQuery.isLoading}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'vid', header: 'Vendor', render: (r) => <span className="font-mono text-xs">{r.vendorId}</span> },
            { key: 'amt', header: 'Amount', align: 'right', render: (r) => formatNpr(r.amount) },
            { key: 'st', header: 'Status', render: (r) => <Badge tone={r.status === 'APPROVED' || r.status === 'PAID' ? 'emerald' : 'amber'}>{r.status}</Badge> },
            {
              key: 'act',
              header: 'Action',
              render: (r) =>
                r.status === 'REQUESTED' ? (
                  <Button size="sm" loading={busyId === r.id} onClick={() => void approvePayout(r.id)}>
                    Approve Payout
                  </Button>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">—</span>
                ),
            },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={pagedWithdrawals.safePage}
            totalPages={pagedWithdrawals.totalPages}
            total={pagedWithdrawals.total}
            limit={PAGE_SIZE}
            onPageChange={setWithdrawalsPage}
            itemLabel="withdrawals"
          />
        </div>
      </Card>
      <Card>
        <CardHeader title="Delivery Partner Withdrawal Requests" />
        <DataTable
          data={financeQuery.data?.deliveryWithdrawals ?? []}
          loading={financeQuery.isLoading}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'pid', header: 'Partner', render: (r) => <span className="font-mono text-xs">{r.partnerId}</span> },
            { key: 'amt', header: 'Amount', align: 'right', render: (r) => formatNpr(r.amount) },
            { key: 'st', header: 'Status', render: (r) => <Badge tone={r.status === 'PAID' || r.status === 'APPROVED' ? 'emerald' : r.status === 'REJECTED' ? 'danger' : 'amber'}>{r.status}</Badge> },
            {
              key: 'act',
              header: 'Action',
              render: (r) =>
                r.status === 'REQUESTED' ? (
                  <div className="flex gap-1.5">
                    <Button size="sm" loading={busyId === r.id} onClick={() => void approvePayout(r.id, 'delivery')}>
                      Approve Payout
                    </Button>
                    <Button size="sm" variant="danger" loading={busyId === r.id} onClick={() => void rejectDeliveryWithdrawal(r.id)}>
                      Reject
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">—</span>
                ),
            },
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Gateway Payments Log" />
        <DataTable
          data={pagedPayments.pageItems}
          loading={financeQuery.isLoading}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'ord', header: 'Order ID', render: (r) => <span className="font-mono text-xs">{r.orderId}</span> },
            { key: 'prov', header: 'Provider', render: (r) => <span className="text-xs">{r.provider}</span> },
            { key: 'amt', header: 'Amount', align: 'right', render: (r) => formatNpr(r.amount) },
            { key: 'st', header: 'Status', render: (r) => <Badge tone={r.status === 'PAID' ? 'emerald' : 'amber'}>{r.status}</Badge> },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={pagedPayments.safePage}
            totalPages={pagedPayments.totalPages}
            total={pagedPayments.total}
            limit={PAGE_SIZE}
            onPageChange={setPaymentsPage}
            itemLabel="payments"
          />
        </div>
      </Card>
    </div>
  );
}

export function SupportAndAuditSection({ mode }: { mode: 'SUPPORT' | 'AUDIT' | 'SETTINGS' }) {
  const PAGE_SIZE = 15;
  const [codMaxDistanceKm, setCodMaxDistanceKm] = useState(10);
  const [codMaxAmount, setCodMaxAmount] = useState(5000);
  const [fareBase, setFareBase] = useState(40);
  const [fareMin, setFareMin] = useState(50);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ticketsPage, setTicketsPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  const ticketsQuery = useQuery({
    queryKey: ['admin-support-tickets'],
    queryFn: () =>
      apiRequest<
        Array<{
          _id: string;
          subject: string;
          category: string;
          priority: string;
          status: string;
          createdAt: string;
        }>
      >('/admin/support/tickets'),
    enabled: mode === 'SUPPORT',
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          actorId: string;
          action: string;
          entityType: string;
          createdAt: string;
        }>
      >('/audit-logs'),
    enabled: mode === 'AUDIT',
  });

  const saveCodSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiRequest('/settings/cod', {
        method: 'PATCH',
        body: JSON.stringify({
          globalEnabled: true,
          maxDistanceKm: Number(codMaxDistanceKm),
          maxOrderAmount: Number(codMaxAmount),
          maxItemPrice: Number(codMaxAmount),
        }),
      });
      setMsg('COD rules updated cleanly.');
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to save COD settings');
    } finally {
      setBusy(false);
    }
  };

  const saveFareRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiRequest('/fare-rules', {
        method: 'PUT',
        body: JSON.stringify({
          name: 'Samik Standard 2026',
          baseEarning: Number(fareBase),
          minGuaranteedEarning: Number(fareMin),
          pickupAllowance: 10,
          completionIncentive: 15,
          dayStartTime: '06:00',
          dayEndTime: '21:00',
          nightStartTime: '21:00',
          nightEndTime: '06:00',
          nightBonus: 35,
          nightMultiplier: 1.25,
          distanceSlabs: [{ minKm: 0, maxKm: 5, perKmRate: 15, flatBonus: 10 }],
        }),
      });
      setMsg('Rider fare rule saved.');
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to save fare rule');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'SUPPORT') {
    const pagedTickets = paginateSlice(ticketsQuery.data ?? [], ticketsPage, PAGE_SIZE);
    return (
      <Card>
        <CardHeader title="Customer & Seller Support Queue" action={<Headphones className="h-5 w-5 text-[#0049C9]" />} />
        <DataTable
          data={pagedTickets.pageItems}
          loading={ticketsQuery.isLoading}
          keyExtractor={(r) => r._id}
          columns={[
            { key: 'subj', header: 'Subject', render: (r) => <span className="text-xs font-semibold">{r.subject}</span> },
            { key: 'cat', header: 'Category', render: (r) => <span className="text-xs">{r.category}</span> },
            { key: 'prio', header: 'Priority', render: (r) => <Badge tone={r.priority === 'HIGH' ? 'danger' : 'amber'}>{r.priority}</Badge> },
            { key: 'st', header: 'Status', render: (r) => <Badge tone="blue">{r.status}</Badge> },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={pagedTickets.safePage}
            totalPages={pagedTickets.totalPages}
            total={pagedTickets.total}
            limit={PAGE_SIZE}
            onPageChange={setTicketsPage}
            itemLabel="tickets"
          />
        </div>
      </Card>
    );
  }

  if (mode === 'AUDIT') {
    const pagedAudit = paginateSlice(auditQuery.data ?? [], auditPage, PAGE_SIZE);
    return (
      <Card>
        <CardHeader title="Platform Compliance & Audit Trail" action={<ScrollText className="h-5 w-5 text-[#0049C9]" />} />
        <DataTable
          data={pagedAudit.pageItems}
          loading={auditQuery.isLoading}
          keyExtractor={(r) => r.id}
          emptyTitle="No SQL audit records (PostgreSQL offline or empty)"
          columns={[
            { key: 'act', header: 'Action', render: (r) => <span className="font-mono text-xs font-bold">{r.action}</span> },
            { key: 'ent', header: 'Entity', render: (r) => <span className="text-xs">{r.entityType}</span> },
            { key: 'actor', header: 'Actor', render: (r) => <span className="font-mono text-xs">{r.actorId}</span> },
          ]}
        />
        <div className="px-4 pb-4">
          <PaginationBar
            page={pagedAudit.safePage}
            totalPages={pagedAudit.totalPages}
            total={pagedAudit.total}
            limit={PAGE_SIZE}
            onPageChange={setAuditPage}
            itemLabel="audit logs"
          />
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
          {msg}
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="COD Limit Rules" action={<Settings2 className="h-4 w-4 text-[#0049C9]" />} />
          <CardBody>
            <form onSubmit={saveCodSettings} className="space-y-3">
              <Input
                label="Max COD Distance (km)"
                type="number"
                value={codMaxDistanceKm}
                onChange={(e) => setCodMaxDistanceKm(Number(e.target.value))}
                required
              />
              <Input
                label="Max COD Order Value (NPR)"
                type="number"
                value={codMaxAmount}
                onChange={(e) => setCodMaxAmount(Number(e.target.value))}
                required
              />
              <Button type="submit" loading={busy}>Update COD Rules</Button>
            </form>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Delivery Partner Fare Engine" action={<ShieldAlert className="h-4 w-4 text-[#0049C9]" />} />
          <CardBody>
            <form onSubmit={saveFareRules} className="space-y-3">
              <Input
                label="Base Earning (NPR)"
                type="number"
                value={fareBase}
                onChange={(e) => setFareBase(Number(e.target.value))}
                required
              />
              <Input
                label="Min Guaranteed Earning (NPR)"
                type="number"
                value={fareMin}
                onChange={(e) => setFareMin(Number(e.target.value))}
                required
              />
              <Button type="submit" loading={busy}>Save Rider Fare Rule</Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

interface AdminProductReviewRow {
  _id: string;
  productId: string;
  productName?: string | null;
  productImageUrl?: string | null;
  vendorId: string;
  customerId: string;
  customerName?: string | null;
  rating: number;
  comment: string;
  imageUrls?: string[];
  verifiedPurchase: boolean;
  moderationStatus: string;
  vendorReply?: string | null;
  createdAt: string;
}

export function ProductReviewsModerationSection() {
  const qc = useQueryClient();
  const [ratingFilter, setRatingFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const REVIEWS_PAGE_SIZE = 15;

  const reviewsQuery = useQuery({
    queryKey: ['admin-product-reviews', ratingFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (ratingFilter !== 'ALL') qs.set('rating', ratingFilter);
      if (search.trim()) qs.set('search', search.trim());
      const qStr = qs.toString();
      return apiRequest<AdminProductReviewRow[]>(`/reviews/admin${qStr ? `?${qStr}` : ''}`);
    },
  });

  const handleDeleteReview = async (rev: AdminProductReviewRow) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete this ${rev.rating}-star review permanently?`)
    ) {
      return;
    }
    setDeletingId(rev._id);
    setMsg(null);
    setErrMsg(null);
    try {
      await apiRequest(`/reviews/${rev._id}`, { method: 'DELETE' });
      setMsg('Customer review deleted cleanly.');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-product-reviews'] }),
        qc.invalidateQueries({ queryKey: ['product-reviews'] }),
        qc.invalidateQueries({ queryKey: ['product-detail'] }),
      ]);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to delete review.');
    } finally {
      setDeletingId(null);
    }
  };

  const paged = paginateSlice(reviewsQuery.data ?? [], page, REVIEWS_PAGE_SIZE);

  return (
    <Card>
      <CardHeader
        title="Customer Product Reviews & Photos"
        subtitle="Inspect ratings and customer photos across products — only the reviewing customer or Admin can delete reviews"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-[var(--border-hairline)] bg-white px-2.5 text-xs"
            >
              <option value="ALL">All Star Ratings</option>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={String(r)}>
                  {r} Stars Only
                </option>
              ))}
            </select>
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search review comment or customer..."
              className="h-9 w-56 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => void qc.invalidateQueries({ queryKey: ['admin-product-reviews'] })}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {msg && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {errMsg}
          </div>
        )}

        <DataTable
          data={paged.pageItems}
          loading={reviewsQuery.isLoading}
          keyExtractor={(r) => r._id}
          emptyTitle="No customer reviews found"
          emptyDescription="Customer reviews with ratings and photos will appear here."
          columns={[
            {
              key: 'product',
              header: 'Product',
              render: (r) => (
                <div className="flex items-center gap-2.5">
                  {r.productImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.productImageUrl}
                      alt={r.productName || 'Product'}
                      className="h-9 w-9 rounded border border-[#E2E8F0] object-cover"
                    />
                  ) : null}
                  <div>
                    <p className="text-xs font-bold text-[#0F172A] max-w-[180px] truncate">
                      {r.productName || `Product ${r.productId.slice(-6)}`}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      By {r.customerName || `Customer ${r.customerId.slice(-6)}`}
                    </p>
                  </div>
                </div>
              ),
            },
            {
              key: 'review',
              header: 'Rating & Comment',
              render: (r) => (
                <div className="space-y-1 max-w-md">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-extrabold text-[#B45309]">
                      <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                      {r.rating} / 5
                    </span>
                    {r.verifiedPurchase && <Badge tone="emerald">Verified</Badge>}
                  </div>
                  <p className="text-xs text-[#0F172A]">{r.comment}</p>
                  {r.vendorReply && (
                    <p className="text-[11px] text-[#0049C9]">Seller reply: {r.vendorReply}</p>
                  )}
                </div>
              ),
            },
            {
              key: 'photos',
              header: 'Customer Photos',
              render: (r) =>
                Array.isArray(r.imageUrls) && r.imageUrls.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {r.imageUrls.map((url, idx) => (
                      <a
                        key={`${r._id}-adm-img-${idx}`}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt="Customer review attachment"
                          className="h-11 w-11 rounded border border-[#E2E8F0] object-cover hover:opacity-90"
                        />
                      </a>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] text-[#94A3B8]">No photos</span>
                ),
            },
            {
              key: 'date',
              header: 'Posted',
              render: (r) => (
                <span className="text-xs text-[#64748B]">
                  {new Date(r.createdAt).toLocaleDateString()}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Moderation',
              render: (r) => (
                <Button
                  size="sm"
                  variant="danger"
                  loading={deletingId === r._id}
                  onClick={() => void handleDeleteReview(r)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete Review
                </Button>
              ),
            },
          ]}
        />

        <PaginationBar
          page={paged.safePage}
          totalPages={paged.totalPages}
          total={paged.total}
          limit={REVIEWS_PAGE_SIZE}
          loading={reviewsQuery.isFetching}
          onPageChange={setPage}
          itemLabel="reviews"
        />
      </CardBody>
    </Card>
  );
}
