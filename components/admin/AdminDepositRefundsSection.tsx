'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { PaginationBar, type PaginationMeta } from '@/components/ui/PaginationBar';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { formatNpr } from '@/lib/utils';

const STATUS_TABS: Array<{ key: string; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'REFUND_PENDING', label: 'Pending' },
  { key: 'REFUND_PROCESSING', label: 'Processing' },
  { key: 'REFUND_COMPLETED', label: 'Completed' },
  { key: 'REFUND_FAILED', label: 'Failed' },
  { key: 'MANUAL_REFUND_REQUIRED', label: 'Manual Required' },
  { key: 'NOT_ELIGIBLE', label: 'Not Eligible' },
];

interface RefundListItem {
  id: string;
  refundCode: string | null;
  partnerId: string;
  refundTriggerType: string;
  requestedAmount: string | number;
  approvedAmount?: string | number | null;
  deductionAmount?: string | number | null;
  originalPaymentAmount?: string | number | null;
  originalPaymentGateway?: string | null;
  originalPaymentTxId?: string | null;
  originalPaymentStatus?: string | null;
  outstandingLiabilityAmount?: string | number | null;
  status: string;
  refundChannel?: string | null;
  refundGateway?: string | null;
  gatewayRefundRef?: string | null;
  refundReference?: string | null;
  manualPaymentMethod?: string | null;
  failureReason?: string | null;
  retryCount: number;
  createdAt: string;
  initiatedAt?: string | null;
  refundedAt?: string | null;
  rejectionRecord?: {
    id: string;
    riderName?: string | null;
    riderPhone?: string | null;
    applicationId?: string | null;
    rejectionCategory: string;
    rejectionReason: string;
    rejectedAt: string;
  } | null;
}

interface RefundDetailResponse {
  refund: RefundListItem & {
    deductionReason?: string | null;
    deductionPolicyBasis?: string | null;
    deductionEvidenceUrl?: string | null;
    adminNotes?: string | null;
    manualAccountDetails?: string | null;
    manualEvidenceUrl?: string | null;
    liabilityDetailsJson?: {
      eligible?: boolean;
      unresolvedCodCount?: number;
      unresolvedCodAmount?: string;
      pendingDeliveriesCount?: number;
      blockers?: string[];
    } | null;
    auditLogs: Array<{
      id: string;
      action: string;
      fromStatus?: string | null;
      toStatus: string;
      actorId: string;
      actorRole?: string | null;
      notes?: string | null;
      createdAt: string;
    }>;
  };
  eligibility: {
    hasVerifiedDeposit: boolean;
    verifiedPaidAmount: string;
    previousCompletedRefundAmount: string;
    refundableAmount: string;
    originalGateway: string | null;
    originalPaymentTxId: string | null;
    automaticRefundSupported: boolean;
    refundEligible: boolean;
    outstandingLiabilityAmount: string;
    eligibilityDetails?: { blockers?: string[] };
  };
  ledgerEntries: Array<{
    id: string;
    txType: string;
    direction: string;
    amount: string | number;
    gatewayName?: string | null;
    gatewayTxRef?: string | null;
    gatewayStatus?: string | null;
    reason?: string | null;
    createdAt: string;
  }>;
}

