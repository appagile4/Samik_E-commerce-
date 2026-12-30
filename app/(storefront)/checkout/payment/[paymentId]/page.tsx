'use client';

import React, { Suspense, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard, RefreshCcw, ShieldCheck } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  useGetActiveGatewaysQuery,
  useGetPaymentDetailQuery,
  useInitiatePaymentMutation,
  useRetryPaymentMutation,
  useVerifyPaymentMutation,
} from '@/store/platformApi';
import { openPaymentGateway } from '@/lib/payment-gateway';
import { formatNpr } from '@/lib/utils';

function CheckoutPaymentSessionContent() {
  const params = useParams<{ paymentId: string }>();
  const router = useRouter();
  const paymentId = String(params?.paymentId || '');

  const detailQuery = useGetPaymentDetailQuery(paymentId, { skip: !paymentId });
  const gatewaysQuery = useGetActiveGatewaysQuery();
  const [retryPayment, { isLoading: retrying }] = useRetryPaymentMutation();
  const [initiatePayment, { isLoading: opening }] = useInitiatePaymentMutation();
  const [verifyPayment, { isLoading: verifying }] = useVerifyPaymentMutation();

  const [retryMethod, setRetryMethod] = useState('KHALTI');
  const [providerRefInput, setProviderRefInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorState
          title="Unable to load payment session"
          message="Sign in with the customer account that placed this order."
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    );
  }

  const payment = detailQuery.data as {
    id: string;
    amount: string;
    currency: string;
    provider: string;
    gatewayName?: string;
    providerRef?: string;
    status: string;
    attemptCount: number;
    failureReason?: string | null;
    order?: { id: string; orderNumber: string; status: string; finalPayableAmount: string };
    attempts?: Array<{
      id: string;
      attemptNumber: number;
      provider: string;
      gatewayTransactionRef?: string;
      status: string;
      createdAt: string;
    }>;
    statusHistory?: Array<{
      id: string;
      fromStatus?: string;
      toStatus: string;
      reason?: string;
      createdAt: string;
    }>;
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await verifyPayment({
        paymentId: payment.id,
        providerRef: providerRefInput.trim() || payment.providerRef || payment.id,
      }).unwrap();
      setFeedback({ type: 'ok', msg: 'Payment verified against provider gateway.' });
      void detailQuery.refetch();
    } catch (err) {
      const msg = (err as { data?: { message?: string } })?.data?.message || 'Verification failed or provider credentials not configured';
      setFeedback({ type: 'err', msg });
    }
  };

  const handleContinue = async () => {
    if (!payment.order) return;
    setFeedback(null);
    try {
      const res = await initiatePayment({
        orderId: payment.order.id,
        provider: payment.provider,
      }).unwrap();
      if (!openPaymentGateway({ ...res, paymentId: res.paymentId || payment.id })) {
        setFeedback({
          type: 'err',
          msg: 'This payment method cannot be opened on the website. Please choose another one.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg:
          (err as { data?: { message?: string } })?.data?.message ||
          'Unable to open the payment page right now. Please try again.',
      });
    }
  };

  const handleRetry = async () => {
    setFeedback(null);
    try {
      const res = await retryPayment({ paymentId: payment.id, provider: retryMethod }).unwrap();
      if (openPaymentGateway(res)) return;
      setFeedback({
        type: 'err',
        msg: 'This payment method cannot be opened on the website. Please choose another one.',
      });
      void detailQuery.refetch();
    } catch (err) {
      const msg =
        (err as { data?: { message?: string } })?.data?.message ||
        'Selected gateway requires active credentials in backend environment';
      setFeedback({ type: 'err', msg });
    }
  };

  const isPaid = payment.status === 'PAID';
  const enabledGateways = (gatewaysQuery.data ?? []).filter((g) => g.isEnabled && g.provider !== 'COD');

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
        <div>
          <Link href="/orders" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0049C9] hover:underline mb-2">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Orders
          </Link>
          <h1 className="text-2xl font-bold">Checkout Payment & Verification</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Order {payment.order?.orderNumber || payment.order?.id} · Attempt #{payment.attemptCount}
          </p>
        </div>
        <Badge tone={isPaid ? 'emerald' : payment.status === 'FAILED' ? 'danger' : 'amber'}>
          {payment.status}
        </Badge>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-md border p-4 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-[#bce5df] bg-[var(--trust-emerald-soft)] text-[var(--trust-emerald)]'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <AlertCircle className="h-5 w-5 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Active Gateway Session"
            subtitle={`Gateway: ${payment.gatewayName || payment.provider}`}
            action={<CreditCard className="h-4 w-4 text-[#0049C9]" />}
          />
          <CardBody className="space-y-4">
            <div className="flex items-center justify-between rounded-md bg-[var(--surface-canvas)] p-4 border border-[var(--border-hairline)]">
              <span className="text-xs font-semibold text-[var(--ink-secondary)]">Amount Due</span>
              <span className="text-xl font-extrabold tabular-nums text-[#0049C9]">
                {formatNpr(payment.amount)}
              </span>
            </div>

            {!isPaid && payment.order?.status !== 'CANCELLED' && (
              <Button fullWidth loading={opening} onClick={() => void handleContinue()}>
                <CreditCard className="h-4 w-4" /> Pay {formatNpr(payment.amount)} now
              </Button>
            )}

            {!isPaid && (
              <form onSubmit={handleVerify} className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Complete verification with Gateway Transaction Ref (server verifies signature against provider):
                </p>
                <Input
                  label="Gateway Reference / Token"
                  placeholder={payment.providerRef || 'Enter gateway pidx / razorpay_payment_id / ref'}
                  value={providerRefInput}
                  onChange={(e) => setProviderRefInput(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="submit" fullWidth loading={verifying}>
                    <ShieldCheck className="h-4 w-4" /> Verify Payment Status
                  </Button>
                </div>
              </form>
            )}

            {isPaid && (
              <div className="space-y-3">
                <p className="text-sm text-[var(--trust-emerald)] font-semibold">
                  Payment confirmed. Sellers are notified to prepare your shipment.
                </p>
                <Button fullWidth onClick={() => router.push('/orders')}>
                  Track Order in My Orders
                </Button>
              </div>
            )}
          </CardBody>
        </Card>

        {!isPaid && (
          <Card>
            <CardHeader
              title="Retry or Switch Payment Method"
              subtitle="Failed or timed out? Choose another enabled payment gateway."
              action={<RefreshCcw className="h-4 w-4 text-[var(--ink-secondary)]" />}
            />
            <CardBody className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                  Select Method / Gateway
                </label>
                <select
                  value={retryMethod}
                  onChange={(e) => setRetryMethod(e.target.value)}
                  className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                >
                  {['ESEWA', 'KHALTI', 'FONEPAY', 'RAZORPAY', 'CASHFREE', 'PAYU', 'UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING'].map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ),
                  )}
                </select>
              </div>
              {enabledGateways.length > 0 && (
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Enabled on server: {enabledGateways.map((g) => g.provider).join(', ')}
                </p>
              )}
              <Button variant="accent" fullWidth loading={retrying} onClick={() => void handleRetry()}>
                <RefreshCcw className="h-4 w-4" /> Retry Payment with {retryMethod}
              </Button>
            </CardBody>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader title="Payment Audit & Attempt Timeline" />
        <CardBody className="space-y-2 text-xs">
          {(payment.statusHistory ?? []).map((h) => (
            <div key={h.id} className="flex items-center justify-between border-b border-[var(--border-hairline)] py-2">
              <div>
                <span className="font-bold">{h.fromStatus || 'NEW'} -&gt; {h.toStatus}</span>
                {h.reason && <p className="text-[var(--ink-secondary)]">{h.reason}</p>}
              </div>
              <span className="text-[var(--ink-secondary)] tabular-nums">
                {new Date(h.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

export default function CheckoutPaymentSessionPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <Suspense
        fallback={
          <div className="mx-auto max-w-3xl px-4 py-10 space-y-4">
            <Skeleton className="h-12 w-72" />
            <Skeleton className="h-64 w-full" />
          </div>
        }
      >
        <CheckoutPaymentSessionContent />
      </Suspense>
    </RoleRouteGuard>
  );
}
