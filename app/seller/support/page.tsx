'use client';

import React, { useState } from 'react';
import { HeadphonesIcon, Plus, Send } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import {
  useCreateSellerTicketMutation,
  useGetSellerTicketDetailQuery,
  useGetSellerTicketsQuery,
  useReplySellerTicketMutation,
} from '@/store/sellerApi';

export default function SellerSupportPage() {
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState('SETTLEMENT_PAYOUT');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY'>('MEDIUM');
  const [orderId, setOrderId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [replyText, setReplyText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const ticketsQuery = useGetSellerTicketsQuery();
  const detailQuery = useGetSellerTicketDetailQuery(selectedTicketId || '', {
    skip: !selectedTicketId,
  });
  const [createTicket, { isLoading: creating }] = useCreateSellerTicketMutation();
  const [replyTicket, { isLoading: replying }] = useReplySellerTicketMutation();

  const tickets = ticketsQuery.data ?? [];
  const activeTicket = detailQuery.data;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMsg(null);
    try {
      const created = await createTicket({
        category,
        priority,
        orderId: orderId.trim() || undefined,
        subject: subject.trim(),
        description: description.trim(),
      }).unwrap();
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      setOrderId('');
      setSelectedTicketId(created._id);
      setMsg(`Support ticket ${created.ticketNumber} created.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !replyText.trim()) return;
    setErrMsg(null);
    try {
      await replyTicket({ ticketId: selectedTicketId, body: replyText.trim() }).unwrap();
      setReplyText('');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Seller Help & Support Desk"
      subtitle="Submit SLA-tracked disputes across KYC verification, settlements, pickup delays, or catalog moderation"
      allowPendingSeller
      actions={
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Raise Support Ticket
        </Button>
      }
    >
      <div className="space-y-4">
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

        {tickets.length === 0 ? (
          <EmptyState
            icon={HeadphonesIcon}
            title="No seller support tickets yet"
            description="Need help with payouts, pickup riders, or product moderation? Open a direct support ticket."
            actionLabel="Open Support Ticket"
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
            <div className="space-y-2.5">
              {tickets.map((t) => (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => setSelectedTicketId(t._id)}
                  className={cn(
                    'w-full rounded-2xl border p-4 text-left text-xs transition-colors cursor-pointer',
                    selectedTicketId === t._id
                      ? 'border-[#0049C9] bg-[#E8F0FE]/60'
                      : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#0049C9]">{t.ticketNumber}</span>
                    <SellerStatusBadge status={t.status} />
                  </div>
                  <p className="mt-1.5 font-bold text-[#0F172A]">{t.subject}</p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    {t.category} · {formatDateTime(t.createdAt)}
                  </p>
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              {!activeTicket ? (
                <p className="py-12 text-center text-xs text-[#64748B]">
                  Select a ticket from the left list to inspect conversation history or reply.
                </p>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="border-b border-[#E2E8F0] pb-3 flex items-center justify-between">
                    <div>
                      <p className="font-mono font-bold text-[#0049C9]">
                        {activeTicket.ticketNumber}
                      </p>
                      <h2 className="text-sm font-extrabold text-[#0F172A]">
                        {activeTicket.subject}
                      </h2>
                    </div>
                    <SellerStatusBadge status={activeTicket.status} />
                  </div>

                  <p className="rounded-xl bg-[#F8FAFC] p-3 text-[#475569]">
                    {activeTicket.description}
                  </p>

                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {(activeTicket.messages ?? []).map((m, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3"
                      >
                        <div className="flex justify-between text-[10px] font-bold uppercase text-[#64748B]">
                          <span>{m.senderRole === 'VENDOR' ? 'SELLER' : m.senderRole}</span>
                          <span>{formatDateTime(m.sentAt)}</span>
                        </div>
                        <p className="mt-1 text-[#0F172A]">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleReply} className="flex gap-2 border-t border-[#E2E8F0] pt-3">
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Reply to Samik Seller Support..."
                      className="h-9 flex-1 rounded-lg border border-[#E2E8F0] px-3"
                    />
                    <Button size="sm" type="submit" loading={replying} disabled={!replyText.trim()}>
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Seller Support Ticket">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-[#0F172A]">Topic Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 w-full rounded-md border border-[#E2E8F0] px-3"
            >
              <option value="SETTLEMENT_PAYOUT">Wallet / Payout Settlement</option>
              <option value="KYC_ONBOARDING">KYC & Store Verification</option>
              <option value="CATALOG_MODERATION">Product Approval / Moderation</option>
              <option value="LOGISTICS_PICKUP">Rider Pickup / Delivery Dispute</option>
              <option value="ORDER_DISPUTE">Return / Order Dispute</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#0F172A]">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="h-10 w-full rounded-md border border-[#E2E8F0] px-3"
            >
              <option value="LOW">Low (24h SLA)</option>
              <option value="MEDIUM">Medium (24h SLA)</option>
              <option value="HIGH">High (4h SLA)</option>
              <option value="EMERGENCY">Emergency (1h SLA)</option>
            </select>
          </div>
          <Input
            label="Suborder / Order ID (Optional)"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          />
          <Input
            label="Subject *"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <div>
            <label className="mb-1 block font-semibold text-[#0F172A]">Details *</label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] p-2.5"
            />
          </div>
          <Button type="submit" fullWidth loading={creating}>
            Submit Seller Support Ticket
          </Button>
        </form>
      </Modal>
    </SellerPortalShell>
  );
}
