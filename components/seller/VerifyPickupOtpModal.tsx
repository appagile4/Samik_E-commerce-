'use client';

import React, { useState } from 'react';
import { KeyRound, ShieldCheck, Truck } from 'lucide-react';
import { extractRtkError } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import {
  useVerifySellerPickupOtpMutation,
  type SellerShipmentRecord,
} from '@/store/sellerApi';

export interface VerifyPickupOtpTarget {
  suborderId: string;
  label: string;
  shipment?: SellerShipmentRecord | null;
}

interface VerifyPickupOtpModalProps {
  target: VerifyPickupOtpTarget | null;
  onClose: () => void;
  onVerified?: (message: string) => void;
}

function VerifyPickupOtpForm({
  target,
  onClose,
  onVerified,
}: {
  target: VerifyPickupOtpTarget;
  onClose: () => void;
  onVerified?: (message: string) => void;
}) {
  const [otp, setOtp] = useState('');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifyPickupOtp, { isLoading }] = useVerifySellerPickupOtpMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOtp = otp.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit Pickup OTP shown on the Delivery Partner app.');
      return;
    }

    setErrorMsg(null);
    try {
      await verifyPickupOtp({
        suborderId: target.suborderId,
        otp: cleanedOtp,
        note: note.trim() || undefined,
      }).unwrap();
      onVerified?.(
        `Pickup OTP verified for ${target.label}. Order has been handed over and is now Out for Delivery.`,
      );
      onClose();
    } catch (err) {
      setErrorMsg(extractRtkError(err));
    }
  };

  const partner = target.shipment?.assignedPartner;
  const shipmentStatus = target.shipment?.status;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-xs space-y-1.5">
        <div className="flex items-center gap-2 font-bold text-[#0F172A]">
          <Truck className="h-4 w-4 text-[#0049C9]" />
          <span>Delivery Partner Handover Verification</span>
        </div>
        {partner ? (
          <p className="text-[#334155]">
            Partner: <strong>{partner.fullName}</strong> ({partner.vehicleType}) ·{' '}
            <span className="font-mono">{partner.phone}</span>
          </p>
        ) : (
          <p className="text-[#64748B]">
            Ask the arriving Delivery Partner for their 6-digit Pickup OTP before handing over the sealed parcel.
          </p>
        )}
        {shipmentStatus && (
          <p className="text-[11px] font-semibold text-[#0F766E]">
            Current Dispatch Status: {shipmentStatus.replace(/_/g, ' ')}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 text-[11px] text-[#1E3A8A]">
        The 6-digit Pickup OTP appears on the Delivery Boy&apos;s app once they reach your pickup location. Entering it here confirms handover and marks the order <strong>Out for Delivery</strong>.
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="seller-pickup-otp-input"
          className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#0049C9]" />
          6-Digit Pickup OTP from Delivery Partner
        </label>
        <input
          id="seller-pickup-otp-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="Enter 6-digit OTP"
          className="h-11 w-full rounded-xl border border-[#CBD5E1] px-3.5 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="seller-pickup-note-input"
          className="block text-[11px] font-semibold text-[#475569]"
        >
          Handover Note (Optional)
        </label>
        <input
          id="seller-pickup-note-input"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Sealed parcel handed to rider"
          className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-xs text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
        />
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={isLoading}
          disabled={otp.replace(/\D/g, '').length !== 6}
        >
          <ShieldCheck className="h-4 w-4" /> Verify OTP &amp; Hand Over
        </Button>
      </div>
    </form>
  );
}

export function VerifyPickupOtpModal({
  target,
  onClose,
  onVerified,
}: VerifyPickupOtpModalProps) {
  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={`Pickup Handover OTP · ${target?.label || ''}`}
    >
      {target && (
        <VerifyPickupOtpForm
          key={target.suborderId}
          target={target}
          onClose={onClose}
          onVerified={onVerified}
        />
      )}
    </Modal>
  );
}
