'use client';

import React, { useState } from 'react';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { apiRequest, ApiClientError } from '@/lib/api-client';

export const DELIVERY_REJECTION_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'DOCUMENT_VERIFICATION_FAILED', label: 'Document Verification Failed' },
  { value: 'IDENTITY_VERIFICATION_FAILED', label: 'Identity Verification Failed' },
  { value: 'INVALID_INFORMATION', label: 'Invalid Information' },
  { value: 'VEHICLE_VERIFICATION_FAILED', label: 'Vehicle Verification Failed' },
  { value: 'ELIGIBILITY_CRITERIA_NOT_MET', label: 'Eligibility Criteria Not Met' },
  { value: 'FRAUDULENT_INFORMATION', label: 'Fraudulent Information' },
  { value: 'OTHER', label: 'Other' },
];

export interface AdminRejectRiderModalProps {
  isOpen: boolean;
  partnerId: string;
  riderName: string;
  applicationId?: string;
  vehicleType?: string;
  securityDepositStatus?: string;
  onClose: () => void;
  onSuccess: (result: {
    partner?: Record<string, unknown> | null;
    refundRequest?: {
      id: string;
      refundCode?: string;
      status: string;
      requestedAmount?: string | number;
    } | null;
  }) => void;
}

export function AdminRejectRiderModal({
  isOpen,
  partnerId,
  riderName,
  applicationId,
  vehicleType,
  securityDepositStatus,
  onClose,
  onSuccess,
}: AdminRejectRiderModalProps) {
  const [rejectionCategory, setRejectionCategory] = useState(
    DELIVERY_REJECTION_CATEGORIES[0].value,
  );
  const [reason, setReason] = useState('');
  const [internalRemarks, setInternalRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const trimmedReason = reason.trim();
    if (!rejectionCategory) {
      setError('Please select a mandatory rejection category.');
      return;
    }
    if (trimmedReason.length < 5) {
      setError('Please provide a clear rejection explanation (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        partner?: Record<string, unknown> | null;
        refundRequest?: {
          id: string;
          refundCode?: string;
          status: string;
          requestedAmount?: string | number;
        } | null;
      }>(`/admin/delivery-partners/${partnerId}/reject`, {
        method: 'POST',
        body: JSON.stringify({
          rejectionCategory,
          reason: trimmedReason,
          internalRemarks: internalRemarks.trim() || undefined,
        }),
      });
      setReason('');
      setInternalRemarks('');
      onSuccess(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reject delivery rider application. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      open={isOpen}
      mode="form"
      size="md"
      title="Reject Delivery Rider Application"
      subtitle={`${riderName}${applicationId ? ` · ${applicationId}` : ''}${vehicleType ? ` · ${vehicleType}` : ''}`}
      submitVariant="danger"
      saveLabel="Confirm Rider Rejection"
      discardLabel="Cancel"
      saving={submitting}
      statusHint="Checks security deposit eligibility and blocks duty access upon confirmation."
      onDiscard={onClose}
      onSave={handleSubmit}
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <p className="font-semibold">Automatic Security Deposit &amp; Access Impact</p>
          <p className="mt-0.5 leading-relaxed">
            Rejecting this rider revokes delivery/duty eligibility immediately and verifies their
            security deposit ledger ({securityDepositStatus || 'UNPAID'}). Any verified captured
            deposit will automatically generate a tracked refund request with liability checks.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700"
          >
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block font-bold uppercase tracking-wide text-[11px] text-[var(--ink-secondary)]">
            Rejection Category *
          </label>
          <select
            value={rejectionCategory}
            onChange={(e) => setRejectionCategory(e.target.value)}
            disabled={submitting}
            className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-white px-3 text-xs font-medium focus:border-[#0049C9] focus:outline-none focus:ring-2 focus:ring-[#0049C9]/15"
          >
            {DELIVERY_REJECTION_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-bold uppercase tracking-wide text-[11px] text-[var(--ink-secondary)]">
            Detailed Rejection Reason (Visible to Rider) *
          </label>
          <textarea
            rows={4}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            disabled={submitting}
            placeholder="Explain clearly why the application is being rejected (e.g., blurred citizenship front photo or invalid driving licence expiry)."
            className="w-full rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs focus:border-[#0049C9] focus:outline-none focus:ring-2 focus:ring-[#0049C9]/15"
          />
        </div>

        <div>
          <label className="mb-1 block font-bold uppercase tracking-wide text-[11px] text-[var(--ink-secondary)]">
            Internal Compliance Remarks (Optional)
          </label>
          <input
            type="text"
            value={internalRemarks}
            onChange={(e) => setInternalRemarks(e.target.value)}
            disabled={submitting}
            placeholder="Internal auditor note (not shared with the rider)"
            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] px-3 text-xs focus:border-[#0049C9] focus:outline-none focus:ring-2 focus:ring-[#0049C9]/15"
          />
        </div>
      </div>
    </BottomSheetModal>
  );
}
