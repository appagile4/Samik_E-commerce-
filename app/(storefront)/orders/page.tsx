'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CreditCard, Package, RefreshCcw, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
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
import {
  formatPaymentSummary,
  formatShortOrderDate,
  getOrderStatusMeta,
  getSuborderStatusMeta,
  OrderStatusTracker,
} from '@/components/orders/OrderStatusTracker';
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
    createdAt?: string | null;
    acceptedAt?: string | null;
    readyForPickupAt?: string | null;
    dispatchedAt?: string | null;
    deliveredAt?: string | null;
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

interface CustomerSuborderTrackingItem {
  deliveryId?: string;
  deliveryNumber?: string;
  suborderId: string;
  status: string;
  preparationStatus?: string;
  estimatedPackingMinutes?: number;
  packingReadyAt?: string;
  packingDelayReason?: string;
  partnerDisplayName?: string;
  partnerVehicleType?: string;
  partnerEstimatedArrivalAt?: string;
  handoverStatus?: string;
  customerConfirmedAt?: string;
  handoverConfirmedAt?: string;
  handoverIssueReason?: string;
  canConfirmHandover?: boolean;
  /** Only sent while the parcel is on its way */
  deliveryOtp?: string | null;
  liveLocation?: { lat?: number; lng?: number; latitude?: number; longitude?: number } | null;
}

function StorefrontOrderTrackingRow({
  suborderId,
  orderId,
  subStatus,
  tracking,
  onConfirm,
  onOpenIssue,
  confirming,
}: {
  suborderId: string;
  orderId: string;
  subStatus: string;
  tracking?: CustomerSuborderTrackingItem;
  onConfirm: (orderId: string, suborderId: string) => void;
  onOpenIssue: (orderId: string, suborderId: string) => void;
  confirming: boolean;
}) {
  const status = (tracking?.status || subStatus || '').toUpperCase();
  const canConfirm =
    (status === 'DELIVERED' || status === 'REACHED_CUSTOMER' || subStatus === 'DELIVERED') &&
    tracking?.handoverStatus !== 'CUSTOMER_CONFIRMED_RECEIVED' &&
    tracking?.handoverStatus !== 'ISSUE_REPORTED';

  return (
    <div className="space-y-2">
      {tracking && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] text-[#475569]">
          <div className="flex flex-wrap items-center gap-2">
            <Truck className="h-3.5 w-3.5 text-[#0049C9]" />
            <span className="font-semibold text-[#0F172A]">
              Dispatch: {tracking.status.replace(/_/g, ' ')}
            </span>
            {tracking.preparationStatus && (
              <span>· Prep: {tracking.preparationStatus.replace(/_/g, ' ')}</span>
            )}
            {tracking.packingReadyAt && (
              <span>· Ready ~{new Date(tracking.packingReadyAt).toLocaleTimeString()}</span>
            )}
          </div>
          {tracking.partnerDisplayName && (
            <span>
              Rider: <strong>{tracking.partnerDisplayName}</strong>
              {tracking.partnerEstimatedArrivalAt
                ? ` · ETA ${new Date(tracking.partnerEstimatedArrivalAt).toLocaleTimeString()}`
                : ''}
            </span>
          )}
        </div>
      )}

      {tracking?.deliveryOtp && (
        <div className="rounded border border-[#0049C9] bg-blue-50 px-3 py-2 text-xs text-[#0F172A]">
          Delivery code:{' '}
          <strong className="font-mono text-base tracking-widest text-[#0049C9]">
            {tracking.deliveryOtp}
          </strong>
          <p className="mt-0.5 text-[11px] text-[#475569]">
            Tell the rider this code only when you have your parcel in hand.
          </p>
        </div>
      )}

      {tracking?.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED' ? (
        <div className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          Confirmed: Package safely received
        </div>
      ) : tracking?.handoverStatus === 'ISSUE_REPORTED' ? (
        <div className="inline-flex items-center gap-1.5 rounded border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
          <AlertTriangle className="h-3.5 w-3.5" />
          Problem Reported ({tracking.handoverIssueReason || 'Support notified'})
        </div>
      ) : canConfirm ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            loading={confirming}
            onClick={() => onConfirm(orderId, suborderId)}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Confirm Product Received
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenIssue(orderId, suborderId)}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600" /> Report a Problem
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function StorefrontOrderLiveCardWrapper({
  order,
  children,
}: {
  order: OrderRecord;
  children: (trackingMap: Map<string, CustomerSuborderTrackingItem>) => React.ReactNode;
}) {
  const trackingQuery = useQuery({
    queryKey: ['customer-order-tracking', order.id],
    queryFn: () =>
      apiRequest<{
        orderId: string;
        shipments?: CustomerSuborderTrackingItem[];
        suborders?: CustomerSuborderTrackingItem[];
      }>(
        `/deliveries/customer/orders/${order.id}/tracking`,
      ),
    refetchInterval: order.status === 'DELIVERED' || order.status === 'CANCELLED' ? false : 15000,
    retry: false,
  });

  const trackingMap = new Map<string, CustomerSuborderTrackingItem>();
  for (const s of trackingQuery.data?.shipments || trackingQuery.data?.suborders || []) {
    if (s.suborderId) trackingMap.set(s.suborderId, s);
  }
  return <>{children(trackingMap)}</>;
}

