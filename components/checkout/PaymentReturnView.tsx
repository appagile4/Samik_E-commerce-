'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { readGatewayReturn } from '@/lib/payment-gateway';

function PaymentReturnContent({ cancelled }: { cancelled: boolean }) {
  const router = useRouter();
  const [{ paymentId, payload }] = useState(() =>
    typeof window === 'undefined'
      ? { paymentId: null, payload: {} as Record<string, unknown> }
      : readGatewayReturn(window.location.search),
  );
  const declined =
    cancelled || /cancel|fail|expired/i.test(String(payload.status ?? ''));

  const verifyQuery = useQuery({
    queryKey: ['payment-return', paymentId],
    enabled: Boolean(paymentId) && !declined,
    retry: false,
    staleTime: Infinity,
    queryFn: () =>
      apiRequest<Record<string, unknown>>('/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          paymentId,
          providerRef: String(payload.pidx || payload.transaction_code || paymentId),
          payload,
        }),
      }),
  });

  const actions = (
    <div className="flex flex-wrap gap-2">
      {paymentId && (
        <Button onClick={() => router.push(`/checkout/payment/${encodeURIComponent(paymentId)}`)}>
          Try payment again
        </Button>
      )}
      <Button variant="outline" onClick={() => router.push('/orders')}>
        Go to My Orders
      </Button>
    </div>
  );

  if (declined || !paymentId) {
    return (
      <div className="space-y-4">
        <ErrorState
          title={declined ? 'Payment was not completed' : 'We could not match this payment'}
          message={
            declined
              ? 'No payment was confirmed. Your order is kept for a short while so you can pay again.'
              : 'Open My Orders to see whether your order is paid.'
          }
        />
        {actions}
      </div>
    );
  }
  if (verifyQuery.isError) {
    return (
      <div className="space-y-4">
        <ErrorState
          title="Payment not confirmed yet"
          message={(verifyQuery.error as Error).message}
          onRetry={() => void verifyQuery.refetch()}
        />
        {actions}
      </div>
    );
  }
  if (!verifyQuery.isSuccess) {
    return (
      <div className="space-y-3" role="status">
        <p className="text-sm font-semibold">Confirming your payment, please wait...</p>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return (
    <Card>
      <CardBody className="space-y-4 p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--trust-emerald)]" />
        <h1 className="text-xl font-bold">Payment received</h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Thank you. You can follow your order in My Orders.
        </p>
        <Button onClick={() => router.push('/orders')}>Go to My Orders</Button>
      </CardBody>
    </Card>
  );
}

export function PaymentReturnView({ cancelled = false }: { cancelled?: boolean }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <RoleRouteGuard
        portal="CUSTOMER"
        portalLabel="Customer"
        loginHref="/customer/login"
        registerHref="/customer/register"
        registerLabel="Create Customer Account"
      >
        <PaymentReturnContent cancelled={cancelled} />
      </RoleRouteGuard>
    </div>
  );
}
