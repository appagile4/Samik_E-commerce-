'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, ShieldCheck, ShieldX, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { formatNpr } from '@/lib/utils';

export interface AdminRiderDetailsModalProps {
  partnerId: string | null;
  onClose: () => void;
  onRequestReject?: (info: {
    partnerId: string;
    riderName: string;
    applicationId?: string;
    vehicleType?: string;
    securityDepositStatus?: string;
  }) => void;
  onOpenRefundPage?: (refundId?: string) => void;
}

interface RejectionDetailsResponse {
  partner: {
    _id: string;
    userId: string;
    fullName: string;
    phone: string;
    email?: string;
    partnerCode?: string;
    vehicleType: string;
    status: string;
    dutyStatus?: string;
    assignedZoneName?: string;
    securityDepositStatus?: string;
    rejectionCategory?: string | null;
    rejectionReason?: string | null;
    rejectedBy?: string | null;
    rejectedAt?: string | null;
    documents?: Array<{ docType: string; cloudinaryPublicId: string; uploadedAt?: string }>;
  } | null;
  application: {
    _id: string;
    applicationId?: string;
    userId: string;
    status: string;
    rejectionCategory?: string | null;
    rejectionReason?: string | null;
    rejectedAt?: string | null;
    personalInfo?: { fullName?: string; phone?: string; mobile?: string; email?: string };
    vehicleInfo?: { vehicleType?: string; registrationNumber?: string; model?: string };
    documents?: Array<{
      docType: string;
      cloudinaryPublicId?: string;
      verified?: boolean;
      uploadedAt?: string;
    }>;
  } | null;
  rejectionCategoryLabel: string | null;
  depositEligibility: {
    partnerId: string;
    hasVerifiedDeposit: boolean;
    requiredAmount: string;
    verifiedPaidAmount: string;
    deductedAmount: string;
    previousCompletedRefundAmount: string;
    inFlightRefundAmount: string;
    refundableAmount: string;
    originalGateway: string | null;
    originalPaymentTxId: string | null;
    originalPaymentStatus: string | null;
    accountStatus: string;
    automaticRefundSupported: boolean;
    refundEligible: boolean;
    outstandingLiabilityAmount: string;
    eligibilityDetails?: {
      eligible?: boolean;
      unresolvedCodCount?: number;
      unresolvedCodAmount?: string;
      pendingDeliveriesCount?: number;
      blockers?: string[];
    };
    latestRejection?: {
      id: string;
      rejectionCategory: string;
      rejectionReason: string;
      rejectedBy: string;
      rejectedAt: string;
    } | null;
    latestRefund?: {
      id: string;
      refundCode?: string | null;
      status: string;
      requestedAmount: string | number;
      approvedAmount?: string | number | null;
      refundReference?: string | null;
      gatewayRefundRef?: string | null;
      failureReason?: string | null;
      createdAt?: string;
      refundedAt?: string | null;
    } | null;
  } | null;
}

function refundTone(status?: string): 'emerald' | 'danger' | 'amber' | 'blue' | 'neutral' {
  switch (status) {
    case 'REFUND_COMPLETED':
    case 'REFUNDED':
      return 'emerald';
    case 'REFUND_FAILED':
    case 'NOT_ELIGIBLE':
    case 'REJECTED':
      return 'danger';
    case 'REFUND_PROCESSING':
    case 'INITIATED':
      return 'blue';
    case 'MANUAL_REFUND_REQUIRED':
    case 'REFUND_PENDING':
    case 'PENDING_REVIEW':
    case 'APPROVED':
      return 'amber';
    default:
      return 'neutral';
  }
}

