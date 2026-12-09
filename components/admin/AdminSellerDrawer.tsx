'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileWarning,
  Landmark,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { SellerBundleResponse } from '@/lib/seller-onboarding-types';

export function statusBadgeTone(
  status: string,
): 'emerald' | 'amber' | 'danger' | 'blue' | 'neutral' {
  if (status === 'APPROVED' || status === 'VERIFIED') return 'emerald';
  if (status === 'REJECTED' || status === 'SUSPENDED' || status === 'FAILED') return 'danger';
  if (status === 'PENDING_ADMIN_APPROVAL') return 'blue';
  if (status.startsWith('PENDING_')) return 'amber';
  return 'neutral';
}

export function AdminSellerDrawer({
  sellerId,
  onClose,
}: {
  sellerId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [actionReason, setActionReason] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [panVerified, setPanVerified] = useState(true);
  const [gstVerified, setGstVerified] = useState(true);
  const [bankVerified, setBankVerified] = useState(true);
  const [docRejectMap, setDocRejectMap] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewMsg, setPreviewMsg] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['admin-seller-detail', sellerId],
    queryFn: () => apiRequest<SellerBundleResponse>(`/admin/sellers/${sellerId}`),
    enabled: Boolean(sellerId),
  });

  const refreshData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-seller-detail', sellerId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-sellers-list'] }),
    ]);
  };

  const runSellerAction = async (
    endpoint: 'approve' | 'reject' | 'request-documents' | 'suspend',
  ) => {
    setBusyAction(endpoint);
    setFeedback(null);
    try {
      await apiRequest(`/admin/sellers/${sellerId}/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify({
          reason: actionReason.trim() || undefined,
          notes: adminNotes.trim() || undefined,
          panVerified,
          gstVerified,
          bankVerified,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Action "${endpoint}" applied cleanly and seller status synced.`,
      });
      setActionReason('');
      await refreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to apply admin seller action',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const reviewDocument = async (docId: string, status: 'VERIFIED' | 'REJECTED') => {
    setBusyAction(`doc:${docId}`);
    setFeedback(null);
    try {
      await apiRequest(`/admin/sellers/${sellerId}/documents/${docId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          rejectionReason: status === 'REJECTED' ? (docRejectMap[docId] || '').trim() : undefined,
        }),
      });
      setFeedback({ type: 'ok', text: `Document marked ${status}.` });
      await refreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Failed to review document',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const openSignedPreview = async (docId: string, preSigned?: string) => {
    setPreviewMsg(null);
    try {
      let url = preSigned;
      if (!url) {
        const res = await apiRequest<{ signedUrl: string | null }>(
          `/seller/documents/${docId}/signed-url`,
        );
        url = res.signedUrl || undefined;
      }
      if (!url) {
        setPreviewMsg(
          'Cloudinary signed download URL unavailable because local Cloudinary credentials are placeholder/unconfigured.',
        );
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setPreviewMsg(
        err instanceof ApiClientError ? err.message : 'Unable to generate signed preview link',
      );
    }
  };

  const detail = detailQuery.data;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <div className="flex h-full w-full max-w-4xl flex-col bg-[#F8FAFC] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[#0F172A] px-6 py-4 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Admin Seller Inspection & KYC Review
            </p>
            <h2 className="text-lg font-bold">
              {detail?.storeProfile?.storeName ||
                detail?.businessDetails?.legalBusinessName ||
                detail?.account.fullName ||
                'Loading seller...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspection drawer"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {detailQuery.isLoading ? (
            <Skeleton className="h-96 w-full" />
          ) : !detail ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              Failed to load seller profile details.
            </div>
          ) : (
            <>
              {feedback && (
                <div
                  className={`rounded-md border px-4 py-3 text-xs font-semibold ${
                    feedback.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Summary & Verification Status Row */}
              <div className="grid gap-4 md:grid-cols-4">
                <Card>
                  <CardBody className="p-4">
                    <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
                      Seller Code & Status
                    </p>
                    <p className="mt-1 font-mono text-xs font-bold">{detail.account.sellerCode}</p>
                    <div className="mt-2">
                      <Badge tone={statusBadgeTone(detail.account.status)}>
                        {detail.account.status}
                      </Badge>
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody className="p-4">
                    <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
                      Identity OTP Checks
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone={detail.verification.emailVerified ? 'emerald' : 'danger'}>
                        Email: {detail.verification.emailVerified ? 'VERIFIED' : 'PENDING'}
                      </Badge>
                      <Badge tone={detail.verification.mobileVerified ? 'emerald' : 'danger'}>
                        Mobile: {detail.verification.mobileVerified ? 'VERIFIED' : 'PENDING'}
                      </Badge>
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody className="p-4">
                    <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
                      KYC Verification Flags
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone={detail.verification.panVerified ? 'emerald' : 'amber'}>
                        PAN: {detail.verification.panVerified ? 'OK' : 'PENDING'}
                      </Badge>
                      <Badge tone={detail.verification.bankVerified ? 'emerald' : 'amber'}>
                        Bank: {detail.verification.bankVerified ? 'OK' : 'PENDING'}
                      </Badge>
                      <Badge tone={detail.verification.documentsVerified ? 'emerald' : 'amber'}>
                        Docs: {detail.verification.documentsVerified ? 'OK' : 'PENDING'}
                      </Badge>
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody className="p-4">
                    <p className="text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
                      Completion Progress
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-[#0049C9]">
                      {detail.completionPercentage}%
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Step {detail.account.currentStep} of 12
                    </p>
                  </CardBody>
                </Card>
              </div>

              {/* Admin Action Console */}
              <Card>
                <CardHeader
                  title="Approval & Moderation Controls"
                  subtitle="Verify PAN/GST/Bank flags before approving live Store & Vendor activation."
                  action={<ShieldCheck className="h-5 w-5 text-[#0049C9]" />}
                />
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={panVerified}
                        onChange={(e) => setPanVerified(e.target.checked)}
                      />
                      PAN Verified ({detail.businessDetails?.panNumber || 'N/A'})
                    </label>
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={gstVerified}
                        onChange={(e) => setGstVerified(e.target.checked)}
                      />
                      GST / VAT Verified ({detail.businessDetails?.gstin || 'Optional/None'})
                    </label>
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={bankVerified}
                        onChange={(e) => setBankVerified(e.target.checked)}
                      />
                      Bank Account Verified ({detail.bankDetails?.maskedAccountNumber || 'N/A'})
                    </label>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <input
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="Mandatory reason for Reject / Request Re-upload / Suspend..."
                      className="h-10 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                    />
                    <input
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      placeholder="Optional internal verification note for approval log..."
                      className="h-10 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      size="sm"
                      loading={busyAction === 'approve'}
                      onClick={() => void runSellerAction('approve')}
                    >
                      <CheckCircle2 className="h-4 w-4" /> Approve Seller & Go Live
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyAction === 'request-documents'}
                      onClick={() => void runSellerAction('request-documents')}
                    >
                      <RotateCcw className="h-4 w-4" /> Request Document Re-upload
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={busyAction === 'reject'}
                      onClick={() => void runSellerAction('reject')}
                    >
                      <XCircle className="h-4 w-4" /> Reject Application
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyAction === 'suspend'}
                      onClick={() => void runSellerAction('suspend')}
                    >
                      <Ban className="h-4 w-4" /> Suspend Seller
                    </Button>
                  </div>
                </CardBody>
              </Card>

              {/* Business Details & Bank Account */}
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Business Registration"
                    action={<Building2 className="h-4 w-4 text-[#0049C9]" />}
                  />
                  <CardBody className="space-y-2 text-xs">
                    {detail.businessDetails ? (
                      <>
                        <p><span className="font-semibold">Legal Name:</span> {detail.businessDetails.legalBusinessName}</p>
                        <p><span className="font-semibold">Display Name:</span> {detail.businessDetails.displayName}</p>
                        <p><span className="font-semibold">Type:</span> {detail.businessDetails.businessType}</p>
                        <p><span className="font-semibold">Owner:</span> {detail.businessDetails.ownerFullName}</p>
                        <p><span className="font-semibold">PAN:</span> <span className="font-mono font-bold">{detail.businessDetails.panNumber}</span></p>
                        <p><span className="font-semibold">GSTIN / VAT:</span> <span className="font-mono">{detail.businessDetails.gstin || 'Not provided'}</span></p>
                        <p><span className="font-semibold">Reg No:</span> {detail.businessDetails.businessRegistrationNumber}</p>
                        <p><span className="font-semibold">Business Contact:</span> {detail.businessDetails.businessEmail} · {detail.businessDetails.businessPhone}</p>
                        <p><span className="font-semibold">Established:</span> {detail.businessDetails.establishmentDate}</p>
                      </>
                    ) : (
                      <p className="text-[var(--ink-muted)]">Business details not submitted yet.</p>
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title="Bank Account (Masked & Encrypted)"
                    action={<Landmark className="h-4 w-4 text-[#0049C9]" />}
                  />
                  <CardBody className="space-y-2 text-xs">
                    {detail.bankDetails ? (
                      <>
                        <p><span className="font-semibold">Holder:</span> {detail.bankDetails.accountHolderName}</p>
                        <p><span className="font-semibold">Bank:</span> {detail.bankDetails.bankName} ({detail.bankDetails.branchName})</p>
                        <p>
                          <span className="font-semibold">Account No (Masked):</span>{' '}
                          <span className="font-mono font-bold text-[#0F172A]">
                            {detail.bankDetails.maskedAccountNumber}
                          </span>
                        </p>
                        <p><span className="font-semibold">IFSC / Bank Code:</span> <span className="font-mono">{detail.bankDetails.ifscCode}</span></p>
                        <p><span className="font-semibold">Type:</span> {detail.bankDetails.accountType}</p>
                        <div className="flex items-center gap-2 pt-1">
                          <Badge tone={statusBadgeTone(detail.bankDetails.verificationStatus)}>
                            {detail.bankDetails.verificationStatus}
                          </Badge>
                          {detail.bankDetails.verificationReference && (
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              Ref: {detail.bankDetails.verificationReference}
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-[var(--ink-muted)]">Bank details not submitted yet.</p>
                    )}
                  </CardBody>
                </Card>
              </div>

              {/* Addresses & Store Info */}
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Business & Pickup Addresses"
                    action={<MapPin className="h-4 w-4 text-[#0049C9]" />}
                  />
                  <CardBody className="space-y-3 text-xs">
                    <div>
                      <p className="font-semibold text-[var(--ink-secondary)]">Registered Address</p>
                      {detail.businessAddress ? (
                        <p className="mt-1">
                          {detail.businessAddress.addressLine1}
                          {detail.businessAddress.addressLine2 ? `, ${detail.businessAddress.addressLine2}` : ''},{' '}
                          {detail.businessAddress.city}, {detail.businessAddress.district},{' '}
                          {detail.businessAddress.state}, {detail.businessAddress.country} -{' '}
                          <span className="font-mono">{detail.businessAddress.pinCode}</span>
                        </p>
                      ) : (
                        <p className="text-[var(--ink-muted)]">Not saved yet.</p>
                      )}
                    </div>
                    <div className="border-t border-[var(--border-hairline)] pt-2">
                      <p className="font-semibold text-[var(--ink-secondary)]">Primary Pickup Warehouse</p>
                      {detail.warehouses[0] ? (
                        <div className="mt-1 space-y-1">
                          <p className="font-semibold">
                            {detail.warehouses[0].warehouseName} ({detail.warehouses[0].warehouseType})
                          </p>
                          <p>
                            {detail.warehouses[0].address}, {detail.warehouses[0].city},{' '}
                            {detail.warehouses[0].state} - {detail.warehouses[0].pinCode}
                          </p>
                          <p className="text-[var(--ink-muted)]">
                            Contact: {detail.warehouses[0].contactPerson} ({detail.warehouses[0].mobileNumber})
                          </p>
                        </div>
                      ) : (
                        <p className="text-[var(--ink-muted)]">Not saved yet.</p>
                      )}
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title="Storefront & Product Profile"
                    action={<Store className="h-4 w-4 text-[#0049C9]" />}
                  />
                  <CardBody className="space-y-2 text-xs">
                    {detail.storeProfile ? (
                      <>
                        <p><span className="font-semibold">Store Name:</span> {detail.storeProfile.storeName}</p>
                        <p><span className="font-semibold">Support:</span> {detail.storeProfile.contactEmail} · {detail.storeProfile.customerSupportNumber}</p>
                        <p><span className="font-semibold">Return Policy:</span> {detail.storeProfile.returnPolicy}</p>
                      </>
                    ) : (
                      <p className="text-[var(--ink-muted)]">Store profile not submitted yet.</p>
                    )}
                    {detail.productInfo && (
                      <div className="border-t border-[var(--border-hairline)] pt-2 space-y-1">
                        <p><span className="font-semibold">Primary Category:</span> {detail.productInfo.primaryCategory} / {detail.productInfo.subcategory || 'General'}</p>
                        <p><span className="font-semibold">Brand & Ownership:</span> {detail.productInfo.brandName} ({detail.productInfo.brandOwnership})</p>
                        <p><span className="font-semibold">Manufacturer:</span> {detail.productInfo.manufacturer} · Expected SKUs: {detail.productInfo.expectedProductCount}</p>
                      </div>
                    )}
                    {detail.agreement && (
                      <div className="border-t border-[var(--border-hairline)] pt-2 text-emerald-700 font-medium">
                        Agreements v{detail.agreement.version} accepted on{' '}
                        {new Date(detail.agreement.acceptedAt).toLocaleString()}
                      </div>
                    )}
                  </CardBody>
                </Card>
              </div>

              {/* Private Document Verification */}
              <Card>
                <CardHeader
                  title="KYC Documents Review (Private Storage)"
                  subtitle="Review uploaded files via signed short-lived links and approve or reject per document."
                  action={<FileCheck2 className="h-4 w-4 text-[#0049C9]" />}
                />
                <CardBody className="space-y-3">
                  {previewMsg && (
                    <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {previewMsg}
                    </div>
                  )}
                  {detail.documents.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)]">No documents uploaded yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {detail.documents.map((doc) => (
                        <div
                          key={doc._id}
                          className="flex flex-col gap-3 rounded-md border border-[var(--border-hairline)] bg-white p-3 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold">{doc.docType}</span>
                              <Badge tone={statusBadgeTone(doc.status)}>{doc.status}</Badge>
                            </div>
                            <p className="text-xs text-[var(--ink-secondary)]">
                              {doc.originalFileName} ({doc.mimeType}, {Math.round(doc.sizeBytes / 1024)} KB)
                            </p>
                            {doc.rejectionReason && (
                              <p className="flex items-center gap-1 text-xs font-medium text-red-600">
                                <FileWarning className="h-3.5 w-3.5" /> Rejection reason: {doc.rejectionReason}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void openSignedPreview(doc._id, doc.signedPreviewUrl)}
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> Signed View
                            </Button>
                            <Button
                              size="sm"
                              loading={busyAction === `doc:${doc._id}`}
                              onClick={() => void reviewDocument(doc._id, 'VERIFIED')}
                            >
                              Verify
                            </Button>
                            <input
                              value={docRejectMap[doc._id] || ''}
                              onChange={(e) =>
                                setDocRejectMap((prev) => ({ ...prev, [doc._id]: e.target.value }))
                              }
                              placeholder="Reject reason..."
                              className="h-8 w-36 rounded border border-[var(--border-hairline)] px-2 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="danger"
                              loading={busyAction === `doc:${doc._id}`}
                              onClick={() => void reviewDocument(doc._id, 'REJECTED')}
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>

              {/* Registration History & Audit Logs */}
              <Card>
                <CardHeader title="Registration Timeline & Audit Trail" />
                <CardBody className="space-y-2 text-xs">
                  {detail.auditLogs.length === 0 ? (
                    <p className="text-[var(--ink-muted)]">No audit events recorded yet.</p>
                  ) : (
                    detail.auditLogs.map((log) => (
                      <div
                        key={log._id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2 last:border-b-0"
                      >
                        <div>
                          <span className="font-mono font-bold text-[#0049C9]">{log.action}</span>
                          {log.newStatus && (
                            <span className="ml-2 text-[var(--ink-secondary)]">
                              → {log.newStatus}
                            </span>
                          )}
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Actor: {log.actorId} ({log.actorRole})
                          </p>
                        </div>
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </CardBody>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
