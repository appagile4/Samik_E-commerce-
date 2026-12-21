'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, KeyRound, MapPin, Printer, Truck, XCircle } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { VerifyPickupOtpModal } from '@/components/seller/VerifyPickupOtpModal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatNpr } from '@/lib/utils';
import {
  useGetSellerOrderDetailQuery,
  useGetSellerShipmentsQuery,
  useTransitionOrderStatusMutation,
  useUpdateOrderPackingEstimateMutation,
} from '@/store/sellerApi';

function SellerOrderDetailContent() {
  const params = useParams<{ id: string }>();
  const suborderId = params?.id;
  const detailQuery = useGetSellerOrderDetailQuery(suborderId, { skip: !suborderId });
  const shipmentsQuery = useGetSellerShipmentsQuery(undefined, {
    skip: !suborderId,
    pollingInterval: 10000,
  });
  const [transitionOrder, { isLoading: updating }] = useTransitionOrderStatusMutation();
  const [updatePackingEstimate, { isLoading: savingPacking }] =
    useUpdateOrderPackingEstimateMutation();

  const [reason, setReason] = useState('');
  const [packingMinutesInput, setPackingMinutesInput] = useState(15);
  const [packingDelayNote, setPackingDelayNote] = useState('');
  const [pickupModalOpen, setPickupModalOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const ord = detailQuery.data;
  const matchedShipment = shipmentsQuery.data?.find((s) => s.suborderId === ord?.id) ?? null;

  const handleStep = async (next: string) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await transitionOrder({
        suborderId,
        status: next,
        reason: next === 'CANCELLED' ? reason.trim() : undefined,
      }).unwrap();
      setMsg(`Suborder status transitioned to ${next.replace(/_/g, ' ')}.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title={ord ? `Suborder ${ord.suborderNumber}` : 'Order Details'}
      subtitle="Full customer shipping information, SKU tax/commission breakdown, timeline & packing slip"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print Packing Slip / Invoice
          </Button>
          <Link href="/seller/orders">
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-3.5 w-3.5" /> All Orders
            </Button>
          </Link>
        </div>
      }
    >
      {detailQuery.isLoading || !ord ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <div className="space-y-6">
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

          {/* Header Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h2 className="font-mono text-base font-extrabold text-[#0F172A]">
                  {ord.suborderNumber}
                </h2>
                <SellerStatusBadge status={ord.status} />
              </div>
              <p className="text-xs text-[#64748B]">
                Parent Order: <strong>{ord.order?.orderNumber}</strong> · Placed{' '}
                {formatDateTime(ord.createdAt)} · {ord.order?.paymentMethod}{' '}
                ({ord.order?.paymentStatus})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ord.status === 'PLACED' && (
                <Button size="sm" loading={updating} onClick={() => handleStep('ACCEPTED')}>
                  <CheckCircle2 className="h-4 w-4" /> Accept Order
                </Button>
              )}
              {ord.status === 'ACCEPTED' && (
                <Button size="sm" loading={updating} onClick={() => handleStep('PROCESSING')}>
                  Start Packing
                </Button>
              )}
              {ord.status === 'PROCESSING' && (
                <Button size="sm" loading={updating} onClick={() => handleStep('READY_FOR_PICKUP')}>
                  <Truck className="h-4 w-4" /> Mark Ready for Pickup
                </Button>
              )}
              {ord.status === 'READY_FOR_PICKUP' && (
                <Button size="sm" onClick={() => setPickupModalOpen(true)}>
                  <KeyRound className="h-4 w-4" /> Verify Pickup OTP &amp; Hand Over
                </Button>
              )}
              {['PLACED', 'ACCEPTED', 'PROCESSING'].includes(ord.status) && (
                <div className="flex items-center gap-2">
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Cancel reason..."
                    className="h-8 rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    loading={updating}
                    disabled={!reason.trim()}
                    onClick={() => handleStep('CANCELLED')}
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Items & Financial Breakdown */}
            <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-[#0F172A]">Ordered Products & Pricing</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#64748B]">
                    <tr>
                      <th className="py-2 pr-3">Product & Variant</th>
                      <th className="py-2 pr-3">SKU</th>
                      <th className="py-2 pr-3">Qty</th>
                      <th className="py-2 pr-3">Unit Price</th>
                      <th className="py-2 pr-3">Tax</th>
                      <th className="py-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {(ord.items ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-bold text-[#0F172A]">{item.productTitle}</p>
                          {item.variantLabel && (
                            <p className="text-[11px] text-[#64748B]">{item.variantLabel}</p>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#475569]">{item.sku}</td>
                        <td className="py-2.5 pr-3 font-bold">{item.quantity}</td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {formatNpr(item.unitSellingPrice)}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-[#64748B]">
                          {formatNpr(item.taxAmount)}
                        </td>
                        <td className="py-2.5 text-right font-bold tabular-nums">
                          {formatNpr(item.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-[#E2E8F0] pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#475569]">
                  <span>Subtotal Amount</span>
                  <span className="tabular-nums">{formatNpr(ord.subtotalAmount)}</span>
                </div>
                <div className="flex justify-between text-[#475569]">
                  <span>Discount / Promo</span>
                  <span className="tabular-nums">-{formatNpr(ord.discountAmount)}</span>
                </div>
                <div className="flex justify-between text-[#475569]">
                  <span>Delivery & Packaging Fee ({ord.distanceKm} km)</span>
                  <span className="tabular-nums">
                    {formatNpr(Number(ord.deliveryFee) + Number(ord.packagingFee))}
                  </span>
                </div>
                <div className="flex justify-between text-[#475569]">
                  <span>Marketplace Commission ({ord.commissionRatePct}%)</span>
                  <span className="font-semibold text-[#B91C1C] tabular-nums">
                    -{formatNpr(ord.commissionAmount)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-sm font-extrabold text-[#0F766E]">
                  <span>Estimated Seller Net Settlement</span>
                  <span className="tabular-nums">{formatNpr(ord.vendorNetPayable)}</span>
                </div>
              </div>
            </div>

            {/* Shipping Destination & Timeline */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 text-xs">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                  <MapPin className="h-4 w-4 text-[#0049C9]" /> Customer Shipping Label Info
                </h3>
                {ord.order?.addressSnapshot ? (
                  <>
                    <p className="font-bold text-[#0F172A]">
                      {ord.order.addressSnapshot.recipientName}
                    </p>
                    <p className="text-[#475569]">
                      {ord.order.addressSnapshot.streetAddress || ''}
                      {ord.order.addressSnapshot.landmark
                        ? ` (${ord.order.addressSnapshot.landmark})`
                        : ''}
                    </p>
                    <p className="text-[#475569]">
                      {ord.order.addressSnapshot.municipality}-
                      {ord.order.addressSnapshot.wardNumber ?? ''},{' '}
                      {ord.order.addressSnapshot.district}, {ord.order.addressSnapshot.province}
                    </p>
                    {ord.order.addressSnapshot.phone && (
                      <p className="font-mono text-[#0049C9]">
                        Contact: {ord.order.addressSnapshot.phone}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[#64748B]">Delivery snapshot unavailable.</p>
                )}
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3 text-xs">
                <h3 className="text-sm font-extrabold text-[#0F172A]">Order Audit Timeline</h3>
                <div className="space-y-2.5">
                  {(ord.statusHistory ?? []).map((h) => (
                    <div
                      key={h.id}
                      className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2"
                    >
                      <div className="flex items-center justify-between">
                        <SellerStatusBadge status={h.toStatus} />
                        <span className="text-[11px] text-[#64748B]">
                          {formatDateTime(h.createdAt)}
                        </span>
                      </div>
                      {h.reason && <p className="mt-1 text-[#475569]">{h.reason}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {matchedShipment && (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 text-xs flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-extrabold text-[#0F172A] flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#0049C9]" />
                  Smart Logistics Sync · Dispatch {matchedShipment.status.replace(/_/g, ' ')}
                </p>
                <p className="text-[#475569]">
                  Prep: <strong>{matchedShipment.preparationStatus || ord.status}</strong>
                  {matchedShipment.packingReadyAt
                    ? ` · Ready ~${formatDateTime(matchedShipment.packingReadyAt)}`
                    : ''}
                  {matchedShipment.assignedPartner
                    ? ` · Rider: ${matchedShipment.assignedPartner.fullName}${
                        matchedShipment.partnerEstimatedArrivalAt
                          ? ` (ETA ${formatDateTime(matchedShipment.partnerEstimatedArrivalAt)})`
                          : ''
                      }`
                    : ''}
                  {typeof matchedShipment.waitingAtSellerMinutes === 'number' &&
                  matchedShipment.waitingAtSellerMinutes > 0
                    ? ` · Rider waiting ${matchedShipment.waitingAtSellerMinutes}m`
                    : ''}
                </p>
                {matchedShipment.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED' && (
                  <p className="font-bold text-emerald-700">
                    Customer Confirmed — Package Safely Received
                  </p>
                )}
              </div>

              {['ACCEPTED', 'PROCESSING'].includes(ord.status) && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={packingMinutesInput}
                    onChange={(e) => setPackingMinutesInput(Number(e.target.value) || 0)}
                    className="h-8 w-20 rounded-lg border border-[#E2E8F0] px-2 text-xs"
                    title="Remaining packing minutes"
                  />
                  <input
                    value={packingDelayNote}
                    onChange={(e) => setPackingDelayNote(e.target.value)}
                    placeholder="Optional delay reason..."
                    className="h-8 w-44 rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    loading={savingPacking}
                    onClick={async () => {
                      setErrMsg(null);
                      setMsg(null);
                      try {
                        await updatePackingEstimate({
                          suborderId: ord.id,
                          packingDurationMin: Math.max(0, packingMinutesInput),
                          preparationStatus: 'DELAYED',
                          reason: packingDelayNote.trim() || undefined,
                        }).unwrap();
                        setMsg('Packing ETA updated and predictive assignment synchronized.');
                      } catch (err) {
                        setErrMsg(extractRtkError(err));
                      }
                    }}
                  >
                    Update Packing ETA
                  </Button>
                </div>
              )}
            </div>
          )}

          {ord.status === 'READY_FOR_PICKUP' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-xs">
              <div className="space-y-1">
                <p className="font-extrabold text-[#1E3A8A]">
                  Pickup Handover Verification Required
                </p>
                <p className="text-[#1D4ED8]">
                  {matchedShipment?.status === 'REACHED_PICKUP' && matchedShipment.assignedPartner
                    ? `${matchedShipment.assignedPartner.fullName} has arrived at your pickup location. Ask them for the 6-digit Pickup OTP shown on their Samik Rider app.`
                    : matchedShipment?.assignedPartner
                      ? `Assigned Partner: ${matchedShipment.assignedPartner.fullName} (${matchedShipment.assignedPartner.phone}). When they arrive, ask for their 6-digit Pickup OTP to confirm handover.`
                      : 'Waiting for a Delivery Partner to accept pickup. Once arrived, enter the 6-digit Pickup OTP provided by the rider.'}
                </p>
              </div>
              <Button size="sm" onClick={() => setPickupModalOpen(true)}>
                <KeyRound className="h-4 w-4" /> Enter Pickup OTP
              </Button>
            </div>
          )}

          <VerifyPickupOtpModal
            target={
              pickupModalOpen
                ? {
                    suborderId: ord.id,
                    label: ord.suborderNumber,
                    shipment: matchedShipment,
                  }
                : null
            }
            onClose={() => setPickupModalOpen(false)}
            onVerified={(message) => {
              setErrMsg(null);
              setMsg(message);
            }}
          />
        </div>
      )}
    </SellerPortalShell>
  );
}

export default function SellerOrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8">
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      }
    >
      <SellerOrderDetailContent />
    </Suspense>
  );
}