// Kept outside the component so React calls it once, not after every refresh
function scrollToOnMount(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'start' });
}

function OrdersContent() {
  const router = useRouter();
  const { user } = useAppContext();
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const createdOrderNum = params.get('created');
  const paymentNotice = params.get('payment_notice');
  const linkedOrderId = params.get('order');
  const linkedReturnId = params.get('return');

  const [handoverIssueTarget, setHandoverIssueTarget] = useState<{
    orderId: string;
    suborderId: string;
  } | null>(null);
  const [handoverIssueReason, setHandoverIssueReason] = useState('DAMAGED_ITEM');
  const [handoverIssueDesc, setHandoverIssueDesc] = useState('');
  const [confirmingSuborderId, setConfirmingSuborderId] = useState<string | null>(null);
  const [reportingIssueBusy, setReportingIssueBusy] = useState(false);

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
  const [cancellingId, setCancellingId] = useState<string | null>(null);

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

  const linkedOrder = (ordersQuery.data ?? []).find(
    (o) =>
      o.id === linkedOrderId ||
      o.orderNumber === linkedOrderId ||
      o.suborders.some((s) => s.id === linkedOrderId),
  );
  const visibleOrders = linkedOrder ? [linkedOrder] : (ordersQuery.data ?? []);

  const activePolicy = (policiesQuery.data ?? [])[0] as
    | { returnWindowDays?: number; allowedReasons?: string[] }
    | undefined;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">My Orders</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Track order status, shipping progress, payments, and easy {activePolicy?.returnWindowDays ?? 7}-day returns
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => router.push('/products')}>
          Continue Shopping
        </Button>
      </div>

      {createdOrderNum && (
        <div className="rounded-md border border-[#bce5df] bg-[var(--trust-emerald-soft)] p-4 text-sm text-[var(--trust-emerald)]">
          <p className="font-semibold">
            Thank you! Your order <span className="font-bold">#{createdOrderNum}</span> has been placed.
          </p>
          <p className="mt-0.5 text-xs font-normal opacity-90">
            Track your live order progress and delivery updates below.
          </p>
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
          {linkedOrder && ordersQuery.data.length > 1 && (
            <Button variant="outline" size="sm" onClick={() => router.replace('/orders')}>
              Show all orders
            </Button>
          )}
          {linkedOrderId && !linkedOrder && (
            <p className="text-xs text-[var(--ink-secondary)]">
              That order was not found in this account. Here are all your orders.
            </p>
          )}
          {visibleOrders.map((order) => {
            const linkedPayment = paymentByOrderId.get(order.id);
            const canRetryPayment =
              order.paymentMethod !== 'COD' &&
              order.paymentStatus !== 'PAID' &&
              order.status !== 'CANCELLED';
            const orderMeta = getOrderStatusMeta(order.status);
            const placedDate = formatShortOrderDate(order.createdAt);

            return (
              <StorefrontOrderLiveCardWrapper key={order.id} order={order}>
                {(trackingMap) => (
                  <Card>
                <CardHeader
                  title={`Order #${order.orderNumber}`}
                  subtitle={`${placedDate ? `Placed on ${placedDate} · ` : ''}${formatPaymentSummary(order.paymentMethod, order.paymentStatus)}`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={orderMeta.tone}>{orderMeta.label}</Badge>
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
                          <CreditCard className="h-3.5 w-3.5" /> Pay Now
                        </Button>
                      )}
                    </div>
                  }
                />
                <CardBody className="space-y-3">
                  {order.suborders.map((sub, subIdx) => {
                    const subMeta = getSuborderStatusMeta(sub.status);
                    const shipmentLabel =
                      order.suborders.length > 1
                        ? `Package ${subIdx + 1} of ${order.suborders.length}`
                        : 'Delivery Progress';
                    return (
                      <div
                        key={sub.id}
                        className="space-y-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[var(--ink-primary)]">
                              {shipmentLabel}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              #{sub.suborderNumber}
                            </span>
                            <Badge tone={subMeta.tone}>{subMeta.label}</Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold tabular-nums">
                              {formatNpr(sub.payableAmount)}
                            </span>
                            {['PLACED', 'ACCEPTED', 'PROCESSING'].includes(sub.status) && (
                              <Button
                                variant="outline"
                                size="sm"
                                loading={cancellingId === sub.id}
                                disabled={cancellingId !== null}
                                onClick={async () => {
                                  setCancellingId(sub.id);
                                  setReturnFeedback(null);
                                  try {
                                    await apiRequest(`/orders/${order.id}/cancel`, {
                                      method: 'POST',
                                      body: JSON.stringify({
                                        suborderId: sub.id,
                                        reason: 'Cancelled by customer',
                                      }),
                                    });
                                    setReturnFeedback('Your order has been cancelled.');
                                  } catch (err) {
                                    setReturnFeedback(
                                      err instanceof ApiClientError
                                        ? err.message
                                        : 'Unable to cancel this order right now. Please try again.',
                                    );
                                  } finally {
                                    setCancellingId(null);
                                    await queryClient.invalidateQueries({ queryKey: ['orders'] });
                                  }
                                }}
                              >
                                Cancel Order
                              </Button>
                            )}
                          </div>
                        </div>

                        <OrderStatusTracker
                          status={sub.status}
                          timestamps={{
                            createdAt: sub.createdAt ?? order.createdAt,
                            acceptedAt: sub.acceptedAt,
                            readyForPickupAt: sub.readyForPickupAt,
                            dispatchedAt: sub.dispatchedAt,
                            deliveredAt: sub.deliveredAt,
                          }}
                        />

                        <StorefrontOrderTrackingRow
                          suborderId={sub.id}
                          orderId={order.id}
                          subStatus={sub.status}
                          tracking={trackingMap.get(sub.id)}
                          confirming={confirmingSuborderId === sub.id}
                          onConfirm={async (ordId, subId) => {
                            setConfirmingSuborderId(subId);
                            try {
                              await apiRequest(`/deliveries/customer/suborders/${subId}/confirm-handover`, {
                                method: 'POST',
                                body: JSON.stringify({ confirmationMethod: 'IN_APP_BUTTON' }),
                              });
                              setReturnFeedback('Delivery receipt confirmed! Thank you.');
                              await queryClient.invalidateQueries({
                                queryKey: ['customer-order-tracking', ordId],
                              });
                            } catch (err) {
                              setReturnFeedback(
                                err instanceof ApiClientError ? err.message : 'Unable to confirm receipt',
                              );
                            } finally {
                              setConfirmingSuborderId(null);
                            }
                          }}
                          onOpenIssue={(ordId, subId) => {
                            setHandoverIssueTarget({ orderId: ordId, suborderId: subId });
                            setHandoverIssueReason('DAMAGED_ITEM');
                            setHandoverIssueDesc('');
                          }}
                        />

                        <div className="space-y-1.5">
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
                    );
                  })}
                </CardBody>
              </Card>
                )}
              </StorefrontOrderLiveCardWrapper>
            );
          })}
        </div>
      )}

      {/* Returns & Replacement Tracking */}
      {linkedReturnId && myReturnsQuery.isSuccess && !myReturnsQuery.data?.returns?.length && (
        <p className="text-xs text-[var(--ink-secondary)]">You have no return requests.</p>
      )}
      {(myReturnsQuery.data?.returns?.length ?? 0) > 0 && (
        <div
          ref={linkedReturnId ? scrollToOnMount : undefined}
        >
        <Card>
          <CardHeader
            title="My Returns &amp; Replacements"
            subtitle="Track pickup, quality check, and refund status"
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
              const readableText = (raw: string) =>
                raw
                  .replace(/_/g, ' ')
                  .toLowerCase()
                  .replace(/\b\w/g, (c) => c.toUpperCase());
              return (
                <div
                  key={r.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-xs ${
                    r.id === linkedReturnId ? 'border-[#0049C9]' : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--ink-primary)]">
                        {readableText(r.resolutionType)}
                      </span>
                      <Badge tone={r.status === 'REFUNDED' ? 'emerald' : r.status === 'REJECTED' ? 'danger' : 'amber'}>
                        {readableText(r.status)}
                      </Badge>
                      {r.inspectionStatus && (
                        <Badge tone="neutral">Quality Check: {readableText(r.inspectionStatus)}</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-[var(--ink-secondary)]">
                      Reason: {readableText(r.reason)} · Pickup: {r.pickupSlot || 'To be scheduled'}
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
        </div>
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

      <Modal
        open={Boolean(handoverIssueTarget)}
        onClose={() => setHandoverIssueTarget(null)}
        title="Report Delivery Handover Problem"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Issue Category
            </label>
            <select
              value={handoverIssueReason}
              onChange={(e) => setHandoverIssueReason(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
            >
              <option value="DAMAGED_ITEM">Package / Item Damaged</option>
              <option value="WRONG_ITEM">Wrong Item Delivered</option>
              <option value="MISSING_ITEMS">Missing Item in Parcel</option>
              <option value="NOT_RECEIVED">Marked Delivered But Not Received</option>
              <option value="RIDER_BEHAVIOUR">Rider Conduct / Dispute</option>
            </select>
          </div>
          <textarea
            value={handoverIssueDesc}
            onChange={(e) => setHandoverIssueDesc(e.target.value)}
            rows={3}
            placeholder="Describe what happened so Customer Support & Dispatch can help..."
            className="w-full rounded-md border border-[var(--border-hairline)] p-3 text-sm"
          />
          <Button
            fullWidth
            variant="danger"
            loading={reportingIssueBusy}
            disabled={handoverIssueDesc.trim().length < 5}
            onClick={async () => {
              if (!handoverIssueTarget) return;
              setReportingIssueBusy(true);
              try {
                const res = await apiRequest<{ ticketNumber?: string }>(
                  `/deliveries/customer/suborders/${handoverIssueTarget.suborderId}/report-handover-issue`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      reason: handoverIssueReason,
                      description: handoverIssueDesc.trim(),
                    }),
                  },
                );
                const ordId = handoverIssueTarget.orderId;
                setHandoverIssueTarget(null);
                setReturnFeedback(
                  res?.ticketNumber
                    ? `Delivery problem reported (Support Ticket #${res.ticketNumber}).`
                    : 'Delivery problem reported to Customer Support.',
                );
                await queryClient.invalidateQueries({
                  queryKey: ['customer-order-tracking', ordId],
                });
              } catch (err) {
                setReturnFeedback(
                  err instanceof ApiClientError ? err.message : 'Unable to submit delivery problem',
                );
              } finally {
                setReportingIssueBusy(false);
              }
            }}
          >
            Submit Problem &amp; Open Support Ticket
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
