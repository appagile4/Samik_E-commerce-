'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  KeyRound,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  downloadCsv,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import {
  VerifyPickupOtpModal,
  type VerifyPickupOtpTarget,
} from '@/components/seller/VerifyPickupOtpModal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, formatNpr } from '@/lib/utils';
import {
  useGetSellerOrdersQuery,
  useGetSellerShipmentsQuery,
  useTransitionOrderStatusMutation,
  useUpdateOrderPackingEstimateMutation,
  type SellerSuborderRecord,
} from '@/store/sellerApi';

const ORDER_FILTERS = [
  'ALL',
  'PLACED',
  'ACCEPTED',
  'PROCESSING',
  'READY_FOR_PICKUP',
  'DISPATCHED',
  'DELIVERED',
  'CANCELLED',
  'RETURN_REQUESTED',
  'RETURNED',
] as const;

export default function SellerOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [cancelTarget, setCancelTarget] = useState<SellerSuborderRecord | null>(null);
  const [pickupOtpTarget, setPickupOtpTarget] = useState<VerifyPickupOtpTarget | null>(null);
  const [packingTarget, setPackingTarget] = useState<SellerSuborderRecord | null>(null);
  const [packingMin, setPackingMin] = useState(15);
  const [packingPrepStatus, setPackingPrepStatus] = useState<
    'CONFIRMED' | 'PACKING' | 'DELAYED' | 'READY_FOR_PICKUP'
  >('DELAYED');
  const [packingReason, setPackingReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const ordersQuery = useGetSellerOrdersQuery(statusFilter);
  const shipmentsQuery = useGetSellerShipmentsQuery(undefined, { pollingInterval: 10000 });
  const [transitionOrder, { isLoading: updating }] = useTransitionOrderStatusMutation();
  const [updatePackingEstimate, { isLoading: savingPackingEta }] =
    useUpdateOrderPackingEstimateMutation();

  const shipmentBySuborderId = useMemo(
    () => new Map((shipmentsQuery.data ?? []).map((s) => [s.suborderId, s])),
    [shipmentsQuery.data],
  );

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.suborderNumber.toLowerCase().includes(q) ||
        (o.order?.orderNumber || '').toLowerCase().includes(q) ||
        (o.order?.addressSnapshot?.recipientName || '').toLowerCase().includes(q),
    );
  }, [orders, searchTerm]);

  const handleTransition = async (suborderId: string, nextStatus: string, reason?: string) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await transitionOrder({ suborderId, status: nextStatus, reason }).unwrap();
      setCancelTarget(null);
      setCancelReason('');
      setMsg(
        nextStatus === 'READY_FOR_PICKUP'
          ? 'Suborder marked READY FOR PICKUP and queued for Samik Logistics dispatch!'
          : `Suborder updated to ${nextStatus.replace(/_/g, ' ')}.`,
      );
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleExportOrders = () => {
    downloadCsv(
      `samik-seller-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Suborder',
        'Order',
        'Customer City',
        'Payment Method',
        'Payment Status',
        'Order Amount NPR',
        'Commission NPR',
        'Seller Net NPR',
        'Status',
        'Created At',
      ],
      filtered.map((o) => [
        o.suborderNumber,
        o.order?.orderNumber || '',
        o.order?.addressSnapshot?.municipality || '',
        o.order?.paymentMethod || '',
        o.order?.paymentStatus || '',
        o.payableAmount,
        o.commissionAmount,
        o.vendorNetPayable,
        o.status,
        o.createdAt,
      ]),
    );
  };

  const nextActionForStatus = (
    status: string,
  ): { next: string; label: string } | null => {
    switch (status) {
      case 'PLACED':
        return { next: 'ACCEPTED', label: 'Accept Order' };
      case 'ACCEPTED':
        return { next: 'PROCESSING', label: 'Pack Order' };
      case 'PROCESSING':
        return { next: 'READY_FOR_PICKUP', label: 'Ready for Pickup' };
      default:
        return null;
    }
  };

  return (
    <SellerPortalShell
      title="Order Management & Fulfilment"
      subtitle="Accept incoming customer suborders, prepare shipments, generate dispatch handoffs, and export order logs"
      actions={
        <Button size="sm" variant="outline" onClick={handleExportOrders}>
          <Download className="h-3.5 w-3.5" /> Export Orders CSV
        </Button>
      }
    >
      <div className="space-y-5">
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

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex flex-wrap gap-1.5">
            {ORDER_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer',
                  statusFilter === f
                    ? 'bg-[#0049C9] text-white'
                    : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E8F0FE]',
                )}
              >
                {f.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3">
            <Search className="h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Order #, suborder #, recipient..."
              className="h-9 w-52 bg-transparent px-2 text-xs focus:outline-none"
            />
          </div>
        </div>

        {ordersQuery.isLoading ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No seller suborders matching this filter"
            description="Orders placed by Samik Shopping customers containing your products appear here instantaneously."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Order & Suborder</th>
                    <th className="px-4 py-3">Customer / Destination</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Net / Payable</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((ord) => {
                    const nextAct = nextActionForStatus(ord.status);
                    const shipment = shipmentBySuborderId.get(ord.id) ?? null;
                    const canVerifyPickup = ord.status === 'READY_FOR_PICKUP';
                    const canCancel = ['PLACED', 'ACCEPTED', 'PROCESSING', 'READY_FOR_PICKUP'].includes(
                      ord.status,
                    );
                    const totalQty = (ord.items ?? []).reduce((a, b) => a + b.quantity, 0);
                    return (
                      <tr key={ord.id} className="hover:bg-[#F8FAFC]/80">
                        <td className="px-4 py-3">
                          <Link
                            href={`/seller/orders/${ord.id}`}
                            className="font-mono font-bold text-[#0049C9] hover:underline"
                          >
                            {ord.suborderNumber}
                          </Link>
                          <p className="text-[11px] text-[#64748B]">
                            {ord.order?.orderNumber} · {formatDateTime(ord.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">
                            {ord.order?.addressSnapshot?.recipientName || 'Customer'}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {ord.order?.addressSnapshot?.municipality},{' '}
                            {ord.order?.addressSnapshot?.district}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0F172A]">{totalQty} qty</p>
                          <p className="max-w-[180px] truncate text-[11px] text-[#64748B]">
                            {ord.items?.[0]?.productTitle || 'Items'}
                          </p>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <p className="font-extrabold text-[#0F766E]">
                            {formatNpr(ord.vendorNetPayable)}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Order: {formatNpr(ord.payableAmount)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">
                            {ord.order?.paymentMethod || 'COD'}
                          </p>
                          <SellerStatusBadge status={ord.order?.paymentStatus || 'PENDING'} />
                        </td>
                        <td className="px-4 py-3">
                          <SellerStatusBadge status={ord.status} />
                          {shipment && (
                            <p className="mt-1 text-[10px] font-semibold text-[#0F766E]">
                              {shipment.status === 'REACHED_PICKUP'
                                ? `Rider at pickup (${shipment.waitingAtSellerMinutes ?? 0}m wait) · Ask OTP`
                                : shipment.assignedPartner
                                  ? `Rider: ${shipment.assignedPartner.fullName}${
                                      shipment.partnerEstimatedArrivalAt
                                        ? ` · ETA ${new Date(shipment.partnerEstimatedArrivalAt).toLocaleTimeString()}`
                                        : ''
                                    }`
                                  : ord.status === 'READY_FOR_PICKUP' || ord.status === 'PROCESSING'
                                    ? 'Smart dispatch matching rider...'
                                    : null}
                            </p>
                          )}
                          {shipment?.packingReadyAt &&
                            ['ACCEPTED', 'PROCESSING', 'READY_FOR_PICKUP'].includes(ord.status) && (
                              <p className="text-[10px] text-[#475569]">
                                Ready ETA: {new Date(shipment.packingReadyAt).toLocaleTimeString()}
                              </p>
                            )}
                          {shipment?.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED' && (
                            <p className="mt-0.5 text-[10px] font-bold text-emerald-700">
                              Customer confirmed receipt
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {['ACCEPTED', 'PROCESSING'].includes(ord.status) && (
                              <Button
                                size="sm"
                                variant="outline"
                                title="Adjust Packing ETA / Delay"
                                onClick={() => {
                                  setPackingTarget(ord);
                                  setPackingMin(shipment?.estimatedPackingMinutes || 15);
                                  setPackingPrepStatus('DELAYED');
                                  setPackingReason('');
                                }}
                              >
                                <Clock className="h-3.5 w-3.5" /> ETA
                              </Button>
                            )}
                            {canVerifyPickup && (
                              <Button
                                size="sm"
                                onClick={() =>
                                  setPickupOtpTarget({
                                    suborderId: ord.id,
                                    label: ord.suborderNumber,
                                    shipment,
                                  })
                                }
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                Verify Pickup OTP
                              </Button>
                            )}
                            {nextAct && (
                              <Button
                                size="sm"
                                loading={updating}
                                onClick={() => handleTransition(ord.id, nextAct.next)}
                              >
                                {nextAct.next === 'READY_FOR_PICKUP' ? (
                                  <Truck className="h-3.5 w-3.5" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                {nextAct.label}
                              </Button>
                            )}
                            {canCancel && (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => setCancelTarget(ord)}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Link
                              href={`/seller/orders/${ord.id}`}
                              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:border-[#0049C9] hover:text-[#0049C9]"
                              title="Order Details"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Suborder · ${cancelTarget?.suborderNumber || ''}`}
      >
        {cancelTarget && (
          <div className="space-y-4">
            <p className="text-xs text-[#475569]">
              Seller-initiated cancellations affect account health and record an auditable cancellation entry. Please specify an accurate reason:
            </p>
            <textarea
              rows={3}
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Damaged warehouse unit / out of stock..."
              className="w-full rounded-lg border border-[#E2E8F0] p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setCancelTarget(null)}>
                Keep Order
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={updating}
                disabled={!cancelReason.trim()}
                onClick={() => handleTransition(cancelTarget.id, 'CANCELLED', cancelReason)}
              >
                Confirm Cancellation
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <VerifyPickupOtpModal
        target={pickupOtpTarget}
        onClose={() => setPickupOtpTarget(null)}
        onVerified={(message) => {
          setErrMsg(null);
          setMsg(message);
        }}
      />

      <Modal
        open={Boolean(packingTarget)}
        onClose={() => setPackingTarget(null)}
        title={`Update Packing ETA · ${packingTarget?.suborderNumber || ''}`}
      >
        {packingTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Remaining Packing (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={packingMin}
                  onChange={(e) => setPackingMin(Number(e.target.value) || 0)}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Preparation Status
                </label>
                <select
                  value={packingPrepStatus}
                  onChange={(e) =>
                    setPackingPrepStatus(
                      e.target.value as 'CONFIRMED' | 'PACKING' | 'DELAYED' | 'READY_FOR_PICKUP',
                    )
                  }
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
                >
                  <option value="PACKING">Packing in Progress</option>
                  <option value="DELAYED">Packing Delayed</option>
                  <option value="READY_FOR_PICKUP">Ready for Pickup</option>
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={packingReason}
              onChange={(e) => setPackingReason(e.target.value)}
              placeholder="Optional reason (e.g. high order volume, fragile wrapping)..."
              className="w-full rounded-lg border border-[#E2E8F0] p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setPackingTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                loading={savingPackingEta}
                onClick={async () => {
                  setErrMsg(null);
                  setMsg(null);
                  try {
                    await updatePackingEstimate({
                      suborderId: packingTarget.id,
                      packingDurationMin: Math.max(0, packingMin),
                      preparationStatus: packingPrepStatus,
                      reason: packingReason.trim() || undefined,
                    }).unwrap();
                    setPackingTarget(null);
                    setMsg('Packing time updated and predictive dispatch synchronized.');
                  } catch (err) {
                    setErrMsg(extractRtkError(err));
                  }
                }}
              >
                Update Ready Time
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </SellerPortalShell>
  );
}
