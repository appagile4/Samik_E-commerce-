'use client';

import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, Truck, XCircle } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, formatNpr } from '@/lib/utils';
import {
  useGetSellerReturnsQuery,
  useReviewSellerReturnMutation,
  type SellerReturnRecord,
} from '@/store/sellerApi';

export default function SellerReturnsPage() {
  const [filter, setFilter] = useState('ALL');
  const [activeReturn, setActiveReturn] = useState<SellerReturnRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [approvedAmount, setApprovedAmount] = useState<number>(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const returnsQuery = useGetSellerReturnsQuery(filter);
  const [reviewReturn, { isLoading: saving }] = useReviewSellerReturnMutation();

  const returnsList = returnsQuery.data ?? [];

  const handleReview = async (decision: 'APPROVED' | 'REJECTED' | 'PICKUP_SCHEDULED') => {
    if (!activeReturn || !reviewNote.trim()) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await reviewReturn({
        returnId: activeReturn.id,
        decision,
        approvedAmount: decision === 'REJECTED' ? undefined : Number(approvedAmount),
        reviewNote: reviewNote.trim(),
      }).unwrap();
      setActiveReturn(null);
      setReviewNote('');
      setMsg(`Return request updated to ${decision.replace(/_/g, ' ')}.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Returns & Refund Requests"
      subtitle="Review customer return claims, inspect evidence attachments, approve pickups, or dispute invalid claims"
    >
      <div className="space-y-5">
        {msg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          {['ALL', 'REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'REJECTED', 'REFUNDED'].map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                  filter === st
                    ? 'bg-[#0049C9] text-white'
                    : 'bg-[#F1F5F9] text-[#475569]',
                )}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ),
          )}
        </div>

        {returnsQuery.isLoading ? (
          <Skeleton className="h-56 rounded-2xl" />
        ) : returnsList.length === 0 ? (
          <EmptyState
            icon={RotateCcw}
            title="No return requests found"
            description="Customer return claims on delivered suborders appear here for your review."
          />
        ) : (
          <div className="space-y-3">
            {returnsList.map((ret) => (
              <div
                key={ret.id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-[#0049C9]">
                      {ret.suborder?.suborderNumber || ret.suborderId}
                    </span>
                    <SellerStatusBadge status={ret.status} />
                  </div>
                  <p className="font-bold text-[#0F172A]">
                    Reason: {ret.reason} · Qty {ret.quantity} · Requested{' '}
                    <span className="text-[#B91C1C]">{formatNpr(ret.requestedAmount)}</span>
                  </p>
                  {ret.description && <p className="text-[#475569]">{ret.description}</p>}
                  <p className="text-[11px] text-[#64748B]">
                    Preference: {ret.refundPreference} · Submitted {formatDateTime(ret.createdAt)}
                  </p>
                  {ret.reviewNote && (
                    <p className="rounded bg-[#F8FAFC] px-2.5 py-1.5 text-[#0F172A]">
                      Review Note: {ret.reviewNote}
                    </p>
                  )}
                </div>

                <div>
                  {ret.status !== 'REJECTED' && ret.status !== 'REFUNDED' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setActiveReturn(ret);
                        setApprovedAmount(Number(ret.requestedAmount));
                        setReviewNote(ret.reviewNote || '');
                      }}
                    >
                      Review Claim
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(activeReturn)}
        onClose={() => setActiveReturn(null)}
        title="Review Customer Return Claim"
      >
        {activeReturn && (
          <div className="space-y-4 text-xs">
            <p className="text-[#475569]">
              Requested Refund: <strong>{formatNpr(activeReturn.requestedAmount)}</strong> · Suborder{' '}
              <strong>{activeReturn.suborder?.suborderNumber}</strong>
            </p>
            <div>
              <label className="mb-1 block font-semibold text-[#0F172A]">
                Approved Refund Amount (NPR)
              </label>
              <input
                type="number"
                min={0}
                value={approvedAmount}
                onChange={(e) => setApprovedAmount(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#0F172A]">
                Review Note (Required)
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Explain approval, pickup instruction, or rejection reasoning..."
                className="w-full rounded-lg border border-[#E2E8F0] p-2.5"
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                size="sm"
                loading={saving}
                disabled={!reviewNote.trim()}
                onClick={() => handleReview('APPROVED')}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve Return
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={saving}
                disabled={!reviewNote.trim()}
                onClick={() => handleReview('PICKUP_SCHEDULED')}
              >
                <Truck className="h-3.5 w-3.5" /> Schedule Pickup
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={saving}
                disabled={!reviewNote.trim()}
                onClick={() => handleReview('REJECTED')}
              >
                <XCircle className="h-3.5 w-3.5" /> Reject Claim
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </SellerPortalShell>
  );
}
