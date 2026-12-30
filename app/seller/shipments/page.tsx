'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, Phone, Truck, Warehouse } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, formatDateTime } from '@/components/seller/SellerUiHelpers';
import {
  VerifyPickupOtpModal,
  type VerifyPickupOtpTarget,
} from '@/components/seller/VerifyPickupOtpModal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, formatNpr } from '@/lib/utils';
import {
  useGetSellerShipmentsQuery,
  useGetSellerWarehousesQuery,
} from '@/store/sellerApi';

const SHIPMENT_FILTERS = [
  'ALL',
  'CREATED',
  'ASSIGNMENT_OFFERED',
  'ASSIGNED',
  'ARRIVING_AT_PICKUP',
  'REACHED_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
] as const;

export default function SellerShipmentsPage() {
  const [status, setStatus] = useState<string>('ALL');
  const [pickupTarget, setPickupTarget] = useState<VerifyPickupOtpTarget | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const shipmentsQuery = useGetSellerShipmentsQuery(status, { pollingInterval: 10000 });
  const warehousesQuery = useGetSellerWarehousesQuery();

  const shipments = shipmentsQuery.data ?? [];
  const warehouses = warehousesQuery.data ?? [];

  return (
    <SellerPortalShell
      title="Shipments & Dispatch Tracking"
      subtitle="Live Logistics deliveries for ready-for-pickup suborders, rider assignments, and pickup warehouses"
      actions={
        <Link href="/seller/store">
          <Button size="sm" variant="outline">
            <Warehouse className="h-3.5 w-3.5" /> Manage Pickup Warehouses ({warehouses.length})
          </Button>
        </Link>
      }
    >
      <div className="space-y-5">
        {msg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {msg}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          {SHIPMENT_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatus(f)}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer',
                status === f
                  ? 'bg-[#0049C9] text-white'
                  : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              {f.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {shipmentsQuery.isLoading ? (
          <Skeleton className="h-56 rounded-2xl" />
        ) : shipments.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No active delivery dispatches"
            description="Once you mark an order as Ready for Pickup, Samik Logistics creates a live shipment tracking job automatically."
            actionLabel="Go to Orders"
            actionHref="/seller/orders"
          />
        ) : (
          <div className="space-y-3">
            {shipments.map((s) => (
              <div
                key={s._id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 grid gap-4 md:grid-cols-3"
              >
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/seller/orders/${s.suborderId}`}
                      className="font-mono font-bold text-[#0049C9] hover:underline"
                    >
                      Suborder: {s.suborderId.slice(0, 8)}...
                    </Link>
                    <SellerStatusBadge status={s.status} />
                  </div>
                  <p className="text-[#475569]">
                    Distance: <strong>{s.distanceKm.toFixed(1)} km</strong> · COD Collection:{' '}
                    <strong>{formatNpr(s.codAmountToCollect)}</strong>
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Created {formatDateTime(s.createdAt)}
                  </p>
                </div>

                <div className="text-xs space-y-1">
                  <p className="font-bold text-[#0F172A]">Assigned Delivery Partner</p>
                  {s.assignedPartner ? (
                    <>
                      <p className="font-semibold text-[#0F766E]">
                        {s.assignedPartner.fullName} ({s.assignedPartner.vehicleType})
                      </p>
                      <p className="inline-flex items-center gap-1 text-[#475569]">
                        <Phone className="h-3 w-3" /> {s.assignedPartner.phone}
                      </p>
                    </>
                  ) : (
                    <p className="text-[#64748B]">Searching nearest available rider...</p>
                  )}
                </div>

                <div className="text-xs space-y-2">
                  <p className="font-bold text-[#0F172A]">Latest Checkpoint</p>
                  {s.statusHistory?.length ? (
                    <p className="text-[#475569]">
                      {s.statusHistory[s.statusHistory.length - 1]?.to.replace(/_/g, ' ')} ·{' '}
                      {formatDateTime(s.statusHistory[s.statusHistory.length - 1]?.at)}
                    </p>
                  ) : (
                    <p className="text-[#64748B]">Dispatch queued</p>
                  )}
                  {s.returnHandoverOtp && (
                    <p className="rounded-lg border border-[#BCE5DF] bg-[#EFFAF8] px-2.5 py-1.5 text-[#0F766E]">
                      Return code: <strong className="font-mono">{s.returnHandoverOtp}</strong>. Give
                      it to the rider only after you receive the returned parcel.
                    </p>
                  )}
                  {!s.pickupOtpVerifiedBySeller &&
                    s.assignedPartnerId &&
                    ['ASSIGNED', 'ACCEPTED', 'ARRIVING_AT_PICKUP', 'REACHED_PICKUP'].includes(
                      s.status,
                    ) && (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          onClick={() =>
                            setPickupTarget({
                              suborderId: s.suborderId,
                              label: `Suborder ${s.suborderId.slice(0, 8)}...`,
                              shipment: s,
                            })
                          }
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Verify Pickup OTP
                        </Button>
                      </div>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <VerifyPickupOtpModal
        target={pickupTarget}
        onClose={() => setPickupTarget(null)}
        onVerified={(message) => setMsg(message)}
      />
    </SellerPortalShell>
  );
}
