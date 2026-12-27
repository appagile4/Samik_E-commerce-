'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  CreditCard,
  Megaphone,
  Package,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  TrendingUp,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  KpiMetricCard,
  SellerStatusBadge,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, formatNpr } from '@/lib/utils';
import { buildSellerProductLookup } from '@/components/seller/SellerUiHelpers';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  useGetSellerAnalyticsQuery,
  useGetSellerDashboardQuery,
  useGetSellerFinanceSummaryQuery,
  useGetSellerInventoryQuery,
  useGetSellerNotificationsQuery,
  useGetSellerProductsQuery,
  useGetSellerQuestionsQuery,
  useGetSellerReviewsQuery,
} from '@/store/sellerApi';
import {
  setAnalyticsRange,
  setCustomDateRange,
  type AnalyticsDatePreset,
} from '@/store/sellerUiSlice';

const DATE_PRESETS: Array<{ key: AnalyticsDatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: '90d', label: 'Last 90 Days' },
];

const PIE_COLORS = ['#0049C9', '#0F766E', '#F59E0B', '#6366F1', '#DC2626', '#64748B'];

export default function SellerDashboardPage() {
  const dispatch = useAppDispatch();
  const { analyticsRange, customDateFrom, customDateTo } = useAppSelector(
    (state) => state.sellerUi,
  );

  const overviewQuery = useGetSellerDashboardQuery();
  const analyticsQuery = useGetSellerAnalyticsQuery({
    range: analyticsRange,
    from: analyticsRange === 'custom' ? customDateFrom : null,
    to: analyticsRange === 'custom' ? customDateTo : null,
  });
  const productsQuery = useGetSellerProductsQuery();
  const inventoryQuery = useGetSellerInventoryQuery();
  const financeQuery = useGetSellerFinanceSummaryQuery();
  const reviewsQuery = useGetSellerReviewsQuery();
  const questionsQuery = useGetSellerQuestionsQuery('UNANSWERED');
  const notificationsQuery = useGetSellerNotificationsQuery();

  const kpis = analyticsQuery.data?.kpis;
  const products = useMemo(() => productsQuery.data?.items ?? [], [productsQuery.data?.items]);
  const inventory = useMemo(() => inventoryQuery.data ?? [], [inventoryQuery.data]);
  const resolveProduct = useMemo(() => buildSellerProductLookup(products), [products]);
  const finance = financeQuery.data;

  const catalogCounts = useMemo(() => {
    const total = products.length;
    const active = products.filter(
      (p) => p.approvalStatus === 'APPROVED' && p.isPublished && p.vendorActive,
    ).length;
    const outOfStock = inventory.filter((inv) => inv.availableQty <= 0).length;
    const lowStock = inventory.filter(
      (inv) => inv.availableQty > 0 && inv.availableQty <= inv.lowStockThreshold,
    );
    return { total, active, outOfStock, lowStock };
  }, [inventory, products]);

  const dailyChartData = analyticsQuery.data?.charts.daily ?? [];
  const weeklyChartData = analyticsQuery.data?.charts.weekly ?? [];
  const monthlyChartData = analyticsQuery.data?.charts.monthly ?? [];
  const orderDistData = analyticsQuery.data?.orderStatusDistribution ?? [];
  const topProducts = analyticsQuery.data?.topProducts ?? [];
  const recentOrders = analyticsQuery.data?.recentOrders ?? [];

  const vendor = overviewQuery.data?.vendor;
  const recentReviews = (reviewsQuery.data?.items ?? []).slice(0, 4);
  const unansweredQuestions = (questionsQuery.data ?? []).length;
  const announcements = overviewQuery.data?.application?.verificationMessages ?? [];
  const recentNotifications = (notificationsQuery.data ?? []).slice(0, 4);

  const healthMetrics = useMemo(() => {
    const totalOrders = kpis?.totalOrders ?? 0;
    const cancelRate = totalOrders > 0 ? ((kpis?.cancelledOrders ?? 0) / totalOrders) * 100 : 0;
    const returnRate = totalOrders > 0 ? ((kpis?.returnRequestsCount ?? 0) / totalOrders) * 100 : 0;
    return {
      cancelRate: cancelRate.toFixed(1),
      returnRate: returnRate.toFixed(1),
      rating: vendor?.ratingAvg ? vendor.ratingAvg.toFixed(1) : '5.0',
      ratingCount: vendor?.ratingCount ?? 0,
      status: cancelRate <= 5 && returnRate <= 5 ? 'GOOD' : 'NEEDS_ATTENTION',
    };
  }, [kpis, vendor]);

  return (
    <SellerPortalShell
      title="Seller Operations & Analytics Hub"
      subtitle="Live NPR revenue, fulfilment pipeline, inventory health, and customer signals"
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void analyticsQuery.refetch();
            void financeQuery.refetch();
            void inventoryQuery.refetch();
          }}
        >
          <RefreshCcw className="h-3.5 w-3.5" /> Refresh Data
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Date Filters Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => dispatch(setAnalyticsRange(preset.key))}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer',
                  analyticsRange === preset.key
                    ? 'bg-[#0049C9] text-white'
                    : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E8F0FE] hover:text-[#0049C9]',
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#64748B]">Custom:</span>
            <input
              type="date"
              value={customDateFrom ?? ''}
              onChange={(e) =>
                dispatch(setCustomDateRange({ from: e.target.value || null, to: customDateTo }))
              }
              className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs"
            />
            <span className="text-[#94A3B8]">to</span>
            <input
              type="date"
              value={customDateTo ?? ''}
              onChange={(e) =>
                dispatch(setCustomDateRange({ from: customDateFrom, to: e.target.value || null }))
              }
              className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs"
            />
          </div>
        </div>

        {/* 14 Core KPI Summary Cards */}
        {analyticsQuery.isLoading ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            <KpiMetricCard
              label="Total Sales (GMV)"
              value={formatNpr(kpis?.totalSales ?? 0)}
              subtext={`Net after comm: ${formatNpr(kpis?.netRevenue ?? 0)}`}
              icon={TrendingUp}
              tone="blue"
              href="/seller/analytics"
            />
            <KpiMetricCard
              label="Today's Sales"
              value={formatNpr(kpis?.todaySales ?? 0)}
              subtext={`Avg Order: ${formatNpr(kpis?.avgOrderValue ?? 0)}`}
              icon={CreditCard}
              tone="emerald"
            />
            <KpiMetricCard
              label="Total Orders"
              value={kpis?.totalOrders ?? 0}
              subtext="All seller suborders"
              icon={Package}
              tone="blue"
              href="/seller/orders"
            />
            <KpiMetricCard
              label="Pending Orders"
              value={kpis?.pendingOrders ?? 0}
              subtext="Awaiting acceptance"
              icon={Clock}
              tone="amber"
              href="/seller/orders?status=PLACED"
            />
            <KpiMetricCard
              label="Processing Orders"
              value={kpis?.processingOrders ?? 0}
              subtext="Accepted / Packing / Ready"
              icon={Boxes}
              tone="blue"
              href="/seller/orders?status=PROCESSING"
            />
            <KpiMetricCard
              label="Shipped Orders"
              value={kpis?.shippedOrders ?? 0}
              subtext="Out with delivery rider"
              icon={Truck}
              tone="blue"
              href="/seller/shipments"
            />
            <KpiMetricCard
              label="Delivered Orders"
              value={kpis?.deliveredOrders ?? 0}
              subtext="Completed deliveries"
              icon={CheckCircle2}
              tone="emerald"
              href="/seller/orders?status=DELIVERED"
            />
            <KpiMetricCard
              label="Cancelled Orders"
              value={kpis?.cancelledOrders ?? 0}
              subtext={`Cancel rate: ${healthMetrics.cancelRate}%`}
              icon={XCircle}
              tone="danger"
              href="/seller/orders?status=CANCELLED"
            />
            <KpiMetricCard
              label="Return Requests"
              value={kpis?.returnRequestsCount ?? 0}
              subtext={`Return rate: ${healthMetrics.returnRate}%`}
              icon={RotateCcw}
              tone="amber"
              href="/seller/returns"
            />
            <KpiMetricCard
              label="Total Products"
              value={catalogCounts.total}
              subtext={`${catalogCounts.active} Active · ${catalogCounts.outOfStock} OOS`}
              icon={ShoppingBag}
              tone="blue"
              href="/seller/products"
            />
            <KpiMetricCard
              label="Active Products"
              value={catalogCounts.active}
              subtext="Published & Approved"
              icon={CheckCircle2}
              tone="emerald"
              href="/seller/products?approvalStatus=APPROVED"
            />
            <KpiMetricCard
              label="Out of Stock SKUs"
              value={catalogCounts.outOfStock}
              subtext={`${catalogCounts.lowStock.length} low-stock alerts`}
              icon={AlertTriangle}
              tone={catalogCounts.outOfStock > 0 ? 'danger' : 'neutral'}
              href="/seller/inventory"
            />
            <KpiMetricCard
              label="Available Balance"
              value={formatNpr(finance?.summary.availableBalance ?? 0)}
              subtext={`Withdrawn: ${formatNpr(finance?.summary.withdrawnBalance ?? 0)}`}
              icon={Wallet}
              tone="emerald"
              href="/seller/wallet"
            />
            <KpiMetricCard
              label="Pending Settlements"
              value={formatNpr(finance?.summary.pendingBalance ?? 0)}
              subtext={`${finance?.summary.pendingSettlements ?? 0} unsettled orders`}
              icon={Clock}
              tone="amber"
              href="/seller/settlements"
            />
          </div>
        )}

        {/* Primary Charts Grid */}
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Daily Sales & Revenue Trends */}
          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-[#0F172A]">
                  Daily Sales & Net Revenue Trend
                </h2>
                <p className="text-xs text-[#64748B]">
                  Gross order sales vs seller net payout after marketplace commission
                </p>
              </div>
              <Badge tone="blue">NPR</Badge>
            </div>
            <div className="h-64 w-full">
              {dailyChartData.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] text-xs text-[#64748B]">
                  No orders recorded in this selected date range yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyChartData}>
                    <defs>
                      <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0049C9" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#0049C9" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0F766E" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#0F766E" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown) => [formatNpr(Number(val ?? 0)), 'Amount']}
                    />
                    <Area
                      type="monotone"
                      dataKey="sales"
                      name="Gross Sales"
                      stroke="#0049C9"
                      strokeWidth={2}
                      fill="url(#salesGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="netRevenue"
                      name="Net Revenue"
                      stroke="#0F766E"
                      strokeWidth={2}
                      fill="url(#netGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Order Status Distribution */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-sm font-extrabold text-[#0F172A]">Order Status Distribution</h2>
            <p className="mb-3 text-xs text-[#64748B]">Breakdown across active suborders</p>
            <div className="h-52 w-full">
              {orderDistData.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] text-xs text-[#64748B]">
                  No suborders yet
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={orderDistData}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                    >
                      {orderDistData.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {orderDistData.map((entry, idx) => (
                <span
                  key={entry.status}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  {entry.status.replace(/_/g, ' ')}: {entry.count}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Secondary Charts: Weekly / Monthly Sales & Return Trends + Top Product Performance */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-[#0F172A]">
                  Weekly & Monthly Sales vs Returns
                </h2>
                <p className="text-xs text-[#64748B]">
                  Weekly buckets ({weeklyChartData.length}) · Monthly buckets ({monthlyChartData.length})
                </p>
              </div>
              <Link href="/seller/analytics" className="text-xs font-bold text-[#0049C9] hover:underline">
                Full Analytics →
              </Link>
            </div>
            <div className="h-56 w-full">
              {weeklyChartData.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] text-xs text-[#64748B]">
                  Weekly sales bars appear once orders are placed.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        String(name) === 'returns' ? Number(val ?? 0) : formatNpr(Number(val ?? 0)),
                        String(name ?? ''),
                      ]}
                    />
                    <Bar dataKey="sales" name="Weekly Sales" fill="#0049C9" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="returns" name="Returns" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-[#0F172A]">Top-Selling Products</h2>
                <p className="text-xs text-[#64748B]">Ranked by NPR line revenue & units sold</p>
              </div>
              <Link href="/seller/products" className="text-xs font-bold text-[#0049C9] hover:underline">
                Manage Catalog →
              </Link>
            </div>
            {topProducts.length === 0 ? (
              <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] text-xs text-[#64748B]">
                Top product leaders appear after your first completed order.
              </div>
            ) : (
              <div className="space-y-2.5">
                {topProducts.slice(0, 5).map((tp) => (
                  <div
                    key={tp.productId}
                    className="flex items-center justify-between rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="truncate text-xs font-bold text-[#0F172A]">{tp.productTitle}</p>
                      <p className="text-[11px] font-mono text-[#64748B]">
                        SKU: {tp.sku} · {tp.unitsSold} units sold
                      </p>
                    </div>
                    <p className="shrink-0 text-xs font-extrabold text-[#0049C9] tabular-nums">
                      {formatNpr(tp.revenue)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Operations Widgets */}
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Recent Orders */}
          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Recent Orders</h2>
              <Link href="/seller/orders" className="text-xs font-bold text-[#0049C9] hover:underline">
                View All Orders <ArrowRight className="inline h-3.5 w-3.5" />
              </Link>
            </div>
            {recentOrders.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                No recent orders for your store yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#64748B]">
                      <th className="py-2 pr-3">Suborder</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Payment</th>
                      <th className="py-2 pr-3">Net Payable</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {recentOrders.slice(0, 6).map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-[#0F172A]">
                          {ord.suborderNumber}
                        </td>
                        <td className="py-2.5 pr-3 text-[#64748B]">
                          {formatDateTime(ord.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {ord.order?.paymentMethod || 'COD'} ·{' '}
                          <span className="font-semibold">{ord.order?.paymentStatus || 'PENDING'}</span>
                        </td>
                        <td className="py-2.5 pr-3 font-bold tabular-nums text-[#0F172A]">
                          {formatNpr(ord.vendorNetPayable)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <SellerStatusBadge status={ord.status} />
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/seller/orders/${ord.id}`}
                            className="font-bold text-[#0049C9] hover:underline"
                          >
                            Manage
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pending Actions & Account Health */}
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-extrabold text-[#0F172A]">Seller Account Health</h2>
                <Badge tone={healthMetrics.status === 'GOOD' ? 'emerald' : 'amber'}>
                  {healthMetrics.status === 'GOOD' ? 'Healthy' : 'Watch'}
                </Badge>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#475569]">Store Rating</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#0F172A]">
                    <Star className="h-3.5 w-3.5 fill-[#FFEA05] text-[#F59E0B]" />
                    {healthMetrics.rating} ({healthMetrics.ratingCount})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#475569]">Cancellation Rate</span>
                  <span className="font-bold text-[#0F172A]">{healthMetrics.cancelRate}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#475569]">Return Rate</span>
                  <span className="font-bold text-[#0F172A]">{healthMetrics.returnRate}%</span>
                </div>
                <div className="flex items-center justify-between border-t border-[#F1F5F9] pt-2">
                  <span className="text-[#475569]">KYC Status</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#0F766E]">
                    <ShieldCheck className="h-3.5 w-3.5" /> Verified Seller
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="mb-3 text-sm font-extrabold text-[#0F172A]">Pending Actions</h2>
              <div className="space-y-2 text-xs">
                <Link
                  href="/seller/orders?status=PLACED"
                  className="flex items-center justify-between rounded-lg bg-[#FEF8EC] px-3 py-2 font-semibold text-[#B45309] hover:bg-[#FDE68A]/50"
                >
                  <span>Orders awaiting acceptance</span>
                  <span className="font-extrabold">{kpis?.pendingOrders ?? 0}</span>
                </Link>
                <Link
                  href="/seller/returns"
                  className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#E8F0FE]"
                >
                  <span>Customer return requests</span>
                  <span className="font-extrabold">{kpis?.returnRequestsCount ?? 0}</span>
                </Link>
                <Link
                  href="/seller/questions"
                  className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#E8F0FE]"
                >
                  <span>Unanswered customer Q&A</span>
                  <span className="font-extrabold">{unansweredQuestions}</span>
                </Link>
                <Link
                  href="/seller/inventory"
                  className="flex items-center justify-between rounded-lg bg-[#FEF2F2] px-3 py-2 font-semibold text-[#B91C1C]"
                >
                  <span>Low & out-of-stock alerts</span>
                  <span className="font-extrabold">
                    {catalogCounts.lowStock.length + catalogCounts.outOfStock}
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3-Column Row: Low Stock, Recent Payments, Recent Reviews + Announcements */}
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Low-Stock Alerts */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Low-Stock Alerts</h2>
              <Link href="/seller/inventory" className="text-xs font-bold text-[#0049C9] hover:underline">
                Restock →
              </Link>
            </div>
            {catalogCounts.lowStock.length + catalogCounts.outOfStock === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                All SKUs are safely stocked above thresholds.
              </p>
            ) : (
              <div className="space-y-2">
                {inventory
                  .filter((i) => i.availableQty <= i.lowStockThreshold)
                  .slice(0, 5)
                  .map((item) => {
                    const meta = resolveProduct({
                      productId: item.productId,
                      variantId: item.variantId,
                      sku: item.sku,
                    });
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {meta.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={meta.imageUrl}
                              alt={meta.productName}
                              className="h-8 w-8 shrink-0 rounded-md border border-[#E2E8F0] bg-white object-cover"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#0F172A]">{meta.productName}</p>
                            {meta.variantLabel && (
                              <p className="truncate text-[10px] text-[#64748B]">
                                {meta.variantLabel}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-bold text-[#B91C1C] tabular-nums">
                          {item.availableQty} left (min {item.lowStockThreshold})
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Recent Payments */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Recent Order Payments</h2>
              <Link href="/seller/payments" className="text-xs font-bold text-[#0049C9] hover:underline">
                Payments →
              </Link>
            </div>
            {!(finance?.recentPayments ?? []).length ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                No suborder payment records yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(finance?.recentPayments ?? []).slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-bold text-[#0F172A]">{p.suborderNumber}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {p.order?.paymentMethod || 'COD'} · {p.order?.paymentStatus || 'PENDING'}
                      </p>
                    </div>
                    <p className="font-bold text-[#0F766E] tabular-nums">
                      {formatNpr(p.vendorNetPayable)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reviews & Admin Announcements */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#0F172A]">Recent Reviews</h2>
                <Link href="/seller/reviews" className="text-xs font-bold text-[#0049C9] hover:underline">
                  All Reviews →
                </Link>
              </div>
              {recentReviews.length === 0 ? (
                <p className="text-xs text-[#64748B]">No verified customer reviews yet.</p>
              ) : (
                <div className="space-y-2">
                  {recentReviews.slice(0, 2).map((r) => (
                    <div key={r._id} className="rounded-lg bg-[#F8FAFC] p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#F59E0B]">{'★'.repeat(r.rating)}</span>
                        <SellerStatusBadge status={r.vendorReply ? 'ANSWERED' : 'UNANSWERED'} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[#475569]">{r.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[#E2E8F0] pt-3">
              <div className="mb-2 flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-[#0049C9]" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                  Platform Announcements
                </h2>
              </div>
              {announcements.length === 0 && recentNotifications.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active platform notices.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {announcements.slice(-2).map((m, i) => (
                    <div key={i} className="rounded-lg bg-[#E8F0FE]/60 px-2.5 py-2 text-[#00266B]">
                      <p className="font-semibold">{m.message}</p>
                    </div>
                  ))}
                  {recentNotifications.slice(0, 2).map((n) => (
                    <div key={n._id} className="rounded-lg bg-[#F8FAFC] px-2.5 py-2">
                      <p className="font-bold text-[#0F172A]">{n.title}</p>
                      <p className="text-[11px] text-[#64748B]">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </SellerPortalShell>
  );
}
