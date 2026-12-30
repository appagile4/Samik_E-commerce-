'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { formatNpr } from '@/lib/utils';

interface PendingCustomerRefund {
  id: string;
  orderNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  provider: string;
  paymentReference: string | null;
  amount: string;
  reason: string;
  gatewayError: string | null;
  createdAt: string;
}

/** Refunds the payment gateway could not send, which someone has to pay back by hand. */
export function AdminPendingRefundsCard() {
  const queryClient = useQueryClient();
  const [references, setReferences] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const refundsQuery = useQuery({
    queryKey: ['admin-pending-customer-refunds'],
    queryFn: () => apiRequest<PendingCustomerRefund[]>('/admin/finance/customer-refunds/pending'),
  });
  const refunds = refundsQuery.data ?? [];

  const markPaid = async (refund: PendingCustomerRefund) => {
    setBusyId(refund.id);
    setMessage(null);
    try {
      await apiRequest(`/admin/finance/customer-refunds/${refund.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ refundReference: (references[refund.id] ?? '').trim() }),
      });
      setMessage({ ok: true, text: `Refund for order ${refund.orderNumber} marked as paid.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-pending-customer-refunds'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-finance-overview'] }),
      ]);
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof ApiClientError ? err.message : 'Unable to update this refund',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title={`Customer Refunds To Pay (${refunds.length})`}
        subtitle="The gateway could not send these. Send the money yourself, then enter the transaction reference."
      />
      <CardBody className="space-y-3">
        {message && (
          <p
            role="status"
            className={`text-xs font-semibold ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}
          >
            {message.text}
          </p>
        )}
        {refundsQuery.isLoading && <p className="text-xs text-[var(--ink-muted)]">Loading...</p>}
        {refundsQuery.isError && (
          <p className="text-xs font-semibold text-red-700">Unable to load pending refunds.</p>
        )}
        {refundsQuery.isSuccess && refunds.length === 0 && (
          <p className="text-xs text-[var(--ink-muted)]">No customer refunds are waiting.</p>
        )}
        {refunds.map((refund) => (
          <div
            key={refund.id}
            className="flex flex-col gap-3 rounded border border-slate-200 p-3 text-xs md:flex-row md:items-end md:justify-between"
          >
            <div className="min-w-0 space-y-1">
              <p className="font-bold">
                {refund.orderNumber} &middot; {formatNpr(refund.amount)}
              </p>
              <p>
                {refund.customerName ?? 'Customer'}
                {refund.customerPhone ? ` (${refund.customerPhone})` : ''} &middot; paid by{' '}
                {refund.provider}
              </p>
              {refund.paymentReference && (
                <p className="break-all font-mono">{refund.paymentReference}</p>
              )}
              <p className="text-[var(--ink-muted)]">{refund.reason}</p>
              {refund.gatewayError && (
                <p className="break-words text-[var(--ink-muted)]">{refund.gatewayError}</p>
              )}
            </div>
            <div className="flex items-end gap-2">
              <Input
                id={`refund-ref-${refund.id}`}
                label="Refund transaction reference"
                value={references[refund.id] ?? ''}
                maxLength={128}
                onChange={(e) =>
                  setReferences((prev) => ({ ...prev, [refund.id]: e.target.value }))
                }
              />
              <Button
                size="sm"
                loading={busyId === refund.id}
                disabled={(references[refund.id] ?? '').trim().length < 3}
                onClick={() => void markPaid(refund)}
              >
                Mark Paid
              </Button>
            </div>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