function statusBadgeTone(status: string): 'emerald' | 'danger' | 'amber' | 'blue' | 'neutral' {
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

export function AdminDepositRefundsSection({
  initialSelectedRefundId,
}: {
  initialSelectedRefundId?: string | null;
}) {
  const queryClient = useQueryClient();
  const PAGE_SIZE = 15;

  const [statusTab, setStatusTab] = useState('ALL');
  const [gatewayFilter, setGatewayFilter] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [selectedRefundId, setSelectedRefundId] = useState<string | null>(
    initialSelectedRefundId ?? null,
  );
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Manual refund form state
  const [manualMethod, setManualMethod] = useState('BANK_TRANSFER');
  const [manualAccountDetails, setManualAccountDetails] = useState('');
  const [manualTxRef, setManualTxRef] = useState('');
  const [manualEvidenceUrl, setManualEvidenceUrl] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualDeductionAmt, setManualDeductionAmt] = useState('0');
  const [manualDeductionReason, setManualDeductionReason] = useState('');
  const [manualDeductionBasis, setManualDeductionBasis] = useState('');
  const [manualDeductionEvidence, setManualDeductionEvidence] = useState('');
  const [manualConfirmed, setManualConfirmed] = useState(false);

  const listQuery = useQuery({
    queryKey: [
      'admin-deposit-refunds',
      statusTab,
      gatewayFilter,
      appliedSearch,
      fromDate,
      toDate,
      page,
    ],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (statusTab !== 'ALL') params.set('status', statusTab);
      if (gatewayFilter !== 'ALL') params.set('gateway', gatewayFilter);
      if (appliedSearch) params.set('search', appliedSearch);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      return apiRequest<{
        items: RefundListItem[];
        countsByStatus: Record<string, number>;
        meta: PaginationMeta;
      }>(`/admin/finance/security-deposits/refunds?${params.toString()}`);
    },
  });

  const detailQuery = useQuery({
    queryKey: ['admin-deposit-refund-detail', selectedRefundId],
    enabled: Boolean(selectedRefundId),
    queryFn: () =>
      apiRequest<RefundDetailResponse>(
        `/admin/finance/security-deposits/refunds/${selectedRefundId}`,
      ),
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-deposit-refunds'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-deposit-refund-detail'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-delivery-partners'] }),
    ]);
  };

  const runAction = async (
    label: string,
    url: string,
    body: Record<string, unknown> = {},
  ) => {
    setActionBusy(true);
    setActionError(null);
    setBannerMsg(null);
    try {
      await apiRequest(url, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setBannerMsg(label);
      await refreshAll();
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to execute refund action.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRefundId) return;
    if (!manualConfirmed) {
      setActionError('You must confirm that the actual manual bank/wallet payout has completed.');
      return;
    }
    if (manualAccountDetails.trim().length < 3 || manualTxRef.trim().length < 3 || !manualEvidenceUrl.trim()) {
      setActionError('Account/wallet details, refund transaction reference, and evidence URL are required.');
      return;
    }
    const ded = Number(manualDeductionAmt || 0);
    if (ded > 0 && (!manualDeductionReason.trim() || !manualDeductionBasis.trim() || !manualDeductionEvidence.trim())) {
      setActionError('Deduction reason, policy basis, and deduction evidence URL are mandatory when deduction > 0.');
      return;
    }

    await runAction(
      'Manual security deposit refund recorded & verified cleanly.',
      `/admin/finance/security-deposits/refunds/${selectedRefundId}/manual-complete`,
      {
        manualPaymentMethod: manualMethod,
        manualAccountDetails: manualAccountDetails.trim(),
        refundReference: manualTxRef.trim(),
        manualEvidenceUrl: manualEvidenceUrl.trim(),
        adminNotes: manualNotes.trim() || undefined,
        deductionAmount: ded,
        deductionReason: ded > 0 ? manualDeductionReason.trim() : undefined,
        deductionPolicyBasis: ded > 0 ? manualDeductionBasis.trim() : undefined,
        deductionEvidenceUrl: ded > 0 ? manualDeductionEvidence.trim() : undefined,
        paymentConfirmed: true,
      },
    );
  };

  const counts = listQuery.data?.countsByStatus ?? {};
  const selectedDetail = detailQuery.data;
  const selectedRefund = selectedDetail?.refund;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Security Deposit Refund Management"
          subtitle="Track rider-rejection deposit verification, gateway refunds, liability holds, retries & manual bank/wallet payouts"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => void refreshAll()}
              loading={listQuery.isFetching}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          }
        />
        <CardBody className="space-y-4">
          {bannerMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
              {bannerMsg}
            </div>
          )}

          {/* Status Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-hairline)] pb-3">
            {STATUS_TABS.map((t) => {
              const active = statusTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setStatusTab(t.key);
                    setPage(1);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#0049C9] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {counts[t.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Filters */}
          <div className="grid gap-2.5 sm:grid-cols-6 items-end text-xs">
            <div className="sm:col-span-2">
              <Input
                label="Search Rider / Refund / Tx ID"
                placeholder="Name, phone, DEPREF..., ESW-..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold">Original Gateway</label>
              <select
                value={gatewayFilter}
                onChange={(e) => {
                  setGatewayFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-2.5"
              >
                <option value="ALL">All Gateways</option>
                <option value="ESEWA">eSewa</option>
                <option value="KHALTI">Khalti</option>
                <option value="FONEPAY">Fonepay</option>
                <option value="RAZORPAY">Razorpay</option>
              </select>
            </div>
            <Input
              label="From Date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />
            <Input
              label="To Date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
            <div className="flex gap-1.5">
              <Button
                size="sm"
                onClick={() => {
                  setAppliedSearch(searchInput.trim());
                  setPage(1);
                }}
              >
                <Search className="h-3.5 w-3.5" /> Filter
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setGatewayFilter('ALL');
                  setFromDate('');
                  setToDate('');
                  setStatusTab('ALL');
                  setPage(1);
                }}
              >
                Reset
              </Button>
            </div>
          </div>

          <DataTable
            data={listQuery.data?.items ?? []}
            loading={listQuery.isLoading}
            keyExtractor={(r) => r.id}
            columns={[
              {
                key: 'code',
                header: 'Refund ID / Trigger',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-mono font-bold text-slate-900">
                      {r.refundCode || r.id.slice(0, 8)}
                    </p>
                    <p className="text-[10px] text-[var(--ink-muted)]">{r.refundTriggerType}</p>
                  </div>
                ),
              },
              {
                key: 'rider',
                header: 'Delivery Rider',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">
                      {r.rejectionRecord?.riderName || `Partner ${r.partnerId.slice(-6)}`}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {r.rejectionRecord?.riderPhone || r.partnerId}
                    </p>
                  </div>
                ),
              },
              {
                key: 'orig',
                header: 'Original Deposit Tx',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-semibold">
                      {r.originalPaymentGateway || 'N/A'} ·{' '}
                      {r.originalPaymentAmount
                        ? formatNpr(r.originalPaymentAmount)
                        : formatNpr(r.requestedAmount)}
                    </p>
                    {r.originalPaymentTxId && (
                      <p className="max-w-[140px] truncate font-mono text-[10px] text-[var(--ink-muted)]">
                        {r.originalPaymentTxId}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'amt',
                header: 'Refund Amount',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-bold text-[#0049C9]">{formatNpr(r.requestedAmount)}</p>
                    {Number(r.outstandingLiabilityAmount || 0) > 0 && (
                      <p className="text-[10px] text-red-600">
                        Liability: {formatNpr(r.outstandingLiabilityAmount || 0)}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                render: (r) => (
                  <div className="space-y-0.5">
                    <Badge tone={statusBadgeTone(r.status)}>{r.status}</Badge>
                    {(r.refundReference || r.gatewayRefundRef) && (
                      <p className="max-w-[120px] truncate font-mono text-[10px] text-[var(--ink-muted)]">
                        Ref: {r.refundReference || r.gatewayRefundRef}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'date',
                header: 'Created',
                render: (r) => (
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Action',
                render: (r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedRefundId(r.id);
                      setActionError(null);
                      setManualConfirmed(false);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" /> Manage
                  </Button>
                ),
              },
            ]}
          />

          <PaginationBar
            page={listQuery.data?.meta?.page ?? page}
            totalPages={listQuery.data?.meta?.totalPages ?? 1}
            total={listQuery.data?.meta?.total ?? listQuery.data?.items.length ?? 0}
            limit={PAGE_SIZE}
            loading={listQuery.isFetching}
            onPageChange={setPage}
            itemLabel="refund requests"
          />
        </CardBody>
      </Card>

      {/* Detail, Gateway Execution, Manual Recording & Audit Modal */}
      <BottomSheetModal
        open={Boolean(selectedRefundId)}
        mode="inspect"
        size="xl"
        title={`Security Deposit Refund Details${selectedRefund?.refundCode ? ` · ${selectedRefund.refundCode}` : ''}`}
        subtitle={`Partner ${selectedRefund?.partnerId || ''} · Trigger ${selectedRefund?.refundTriggerType || ''}`}
        badge={
          selectedRefund ? (
            <Badge tone={statusBadgeTone(selectedRefund.status)}>{selectedRefund.status}</Badge>
          ) : null
        }
        saving={actionBusy}
        discardLabel="Close"
        onDiscard={() => setSelectedRefundId(null)}
      >
        <div className="space-y-4 text-xs">
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700"
            >
              {actionError}
            </div>
          )}

          {detailQuery.isLoading && (
            <p className="py-6 text-center text-[var(--ink-muted)]">Loading refund dossier...</p>
          )}

              {selectedDetail && selectedRefund && (
                <>
                  {/* Top Summary */}
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-[var(--border-hairline)] p-3">
                      <p className="text-[11px] text-[var(--ink-secondary)]">Refund Status</p>
                      <div className="mt-1">
                        <Badge tone={statusBadgeTone(selectedRefund.status)}>
                          {selectedRefund.status}
                        </Badge>
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] p-3">
                      <p className="text-[11px] text-[var(--ink-secondary)]">Refund Amount</p>
                      <p className="mt-1 text-sm font-extrabold text-[#0049C9]">
                        {formatNpr(selectedRefund.requestedAmount)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] p-3">
                      <p className="text-[11px] text-[var(--ink-secondary)]">Original Payment</p>
                      <p className="mt-1 font-bold">
                        {selectedRefund.originalPaymentGateway || 'N/A'} (
                        {selectedRefund.originalPaymentStatus || 'VERIFIED'})
                      </p>
                      <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                        {selectedRefund.originalPaymentTxId || 'No Tx Ref'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] p-3">
                      <p className="text-[11px] text-[var(--ink-secondary)]">Refund Transaction Ref</p>
                      <p className="mt-1 truncate font-mono font-bold text-slate-900">
                        {selectedRefund.refundReference ||
                          selectedRefund.gatewayRefundRef ||
                          'Pending Transfer'}
                      </p>
                    </div>
                  </div>

                  {/* Rejection context */}
                  {selectedRefund.rejectionRecord && (
                    <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-red-900">
                          Rider Rejected: {selectedRefund.rejectionRecord.riderName || selectedRefund.partnerId}
                        </span>
                        <Badge tone="danger">{selectedRefund.rejectionRecord.rejectionCategory}</Badge>
                      </div>
                      <p className="text-slate-900">{selectedRefund.rejectionRecord.rejectionReason}</p>
                      <p className="text-[10px] text-[var(--ink-secondary)]">
                        Rejected on {new Date(selectedRefund.rejectionRecord.rejectedAt).toLocaleString()}
                      </p>
                    </div>
                  )}

                  {/* Liability & Eligibility Alert */}
                  {selectedRefund.status === 'NOT_ELIGIBLE' && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-amber-900">
                        <ShieldAlert className="h-4 w-4" />
                        <span>Outstanding Financial Liabilities Holding Refund</span>
                      </div>
                      <p className="text-amber-900">
                        Outstanding Liability:{' '}
                        <strong>{formatNpr(selectedRefund.outstandingLiabilityAmount || 0)}</strong>
                      </p>
                      {Boolean(selectedRefund.liabilityDetailsJson?.blockers?.length) && (
                        <ul className="list-disc pl-4 text-amber-900">
                          {selectedRefund.liabilityDetailsJson?.blockers?.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                      <Button
                        size="sm"
                        loading={actionBusy}
                        onClick={() =>
                          void runAction(
                            'Eligibility re-checked against live liability records.',
                            `/admin/finance/security-deposits/refunds/${selectedRefund.id}/recheck-eligibility`,
                          )
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Re-check Liability &amp; Restore Eligibility
                      </Button>
                    </div>
                  )}

                  {/* Failure reason banner */}
                  {selectedRefund.failureReason && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                      <strong>Gateway / Processing Failure:</strong> {selectedRefund.failureReason}{' '}
                      (Attempts: {selectedRefund.retryCount})
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2 rounded-lg border border-[var(--border-hairline)] bg-slate-50 p-3">
                    {(selectedRefund.status === 'REFUND_PENDING' ||
                      selectedRefund.status === 'PENDING_REVIEW' ||
                      selectedRefund.status === 'APPROVED') && (
                      <Button
                        size="sm"
                        loading={actionBusy}
                        onClick={() =>
                          void runAction(
                            'Refund initiation processed.',
                            `/admin/finance/security-deposits/refunds/${selectedRefund.id}/initiate`,
                            {},
                          )
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {selectedDetail.eligibility.automaticRefundSupported
                          ? 'Initiate Gateway Refund'
                          : 'Assess Refund Channel (Move to Manual if Unsupported)'}
                      </Button>
                    )}

                    {(selectedRefund.status === 'REFUND_PROCESSING' ||
                      selectedRefund.status === 'INITIATED') && (
                      <Button
                        size="sm"
                        loading={actionBusy}
                        onClick={() =>
                          void runAction(
                            'Gateway refund verification checked.',
                            `/admin/finance/security-deposits/refunds/${selectedRefund.id}/verify`,
                            {},
                          )
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Verify Gateway Refund Status
                      </Button>
                    )}

                    {selectedRefund.status === 'REFUND_FAILED' && (
                      <Button
                        size="sm"
                        loading={actionBusy}
                        onClick={() =>
                          void runAction(
                            'Retry attempt submitted.',
                            `/admin/finance/security-deposits/refunds/${selectedRefund.id}/retry`,
                            {},
                          )
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Retry Failed Refund
                      </Button>
                    )}
                  </div>

                  {/* Manual Refund Recording Form */}
                  {['MANUAL_REFUND_REQUIRED', 'REFUND_FAILED', 'REFUND_PENDING', 'PENDING_REVIEW', 'APPROVED'].includes(
                    selectedRefund.status,
                  ) && (
                    <form
                      onSubmit={(e) => void handleManualSubmit(e)}
                      className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4"
                    >
                      <p className="font-bold text-slate-900">
                        Record Verified Manual Bank / Wallet Refund
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        Use when the gateway does not expose automated refund APIs (e.g., eSewa / Khalti /
                        Fonepay manual payout) after transferring funds to the rider&apos;s verified bank
                        or wallet account.
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold">
                            Transfer Method *
                          </label>
                          <select
                            value={manualMethod}
                            onChange={(e) => setManualMethod(e.target.value)}
                            className="h-10 w-full rounded border border-[var(--border-hairline)] bg-white px-2.5"
                          >
                            <option value="BANK_TRANSFER">Bank Transfer (IPS / ConnectIPS)</option>
                            <option value="WALLET_TRANSFER">Mobile Wallet Transfer</option>
                            <option value="ESEWA_MANUAL">eSewa Verified Merchant Transfer</option>
                            <option value="KHALTI_MANUAL">Khalti Verified Merchant Transfer</option>
                          </select>
                        </div>
                        <Input
                          label="Verified Bank / Wallet Destination *"
                          placeholder="e.g., Nabil Bank A/C ****1234 or eSewa 9841..."
                          value={manualAccountDetails}
                          onChange={(e) => setManualAccountDetails(e.target.value)}
                        />
                        <Input
                          label="Refund Transaction Reference *"
                          placeholder="e.g., CIPS-REF-20261224-001"
                          value={manualTxRef}
                          onChange={(e) => setManualTxRef(e.target.value)}
                        />
                        <Input
                          label="Payment Confirmation Evidence URL *"
                          placeholder="https://res.cloudinary.com/.../transfer-slip.png"
                          value={manualEvidenceUrl}
                          onChange={(e) => setManualEvidenceUrl(e.target.value)}
                        />
                        <Input
                          label="Deduction Amount NPR (0 if full refund)"
                          type="number"
                          value={manualDeductionAmt}
                          onChange={(e) => setManualDeductionAmt(e.target.value)}
                        />
                        <Input
                          label="Admin Notes"
                          placeholder="Transfer verified against bank statement"
                          value={manualNotes}
                          onChange={(e) => setManualNotes(e.target.value)}
                        />
                      </div>
                      {Number(manualDeductionAmt || 0) > 0 && (
                        <div className="grid gap-2 sm:grid-cols-3 rounded border border-amber-200 bg-amber-50 p-2.5">
                          <Input
                            label="Deduction Reason *"
                            value={manualDeductionReason}
                            onChange={(e) => setManualDeductionReason(e.target.value)}
                          />
                          <Input
                            label="Policy Basis *"
                            value={manualDeductionBasis}
                            onChange={(e) => setManualDeductionBasis(e.target.value)}
                          />
                          <Input
                            label="Deduction Evidence URL *"
                            value={manualDeductionEvidence}
                            onChange={(e) => setManualDeductionEvidence(e.target.value)}
                          />
                        </div>
                      )}
                      <label className="flex items-center gap-2 font-semibold text-slate-900">
                        <input
                          type="checkbox"
                          checked={manualConfirmed}
                          onChange={(e) => setManualConfirmed(e.target.checked)}
                        />
                        <span>
                          I confirm the funds have actually been paid out and settled to the rider&apos;s
                          verified account.
                        </span>
                      </label>
                      <Button type="submit" size="sm" loading={actionBusy}>
                        Confirm &amp; Mark Refund Completed
                      </Button>
                    </form>
                  )}

                  {/* Audit Logs */}
                  <div className="rounded-lg border border-[var(--border-hairline)] p-4 space-y-2">
                    <p className="font-bold text-slate-900">
                      Refund Processing &amp; Audit History ({selectedRefund.auditLogs?.length ?? 0})
                    </p>
                    <div className="space-y-1.5">
                      {(selectedRefund.auditLogs ?? []).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-hairline)] px-3 py-2 text-[11px]"
                        >
                          <div>
                            <span className="font-bold text-slate-900">{log.action}</span>
                            {log.fromStatus && (
                              <span className="ml-1.5 text-[var(--ink-secondary)]">
                                ({log.fromStatus} → {log.toStatus})
                              </span>
                            )}
                            {!log.fromStatus && (
                              <span className="ml-1.5 text-[var(--ink-secondary)]">→ {log.toStatus}</span>
                            )}
                            {log.notes && <p className="text-[var(--ink-secondary)]">{log.notes}</p>}
                          </div>
                          <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {new Date(log.createdAt).toLocaleString()} · {log.actorRole || 'SYSTEM'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
        </div>
      </BottomSheetModal>
    </div>
  );
}
