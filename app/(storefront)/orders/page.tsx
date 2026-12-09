'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Package, RefreshCcw, RotateCcw } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  useGetMyPaymentsQuery,
  useGetMyReturnsQuery,
  useGetReturnPoliciesQuery,
  useSubmitReturnRequestMutation,
} from '@/store/platformApi';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { formatNpr } from '@/lib/utils';

interface OrderRecord {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  finalPayableAmount: string;
  createdAt: string;
  suborders: Array<{
    id: string;
    suborderNumber: string;
    vendorId: string;
    status: string;
    payableAmount: string;
    distanceKm: string;
    items: Array<{
      id: string;
      productTitle: string;
      variantId: string;
      variantLabel: string;
      quantity: number;
      unitSellingPrice: string | number;
    }>;
  }>;
}

function OrdersContent() {
  const router = useRouter();
  const { user } = useAppContext();
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const createdOrderNum = params.get('created');
  const paymentNotice = params.get('payment_notice');

  const [returnTarget, setReturnTarget] = useState<{
    suborderId: string;
    orderItemId?: string;
    itemTitle: string;
    maxQty: number;
    unitPrice: number;
  } | null>(null);
  const [resolutionType, setResolutionType] = useState<'REFUND' | 'REPLACEMENT' | 'EXCHANGE'>('REFUND');
  const [returnQty, setReturnQty] = useState(1);
  const [returnReason, setReturnReason] = useState('DAMAGED_ON_ARRIVAL');
  const [returnDescription, setReturnDescription] = useState('');
  const [pickupSlot, setPickupSlot] = useState('Tomorrow 10:00-14:00');
  const [refundPreference, setRefundPreference] = useState<'ORIGINAL_METHOD' | 'WALLET'>('ORIGINAL_METHOD');
  const [targetVariantId, setTargetVariantId] = useState('');
  const [returnFeedback, setReturnFeedback] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['orders', user?.id],
    queryFn: () => apiRequest<OrderRecord[]>('/orders/my'),
    enabled: Boolean(user),
  });

  const myReturnsQuery = useGetMyReturnsQuery(undefined, { skip: !user });
  const myPaymentsQuery = useGetMyPaymentsQuery(undefined, { skip: !user });
  const policiesQuery = useGetReturnPoliciesQuery();
  const [submitReturn, { isLoading: submittingReturn }] = useSubmitReturnRequestMutation();

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          icon={Package}
          title="Sign in to track your orders"
          description="View multi-vendor suborders, delivery progress, cancellations, payments, and returns."
          actionLabel="Sign In"
          actionHref="/auth"
        />
      </div>
    );
  }

  const paymentByOrderId = new Map<string, { id: string; status: string }>();
  for (const p of myPaymentsQuery.data ?? []) {
    const rec = p as { id: string; orderId: string; status: string };
    paymentByOrderId.set(rec.orderId, rec);
  }

  const activePolicy = (policiesQuery.data ?? [])[0] as
    | { returnWindowDays?: number; allowedReasons?: string[] }
    | undefined;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">My Orders, Payments &amp; Returns</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Return window: {activePolicy?.returnWindowDays ?? 7} days from delivery · Backend-validated refunds, replacements &amp; exchanges
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => router.push('/products')}>
          Continue Shopping
        </Button>
      </div>

      {createdOrderNum && (
        <div className="rounded-md border border-[#bce5df] bg-[var(--trust-emerald-soft)] p-4 text-sm font-semibold text-[var(--trust-emerald)]">
          Order {createdOrderNum} created successfully. Each seller fulfillment branch is tracked independently below.
        </div>
      )}

      {paymentNotice && (
        <div className="rounded-md border border-[#f3d9a4] bg-[var(--warn-amber-soft)] p-4 text-xs text-[#78350f]">
          {paymentNotice}
        </div>
      )}

      {returnFeedback && (
        <div className="rounded-md border border-[#bce5df] bg-blue-50 p-3 text-xs font-semibold text-[#0049C9]">
          {returnFeedback}
        </div>
      )}

      {ordersQuery.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : ordersQuery.isError ? (
        <ErrorState
          title="Unable to load orders"
          message={(ordersQuery.error as Error).message}
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : !ordersQuery.data?.length ? (
        <EmptyState
          icon={Package}
          title="No orders placed yet"
          description="Your multi-vendor orders and real-time tracking updates will appear here."
          actionLabel="Explore Marketplace"
          actionHref="/products"
        />
      ) : (
        <div className="space-y-4">
          {ordersQuery.data.map((order) => {
            const linkedPayment = paymentByOrderId.get(order.id);
            const canRetryPayment =
              order.paymentMethod !== 'COD' &&
              order.paymentStatus !== 'PAID' &&
              order.status !== 'CANCELLED';

            return (
              <Card key={order.id}>
                <CardHeader
                  title={`Order ${order.orderNumber}`}
                  subtitle={`${order.paymentMethod} · Payment ${order.paymentStatus}`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">{order.status}</Badge>
                      <span className="text-sm font-bold tabular-nums">
                        {formatNpr(order.finalPayableAmount)}
                      </span>
                      {canRetryPayment && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => {
                            if (linkedPayment) {
                              router.push(`/checkout/payment/${linkedPayment.id}`);
                            } else {
                              void apiRequest<{ paymentId?: string }>('/payments/initiate', {
                                method: 'POST',
                                body: JSON.stringify({
                                  orderId: order.id,
                                  provider: order.paymentMethod,
                                }),
                              })
                                .then((res) => {
                                  if (res.paymentId) router.push(`/checkout/payment/${res.paymentId}`);
                                })
                                .catch((err) => {
                                  setReturnFeedback(
                                    err instanceof ApiClientError ? err.message : 'Unable to initiate payment',
                                  );
                                });
                            }
                          }}
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Pay / Retry
                        </Button>
                      )}
                    </div>
                  }
                />
                <CardBody className="space-y-3">
                  {order.suborders.map((sub) => (
                    <div
                      key={sub.id}
                      className="space-y-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold">{sub.suborderNumber}</span>
                          <Badge tone={sub.status === 'DELIVERED' ? 'emerald' : 'amber'}>
                            {sub.status}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold tabular-nums">
                            {formatNpr(sub.payableAmount)}
                          </span>
                          {['PLACED', 'ACCEPTED', 'PROCESSING'].includes(sub.status) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                await apiRequest(`/orders/${order.id}/cancel`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    suborderId: sub.id,
                                    reason: 'Cancelled by customer',
                                  }),
                                });
                                await queryClient.invalidateQueries({ queryKey: ['orders'] });
                              }}
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        {sub.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-3 py-2 text-xs border border-[var(--border-hairline)]"
                          >
                            <div>
                              <span className="font-semibold text-[var(--ink-primary)]">
                                {item.productTitle}
                              </span>
                              <span className="ml-2 text-[var(--ink-secondary)]">
                                {item.variantLabel} × {item.quantity} ({formatNpr(item.unitSellingPrice)})
                              </span>
                            </div>
                            {sub.status === 'DELIVERED' && (
                              <div className="flex gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setResolutionType('REFUND');
                                    setReturnQty(item.quantity);
                                    setReturnTarget({
                                      suborderId: sub.id,
                                      orderItemId: item.id,
                                      itemTitle: item.productTitle,
                                      maxQty: item.quantity,
                                      unitPrice: Number(item.unitSellingPrice || sub.payableAmount),
                                    });
                                  }}
                                >
                                  <RotateCcw className="h-3 w-3" /> Return / Refund
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setResolutionType('REPLACEMENT');
                                    setReturnQty(1);
                                    setTargetVariantId(item.variantId);
                                    setReturnTarget({
                                      suborderId: sub.id,
                                      orderItemId: item.id,
                                      itemTitle: item.productTitle,
                                      maxQty: item.quantity,
                                      unitPrice: Number(item.unitSellingPrice || sub.payableAmount),
                                    });
                                  }}
                                >
                                  <RefreshCcw className="h-3 w-3" /> Replace / Exchange
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Returns & Replacement Tracking */}
      {(myReturnsQuery.data?.returns?.length ?? 0) > 0 && (
        <Card>
          <CardHeader
            title="My Returns, Warehouse QC &amp; Replacements"
            subtitle="Live tracking for reverse pickup, inspection results &amp; refunds"
          />
          <CardBody className="space-y-3">
            {myReturnsQuery.data!.returns.map((ret) => {
              const r = ret as {
                id: string;
                resolutionType: string;
                status: string;
                reason: string;
                requestedAmount: string;
                approvedAmount?: string | null;
                inspectionStatus?: string | null;
                pickupSlot?: string | null;
                createdAt: string;
              };
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{r.resolutionType}</span>
                      <Badge tone={r.status === 'REFUNDED' ? 'emerald' : r.status === 'REJECTED' ? 'danger' : 'amber'}>
                        {r.status}
                      </Badge>
                      {r.inspectionStatus && <Badge tone="neutral">QC: {r.inspectionStatus}</Badge>}
                    </div>
                    <p className="mt-1 text-[var(--ink-secondary)]">
                      Reason: {r.reason} · Pickup Slot: {r.pickupSlot || 'Pending'}
                    </p>
                  </div>
                  <div className="text-right font-bold tabular-nums">
                    Requested: {formatNpr(r.requestedAmount)}
                    {r.approvedAmount && (
                      <p className="text-[11px] text-[var(--trust-emerald)]">
                        Approved: {formatNpr(r.approvedAmount)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}

      <Modal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={`Submit ${resolutionType} Request — ${returnTarget?.itemTitle || ''}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(['REFUND', 'REPLACEMENT', 'EXCHANGE'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setResolutionType(type)}
                className={`rounded-md border px-2 py-2 text-xs font-bold ${
                  resolutionType === type
                    ? 'border-[#0049C9] bg-blue-50 text-[#0049C9]'
                    : 'border-[var(--border-hairline)] bg-white'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Quantity"
              type="number"
              min={1}
              max={returnTarget?.maxQty || 1}
              value={returnQty}
              onChange={(e) => setReturnQty(Math.max(1, Number(e.target.value)))}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Reason
              </label>
              <select
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
              >
                {(
                  activePolicy?.allowedReasons ?? [
                    'DAMAGED_ON_ARRIVAL',
                    'DEFECTIVE_PRODUCT',
                    'WRONG_ITEM_DELIVERED',
                    'SIZE_FIT_ISSUE',
                    'NOT_AS_DESCRIBED',
                  ]
                ).map((reason) => (
                  <option key={reason} value={reason}>
                    {reason.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Preferred Reverse Pickup Slot"
              value={pickupSlot}
              onChange={(e) => setPickupSlot(e.target.value)}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Refund Credit Method
              </label>
              <select
                value={refundPreference}
                onChange={(e) => setRefundPreference(e.target.value as 'ORIGINAL_METHOD' | 'WALLET')}
                className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
              >
                <option value="ORIGINAL_METHOD">Original Payment Method</option>
                <option value="WALLET">Customer Wallet Credit</option>
              </select>
            </div>
          </div>

          {resolutionType === 'EXCHANGE' && (
            <Input
              label="Target Variant ID (Size / Color Replacement)"
              value={targetVariantId}
              onChange={(e) => setTargetVariantId(e.target.value)}
            />
          )}

          <textarea
            value={returnDescription}
            onChange={(e) => setReturnDescription(e.target.value)}
            rows={3}
            placeholder="Additional details about damage, missing parts, or size preference..."
            className="w-full rounded-md border border-[var(--border-hairline)] p-3 text-sm"
          />

          <Button
            fullWidth
            loading={submittingReturn}
            onClick={async () => {
              if (!returnTarget) return;
              try {
                await submitReturn({
                  suborderId: returnTarget.suborderId,
                  orderItemId: returnTarget.orderItemId,
                  quantity: returnQty,
                  reason: returnReason,
                  description: returnDescription || returnReason,
                  resolutionType,
                  targetVariantId:
                    resolutionType !== 'REFUND' ? targetVariantId || undefined : undefined,
                  pickupSlot,
                  refundPreference,
                  requestedAmount: Number((returnTarget.unitPrice * returnQty).toFixed(2)),
                }).unwrap();
                setReturnTarget(null);
                setReturnDescription('');
                setReturnFeedback(`${resolutionType} request submitted successfully.`);
                await queryClient.invalidateQueries({ queryKey: ['orders'] });
              } catch (err) {
                setReturnFeedback(
                  (err as { data?: { message?: string } })?.data?.message || 'Unable to submit return request',
                );
              }
            }}
          >
            Confirm &amp; Submit {resolutionType}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

export default function OrdersPage() {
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
          <div className="mx-auto max-w-6xl p-8">
            <Skeleton className="h-64 w-full" />
          </div>
        }
      >
        <OrdersContent />
      </Suspense>
    </RoleRouteGuard>
  );
}
