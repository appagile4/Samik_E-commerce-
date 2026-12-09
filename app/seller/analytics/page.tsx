'use client';

import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { KpiMetricCard } from '@/components/seller/SellerUiHelpers';
import { cn, formatNpr } from '@/lib/utils';
import { useAppDispatch, useAppSelector } from '@/store';
import { useGetSellerAnalyticsQuery } from '@/store/sellerApi';
import { setAnalyticsRange, type AnalyticsDatePreset } from '@/store/sellerUiSlice';

export default function SellerAnalyticsPage() {
  const dispatch = useAppDispatch();
  const { analyticsRange, customDateFrom, customDateTo } = useAppSelector((s) => s.sellerUi);
  const [chartCadence, setChartCadence] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const analyticsQuery = useGetSellerAnalyticsQuery({
    range: analyticsRange,
    from: analyticsRange === 'custom' ? customDateFrom : null,
    to: analyticsRange === 'custom' ? customDateTo : null,
  });

  const data = analyticsQuery.data;
  const kpis = data?.kpis;
  const timeSeries =
    chartCadence === 'daily'
      ? (data?.charts.daily ?? []).map((d) => ({
          label: d.date,
          sales: d.sales,
          orders: d.orders,
          returns: d.returns,
        }))
      : (data?.charts[chartCadence] ?? []).map((d) => ({
          label: d.period,
          sales: d.sales,
          orders: d.orders,
          returns: d.returns,
        }));

  return (
    <SellerPortalShell
      title="Sales & Business Analytics"
      subtitle="Deep marketplace revenue, commission margin, order conversion, and SKU performance metrics"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { k: 'today', l: 'Today' },
                { k: 'yesterday', l: 'Yesterday' },
                { k: '7d', l: '7 Days' },
                { k: '30d', l: '30 Days' },
                { k: '90d', l: '90 Days' },
              ] as Array<{ k: AnalyticsDatePreset; l: string }>
            ).map((b) => (
              <button
                key={b.k}
                type="button"
                onClick={() => dispatch(setAnalyticsRange(b.k))}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                  analyticsRange === b.k
                    ? 'bg-[#0049C9] text-white'
                    : 'bg-[#F1F5F9] text-[#475569]',
                )}
              >
                {b.l}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            {(['daily', 'weekly', 'monthly'] as const).map((cad) => (
              <button
                key={cad}
                type="button"
                onClick={() => setChartCadence(cad)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold capitalize cursor-pointer',
                  chartCadence === cad
                    ? 'bg-[#00266B] text-[#FFEA05]'
                    : 'bg-[#F1F5F9] text-[#475569]',
                )}
              >
                {cad} View
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiMetricCard label="Gross Sales" value={formatNpr(kpis?.totalSales ?? 0)} tone="blue" />
          <KpiMetricCard
            label="Net Seller Earnings"
            value={formatNpr(kpis?.netRevenue ?? 0)}
            subtext={`Commission paid: ${formatNpr(kpis?.totalCommission ?? 0)}`}
            tone="emerald"
          />
          <KpiMetricCard
            label="Average Order Value"
            value={formatNpr(kpis?.avgOrderValue ?? 0)}
            subtext={`${kpis?.totalOrders ?? 0} suborders`}
            tone="blue"
          />
          <KpiMetricCard
            label="Returns & Cancellations"
            value={`${kpis?.returnRequestsCount ?? 0} / ${kpis?.cancelledOrders ?? 0}`}
            subtext="Return / Cancel counts"
            tone="amber"
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="mb-3 text-sm font-extrabold text-[#0F172A] capitalize">
              {chartCadence} Sales Trend (NPR)
            </h2>
            <div className="h-72 w-full">
              {timeSeries.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed text-xs text-[#64748B]">
                  No revenue data for this time window.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: unknown) => formatNpr(Number(val ?? 0))} />
                    <Line
                      type="monotone"
                      dataKey="sales"
                      name="Sales NPR"
                      stroke="#0049C9"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="mb-3 text-sm font-extrabold text-[#0F172A]">
              Top Product Revenue Performance
            </h2>
            <div className="h-72 w-full">
              {!(data?.topProducts?.length ?? 0) ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed text-xs text-[#64748B]">
                  No product sales recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(data?.topProducts ?? []).slice(0, 6)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="sku"
                      width={90}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip formatter={(val: unknown) => formatNpr(Number(val ?? 0))} />
                    <Bar dataKey="revenue" name="Revenue NPR" fill="#0F766E" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </div>
    </SellerPortalShell>
  );
}
