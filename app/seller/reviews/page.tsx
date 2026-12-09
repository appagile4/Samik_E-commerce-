'use client';

import React, { useState } from 'react';
import { MessageCircleReply, Star } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  KpiMetricCard,
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import {
  useGetSellerReviewsQuery,
  useReplySellerReviewMutation,
} from '@/store/sellerApi';

export default function SellerReviewsPage() {
  const [ratingFilter, setRatingFilter] = useState<number | undefined>(undefined);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const reviewsQuery = useGetSellerReviewsQuery(ratingFilter);
  const [replyReview, { isLoading: sending }] = useReplySellerReviewMutation();

  const reviews = reviewsQuery.data?.items ?? [];
  const summary = reviewsQuery.data?.summary;

  const handleReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] || '').trim();
    if (!text) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await replyReview({ reviewId, reply: text }).unwrap();
      setReplyDrafts((p) => ({ ...p, [reviewId]: '' }));
      setMsg('Public seller response published on product review.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Customer Reviews & Ratings"
      subtitle="Monitor verified buyer feedback and publish official Seller responses"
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

        <div className="grid gap-4 sm:grid-cols-3">
          <KpiMetricCard
            label="Average Store Rating"
            value={`${summary?.averageRating ?? 0} ★`}
            subtext={`Across ${summary?.totalCount ?? 0} verified reviews`}
            icon={Star}
            tone="amber"
          />
          <KpiMetricCard
            label="Total Reviews"
            value={summary?.totalCount ?? 0}
            tone="blue"
          />
          <KpiMetricCard
            label="Awaiting Seller Reply"
            value={summary?.unansweredCount ?? 0}
            tone={summary?.unansweredCount ? 'amber' : 'emerald'}
          />
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          <button
            type="button"
            onClick={() => setRatingFilter(undefined)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
              ratingFilter === undefined ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
            )}
          >
            All Ratings
          </button>
          {[5, 4, 3, 2, 1].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRatingFilter(star)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                ratingFilter === star ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              {star} ★ ({summary?.ratingDistribution[star] ?? 0})
            </button>
          ))}
        </div>

        {reviews.length === 0 ? (
          <EmptyState
            icon={Star}
            title="No product reviews match this filter"
            description="Verified buyers can leave product ratings after receiving deliveries."
          />
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div
                key={rev._id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#F59E0B]">
                      {'★'.repeat(rev.rating)}
                      <span className="text-[#CBD5E1]">{'★'.repeat(5 - rev.rating)}</span>
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {rev.customerName || 'Shopixo Customer'}
                    </span>
                    <SellerStatusBadge status={rev.moderationStatus} />
                  </div>
                  <span className="text-[#64748B]">{formatDateTime(rev.createdAt)}</span>
                </div>

                <p className="text-sm text-[#0F172A]">{rev.comment}</p>

                {Array.isArray(rev.imageUrls) && rev.imageUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {rev.imageUrls.map((imgUrl, idx) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${rev._id}-img-${idx}`}
                        src={imgUrl}
                        alt="Customer review photo"
                        className="h-16 w-16 rounded-lg border border-[#E2E8F0] object-cover"
                      />
                    ))}
                  </div>
                )}

                {rev.vendorReply ? (
                  <div className="rounded-xl border border-[#BED4FA] bg-[#E8F0FE]/50 p-3">
                    <p className="font-bold text-[#0049C9]">Your Seller Response</p>
                    <p className="mt-1 text-[#0F172A]">{rev.vendorReply}</p>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={replyDrafts[rev._id] ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((p) => ({ ...p, [rev._id]: e.target.value }))
                      }
                      placeholder="Write a helpful public response to this buyer..."
                      className="h-9 flex-1 rounded-lg border border-[#E2E8F0] px-3"
                    />
                    <Button
                      size="sm"
                      loading={sending}
                      disabled={!(replyDrafts[rev._id] || '').trim()}
                      onClick={() => handleReply(rev._id)}
                    >
                      <MessageCircleReply className="h-3.5 w-3.5" /> Reply
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </SellerPortalShell>
  );
}
