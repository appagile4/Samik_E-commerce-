'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Headphones,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Star,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { formatUserFriendlyErrorMessage } from '@/lib/api-client';
import {
  useCreateMySupportOpsTicketMutation,
  useGetMySupportOpsTicketDetailQuery,
  useGetMySupportOpsTicketsQuery,
  useGetPublicSupportKbQuery,
  useReopenMySupportOpsTicketMutation,
  useReplyMySupportOpsTicketMutation,
  useSignSupportUploadMutation,
  useSubmitSupportCsatMutation,
  validateSupportAttachmentFile,
} from '@/store/supportOpsApi';

export function RequesterSupportDesk({
  audience,
  initialTicketId = null,
}: {
  audience: 'CUSTOMER' | 'SELLER' | 'DELIVERY';
  /** Ticket opened from a notification link */
  initialTicketId?: string | null;
}) {
  const [kbSearch, setKbSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState(
    audience === 'SELLER'
      ? 'WALLET_SETTLEMENT'
      : audience === 'DELIVERY'
        ? 'EARNINGS_WALLET'
        : 'ORDER_ISSUE',
  );
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [orderNumber, setOrderNumber] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<
    Array<{ url: string; publicId?: string; name: string; mimeType: string; sizeBytes?: number }>
  >([]);
  const [replyText, setReplyText] = useState('');
  const [csatRating, setCsatRating] = useState(5);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    subject?: string;
    orderNumber?: string;
    description?: string;
    attachments?: string;
  }>({});

  const kbQuery = useGetPublicSupportKbQuery({ audience, search: kbSearch || undefined });
  const ticketsQuery = useGetMySupportOpsTicketsQuery(undefined, { pollingInterval: 20_000 });
  const detailQuery = useGetMySupportOpsTicketDetailQuery(selectedTicketId || '', {
    skip: !selectedTicketId,
    pollingInterval: 12_000,
  });

  const [createTicket, createState] = useCreateMySupportOpsTicketMutation();
  const [replyTicket, replyState] = useReplyMySupportOpsTicketMutation();
  const [reopenTicket] = useReopenMySupportOpsTicketMutation();
  const [submitCsat] = useSubmitSupportCsatMutation();
  const [signUpload] = useSignSupportUploadMutation();

  const categoryOptions =
    audience === 'SELLER'
      ? [
          'SELLER_ONBOARDING',
          'KYC_VERIFICATION',
          'PRODUCT_LISTING',
          'SELLER_ORDERS',
          'WALLET_SETTLEMENT',
          'WITHDRAWAL_PAYOUT',
          'RETURN_DISPUTE',
        ]
      : audience === 'DELIVERY'
        ? [
            'KYC_DOCUMENTS',
            'ACCOUNT_ACTIVATION',
            'ORDER_ASSIGNMENT',
            'PICKUP_DELIVERY',
            'EARNINGS_WALLET',
            'PAYOUT_QUERY',
            'PENALTY_DISPUTE',
          ]
        : [
            'ORDER_ISSUE',
            'PAYMENT_FAILURE',
            'REFUND_STATUS',
            'RETURN_REPLACEMENT',
            'DELIVERY_DELAY',
            'PRODUCT_COMPLAINT',
            'APP_TECHNICAL',
          ];

  const handleUpload = async (file: File) => {
    setFeedback(null);
    const validationErr = validateSupportAttachmentFile(file, attachments.length);
    if (validationErr) {
      setFieldErrors((prev) => ({ ...prev, attachments: validationErr }));
      return;
    }
    try {
      const signed = await signUpload({ mimeType: file.type, sizeBytes: file.size }).unwrap();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signed.apiKey);
      fd.append('timestamp', String(signed.timestamp));
      fd.append('signature', signed.signature);
      fd.append('folder', signed.folder);
      fd.append('type', signed.type);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/auto/upload`, {
        method: 'POST',
        body: fd,
      });
      const json = (await res.json()) as { secure_url?: string; public_id?: string };
      if (!json.secure_url) throw new Error('Upload failed');
      setFieldErrors((prev) => ({ ...prev, attachments: undefined }));
      setAttachments((prev) => [
        ...prev,
        {
          url: json.secure_url!,
          publicId: json.public_id,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        },
      ]);
    } catch {
      setFeedback({ type: 'error', text: 'Could not upload attachment right now. Please try again.' });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const nextErrors: {
      subject?: string;
      orderNumber?: string;
      description?: string;
    } = {};
    const cleanSubject = subject.trim();
    const cleanDesc = description.trim();
    const cleanOrder = orderNumber.trim().toUpperCase();

    if (!cleanSubject) {
      nextErrors.subject = 'Please enter a short issue summary.';
    } else if (cleanSubject.length < 4) {
      nextErrors.subject = 'Subject must be at least 4 characters long (excluding spaces).';
    } else if (cleanSubject.length > 160) {
      nextErrors.subject = 'Subject cannot exceed 160 characters.';
    }

    if (cleanOrder && !/^[A-Z0-9-]{4,40}$/.test(cleanOrder)) {
      nextErrors.orderNumber =
        'Order reference must be 4–40 letters, numbers, or hyphens (e.g. SHP-1001).';
    }

    if (!cleanDesc) {
      nextErrors.description = 'Please describe your issue before submitting.';
    } else if (cleanDesc.length < 5) {
      nextErrors.description = 'Description must be at least 5 characters long (excluding spaces).';
    } else if (cleanDesc.length > 4000) {
      nextErrors.description = 'Description cannot exceed 4000 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFeedback({
        type: 'error',
        text: 'Please correct the highlighted fields before submitting your ticket.',
      });
      return;
    }

    setFieldErrors({});
    try {
      const created = await createTicket({
        subject: cleanSubject,
        category,
        priority,
        orderNumber: cleanOrder || undefined,
        description: cleanDesc,
        attachments: attachments.length > 0 ? attachments : undefined,
      }).unwrap();
      setSubject('');
      setDescription('');
      setOrderNumber('');
      setAttachments([]);
      setSelectedTicketId(created._id);
      setFeedback({
        type: 'success',
        text: `Support ticket ${created.ticketNumber} created and routed cleanly.`,
      });
    } catch (err) {
      const data = (
        err as {
          data?: {
            message?: string | string[];
            errors?: Array<{ field?: string; constraints?: string[] }>;
          };
        }
      )?.data;
      const details = (data?.errors ?? []).flatMap((item) => item.constraints ?? []).filter(Boolean);
      const rawMsg =
        details.length > 0
          ? details.slice(0, 3).join(' ')
          : Array.isArray(data?.message)
            ? data.message.join(' ')
            : data?.message;
      setFeedback({
        type: 'error',
        text: formatUserFriendlyErrorMessage(rawMsg, undefined, 'Unable to create support ticket right now.'),
      });
    }
  };

  const detail = detailQuery.data;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={
            feedback.type === 'error'
              ? 'flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-bold text-[#B91C1C]'
              : 'rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#065F46]'
          }
        >
          {feedback.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Create Ticket + My Tickets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <Card>
            <CardHeader
              title="Open a Support Ticket"
              subtitle={`Routed directly to ${audience === 'SELLER' ? 'Seller Support' : audience === 'DELIVERY' ? 'Delivery Partner Support' : 'Customer Support'}`}
            />
            <CardBody>
              <form noValidate onSubmit={handleCreate} className="space-y-3 text-xs">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 font-semibold"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT')
                    }
                    className="rounded-xl border border-[#CBD5E1] px-3 py-2 font-semibold"
                  >
                    <option value="LOW">Low Priority</option>
                    <option value="MEDIUM">Medium Priority</option>
                    <option value="HIGH">High Priority</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                  <div>
                    <input
                      value={orderNumber}
                      onChange={(e) => {
                        setOrderNumber(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, orderNumber: undefined }));
                      }}
                      placeholder="Order / Ref # (optional)"
                      className={`w-full rounded-xl border px-3 py-2 ${
                        fieldErrors.orderNumber ? 'border-[#DC2626] bg-[#FEF2F2]/40' : 'border-[#CBD5E1]'
                      }`}
                    />
                    {fieldErrors.orderNumber && (
                      <p role="alert" className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
                        {fieldErrors.orderNumber}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <input
                    maxLength={160}
                    value={subject}
                    onChange={(e) => {
                      setSubject(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, subject: undefined }));
                    }}
                    placeholder="Short issue summary *"
                    className={`w-full rounded-xl border px-3 py-2 text-sm ${
                      fieldErrors.subject ? 'border-[#DC2626] bg-[#FEF2F2]/40' : 'border-[#CBD5E1]'
                    }`}
                  />
                  {fieldErrors.subject && (
                    <p role="alert" className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
                      {fieldErrors.subject}
                    </p>
                  )}
                </div>
                <div>
                  <textarea
                    maxLength={4000}
                    rows={4}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, description: undefined }));
                    }}
                    placeholder="Describe your issue clearly (min 5 characters)..."
                    className={`w-full rounded-xl border p-3 text-xs ${
                      fieldErrors.description ? 'border-[#DC2626] bg-[#FEF2F2]/40' : 'border-[#CBD5E1]'
                    }`}
                  />
                  {fieldErrors.description && (
                    <p role="alert" className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
                      {fieldErrors.description}
                    </p>
                  )}
                </div>
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {attachments.map((att, idx) => (
                      <span
                        key={`${att.url}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold"
                      >
                        {att.name}
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[#64748B] hover:text-[#DC2626]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {fieldErrors.attachments && (
                  <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
                    {fieldErrors.attachments}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold hover:bg-[#F1F5F9]">
                    <Paperclip className="h-3.5 w-3.5" /> Attach Proof ({attachments.length}/6)
                    <input
                      type="file"
                      className="hidden"
                      accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (f) void handleUpload(f);
                      }}
                    />
                  </label>
                  <Button type="submit" variant="primary" disabled={createState.isLoading}>
                    <Headphones className="h-3.5 w-3.5" />{' '}
                    {createState.isLoading ? 'Submitting...' : 'Submit Ticket'}
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <Card>
            <CardHeader
              title="My Support Tickets"
              subtitle="Track real-time agent updates, reply with attachments, or reopen resolved tickets"
            />
            <CardBody className="space-y-3 text-xs">
              {(ticketsQuery.data ?? []).length === 0 ? (
                <p className="py-6 text-center text-[#64748B]">No support tickets created yet.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {(ticketsQuery.data ?? []).map((t) => (
                    <button
                      key={t._id}
                      type="button"
                      onClick={() => setSelectedTicketId(t._id)}
                      className={`w-full text-left rounded-xl border p-3 transition ${
                        selectedTicketId === t._id ? 'border-[#0049C9] bg-[#EFF6FF]' : 'border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="font-mono text-[#0049C9]">{t.ticketNumber}</span>
                        <Badge
                          tone={
                            t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'emerald' : 'blue'
                          }
                        >
                          {t.status}
                        </Badge>
                      </div>
                      <p className="mt-1 font-bold text-[#0F172A]">{t.subject}</p>
                    </button>
                  ))}
                </div>
              )}

              {selectedTicketId && detail && (
                <div className="mt-4 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-extrabold text-[#0F172A]">
                      {detail.ticket.ticketNumber} — {detail.ticket.subject}
                    </p>
                    {['RESOLVED', 'CLOSED'].includes(detail.ticket.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void reopenTicket({
                            ticketId: detail.ticket._id,
                            reason: 'Customer requested follow-up',
                          })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reopen
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {detail.messages.map((m, idx) => {
                      const msg = m as { senderName?: string; messageType?: string; body?: string };
                      return (
                        <div
                          key={idx}
                          className={`rounded-lg p-2.5 ${
                            msg.messageType === 'AGENT_REPLY'
                              ? 'bg-[#DBEAFE] text-[#0F172A]'
                              : 'bg-white border'
                          }`}
                        >
                          <p className="text-[10px] font-bold text-[#475569]">{msg.senderName}</p>
                          <p className="mt-0.5">{msg.body}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Reply to support agent..."
                      className="flex-1 rounded-xl border bg-white px-3 py-2 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={replyState.isLoading || !replyText.trim()}
                      onClick={async () => {
                        await replyTicket({ ticketId: detail.ticket._id, message: replyText }).unwrap();
                        setReplyText('');
                      }}
                    >
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </div>

                  {['RESOLVED', 'CLOSED'].includes(detail.ticket.status) && !detail.ticket.csatRating && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t">
                      <span className="font-bold">Rate Support Experience:</span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCsatRating(n)}
                          className={`p-1 ${n <= csatRating ? 'text-amber-500' : 'text-slate-300'}`}
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void submitCsat({ ticketId: detail.ticket._id, rating: csatRating })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Submit Rating
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Knowledge Base & FAQ Search */}
      <Card>
        <CardHeader
          title="Help Center Knowledge Base & FAQs"
          subtitle="Search official platform answers before submitting a request"
        />
        <CardBody className="space-y-4">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={kbSearch}
              onChange={(e) => setKbSearch(e.target.value)}
              placeholder="Search help topics..."
              className="w-full rounded-xl border border-[#CBD5E1] pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {(kbQuery.data ?? []).map((item) => (
              <div key={item._id} className="rounded-xl border border-[#E2E8F0] p-4 space-y-1.5">
                <Badge tone="blue">{item.category}</Badge>
                <p className="font-bold text-[#0F172A] flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5 text-[#0049C9]" /> {item.title}
                </p>
                <p className="text-[#475569]">{item.summary}</p>
                <p className="text-[#64748B]">{item.content}</p>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
