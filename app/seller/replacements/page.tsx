'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { RefreshCcw } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatNpr } from '@/lib/utils';
import {
  useGetSellerReplacementsQuery,
  useReviewSellerReplacementMutation,
} from '@/store/sellerApi';

type Decision = 'APPROVED' | 'REJECTED' | 'COMPLETED';

/** Both wait for the seller; the second one already has the new item set aside. */
const WAITING_FOR_SELLER = ['REQUESTED', 'APPROVED_STOCK_RESERVED'];

const DONE_TEXT: Record<Decision, string> = {
  APPROVED: 'Request approved. A rider will be arranged for the replacement.',
  REJECTED: 'Request rejected and the customer can see your note.',
  COMPLETED: 'Replacement marked as completed.',
};

export default function SellerReplacementsPage() {
  const replacementsQuery = useGetSellerReplacementsQuery();
  const [review, { isLoading: reviewing }] = useReviewSellerReplacementMutation();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const requests = replacementsQuery.data ?? [];

  const handleReview = async (replacementId: string, decision: Decision) => {
    setMsg(null);
    setErrMsg(null);
    const note = (notes[replacementId] ?? '').trim();
    if (decision === 'REJECTED' && !note) {
      setErrMsg('Please write a short reason before rejecting this request.');
      return;
    }
    setBusyId(replacementId);
    try {
      await review({
        replacementId,
        decision,
        reviewNote: note || (decision === 'APPROVED' ? 'Approved by seller' : 'Completed by seller'),
      }).unwrap();
      setNotes((prev) => ({ ...prev, [replacementId]: '' }));
      setMsg(DONE_TEXT[decision]);
    } catch (err) {
      setErrMsg(extractRtkError(err, 'Unable to update this request right now.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SellerPortalShell
      title="Replacements & Exchanges"
      subtitle="Review replacement and size/variant exchange requests from your customers"
      actions={
        <Link href="/seller/returns">
          <Button size="sm" variant="outline">
            Manage All Returns
          </Button>
        </Link>
      }
    >
      <div className="space-y-3">
        {msg && (
          <div
            role="status"
            className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]"
          >
            {msg}
          </div>
        )}
        {errMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]"
          >
            {errMsg}
          </div>
        )}

        {replacementsQuery.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : replacementsQuery.isError ? (
          <ErrorState
            title="Could not load replacement requests"
            message={extractRtkError(replacementsQuery.error, 'Please try again in a moment.')}
            onRetry={() => void replacementsQuery.refetch()}
          />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={RefreshCcw}
            title="No replacement or exchange requests"
            description="When a customer asks for a replacement or a different size, it appears here."
            actionLabel="View Return Requests"
            actionHref="/seller/returns"
          />
        ) : (
          requests.map((item) => {
            const busy = reviewing && busyId === item.id;
            const waiting = WAITING_FOR_SELLER.includes(item.status);
            const difference = Number(item.priceDifference);
            return (
              <div
                key={item.id}
                className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0049C9]">{item.requestNumber}</span>
                    <SellerStatusBadge status={waiting ? 'REQUESTED' : item.status} />
                    <span className="font-semibold text-[#64748B]">
                      {item.requestType === 'EXCHANGE' ? 'Exchange' : 'Replacement'}
                    </span>
                  </div>
                  <p className="font-bold text-[#0F172A]">
                    {item.productTitle || 'Item'}
                    {item.variantLabel ? ` (${item.variantLabel})` : ''} · Qty {item.quantity}
                  </p>
                  <p className="text-[#475569]">Reason: {item.reason}</p>
                  {difference !== 0 && (
                    <p className="text-[#475569]">
                      Price difference: {formatNpr(Math.abs(difference))}{' '}
                      {item.adjustmentDirection === 'CUSTOMER_PAY'
                        ? 'to be paid by the customer'
                        : 'to be refunded to the customer'}
                    </p>
                  )}
                  {item.reviewNote && <p className="text-[#64748B]">Note: {item.reviewNote}</p>}
                  <p className="text-[#64748B]">
                    {item.suborderNumber ? `Order ${item.suborderNumber} · ` : ''}
                    Updated {formatDateTime(item.updatedAt)}
                  </p>
                </div>

                {waiting && (
                  <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                    <Input
                      label="Note to customer"
                      maxLength={500}
                      value={notes[item.id] ?? ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Needed only when you reject"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        loading={busy}
                        disabled={reviewing}
                        onClick={() => void handleReview(item.id, 'APPROVED')}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewing}
                        onClick={() => void handleReview(item.id, 'REJECTED')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                )}
                {item.status === 'DISPATCHED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busy}
                    disabled={reviewing}
                    onClick={() => void handleReview(item.id, 'COMPLETED')}
                  >
                    Mark Completed
                  </Button>
                )}
              </div>
            );
          })
        )}
      </div>
    </SellerPortalShell>
  );
}
