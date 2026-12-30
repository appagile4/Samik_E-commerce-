'use client';

import React from 'react';
import { useSearchParams } from 'next/navigation';
import { formatNpr } from '@/lib/utils';

/**
 * Stands in for eSewa, Khalti and the others while the backend runs with PAYMENT_MODE=dummy. It
 * returns the way Khalti does, which the website and both mobile apps already understand. Plain
 * links are used so that the apps' built-in browser notices the page change.
 */
export function TestPaymentView() {
  const params = useSearchParams();
  const ref = params.get('ref') || '';
  const paid = new URLSearchParams({
    pidx: ref,
    purchase_order_id: params.get('payment') || '',
    status: 'Completed',
    dummy_status: 'PAID',
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 px-4 py-10">
      <p className="rounded-md border border-[#f3d9a4] bg-[var(--warn-amber-soft)] p-3 text-center text-sm font-bold text-[#78350f]">
        TEST PAYMENT. No real money is taken.
      </p>
      {ref ? (
        <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-white p-6 text-center">
          <h1 className="text-lg font-bold">
            {(params.get('method') || 'Online payment').replace(/_/g, ' ')}
          </h1>
          <p className="text-3xl font-extrabold tabular-nums">
            {formatNpr(params.get('amount') || '0')}
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">{params.get('order')}</p>
          <a
            href={`/checkout/payment/khalti/callback?${paid.toString()}`}
            className="block rounded-md bg-[#0049C9] px-4 py-3 text-sm font-bold text-white hover:bg-[#00389E]"
          >
            Pay (test)
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- needs a full page load */}
          <a
            href="/checkout/payment/esewa/failure"
            className="block rounded-md border border-[var(--border-hairline)] px-4 py-3 text-sm font-semibold"
          >
            Cancel payment
          </a>
        </div>
      ) : (
        <p className="text-center text-sm">This payment link is not complete.</p>
      )}
    </main>
  );
}