export function AdminRiderDetailsModal({
  partnerId,
  onClose,
  onRequestReject,
  onOpenRefundPage,
}: AdminRiderDetailsModalProps) {
  const [signedDocUrl, setSignedDocUrl] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const detailsQuery = useQuery({
    queryKey: ['admin-rider-rejection-details', partnerId],
    enabled: Boolean(partnerId),
    queryFn: () =>
      apiRequest<RejectionDetailsResponse>(
        `/admin/delivery-partners/${partnerId}/rejection-details`,
      ),
  });

  if (!partnerId) return null;

  const data = detailsQuery.data;
  const partner = data?.partner;
  const app = data?.application;
  const elig = data?.depositEligibility;

  const displayName =
    partner?.fullName ||
    app?.personalInfo?.fullName ||
    app?.applicationId ||
    partnerId;
  const displayPhone =
    partner?.phone || app?.personalInfo?.phone || app?.personalInfo?.mobile || 'N/A';
  const displayVehicle =
    partner?.vehicleType || app?.vehicleInfo?.vehicleType || 'MOTORCYCLE';
  const effectiveStatus = partner?.status || app?.status || 'UNKNOWN';
  const rejCategory =
    data?.rejectionCategoryLabel ||
    partner?.rejectionCategory ||
    app?.rejectionCategory ||
    elig?.latestRejection?.rejectionCategory;
  const rejReason =
    partner?.rejectionReason ||
    app?.rejectionReason ||
    elig?.latestRejection?.rejectionReason;
  const rejDate =
    partner?.rejectedAt || app?.rejectedAt || elig?.latestRejection?.rejectedAt;
  const docs =
    (partner?.documents?.length ? partner.documents : app?.documents) ?? [];

  const handleOpenSignedDoc = async (publicId?: string) => {
    if (!publicId) return;
    setDocError(null);
    try {
      const res = await apiRequest<{ signedUrl: string }>(
        `/admin/logistics/kyc-document-preview?publicId=${encodeURIComponent(publicId)}`,
      );
      setSignedDocUrl(res.signedUrl);
    } catch (err) {
      setDocError(
        err instanceof ApiClientError ? err.message : 'Unable to generate signed preview link.',
      );
    }
  };

  return (
    <BottomSheetModal
      open={Boolean(partnerId)}
      mode="inspect"
      size="xl"
      title="Delivery Rider Profile, Rejection & Deposit Verification"
      subtitle={`${displayName} · ${displayPhone} · ${displayVehicle}`}
      badge={<Badge tone="neutral">{effectiveStatus}</Badge>}
      discardLabel="Close"
      onDiscard={onClose}
      footerActions={
        effectiveStatus !== 'REJECTED' && onRequestReject ? (
          <Button
            type="button"
            size="sm"
            variant="danger"
            onClick={() =>
              onRequestReject({
                partnerId: partner?._id || app?._id || partnerId || '',
                riderName: displayName,
                applicationId: app?.applicationId,
                vehicleType: displayVehicle,
                securityDepositStatus: partner?.securityDepositStatus,
              })
            }
          >
            Reject Rider Application
          </Button>
        ) : null
      }
    >
      <div className="space-y-4 text-xs">
        {detailsQuery.isLoading && (
          <p className="py-8 text-center text-[var(--ink-muted)]">
            Loading rider verification &amp; deposit ledger...
          </p>
        )}
          {detailsQuery.isError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 font-semibold text-red-700">
              {(detailsQuery.error as Error)?.message || 'Unable to load rider details.'}
            </div>
          )}

          {data && (
            <>
              <div className="grid gap-3 rounded-lg border border-[var(--border-hairline)] bg-slate-50/70 p-3.5 sm:grid-cols-3">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                    Application Status
                  </span>
                  <div className="mt-1">
                    <Badge
                      tone={
                        effectiveStatus === 'APPROVED' || effectiveStatus === 'ACTIVE'
                          ? 'emerald'
                          : effectiveStatus === 'REJECTED' || effectiveStatus === 'SUSPENDED'
                            ? 'danger'
                            : 'amber'
                      }
                    >
                      {effectiveStatus}
                    </Badge>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                    Partner / Application ID
                  </span>
                  <p className="mt-1 font-mono font-semibold text-slate-800">
                    {partner?.partnerCode || app?.applicationId || partnerId}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                    Assigned Zone / Duty
                  </span>
                  <p className="mt-1 font-medium text-slate-800">
                    {partner?.assignedZoneName || 'Unassigned'} ·{' '}
                    {partner?.dutyStatus || 'OFFLINE'}
                  </p>
                </div>
              </div>

              {(effectiveStatus === 'REJECTED' || rejReason) && (
                <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-red-800">
                      <ShieldX className="h-4 w-4" />
                      <span>Application Rejection Record</span>
                    </div>
                    {rejCategory && <Badge tone="danger">{rejCategory}</Badge>}
                  </div>
                  <p className="text-slate-900">
                    <span className="font-semibold">Reason: </span>
                    {rejReason || 'No reason text recorded.'}
                  </p>
                  <div className="flex flex-wrap gap-4 text-[11px] text-[var(--ink-secondary)]">
                    <span>
                      Rejection Date:{' '}
                      <strong>
                        {rejDate ? new Date(rejDate).toLocaleString() : 'Not recorded'}
                      </strong>
                    </span>
                    {(partner?.rejectedBy || elig?.latestRejection?.rejectedBy) && (
                      <span>
                        Rejected By:{' '}
                        <strong className="font-mono">
                          {partner?.rejectedBy || elig?.latestRejection?.rejectedBy}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-[var(--border-hairline)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Wallet className="h-4 w-4 text-[#0049C9]" />
                    <span>Security Deposit Verification &amp; Refund Eligibility</span>
                  </div>
                  <Badge
                    tone={
                      elig?.refundEligible
                        ? 'emerald'
                        : elig?.hasVerifiedDeposit
                          ? 'amber'
                          : 'neutral'
                    }
                  >
                    {elig?.hasVerifiedDeposit
                      ? elig.refundEligible
                        ? 'Eligible for Refund'
                        : 'Held / In Progress'
                      : 'No Verified Deposit'}
                  </Badge>
                </div>

                {elig ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded border border-[var(--border-hairline)] p-2.5">
                        <p className="text-[11px] text-[var(--ink-secondary)]">Required / Verified Paid</p>
                        <p className="mt-0.5 font-bold text-slate-900">
                          {formatNpr(elig.requiredAmount)} / {formatNpr(elig.verifiedPaidAmount)}
                        </p>
                      </div>
                      <div className="rounded border border-[var(--border-hairline)] p-2.5">
                        <p className="text-[11px] text-[var(--ink-secondary)]">Original Gateway &amp; Tx ID</p>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {elig.originalGateway || 'None'}
                        </p>
                        {elig.originalPaymentTxId && (
                          <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                            {elig.originalPaymentTxId}
                          </p>
                        )}
                      </div>
                      <div className="rounded border border-[var(--border-hairline)] p-2.5">
                        <p className="text-[11px] text-[var(--ink-secondary)]">Refundable Ceiling</p>
                        <p className="mt-0.5 text-sm font-extrabold text-[#0049C9]">
                          {formatNpr(elig.refundableAmount)}
                        </p>
                        <p className="text-[10px] text-[var(--ink-muted)]">
                          Liabilities: {formatNpr(elig.outstandingLiabilityAmount)}
                        </p>
                      </div>
                    </div>

                    {Boolean(elig.eligibilityDetails?.blockers?.length) && (
                      <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                        <p className="font-semibold">Refund Eligibility Blockers:</p>
                        <ul className="mt-1 list-disc pl-4">
                          {elig.eligibilityDetails?.blockers?.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {elig.latestRefund && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-[#0049C9]" />
                            <span className="font-bold text-slate-900">
                              Refund Request {elig.latestRefund.refundCode || elig.latestRefund.id}
                            </span>
                          </div>
                          <Badge tone={refundTone(elig.latestRefund.status)}>
                            {elig.latestRefund.status}
                          </Badge>
                        </div>
                        <div className="grid gap-2 pt-1 sm:grid-cols-3 text-[11px]">
                          <div>
                            Requested: <strong>{formatNpr(elig.latestRefund.requestedAmount)}</strong>
                          </div>
                          <div>
                            Refund Tx Ref:{' '}
                            <strong className="font-mono">
                              {elig.latestRefund.refundReference ||
                                elig.latestRefund.gatewayRefundRef ||
                                'Pending'}
                            </strong>
                          </div>
                          <div>
                            Completed:{' '}
                            <strong>
                              {elig.latestRefund.refundedAt
                                ? new Date(elig.latestRefund.refundedAt).toLocaleString()
                                : 'Not yet'}
                            </strong>
                          </div>
                        </div>
                        {elig.latestRefund.failureReason && (
                          <p className="text-[11px] font-semibold text-red-700">
                            Failure Reason: {elig.latestRefund.failureReason}
                          </p>
                        )}
                        {onOpenRefundPage && (
                          <div className="pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onOpenRefundPage(elig.latestRefund?.id)}
                            >
                              Open in Deposit Refund Manager →
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[var(--ink-muted)]">
                    No security deposit verification data available for this rider.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-[var(--border-hairline)] p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <FileText className="h-4 w-4 text-[#0049C9]" />
                  <span>KYC &amp; Vehicle Documents ({docs.length})</span>
                </div>
                {docError && <p className="font-semibold text-red-600">{docError}</p>}
                {docs.length === 0 ? (
                  <p className="text-[var(--ink-muted)]">No uploaded KYC documents found.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {docs.map((doc, idx) => (
                      <div
                        key={`${doc.docType}-${idx}`}
                        className="flex items-center justify-between rounded border border-[var(--border-hairline)] p-2.5"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-slate-900">{doc.docType}</p>
                          <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                            {doc.cloudinaryPublicId || 'N/A'}
                          </p>
                        </div>
                        {doc.cloudinaryPublicId && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleOpenSignedDoc(doc.cloudinaryPublicId)}
                          >
                            Preview
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {signedDocUrl && (
                  <div className="rounded border border-blue-200 bg-blue-50 p-2.5">
                    <a
                      href={signedDocUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#0049C9] underline"
                    >
                      Open 10-Minute Signed KYC Document Preview →
                    </a>
                  </div>
                )}
              </div>
            </>
          )}
      </div>
    </BottomSheetModal>
  );
}
