'use client';

import React from 'react';
import { Receipt } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  KpiMetricCard,
  SellerStatusBadge,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatNpr } from '@/lib/utils';
import { useGetSellerFinanceSummaryQuery } from '@/store/sellerApi';

export default function SellerSettlementsPage() {
  const financeQuery = useGetSellerFinanceSummaryQuery();
  const summary = financeQuery.data?.summary;
  const settlements = financeQuery.data?.wallet.settlements ?? [];

  return (
    <SellerPortalShell
      title="Order Settlements & Commission Statements"
      subtitle="Detailed breakdown of gross order earnings, marketplace commissions, gateway fees, and released net payouts"
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiMetricCard
            label="Gross Order Earnings"
            value={formatNpr(summary?.totalGrossEarnings ?? 0)}
            tone="blue"
          />
          <KpiMetricCard
            label="Commissions Deducted"
            value={formatNpr(summary?.totalCommissionsPaid ?? 0)}
            tone="amber"
          />
          <KpiMetricCard
            label="Refund Adjustments"
            value={formatNpr(summary?.totalRefundDeductions ?? 0)}
            tone="danger"
          />
          <KpiMetricCard
            label="Total Net Settled"
            value={formatNpr(summary?.totalNetSettled ?? 0)}
            subtext={`${summary?.releasedSettlements ?? 0} released · ${summary?.pendingSettlements ?? 0} pending`}
            tone="emerald"
          />
        </div>

        {settlements.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No settlement entries released yet"
            description="Suborders generate itemized settlement records cleanly upon customer delivery confirmation."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Suborder</th>
                    <th className="px-4 py-3">Gross Amount</th>
                    <th className="px-4 py-3">Commission</th>
                    <th className="px-4 py-3">Gateway / Refund Adj</th>
                    <th className="px-4 py-3">Net Payable</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Released At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {settlements.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-bold text-[#0049C9]">
                        {s.suborder?.suborderNumber || s.suborderId.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {formatNpr(s.grossAmount)}
                      </td>
                      <td className="px-4 py-3 text-[#B91C1C] tabular-nums">
                        -{formatNpr(s.commissionAmount)}
                      </td>
                      <td className="px-4 py-3 text-[#64748B] tabular-nums">
                        -{formatNpr(Number(s.gatewayFeeAmount) + Number(s.refundAdjAmount))}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-[#0F766E] tabular-nums">
                        {formatNpr(s.netAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <SellerStatusBadge status={s.status} />
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">
                        {formatDateTime(s.releasedAt || s.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SellerPortalShell>
  );
}
