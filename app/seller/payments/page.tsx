'use client';

import React from 'react';
import Link from 'next/link';
import { CreditCard } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, formatDateTime } from '@/components/seller/SellerUiHelpers';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatNpr } from '@/lib/utils';
import { useGetSellerFinanceSummaryQuery } from '@/store/sellerApi';

export default function SellerPaymentsPage() {
  const financeQuery = useGetSellerFinanceSummaryQuery();
  const payments = financeQuery.data?.recentPayments ?? [];

  return (
    <SellerPortalShell
      title="Order Payments & Collection Status"
      subtitle="Verify prepaid (eSewa / Khalti / Fonepay) and COD collection states across your customer suborders"
    >
      {payments.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No order payment records yet"
          description="Payment collections across eSewa, Khalti, Fonepay, and Cash on Delivery appear here per order."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Order / Suborder</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Payment Status</th>
                  <th className="px-4 py-3">Fulfilment</th>
                  <th className="px-4 py-3">Order Payable</th>
                  <th className="px-4 py-3">Seller Net</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/seller/orders/${p.id}`}
                        className="font-mono font-bold text-[#0049C9] hover:underline"
                      >
                        {p.suborderNumber}
                      </Link>
                      <p className="text-[11px] text-[#64748B]">{p.order?.orderNumber}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold">{p.order?.paymentMethod || 'COD'}</td>
                    <td className="px-4 py-3">
                      <SellerStatusBadge status={p.order?.paymentStatus || 'PENDING'} />
                    </td>
                    <td className="px-4 py-3">
                      <SellerStatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 tabular-nums font-semibold">
                      {formatNpr(p.payableAmount)}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-extrabold text-[#0F766E]">
                      {formatNpr(p.vendorNetPayable)}
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {formatDateTime(p.order?.placedAt || p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </SellerPortalShell>
  );
}
