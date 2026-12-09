'use client';

import React from 'react';
import Link from 'next/link';
import { RefreshCcw } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, formatDateTime } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatNpr } from '@/lib/utils';
import { useGetSellerReturnsQuery } from '@/store/sellerApi';

export default function SellerReplacementsPage() {
  const returnsQuery = useGetSellerReturnsQuery();
  const replacementCandidates = (returnsQuery.data ?? []).filter(
    (r) =>
      r.reason.toLowerCase().includes('replace') ||
      r.reason.toLowerCase().includes('exchange') ||
      r.reason.toLowerCase().includes('damaged') ||
      r.reason.toLowerCase().includes('wrong') ||
      r.status === 'PICKUP_SCHEDULED' ||
      r.status === 'APPROVED',
  );

  return (
    <SellerPortalShell
      title="Replacements & Exchanges"
      subtitle="Track defective, wrong-item, or size/variant exchange pickups and fulfillment actions"
      actions={
        <Link href="/seller/returns">
          <Button size="sm" variant="outline">
            Manage All Returns
          </Button>
        </Link>
      }
    >
      {replacementCandidates.length === 0 ? (
        <EmptyState
          icon={RefreshCcw}
          title="No active replacement or exchange claims"
          description="Damaged-on-arrival or wrong-item claims needing replacement dispatch appear automatically here."
          actionLabel="View Return Requests"
          actionHref="/seller/returns"
        />
      ) : (
        <div className="space-y-3">
          {replacementCandidates.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="text-xs space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#0049C9]">
                    {item.suborder?.suborderNumber}
                  </span>
                  <SellerStatusBadge status={item.status} />
                </div>
                <p className="font-bold text-[#0F172A]">
                  {item.reason} · Qty {item.quantity} ({formatNpr(item.requestedAmount)})
                </p>
                <p className="text-[#64748B]">Updated {formatDateTime(item.updatedAt)}</p>
              </div>
              <Link href="/seller/returns">
                <Button size="sm" variant="outline">
                  Process Replacement / Pickup
                </Button>
              </Link>
            </div>
          ))}
        </div>
      )}
    </SellerPortalShell>
  );
}
