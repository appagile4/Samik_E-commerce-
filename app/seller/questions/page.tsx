'use client';

import React, { useState } from 'react';
import { MessageSquareMore, Send } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import {
  useGetSellerQuestionsQuery,
  useReplySellerQuestionMutation,
} from '@/store/sellerApi';

export default function SellerQuestionsPage() {
  const [filter, setFilter] = useState<'ALL' | 'UNANSWERED' | 'ANSWERED'>('ALL');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const questionsQuery = useGetSellerQuestionsQuery(filter);
  const [replyQuestion, { isLoading: replying }] = useReplySellerQuestionMutation();

  const questions = questionsQuery.data ?? [];

  const handleAnswer = async (questionId: string) => {
    const answer = (drafts[questionId] || '').trim();
    if (!answer) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await replyQuestion({ questionId, answer }).unwrap();
      setDrafts((p) => ({ ...p, [questionId]: '' }));
      setMsg('Answer published to storefront product Q&A section.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Customer Product Questions (Q&A)"
      subtitle="Answer pre-purchase customer questions about sizing, warranty, and compatibility"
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

        <div className="flex gap-2 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          {(['ALL', 'UNANSWERED', 'ANSWERED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                filter === tab ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              {tab}
            </button>
          ))}
        </div>

        {questions.length === 0 ? (
          <EmptyState
            icon={MessageSquareMore}
            title="No customer questions in this queue"
            description="Shopper questions submitted on your product detail pages appear right here."
          />
        ) : (
          <div className="space-y-3">
            {questions.map((q) => (
              <div
                key={q._id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Product ID: {q.productId}
                  </span>
                  <SellerStatusBadge status={q.status} />
                </div>
                <p className="text-sm font-bold text-[#0F172A]">Q: {q.question}</p>
                {q.answer ? (
                  <div className="rounded-xl bg-[#F8FAFC] p-3">
                    <p className="font-bold text-[#0F766E]">Published Answer</p>
                    <p className="mt-1 text-[#0F172A]">{q.answer}</p>
                    <p className="mt-1 text-[10px] text-[#64748B]">
                      Answered {formatDateTime(q.answeredAt)}
                    </p>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={drafts[q._id] ?? ''}
                      onChange={(e) => setDrafts((p) => ({ ...p, [q._id]: e.target.value }))}
                      placeholder="Write clear public answer for shoppers..."
                      className="h-9 flex-1 rounded-lg border border-[#E2E8F0] px-3"
                    />
                    <Button
                      size="sm"
                      loading={replying}
                      disabled={!(drafts[q._id] || '').trim()}
                      onClick={() => handleAnswer(q._id)}
                    >
                      <Send className="h-3.5 w-3.5" /> Publish Answer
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
