'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { LifeBuoy, MessageSquare, ShieldAlert } from 'lucide-react';
import { PortalShell, type PortalNavItem } from '@/components/layout/PortalShell';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { RequesterSupportDesk } from '@/components/support-ops/RequesterSupportDesk';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import {
  apiRequest,
  ApiClientError,
  formatUserFriendlyErrorMessage,
} from '@/lib/api-client';
import type { SupportTicketItem } from '@/lib/types';

const SUPPORT_NAV: PortalNavItem[] = [
  { href: '/support', label: 'Support & Disputes', icon: LifeBuoy },
];

export default function SupportCenterPage() {
  return (
    <Suspense fallback={null}>
      <SupportCenterContent />
    </Suspense>
  );
}

function SupportCenterContent() {
  const { user } = useAppContext();
  const linkedTicketId = useSearchParams().get('ticket');

  const [category, setCategory] = useState('ORDER_NOT_RECEIVED');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [orderId, setOrderId] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY'>('MEDIUM');

  const [lookupId, setLookupId] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [busyLookup, setBusyLookup] = useState(false);
  const [busyReply, setBusyReply] = useState(false);
  const [busyNote, setBusyNote] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<{
    orderId?: string;
    subject?: string;
    description?: string;
  }>({});

  const myTicketsQuery = useQuery({
    queryKey: ['my-support-tickets', user?.id ?? 'anon'],
    enabled: Boolean(user),
    queryFn: () => apiRequest<SupportTicketItem[]>('/support/tickets/my'),
  });

  const linkedTicketQuery = useQuery({
    queryKey: ['linked-support-ticket', user?.id ?? 'anon', linkedTicketId],
    enabled: Boolean(user && linkedTicketId),
    queryFn: () =>
      apiRequest<SupportTicketItem>(
        `/support/tickets/${encodeURIComponent(linkedTicketId as string)}`,
      ),
  });

  const isStaff =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'SUPPORT_MANAGER' ||
    user?.role === 'SUPPORT_AGENT';

  const myTickets = myTicketsQuery.data ?? [];
  const activeTicket = selectedTicket ?? linkedTicketQuery.data ?? myTickets[0] ?? null;

  const handleLoadTicket = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrMsg(null);
    setMsg(null);

    const cleanId = lookupId.trim();
    if (!cleanId) {
      setErrMsg('Please enter a Ticket ID or ticket number (for example TKT-12AB34CD), or choose one of your tickets below.');
      return;
    }

    setBusyLookup(true);
    try {
      const ticket = await apiRequest<SupportTicketItem>(
        `/support/tickets/${encodeURIComponent(cleanId)}`,
      );
      setSelectedTicket(ticket);
    } catch (err) {
      setErrMsg(
        err instanceof ApiClientError
          ? err.message
          : formatUserFriendlyErrorMessage(
              err instanceof Error ? err.message : undefined,
              undefined,
              'We could not find a ticket matching that reference. Please check the Ticket ID and try again.',
            ),
      );
    } finally {
      setBusyLookup(false);
    }
  };

  return (
    <PortalShell
      portalTitle="Support Center"
      portalBadge={isStaff ? 'Support Agent Console' : 'Customer / Partner Help'}
      navItems={SUPPORT_NAV}
    >
      {!user ? (
        <EmptyState
          icon={LifeBuoy}
          title="Sign in to create or inspect support tickets"
          description="Customer, Vendor, and Delivery Partner tickets are linked securely to your orders and account."
          actionLabel="Sign In"
          actionHref="/auth"
        />
      ) : (
        <div className="mx-auto max-w-5xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold">Integrated Support & Dispute Desk</h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Dedicated channels for Customers, Vendors &amp; Delivery Partners (including Emergency
              escalation)
            </p>
          </div>

          {linkedTicketQuery.isError && (
            <ErrorState
              title="Could not open that ticket"
              message={(linkedTicketQuery.error as Error).message}
              onRetry={() => void linkedTicketQuery.refetch()}
            />
          )}
          {errMsg && <ErrorState title="Could not complete support request" message={errMsg} />}
          {msg && (
            <div className="rounded border border-[#bce5df] bg-[var(--trust-emerald-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--trust-emerald)]">
              {msg}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Create Ticket */}
            <Card>
              <CardHeader
                title="Create New Support Ticket"
                action={
                  user.role === 'DELIVERY_PARTNER' ? (
                    <Badge tone="danger">Emergency Option Available</Badge>
                  ) : undefined
                }
              />
              <CardBody>
                <form
                  noValidate
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErrMsg(null);
                    setMsg(null);
                    const nextErrors: {
                      orderId?: string;
                      subject?: string;
                      description?: string;
                    } = {};
                    const cleanOrderId = orderId.trim();
                    const cleanSubject = subject.trim();
                    const cleanDesc = description.trim();
                    if (cleanOrderId && !/^[A-Za-z0-9-]{4,80}$/.test(cleanOrderId)) {
                      nextErrors.orderId =
                        'Order reference must be 4–80 letters, numbers, or hyphens.';
                    }
                    if (!cleanSubject) {
                      nextErrors.subject = 'Please enter a ticket subject.';
                    } else if (cleanSubject.length < 4) {
                      nextErrors.subject = 'Subject must be at least 4 characters long (excluding spaces).';
                    } else if (cleanSubject.length > 160) {
                      nextErrors.subject = 'Subject cannot exceed 160 characters.';
                    }
                    if (!cleanDesc) {
                      nextErrors.description = 'Please describe your issue before submitting.';
                    } else if (cleanDesc.length < 5) {
                      nextErrors.description = 'Description must be at least 5 characters long (excluding spaces).';
                    } else if (cleanDesc.length > 4000) {
                      nextErrors.description = 'Description cannot exceed 4000 characters.';
                    }
                    if (Object.keys(nextErrors).length > 0) {
                      setCreateFieldErrors(nextErrors);
                      setErrMsg('Please correct the highlighted fields below.');
                      return;
                    }
                    setCreateFieldErrors({});
                    try {
                      const created = await apiRequest<SupportTicketItem>('/support/tickets', {
                        method: 'POST',
                        body: JSON.stringify({
                          category,
                          subject: cleanSubject,
                          description: cleanDesc,
                          orderId: cleanOrderId || undefined,
                          priority,
                        }),
                      });
                      setSelectedTicket(created);
                      setLookupId(created.ticketNumber || created._id);
                      setMsg(`Ticket ${created.ticketNumber} created successfully.`);
                      setSubject('');
                      setDescription('');
                      setOrderId('');
                      void myTicketsQuery.refetch();
                    } catch (err) {
                      setErrMsg(
                        err instanceof ApiClientError
                          ? err.message
                          : 'We could not create your support ticket right now. Please review your details and try again.',
                      );
                    }
                  }}
                  className="space-y-3"
                >
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 w-full rounded-md border border-[var(--border-hairline)] px-3 text-sm"
                  >
                    <option value="ORDER_NOT_RECEIVED">Order Not Received / Late Delivery</option>
                    <option value="WRONG_OR_DAMAGED">Wrong / Damaged / Missing Product</option>
                    <option value="PAYMENT_REFUND_ISSUE">Payment / Refund / Wallet Dispute</option>
                    <option value="VENDOR_DISPUTE">Seller Moderation / Settlement Issue</option>
                    <option value="DELIVERY_EMERGENCY">Delivery Incident / Emergency</option>
                  </select>

                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as typeof priority)}
                    className="h-10 w-full rounded-md border border-[var(--border-hairline)] px-3 text-sm"
                  >
                    <option value="LOW">Priority: Low</option>
                    <option value="MEDIUM">Priority: Medium</option>
                    <option value="HIGH">Priority: High</option>
                    <option value="EMERGENCY">Priority: EMERGENCY (1h SLA)</option>
                  </select>

                  <Input
                    label="Order / Suborder Reference (Optional)"
                    value={orderId}
                    error={createFieldErrors.orderId}
                    onChange={(e) => {
                      setOrderId(e.target.value);
                      setCreateFieldErrors((prev) => ({ ...prev, orderId: undefined }));
                    }}
                  />
                  <Input
                    label="Subject"
                    maxLength={160}
                    value={subject}
                    error={createFieldErrors.subject}
                    onChange={(e) => {
                      setSubject(e.target.value);
                      setCreateFieldErrors((prev) => ({ ...prev, subject: undefined }));
                    }}
                  />
                  <div>
                    <textarea
                      maxLength={4000}
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setCreateFieldErrors((prev) => ({ ...prev, description: undefined }));
                      }}
                      rows={3}
                      placeholder="Describe the issue clearly (min 5 characters)..."
                      className={`w-full rounded-md border p-3 text-sm ${
                        createFieldErrors.description
                          ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                          : 'border-[var(--border-hairline)]'
                      }`}
                    />
                    {createFieldErrors.description && (
                      <p role="alert" className="mt-1 text-xs font-semibold text-[#B91C1C]">
                        {createFieldErrors.description}
                      </p>
                    )}
                  </div>
                  <Button type="submit" fullWidth>
                    Submit Ticket
                  </Button>
                </form>
              </CardBody>
            </Card>

            {/* Ticket Viewer & Agent Tools */}
            <Card>
              <CardHeader
                title="Ticket Conversation & Agent Desk"
                action={<MessageSquare className="h-4 w-4 text-[var(--brand-crimson)]" />}
              />
              <CardBody className="space-y-4">
                <form onSubmit={(e) => void handleLoadTicket(e)} className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={lookupId}
                      onChange={(e) => setLookupId(e.target.value)}
                      placeholder="Enter Ticket Number (e.g. TKT-...) or ID"
                    />
                  </div>
                  <Button type="submit" variant="outline" disabled={busyLookup}>
                    {busyLookup ? 'Loading...' : 'Load'}
                  </Button>
                </form>

                {/* User's Recent Support Tickets Quick Selector */}
                {myTickets.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                      Your Recent Tickets
                    </p>
                    <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                      {myTickets.map((t) => {
                        const selected = activeTicket?._id === t._id;
                        return (
                          <button
                            key={t._id}
                            type="button"
                            onClick={() => {
                              setErrMsg(null);
                              setSelectedTicket(t);
                              setLookupId(t.ticketNumber || t._id);
                            }}
                            className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                              selected
                                ? 'border-[var(--brand-crimson)] bg-[var(--brand-crimson)]/10 text-[var(--brand-crimson)] font-bold'
                                : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:border-[var(--ink-secondary)]'
                            }`}
                          >
                            <span className="font-mono font-bold">{t.ticketNumber}</span> ·{' '}
                            <span className="truncate">{t.subject}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTicket ? (
                  <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold">
                        {activeTicket.ticketNumber}
                      </span>
                      <Badge tone={activeTicket.priority === 'EMERGENCY' ? 'danger' : 'amber'}>
                        {activeTicket.priority} · {activeTicket.status}
                      </Badge>
                    </div>
                    <p className="text-sm font-semibold">{activeTicket.subject}</p>
                    <p className="text-xs text-[var(--ink-secondary)]">{activeTicket.description}</p>

                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {activeTicket.messages.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          No replies yet. Send a message below to follow up on this ticket.
                        </p>
                      ) : (
                        activeTicket.messages.map((m, i) => (
                          <div key={i} className="rounded bg-[var(--surface-canvas)] p-2.5 text-xs">
                            <span className="font-bold">{m.senderRole}:</span> {m.body}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a reply..."
                      />
                      <Button
                        size="sm"
                        disabled={busyReply}
                        onClick={async () => {
                          setErrMsg(null);
                          const cleanReply = replyText.trim();
                          if (!cleanReply) {
                            setErrMsg('Please write a message before sending your reply.');
                            return;
                          }
                          setBusyReply(true);
                          try {
                            const updated = await apiRequest<SupportTicketItem>(
                              `/support/tickets/${activeTicket._id}/reply`,
                              { method: 'POST', body: JSON.stringify({ body: cleanReply }) },
                            );
                            setSelectedTicket(updated);
                            setReplyText('');
                            void myTicketsQuery.refetch();
                          } catch (err) {
                            setErrMsg(
                              err instanceof ApiClientError
                                ? err.message
                                : 'We could not send your reply right now. Please try again.',
                            );
                          } finally {
                            setBusyReply(false);
                          }
                        }}
                      >
                        {busyReply ? 'Sending...' : 'Send'}
                      </Button>
                    </div>

                    {/* Strictly Support-Agent / Manager Only Internal Notes */}
                    {isStaff && (
                      <div className="space-y-2 rounded-md border border-[#f3d9a4] bg-[var(--warn-amber-soft)] p-3">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[#78350f]">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Agent-Only Internal Notes (Hidden from Customer/Seller)
                        </p>
                        {(activeTicket.internalNotes ?? []).map((n, idx) => (
                          <p key={idx} className="text-xs text-[#78350f]">
                            • {n.note}
                          </p>
                        ))}
                        <div className="flex gap-2">
                          <Input
                            value={internalNote}
                            onChange={(e) => setInternalNote(e.target.value)}
                            placeholder="Add internal escalation note..."
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyNote}
                            onClick={async () => {
                              setErrMsg(null);
                              const cleanNote = internalNote.trim();
                              if (!cleanNote) {
                                setErrMsg('Please enter an internal note before saving.');
                                return;
                              }
                              setBusyNote(true);
                              try {
                                const updated = await apiRequest<SupportTicketItem>(
                                  `/support/tickets/${activeTicket._id}/internal-notes`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({ note: cleanNote }),
                                  },
                                );
                                setSelectedTicket(updated);
                                setInternalNote('');
                              } catch (err) {
                                setErrMsg(
                                  err instanceof ApiClientError
                                    ? err.message
                                    : 'Unable to save internal note right now. Please try again.',
                                );
                              } finally {
                                setBusyNote(false);
                              }
                            }}
                          >
                            {busyNote ? 'Saving...' : 'Save Note'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-muted)]">
                    No support tickets loaded yet. Create a ticket on the left or enter a ticket
                    number above to view its conversation.
                  </p>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-6">
            <RequesterSupportDesk
              audience={
                user.role === 'VENDOR'
                  ? 'SELLER'
                  : user.role === 'DELIVERY_PARTNER'
                    ? 'DELIVERY'
                    : 'CUSTOMER'
              }
            />
          </div>
        </div>
      )}
    </PortalShell>
  );
}
