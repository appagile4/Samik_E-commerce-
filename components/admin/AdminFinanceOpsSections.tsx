'use client';

import React, { useState } from 'react';
import {
  useAdminExecuteReturnRefundMutation,
  useAdminInspectReturnMutation,
  useAdminReviewDeliveryPartnerMutation,
  useAdminReviewReturnMutation,
  useAssignUserRoleMutation,
  useCreateIncentiveCampaignMutation,
  useCreatePolicyDraftMutation,
  useCreateSellerPayoutBatchMutation,
  useCreateStaffAdminMutation,
  useDeleteDeliveryZoneMutation,
  useGetActiveGatewaysQuery,
  useGetAdminAdsOverviewQuery,
  useGetAdminCompensationRulesQuery,
  useGetAdminDeliveryZonesQuery,
  useGetAdminIncentivesQuery,
  useGetAdminLedgerOverviewQuery,
  useGetAdminMakerCheckerQuery,
  useGetAdminPartnerApplicationsQuery,
  useGetAdminPoliciesQuery,
  useGetAdminReturnPoliciesQuery,
  useGetAdminReturnsQueueQuery,
  useGetAdminSecurityDepositAccountsQuery,
  useGetAdminSecurityDepositConfigsQuery,
  useGetAdminSecurityDepositRefundsQuery,
  useGetNotificationTemplatesQuery,
  useGetRbacRolesQuery,
  useGetRbacUsersQuery,
  usePublishPolicyVersionMutation,
  useReleaseMaturedSettlementsMutation,
  useReviewAdCampaignMutation,
  useReviewMakerCheckerMutation,
  useReviewSecurityDepositRefundMutation,
  useRunDeliverySalaryPayrollMutation,
  useSuspendRbacUserMutation,
  useUpsertAdPricingMutation,
  useUpsertCommissionRuleMutation,
  useUpsertCompensationRuleMutation,
  useUpsertDeliveryZoneMutation,
  useUpsertGatewayConfigMutation,
  useUpsertMarketplaceChargeMutation,
  useUpsertNotificationTemplateMutation,
  useUpsertRefundRuleMutation,
  useUpsertReturnPolicyMutation,
  useUpsertSecurityDepositConfigMutation,
} from '@/store/platformApi';
import { AdminRejectRiderModal } from '@/components/admin/AdminRejectRiderModal';
import { AdminRiderDetailsModal } from '@/components/admin/AdminRiderDetailsModal';
import { STAFF_ADMIN_ROLES } from '@/lib/rbac';
import { extractRtkError } from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { formatNpr } from '@/lib/utils';

export function AdminLedgerGatewaysSection() {
  const gatewaysQuery = useGetActiveGatewaysQuery();
  const ledgerQuery = useGetAdminLedgerOverviewQuery();
  const [upsertGateway] = useUpsertGatewayConfigMutation();
  const [upsertCommission] = useUpsertCommissionRuleMutation();
  const [upsertCharge] = useUpsertMarketplaceChargeMutation();
  const [upsertRefundRule] = useUpsertRefundRuleMutation();
  const [releaseSettlements, { isLoading: releasing }] = useReleaseMaturedSettlementsMutation();
  const [createBatch, { isLoading: batching }] = useCreateSellerPayoutBatchMutation();

  const [commScope, setCommScope] = useState('GLOBAL');
  const [commRate, setCommRate] = useState('10');
  const [chargeName, setChargeName] = useState('Platform Fixed Order Fee');
  const [chargeType, setChargeType] = useState('FIXED_ORDER_FEE');
  const [chargeVal, setChargeVal] = useState('25');
  const [ruleMaxAmt, setRuleMaxAmt] = useState('2000');
  const [ruleRole, setRuleRole] = useState('RETURN_MANAGER');
  const [msg, setMsg] = useState<string | null>(null);

  const overview = ledgerQuery.data;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">
          {msg}
        </div>
      )}

      {/* Payment Gateway Toggles */}
      <Card>
        <CardHeader title="Payment Gateways & Checkout Methods" subtitle="Enable/disable gateways in Sandbox or Live mode (no secret exposure)" />
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(gatewaysQuery.data ?? []).map((gw) => (
            <div key={gw.provider} className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] p-3 text-xs">
              <div>
                <p className="font-bold">{gw.provider}</p>
                <p className="text-[11px] text-[var(--ink-secondary)]">{gw.displayName}</p>
              </div>
              <Button
                size="sm"
                variant={gw.isEnabled ? 'primary' : 'outline'}
                onClick={() => {
                  void upsertGateway({
                    provider: gw.provider,
                    displayName: gw.displayName,
                    isEnabled: !gw.isEnabled,
                    mode: gw.mode || 'SANDBOX',
                    supportedMethodsJson: gw.supportedMethodsJson || [],
                    supportedMethods: gw.supportedMethodsJson || [],
                  })
                    .unwrap()
                    .then(() => setMsg(`Updated ${gw.provider} status`));
                }}
              >
                {gw.isEnabled ? 'Enabled' : 'Disabled'}
              </Button>
            </div>
          ))}
        </CardBody>
      </Card>

      {/* Settlement Hold Release + Payout Batches + Commission + Charges + Refund Thresholds */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Settlement Hold Release & Batch Payouts" />
          <CardBody className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <Button loading={releasing} onClick={() => void releaseSettlements().unwrap().then(() => setMsg('Released matured settlements to Seller Available Wallets.'))}>
                Release Matured Holds
              </Button>
              <Button variant="accent" loading={batching} onClick={() => void createBatch({ scheduleType: 'WEEKLY', minThreshold: 100 }).unwrap().then(() => setMsg('Created Weekly Seller Payout Batch.'))}>
                Run Weekly Payout Batch
              </Button>
            </div>
            <p className="text-[var(--ink-secondary)]">
              Settlements tracked: {overview?.settlements?.length ?? 0} · Payout Batches: {overview?.batches?.length ?? 0}
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Configure Commission Rule (Hierarchy)" />
          <CardBody className="flex flex-wrap gap-2 items-end">
            <select value={commScope} onChange={(e) => setCommScope(e.target.value)} className="h-10 rounded-md border border-[var(--border-hairline)] px-3 text-xs">
              <option value="GLOBAL">GLOBAL</option>
              <option value="CATEGORY">CATEGORY</option>
              <option value="VENDOR">SELLER</option>
              <option value="PRODUCT">PRODUCT</option>
              <option value="ORDER_VALUE">ORDER VALUE</option>
            </select>
            <Input label="Rate (%)" type="number" value={commRate} onChange={(e) => setCommRate(e.target.value)} />
            <Button
              onClick={() =>
                void upsertCommission({
                  scopeType: commScope,
                  commissionType: 'PERCENTAGE',
                  rateValue: Number(commRate),
                })
                  .unwrap()
                  .then(() => setMsg(`Saved ${commScope} ${commRate}% commission rule.`))
              }
            >
              Save Commission
            </Button>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Add Marketplace Charge / Platform Fee" />
          <CardBody className="grid gap-3 sm:grid-cols-3 items-end">
            <Input label="Charge Name" value={chargeName} onChange={(e) => setChargeName(e.target.value)} />
            <select value={chargeType} onChange={(e) => setChargeType(e.target.value)} className="h-10 rounded-md border border-[var(--border-hairline)] px-3 text-xs">
              <option value="FIXED_ORDER_FEE">Fixed Order Fee</option>
              <option value="COLLECTION_FEE">Payment Collection Fee</option>
              <option value="LOGISTICS_FEE">Logistics Fee</option>
              <option value="WAREHOUSE_FEE">Warehouse Fee</option>
            </select>
            <div className="flex gap-2 items-end">
              <Input label="Amount" type="number" value={chargeVal} onChange={(e) => setChargeVal(e.target.value)} />
              <Button onClick={() => void upsertCharge({ name: chargeName, chargeType, calcMode: 'FIXED', value: Number(chargeVal) }).unwrap().then(() => setMsg('Charge config added.'))}>Save</Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Refund Authorization Threshold Rules" />
          <CardBody className="grid gap-3 sm:grid-cols-3 items-end">
            <Input label="Max Auto/Role Limit (NPR)" type="number" value={ruleMaxAmt} onChange={(e) => setRuleMaxAmt(e.target.value)} />
            <select value={ruleRole} onChange={(e) => setRuleRole(e.target.value)} className="h-10 rounded-md border border-[var(--border-hairline)] px-3 text-xs">
              <option value="RETURN_MANAGER">RETURN_MANAGER</option>
              <option value="FINANCE_MANAGER">FINANCE_MANAGER</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </select>
            <Button onClick={() => void upsertRefundRule({ name: `Limit <= ${ruleMaxAmt}`, minAmount: 0, maxAmount: Number(ruleMaxAmt), requiredRole: ruleRole, autoApprove: false }).unwrap().then(() => setMsg('Refund rule saved.'))}>
              Save Refund Rule
            </Button>
          </CardBody>
        </Card>
      </div>

      {/* Double-Entry GL Accounts & Journal Transactions */}
      <Card>
        <CardHeader title="Double-Entry General Ledger (PostgreSQL GL)" subtitle="Every financial movement balances Debit == Credit" />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {(overview?.accounts ?? []).map((a) => {
              const acc = a as { id: string; accountCode: string; accountName: string; accountType: string; balance: string };
              return (
                <div key={acc.id} className="rounded border border-[var(--border-hairline)] p-3 text-xs">
                  <Badge tone="neutral">{acc.accountType}</Badge>
                  <p className="font-bold mt-1">{acc.accountName}</p>
                  <p className="font-mono text-[11px] text-[var(--ink-secondary)]">{acc.accountCode}</p>
                  <p className="text-sm font-extrabold text-[#0049C9] mt-1">{formatNpr(acc.balance)}</p>
                </div>
              );
            })}
          </div>
          <div className="space-y-2 text-xs">
            {(overview?.transactions ?? []).slice(0, 10).map((tx) => {
              const t = tx as { id: string; eventType: string; description: string; totalDebit: string; totalCredit: string; createdAt: string };
              return (
                <div key={t.id} className="flex items-center justify-between border-b border-[var(--border-hairline)] py-2">
                  <div>
                    <span className="font-bold">{t.eventType}</span> · {t.description}
                  </div>
                  <div className="font-mono">
                    DR {formatNpr(t.totalDebit)} | CR {formatNpr(t.totalCredit)}
                  </div>
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

export function AdminReturnsQcSection() {
  const queueQuery = useGetAdminReturnsQueueQuery();
  const policiesQuery = useGetAdminReturnPoliciesQuery();
  const [reviewReturn] = useAdminReviewReturnMutation();
  const [inspectReturn] = useAdminInspectReturnMutation();
  const [executeRefund] = useAdminExecuteReturnRefundMutation();
  const [upsertPolicy, { isLoading: updatingPolicy }] = useUpsertReturnPolicyMutation();

  const [windowDaysDraft, setWindowDaysDraft] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [inspectResult, setInspectResult] = useState('ACCEPTED');
  const [inspectCondition, setInspectCondition] = useState('GOOD');
  const [msg, setMsg] = useState<string | null>(null);

  const globalPolicy = (policiesQuery.data ?? []).find(
    (p) =>
      (p as { scopeType?: string; isActive?: boolean }).scopeType === 'GLOBAL' &&
      (p as { isActive?: boolean }).isActive !== false,
  ) as { returnWindowDays?: number } | undefined;

  const windowDays =
    windowDaysDraft ??
    (typeof globalPolicy?.returnWindowDays === 'number'
      ? String(globalPolicy.returnWindowDays)
      : '7');

  const validateReturnWindow = (raw: string): { valid: boolean; value?: number; error?: string } => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { valid: false, error: 'Please enter a return window between 1 and 365 days.' };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      return { valid: false, error: 'Return window must be a whole number of days (1 to 365).' };
    }
    if (parsed < 1 || parsed > 365) {
      return {
        valid: false,
        error: 'Return window must be between 1 and 365 days. Values of 0, negative numbers, or over 365 days are not allowed.',
      };
    }
    return { valid: true, value: parsed };
  };

  const handleUpdateReturnPolicy = async () => {
    setMsg(null);
    setPolicyError(null);
    const check = validateReturnWindow(windowDays);
    if (!check.valid || check.value === undefined) {
      setPolicyError(check.error || 'Please enter a valid return window between 1 and 365 days.');
      return;
    }
    try {
      await upsertPolicy({
        scopeType: 'GLOBAL',
        returnWindowDays: check.value,
        isReturnable: true,
        replacementAllowed: true,
        exchangeAllowed: true,
      }).unwrap();
      setWindowDaysDraft(String(check.value));
      setMsg(`Global return window set to ${check.value} days.`);
    } catch (err) {
      setPolicyError(extractRtkError(err, 'Unable to update global return policy.'));
    }
  };

  const q = queueQuery.data;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">
          {msg}
        </div>
      )}
      {policyError && (
        <div
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-[#B91C1C]"
        >
          {policyError}
        </div>
      )}

      <Card>
        <CardHeader
          title="Global Return Window & Eligibility Policy"
          subtitle="Allowed range: 1 to 365 days from delivery confirmation"
        />
        <CardBody className="flex flex-wrap items-start gap-3">
          <div className="min-w-[240px]">
            <Input
              label="Return Window (Days)"
              name="returnWindowDays"
              type="number"
              value={windowDays}
              error={policyError ?? undefined}
              onChange={(e) => {
                setWindowDaysDraft(e.target.value);
                if (policyError) setPolicyError(null);
                if (msg) setMsg(null);
              }}
            />
          </div>
          <div className="pt-0 sm:pt-[22px]">
            <Button
              type="button"
              loading={updatingPolicy}
              onClick={() => void handleUpdateReturnPolicy()}
            >
              Update Policy
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={`Returns, Reverse Pickup & Warehouse Inspection Queue (${q?.returns?.length ?? 0})`}
          subtitle="Schedule reverse pickups, inspect returned inventory in bottom sheet, and release verified refunds"
        />
        <CardBody className="space-y-3">
          {(q?.returns ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
              No active return or inspection items in the queue.
            </p>
          ) : (
            (q?.returns ?? []).map((item) => {
              const r = item as {
                id: string;
                resolutionType: string;
                status: string;
                reason: string;
                requestedAmount: string;
                inspectionStatus?: string | null;
              };
              return (
                <div
                  key={r.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-white p-3.5 text-xs space-y-2.5 transition-colors hover:border-slate-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="neutral">{r.resolutionType}</Badge>
                      <Badge tone={r.status === 'REFUNDED' ? 'emerald' : 'amber'}>{r.status}</Badge>
                      {r.inspectionStatus && <Badge tone="neutral">QC: {r.inspectionStatus}</Badge>}
                      <span className="ml-1 font-bold text-[#0F172A]">{r.reason}</span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                      {formatNpr(r.requestedAmount)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void reviewReturn({
                          returnId: r.id,
                          decision: 'PICKUP_SCHEDULED',
                          reviewNote: 'Admin scheduled reverse pickup',
                        })
                          .unwrap()
                          .then(() => setMsg('Reverse pickup scheduled cleanly.'))
                          .catch((err) =>
                            setMsg(err?.data?.message || 'Could not schedule reverse pickup right now.'),
                          )
                      }
                    >
                      Schedule Reverse Pickup
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setInspectId(r.id)}>
                      Record Warehouse Inspection
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        void executeRefund({ returnId: r.id, reason: 'Admin refund approved' })
                          .unwrap()
                          .then(() => setMsg('Refund executed cleanly.'))
                          .catch((err) =>
                            setMsg(err?.data?.message || 'Could not execute refund right now.'),
                          )
                      }
                    >
                      Approve &amp; Execute Refund
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardBody>
      </Card>

      {(() => {
        const activeReturn = (q?.returns ?? []).find(
          (it) => (it as { id: string }).id === inspectId,
        ) as
          | {
              id: string;
              resolutionType: string;
              status: string;
              reason: string;
              requestedAmount: string;
            }
          | undefined;
        return (
          <BottomSheetModal
            open={Boolean(inspectId && activeReturn)}
            mode="form"
            size="md"
            title="Warehouse QC Return Inspection"
            subtitle={
              activeReturn
                ? `${activeReturn.resolutionType} · ${activeReturn.reason} · ${formatNpr(activeReturn.requestedAmount)}`
                : 'Verify physical product condition before authorizing refund'
            }
            saveLabel="Submit Inspection Report"
            discardLabel="Discard"
            onDiscard={() => setInspectId(null)}
            onSave={async () => {
              if (!activeReturn) return;
              try {
                await inspectReturn({
                  returnId: activeReturn.id,
                  sku: 'QC-SKU',
                  productCondition: inspectCondition.trim() || 'Checked at hub',
                  accessoriesPresent: true,
                  packagingCondition: 'INTACT',
                  result: inspectResult,
                }).unwrap();
                setInspectId(null);
                setMsg('Warehouse inspection report saved.');
              } catch (err: unknown) {
                const apiErr = err as { data?: { message?: string } };
                setMsg(apiErr?.data?.message || 'Unable to submit warehouse inspection report.');
              }
            }}
          >
            <div className="space-y-4 text-xs">
              {activeReturn && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0F172A]">{activeReturn.reason}</p>
                    <p className="text-[11px] text-[#64748B]">
                      Return ID: <span className="font-mono">{activeReturn.id}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="amber">{activeReturn.status}</Badge>
                    <span className="font-mono font-bold text-[#0F172A]">
                      {formatNpr(activeReturn.requestedAmount)}
                    </span>
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                  QC Disposition Result
                </label>
                <select
                  value={inspectResult}
                  onChange={(e) => setInspectResult(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-white px-3 text-sm focus:border-[#0049C9] focus:outline-none focus:ring-2 focus:ring-[#0049C9]/15"
                >
                  <option value="ACCEPTED">QC ACCEPTED (Full Refund Eligible)</option>
                  <option value="DAMAGED">DAMAGED BY CUSTOMER</option>
                  <option value="WRONG_ITEM">WRONG ITEM RETURNED</option>
                  <option value="MISSING_ACCESSORIES">MISSING ACCESSORIES</option>
                </select>
              </div>
              <Input
                label="Physical Condition Notes"
                value={inspectCondition}
                onChange={(e) => setInspectCondition(e.target.value)}
                placeholder="Describe packaging, seals, scratches or missing parts..."
                required
              />
            </div>
          </BottomSheetModal>
        );
      })()}
    </div>
  );
}

const VEHICLE_CATEGORIES = [
  'BICYCLE',
  'ELECTRIC_BICYCLE',
  'ELECTRIC_SCOOTER',
  'PETROL_SCOOTER',
  'MOTORCYCLE',
  'THREE_WHEELER',
  'FOUR_WHEELER',
  'OTHER',
];

function findInvalidNumber(
  fields: Array<{ label: string; value: string; min?: number; integer?: boolean }>,
): string | null {
  for (const { label, value, min = 0, integer } of fields) {
    const n = Number(value);
    if (!value.trim() || !Number.isFinite(n)) return `${label} must be a number.`;
    if (n < min) return min === 0 ? `${label} cannot be negative.` : `${label} must be at least ${min}.`;
    if (integer && !Number.isInteger(n)) return `${label} must be a whole number.`;
  }
  return null;
}

export function AdminDeliveryCompSection() {
  const appsQuery = useGetAdminPartnerApplicationsQuery();
  const rulesQuery = useGetAdminCompensationRulesQuery();
  const incentivesQuery = useGetAdminIncentivesQuery();
  const zonesQuery = useGetAdminDeliveryZonesQuery();
  const depositConfigsQuery = useGetAdminSecurityDepositConfigsQuery();
  const depositAccountsQuery = useGetAdminSecurityDepositAccountsQuery();
  const depositRefundsQuery = useGetAdminSecurityDepositRefundsQuery();

  const [reviewPartner] = useAdminReviewDeliveryPartnerMutation();
  const [upsertComp] = useUpsertCompensationRuleMutation();
  const [createIncentive] = useCreateIncentiveCampaignMutation();
  const [upsertDepositConfig] = useUpsertSecurityDepositConfigMutation();
  const [reviewDepositRefund] = useReviewSecurityDepositRefundMutation();
  const [upsertZone] = useUpsertDeliveryZoneMutation();
  const [deleteZone] = useDeleteDeliveryZoneMutation();
  const [runPayroll, { isLoading: runningPayroll }] = useRunDeliverySalaryPayrollMutation();

  const [modelType, setModelType] = useState('HYBRID');
  const [planName, setPlanName] = useState('Kathmandu Motorcycle Hybrid Plan');
  const [compVehicleType, setCompVehicleType] = useState('');
  const [compZone, setCompZone] = useState('');
  const [baseAmt, setBaseAmt] = useState('30');
  const [perDeliv, setPerDeliv] = useState('45');
  const [perKm, setPerKm] = useState('12');
  const [baseDistKm, setBaseDistKm] = useState('2');
  const [fixedDailyPay, setFixedDailyPay] = useState('0');
  const [fixedWeeklyPay, setFixedWeeklyPay] = useState('0');
  const [fixedMonthlyPay, setFixedMonthlyPay] = useState('0');
  const [nightBonus, setNightBonus] = useState('35');
  const [nightMultiplier, setNightMultiplier] = useState('1.25');
  const [loadingAllowance, setLoadingAllowance] = useState('0');

  const [incName, setIncName] = useState('Weekly 50-Drop Bonus');
  const [incTarget, setIncTarget] = useState('50');
  const [incBonus, setIncBonus] = useState('1000');

  const [depVehicle, setDepVehicle] = useState('MOTORCYCLE');
  const [depAmount, setDepAmount] = useState('2000');
  const [depRequired, setDepRequired] = useState(true);
  const [depPartial, setDepPartial] = useState(false);

  const [zoneName, setZoneName] = useState('Kathmandu Ring Road Core');
  const [zoneCode, setZoneCode] = useState('KTM-CORE');
  const [zoneCity, setZoneCity] = useState('Kathmandu');
  const [zoneProvince, setZoneProvince] = useState('Bagmati');
  const [zoneLat, setZoneLat] = useState('27.7172');
  const [zoneLng, setZoneLng] = useState('85.3240');
  const [zoneRadius, setZoneRadius] = useState('10');

  const [deductionReasonMap, setDeductionReasonMap] = useState<Record<string, string>>({});
  const [deductionAmtMap, setDeductionAmtMap] = useState<Record<string, string>>({});
  const [deductionBasisMap, setDeductionBasisMap] = useState<Record<string, string>>({});
  const [deductionEvidenceMap, setDeductionEvidenceMap] = useState<Record<string, string>>({});
  const [detailsPartnerId, setDetailsPartnerId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    partnerId: string;
    riderName: string;
    applicationId?: string;
    vehicleType?: string;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [compError, setCompError] = useState<string | null>(null);
  const [incError, setIncError] = useState<string | null>(null);

  const saveCompensationRule = async () => {
    const invalid =
      (!planName.trim() && 'Please enter a rule name.') ||
      findInvalidNumber([
        { label: 'Base Pay', value: baseAmt },
        { label: 'Per Drop', value: perDeliv },
        { label: 'Per Km', value: perKm },
        { label: 'Base Km', value: baseDistKm },
        { label: 'Fixed Daily', value: fixedDailyPay },
        { label: 'Fixed Weekly', value: fixedWeeklyPay },
        { label: 'Fixed Monthly', value: fixedMonthlyPay },
        { label: 'Night Bonus', value: nightBonus },
        { label: 'Night Mult', value: nightMultiplier, min: 1 },
        { label: 'Heavy Load Bonus', value: loadingAllowance },
      ]);
    setMsg(null);
    setCompError(invalid || null);
    if (invalid) return;
    try {
      await upsertComp({
        name: planName.trim(),
        modelType,
        vehicleType: compVehicleType || undefined,
        zone: compZone.trim() || undefined,
        baseAmount: Number(baseAmt),
        perDeliveryAmount: Number(perDeliv),
        perKmRate: Number(perKm),
        baseDistanceKm: Number(baseDistKm),
        fixedDailyPay: Number(fixedDailyPay),
        fixedWeeklyPay: Number(fixedWeeklyPay),
        fixedMonthlyPay: Number(fixedMonthlyPay),
        nightBonus: Number(nightBonus),
        nightMultiplier: Number(nightMultiplier),
        loadingAllowance: Number(loadingAllowance),
      }).unwrap();
      setMsg('Compensation rule saved and activated.');
    } catch (err) {
      setCompError(extractRtkError(err, 'Unable to save the compensation rule'));
    }
  };

  const launchIncentive = async () => {
    const invalid =
      (!incName.trim() && 'Please enter a campaign name.') ||
      findInvalidNumber([
        { label: 'Target Deliveries', value: incTarget, min: 1, integer: true },
        { label: 'Bonus', value: incBonus, min: 1 },
      ]);
    setMsg(null);
    setIncError(invalid || null);
    if (invalid) return;
    try {
      await createIncentive({
        name: incName.trim(),
        incentiveType: 'WEEKLY',
        targetDeliveries: Number(incTarget),
        bonusAmount: Number(incBonus),
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      }).unwrap();
      setMsg('Incentive campaign launched cleanly.');
    } catch (err) {
      setIncError(extractRtkError(err, 'Unable to launch the incentive'));
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">
          {msg}
        </div>
      )}

      {/* 1. 7-Step Onboarding Queue */}
      <Card>
        <CardHeader title={`Delivery Partner Onboarding Queue (${appsQuery.data?.items?.length ?? 0})`} />
        <CardBody className="space-y-3">
          {appsQuery.isLoading && (
            <p className="text-xs text-[var(--ink-muted)]">Loading applications...</p>
          )}
          {appsQuery.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-xs text-[#B91C1C]">
              <span className="font-semibold">Unable to load delivery partner applications.</span>
              <Button size="sm" variant="outline" onClick={() => void appsQuery.refetch()}>
                Try again
              </Button>
            </div>
          )}
          {appsQuery.isSuccess && (appsQuery.data?.items?.length ?? 0) === 0 && (
            <p className="text-xs text-[var(--ink-muted)]">
              No delivery partner applications to review.
            </p>
          )}
          {(appsQuery.data?.items ?? []).map((app) => {
            const a = app as {
              _id: string;
              applicationId: string;
              userId: string;
              status: string;
              personalInfo?: { fullName?: string; mobile?: string };
              vehicleInfo?: { vehicleType?: string; registrationNumber?: string };
            };
            return (
              <div key={a._id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] p-3 text-xs">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-bold">{a.personalInfo?.fullName || a.userId}</span> ·{' '}
                    <span className="font-mono">{a.applicationId}</span> ·{' '}
                    <span className="font-semibold text-[#0049C9]">{a.vehicleInfo?.vehicleType || 'MOTORCYCLE'}</span>
                  </div>
                  <Badge tone={a.status === 'APPROVED' || a.status === 'ACTIVE' ? 'emerald' : a.status === 'REJECTED' ? 'danger' : 'amber'}>
                    {a.status}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDetailsPartnerId(a._id)}
                  >
                    Details &amp; Deposit
                  </Button>
                  {a.status !== 'APPROVED' && a.status !== 'ACTIVE' && (
                    <Button
                      size="sm"
                      onClick={() =>
                        void reviewPartner({
                          partnerId: a._id,
                          status: 'APPROVED',
                          vehicleType: a.vehicleInfo?.vehicleType,
                        })
                          .unwrap()
                          .then(() => setMsg(`Approved ${a.applicationId}`))
                          .catch((err) => setMsg(extractRtkError(err, 'Unable to approve rider')))
                      }
                    >
                      Approve Rider
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void reviewPartner({
                        partnerId: a._id,
                        status: 'RESUBMISSION_REQUIRED',
                        reason: 'Re-upload legible KYC or vehicle registration',
                      })
                        .unwrap()
                        .then(() => setMsg(`Requested resubmission for ${a.applicationId}`))
                        .catch((err) => setMsg(extractRtkError(err, 'Unable to request resubmission')))
                    }
                  >
                    Request Docs
                  </Button>
                  {a.status !== 'REJECTED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setRejectTarget({
                          partnerId: a._id,
                          riderName: a.personalInfo?.fullName || a.userId,
                          applicationId: a.applicationId,
                          vehicleType: a.vehicleInfo?.vehicleType,
                        })
                      }
                    >
                      Reject
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      {/* 2. Vehicle-Specific Compensation, Salary & Night Allowance + Incentives */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Vehicle Compensation, Salary & Night Shift Rules"
            subtitle="Configure per-vehicle rates (Bicycle to Four-Wheeler), fixed/hybrid salary & night allowance"
          />
          <CardBody className="space-y-3 text-xs">
            <Input label="Rule Name" value={planName} onChange={(e) => setPlanName(e.target.value)} />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Compensation Model</label>
                <select value={modelType} onChange={(e) => setModelType(e.target.value)} className="h-10 w-full rounded border px-2">
                  {['PER_DELIVERY', 'DISTANCE_BASED', 'BASE_PLUS_DISTANCE', 'FIXED_DAILY', 'FIXED_WEEKLY', 'FIXED_MONTHLY', 'HYBRID'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Vehicle Category</label>
                <select value={compVehicleType} onChange={(e) => setCompVehicleType(e.target.value)} className="h-10 w-full rounded border px-2">
                  <option value="">All Vehicles (Default)</option>
                  {VEHICLE_CATEGORIES.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
              <Input label="Zone Code (Optional)" value={compZone} onChange={(e) => setCompZone(e.target.value)} placeholder="KTM-CORE" />
            </div>

            <div className="grid grid-cols-4 gap-2">
              <Input label="Base Pay" type="number" value={baseAmt} onChange={(e) => setBaseAmt(e.target.value)} />
              <Input label="Per Drop" type="number" value={perDeliv} onChange={(e) => setPerDeliv(e.target.value)} />
              <Input label="Per Km" type="number" value={perKm} onChange={(e) => setPerKm(e.target.value)} />
              <Input label="Base Km" type="number" value={baseDistKm} onChange={(e) => setBaseDistKm(e.target.value)} />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Input label="Fixed Daily" type="number" value={fixedDailyPay} onChange={(e) => setFixedDailyPay(e.target.value)} />
              <Input label="Fixed Weekly" type="number" value={fixedWeeklyPay} onChange={(e) => setFixedWeeklyPay(e.target.value)} />
              <Input label="Fixed Monthly" type="number" value={fixedMonthlyPay} onChange={(e) => setFixedMonthlyPay(e.target.value)} />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Input label="Night Bonus (NPR)" type="number" value={nightBonus} onChange={(e) => setNightBonus(e.target.value)} />
              <Input label="Night Mult (x)" type="number" value={nightMultiplier} onChange={(e) => setNightMultiplier(e.target.value)} />
              <Input label="Heavy Load Bonus" type="number" value={loadingAllowance} onChange={(e) => setLoadingAllowance(e.target.value)} />
            </div>

            {compError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {compError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => void saveCompensationRule()}
              >
                Save Compensation Rule ({rulesQuery.data?.length ?? 0})
              </Button>
            </div>

            <div className="max-h-36 space-y-1.5 overflow-y-auto pt-2">
              {(rulesQuery.data ?? []).filter((r) => r.isActive).map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded border border-[var(--border-hairline)] p-2">
                  <span>
                    <b>{r.name}</b> · {r.vehicleType || 'ALL'} · {r.modelType}
                  </span>
                  <span className="font-mono text-[11px]">
                    Base {formatNpr(r.baseAmount)} + {formatNpr(r.perKmRate)}/km · Night x{String(r.nightMultiplier ?? 1)}
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Incentive Campaigns & Fixed Salary Payroll" />
          <CardBody className="space-y-4 text-xs">
            <div className="space-y-3 border-b border-[var(--border-hairline)] pb-4">
              <Input label="Campaign Name" value={incName} onChange={(e) => setIncName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Target Deliveries" type="number" value={incTarget} onChange={(e) => setIncTarget(e.target.value)} />
                <Input label="Bonus (NPR)" type="number" value={incBonus} onChange={(e) => setIncBonus(e.target.value)} />
              </div>
              {incError && (
                <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                  {incError}
                </p>
              )}
              <Button
                onClick={() => void launchIncentive()}
              >
                Launch Incentive ({incentivesQuery.data?.length ?? 0} total)
              </Button>
            </div>

            <div className="space-y-2">
              <p className="font-bold">Run Fixed / Hybrid Salary Payroll Cycle</p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Credits configured fixed weekly salary + attendance bonuses into approved delivery partner wallets idempotently.
              </p>
              <Button
                variant="accent"
                loading={runningPayroll}
                onClick={() => {
                  const activeApps = (appsQuery.data?.items ?? [])
                    .filter((a) => a.status === 'APPROVED' || a.status === 'ACTIVE')
                    .map((a) => ({
                      partnerId: String((a as { _id: string })._id),
                      vehicleType: String((a as { vehicleInfo?: { vehicleType?: string } }).vehicleInfo?.vehicleType || 'MOTORCYCLE'),
                    }));
                  const end = new Date();
                  const start = new Date(Date.now() - 7 * 86400000);
                  void runPayroll({
                    cycleType: 'WEEKLY',
                    periodStart: start.toISOString(),
                    periodEnd: end.toISOString(),
                    partnerTargets: activeApps,
                  })
                    .unwrap()
                    .then(() => setMsg('Weekly salary & attendance payroll executed.'))
                    .catch((err) => setMsg(extractRtkError(err, 'Unable to run payroll')));
                }}
              >
                Run Weekly Salary Payroll Now
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* 3. Security Deposit Configuration & Refund/Deduction Ledger Control */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Refundable Security Deposit Configuration"
            subtitle="Super Admin configurable per vehicle category (separate liability ledger)"
          />
          <CardBody className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Vehicle Type</label>
                <select value={depVehicle} onChange={(e) => setDepVehicle(e.target.value)} className="h-10 w-full rounded border px-2">
                  {VEHICLE_CATEGORIES.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
              <Input label="Deposit Amount (NPR)" type="number" value={depAmount} onChange={(e) => setDepAmount(e.target.value)} />
              <div className="flex flex-col justify-end gap-1 pb-1">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={depRequired} onChange={(e) => setDepRequired(e.target.checked)} />
                  <span>Required</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={depPartial} onChange={(e) => setDepPartial(e.target.checked)} />
                  <span>Allow Partial</span>
                </label>
              </div>
            </div>
            <Button
              onClick={() =>
                void upsertDepositConfig({
                  vehicleType: depVehicle,
                  requiredAmount: Number(depAmount),
                  isDepositRequired: depRequired,
                  allowPartialPayment: depPartial,
                })
                  .unwrap()
                  .then(() => setMsg(`Saved security deposit rule for ${depVehicle}.`))
                  .catch((err) => setMsg(extractRtkError(err, 'Unable to save the deposit rule')))
              }
            >
              Save Deposit Config
            </Button>

            <div className="space-y-1.5 pt-2">
              {(depositConfigsQuery.data ?? []).map((cfg) => (
                <div key={cfg.id} className="flex items-center justify-between rounded border border-[var(--border-hairline)] p-2">
                  <span className="font-semibold">{cfg.vehicleType}</span>
                  <div className="flex items-center gap-2">
                    <span>{cfg.isDepositRequired ? formatNpr(cfg.requiredAmount) : 'Disabled'}</span>
                    <Badge tone={cfg.isDepositRequired ? 'blue' : 'neutral'}>
                      {cfg.isDepositRequired ? (cfg.allowPartialPayment ? 'Partial OK' : 'Full') : 'Optional'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`Security Deposit Accounts (${depositAccountsQuery.data?.items?.length ?? 0}) & Refund Requests`}
            subtitle="Deductions require documented reason, policy basis & evidence URL"
          />
          <CardBody className="space-y-3 text-xs">
            {(depositRefundsQuery.data?.items ?? []).map((r) => {
              const reqItem = r as { id: string; partnerId: string; requestedAmount: string; status: string };
              return (
                <div key={reqItem.id} className="space-y-2 rounded border border-[var(--border-hairline)] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">Partner {reqItem.partnerId.slice(-6)} · {formatNpr(reqItem.requestedAmount)}</span>
                    <Badge tone={reqItem.status === 'REFUNDED' ? 'emerald' : reqItem.status === 'REJECTED' ? 'danger' : 'amber'}>
                      {reqItem.status}
                    </Badge>
                  </div>
                  {reqItem.status === 'PENDING_REVIEW' && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          placeholder="Deduction NPR (0 default)"
                          value={deductionAmtMap[reqItem.id] || ''}
                          onChange={(e) => setDeductionAmtMap((m) => ({ ...m, [reqItem.id]: e.target.value }))}
                          className="rounded border px-2 py-1"
                        />
                        <input
                          placeholder="Policy basis (if > 0)"
                          value={deductionBasisMap[reqItem.id] || ''}
                          onChange={(e) => setDeductionBasisMap((m) => ({ ...m, [reqItem.id]: e.target.value }))}
                          className="rounded border px-2 py-1"
                        />
                        <input
                          placeholder="Deduction reason"
                          value={deductionReasonMap[reqItem.id] || ''}
                          onChange={(e) => setDeductionReasonMap((m) => ({ ...m, [reqItem.id]: e.target.value }))}
                          className="rounded border px-2 py-1"
                        />
                        <input
                          placeholder="Evidence URL"
                          value={deductionEvidenceMap[reqItem.id] || ''}
                          onChange={(e) => setDeductionEvidenceMap((m) => ({ ...m, [reqItem.id]: e.target.value }))}
                          className="rounded border px-2 py-1"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            void reviewDepositRefund({
                              requestId: reqItem.id,
                              decision: 'REFUNDED',
                              deductionAmount: Number(deductionAmtMap[reqItem.id] || 0),
                              deductionReason: deductionReasonMap[reqItem.id] || undefined,
                              deductionPolicyBasis: deductionBasisMap[reqItem.id] || undefined,
                              deductionEvidenceUrl: deductionEvidenceMap[reqItem.id] || undefined,
                            })
                              .unwrap()
                              .then(() => setMsg(`Processed security deposit refund for ${reqItem.partnerId}.`))
                              .catch((err) => setMsg(extractRtkError(err, 'Unable to process the refund')))
                          }
                        >
                          Approve &amp; Mark Refunded
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            void reviewDepositRefund({
                              requestId: reqItem.id,
                              decision: 'REJECTED',
                              adminNotes: 'Pending compliance check',
                            })
                              .unwrap()
                              .then(() => setMsg('Deposit refund rejected.'))
                              .catch((err) => setMsg(extractRtkError(err, 'Unable to reject the refund')))
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {(depositRefundsQuery.data?.items?.length ?? 0) === 0 && (
              <p className="text-[var(--ink-muted)]">No pending security deposit refund requests.</p>
            )}
          </CardBody>
        </Card>
      </div>

      {/* 4. Delivery Operational Zones Management */}
      <Card>
        <CardHeader title="Delivery Zones & Geofencing Management" />
        <CardBody className="space-y-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-7 items-end">
            <Input label="Zone Name" value={zoneName} onChange={(e) => setZoneName(e.target.value)} />
            <Input label="Code" value={zoneCode} onChange={(e) => setZoneCode(e.target.value)} />
            <Input label="City" value={zoneCity} onChange={(e) => setZoneCity(e.target.value)} />
            <Input label="Province" value={zoneProvince} onChange={(e) => setZoneProvince(e.target.value)} />
            <Input label="Center Lat" type="number" value={zoneLat} onChange={(e) => setZoneLat(e.target.value)} />
            <Input label="Center Lng" type="number" value={zoneLng} onChange={(e) => setZoneLng(e.target.value)} />
            <Input label="Radius Km" type="number" value={zoneRadius} onChange={(e) => setZoneRadius(e.target.value)} />
          </div>
          <Button
            onClick={() =>
              void upsertZone({
                name: zoneName,
                code: zoneCode,
                city: zoneCity,
                province: zoneProvince,
                centerLat: Number(zoneLat),
                centerLng: Number(zoneLng),
                radiusKm: Number(zoneRadius),
                isActive: true,
              })
                .unwrap()
                .then(() => setMsg(`Saved delivery zone ${zoneCode}.`))
            }
          >
            Add / Update Zone ({zonesQuery.data?.length ?? 0} active)
          </Button>
          <div className="grid gap-2 sm:grid-cols-3 pt-2">
            {(zonesQuery.data ?? []).map((z) => (
              <div key={z._id} className="flex items-center justify-between rounded border border-[var(--border-hairline)] p-2.5">
                <div>
                  <p className="font-bold">{z.name} ({z.code})</p>
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    {z.city}, {z.province} · {z.radiusKm}km radius
                  </p>
                </div>
                <Button size="sm" variant="danger" onClick={() => void deleteZone(z._id).unwrap().then(() => setMsg(`Removed zone ${z.code}`))}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <AdminRiderDetailsModal
        partnerId={detailsPartnerId}
        onClose={() => setDetailsPartnerId(null)}
        onRequestReject={(info) => {
          setDetailsPartnerId(null);
          setRejectTarget(info);
        }}
      />

      <AdminRejectRiderModal
        isOpen={Boolean(rejectTarget)}
        partnerId={rejectTarget?.partnerId || ''}
        riderName={rejectTarget?.riderName || ''}
        applicationId={rejectTarget?.applicationId}
        vehicleType={rejectTarget?.vehicleType}
        onClose={() => setRejectTarget(null)}
        onSuccess={(res) => {
          setRejectTarget(null);
          const refSummary = res.refundRequest
            ? ` Refund ${res.refundRequest.refundCode || ''} (${res.refundRequest.status}) created automatically.`
            : ' No verified deposit refund was required.';
          setMsg(`Rider rejected.${refSummary}`);
          void appsQuery.refetch();
          void depositAccountsQuery.refetch();
          void depositRefundsQuery.refetch();
        }}
      />
    </div>
  );
}

export function AdminAdsControlSection() {
  const adsQuery = useGetAdminAdsOverviewQuery();
  const [upsertPricing] = useUpsertAdPricingMutation();
  const [reviewCampaign] = useReviewAdCampaignMutation();
  const [createFee, setCreateFee] = useState('0');
  const [homepageFee, setHomepageFee] = useState('500');
  const [taxPct, setTaxPct] = useState('13');
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {msg && <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">{msg}</div>}
      <Card>
        <CardHeader title="Configure Transparent Advertisement Pricing & Surcharges" />
        <CardBody className="grid gap-3 sm:grid-cols-4 items-end">
          <Input label="Setup Fee (NPR)" type="number" value={createFee} onChange={(e) => setCreateFee(e.target.value)} />
          <Input label="Homepage Daily Fee" type="number" value={homepageFee} onChange={(e) => setHomepageFee(e.target.value)} />
          <Input label="VAT / Tax (%)" type="number" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
          <Button onClick={() => void upsertPricing({ name: 'Updated Ad Rate Card', campaignCreateFee: Number(createFee), homepageSlotDailyFee: Number(homepageFee), taxRatePct: Number(taxPct) }).unwrap().then(() => setMsg('Ad pricing rule published.'))}>
            Publish Ad Rate Card
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Seller Advertisement Approval Queue (${adsQuery.data?.campaigns?.length ?? 0})`} />
        <CardBody className="space-y-3 text-xs">
          {(adsQuery.data?.campaigns ?? []).map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-[var(--border-hairline)] p-3">
              <div>
                <span className="font-bold text-sm">{c.name}</span>
                <Badge tone={c.status === 'ACTIVE' ? 'emerald' : c.status === 'REJECTED' ? 'danger' : 'amber'}>{c.status}</Badge>
                <p className="text-[var(--ink-secondary)]">Seller: {c.vendorId} · Model: {c.billingModel} · Budget: {formatNpr(c.totalBudget)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void reviewCampaign({ campaignId: c.id, decision: 'APPROVED' }).unwrap().then(() => setMsg(`Approved campaign ${c.name}`))}>
                  Approve Campaign
                </Button>
                <Button size="sm" variant="outline" onClick={() => void reviewCampaign({ campaignId: c.id, decision: 'REJECTED', reason: 'Creative guidelines failed' })}>
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

export function AdminPoliciesGovernanceSection() {
  const policiesQuery = useGetAdminPoliciesQuery();
  const makerCheckerQuery = useGetAdminMakerCheckerQuery();
  const rolesQuery = useGetRbacRolesQuery();
  const usersQuery = useGetRbacUsersQuery();
  const templatesQuery = useGetNotificationTemplatesQuery();

  const [createDraft] = useCreatePolicyDraftMutation();
  const [publishPolicy] = usePublishPolicyVersionMutation();
  const [reviewMc] = useReviewMakerCheckerMutation();
  const [assignRole] = useAssignUserRoleMutation();
  const [createStaffAdmin, { isLoading: creatingStaff }] = useCreateStaffAdminMutation();
  const [suspendUser] = useSuspendRbacUserMutation();
  const [upsertTemplate] = useUpsertNotificationTemplateMutation();

  const [polType, setPolType] = useState('RETURNS_REFUNDS_POLICY');
  const [polVersion, setPolVersion] = useState('2026.2');
  const [polTitle, setPolTitle] = useState('Returns, Refunds & QC Policy');
  const [polContent, setPolContent] = useState('All eligible items may be returned within the configured return window.');
  const [selectedRoleMap, setSelectedRoleMap] = useState<Record<string, string>>({});
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('+97798');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<string>('STAFF_ADMIN');
  const [staffPerms, setStaffPerms] = useState<string[]>([
    'orders.read',
    'orders.manage',
    'returns.manage',
    'support.manage',
  ]);
  const [tplEventKey, setTplEventKey] = useState('order.paid');
  const [tplTitle, setTplTitle] = useState('Payment Verified');
  const [tplBody, setTplBody] = useState('Thank you! Your order payment was confirmed.');
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {msg && <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">{msg}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Create & Publish Legal / Platform Policy Version" />
          <CardBody className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <select value={polType} onChange={(e) => setPolType(e.target.value)} className="h-10 rounded border px-2">
                {['CUSTOMER_TERMS', 'SELLER_AGREEMENT', 'DELIVERY_PARTNER_AGREEMENT', 'RETURNS_REFUNDS_POLICY', 'REPLACEMENT_EXCHANGE_POLICY', 'CANCELLATION_POLICY', 'PAYMENT_POLICY', 'ADVERTISEMENT_TERMS', 'PRIVACY_POLICY', 'DISPUTE_RESOLUTION_POLICY'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <Input label="Version" value={polVersion} onChange={(e) => setPolVersion(e.target.value)} />
            </div>
            <Input label="Policy Title" value={polTitle} onChange={(e) => setPolTitle(e.target.value)} />
            <textarea value={polContent} onChange={(e) => setPolContent(e.target.value)} rows={3} className="w-full rounded border p-2 text-xs" />
            <Button onClick={() => void createDraft({ policyType: polType, version: polVersion, title: polTitle, contentMarkdown: polContent, effectiveDate: '2026-12-09' }).unwrap().then(() => setMsg('Policy draft saved.'))}>
              Save Draft Version
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Published & Draft Policies" />
          <CardBody className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {(policiesQuery.data ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded border p-2">
                <div>
                  <span className="font-bold">{p.title}</span> <span className="font-mono">v{p.version}</span>
                  <Badge tone={p.status === 'PUBLISHED' ? 'emerald' : 'amber'}>{p.status}</Badge>
                </div>
                {p.status === 'DRAFT' && (
                  <Button size="sm" onClick={() => void publishPolicy(p.id).unwrap().then(() => setMsg(`Published v${p.version}`))}>
                    Publish
                  </Button>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Maker Checker 4-Eyes Approval */}
      <Card>
        <CardHeader title="Maker-Checker 4-Eyes Approval Queue" subtitle="Checker must differ from Maker" />
        <CardBody className="space-y-2 text-xs">
          {(makerCheckerQuery.data ?? []).length === 0 ? (
            <p className="text-[var(--ink-secondary)]">No pending sensitive maker-checker requests.</p>
          ) : (
            (makerCheckerQuery.data ?? []).map((mc) => {
              const r = mc as { id: string; actionType: string; module: string; status: string; makerId: string };
              return (
                <div key={r.id} className="flex items-center justify-between rounded border p-3">
                  <div>
                    <span className="font-bold">{r.actionType}</span> ({r.module}) · Maker: {r.makerId}
                    <Badge tone={r.status === 'APPROVED' ? 'emerald' : 'amber'}>{r.status}</Badge>
                  </div>
                  {r.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void reviewMc({ requestId: r.id, decision: 'APPROVED' }).unwrap().catch((e) => setMsg((e as { data?: { message?: string } })?.data?.message || 'Error'))}>Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => void reviewMc({ requestId: r.id, decision: 'REJECTED' })}>Reject</Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardBody>
      </Card>

      {/* Create Staff Admin (Super Admin Only) */}
      <Card>
        <CardHeader
          title="Provision New Staff Admin Account"
          subtitle="Strictly enforced by Super Admin — Staff Admins authenticate at /staff-admin with only the selected permissions"
        />
        <CardBody className="space-y-4 text-xs">
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setMsg(null);
              try {
                await createStaffAdmin({
                  fullName: staffName.trim(),
                  email: staffEmail.trim(),
                  phone: staffPhone.trim(),
                  password: staffPassword,
                  role: staffRole,
                  permissions: staffPerms,
                }).unwrap();
                setMsg(`Provisioned Staff Admin account (${staffEmail.trim()}) with role ${staffRole}.`);
                setStaffName('');
                setStaffEmail('');
                setStaffPassword('');
              } catch (err) {
                setMsg(extractRtkError(err, 'Unable to provision Staff Admin account.'));
              }
            }}
          >
            <Input
              label="Full Name"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Staff Ops Manager"
              required
            />
            <Input
              label="Staff Email"
              type="email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="staff.ops@shopixo.com"
              required
            />
            <Input
              label="Mobile (+977)"
              value={staffPhone}
              onChange={(e) => setStaffPhone(e.target.value)}
              placeholder="+9779801234567"
              required
            />
            <Input
              label="Initial Password"
              type="password"
              enablePasswordToggle
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              placeholder="StaffAdmin@2026"
              required
            />
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">Staff Role</label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value)}
                className="h-10 w-full rounded border border-[#CBD5E1] bg-white px-2.5 text-xs"
              >
                {STAFF_ADMIN_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2 space-y-2">
              <p className="font-semibold text-[#334155]">Assigned Permissions</p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                {(rolesQuery.data?.permissions ?? [
                  'analytics.read',
                  'vendors.read',
                  'vendors.approve',
                  'products.moderate',
                  'products.approve',
                  'orders.read',
                  'orders.manage',
                  'returns.manage',
                  'inspections.manage',
                  'delivery.manage',
                  'salary.manage',
                  'payments.read',
                  'payouts.approve',
                  'refunds.approve',
                  'ads.manage',
                  'support.manage',
                  'audit.read',
                ]).map((perm) => {
                  const checked = staffPerms.includes(perm);
                  return (
                    <label
                      key={perm}
                      className="flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[11px] font-medium cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setStaffPerms((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, perm]))
                              : prev.filter((x) => x !== perm),
                          );
                        }}
                      />
                      <span className="truncate">{perm}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="md:col-span-2">
              <Button type="submit" loading={creatingStaff}>
                Create Staff Admin Account
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Staff Admin RBAC Manager + Notification Templates */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Staff Admin Role & Suspension Management (RBAC)" subtitle="Update account roles (with immediate token invalidation) or suspend access" />
          <CardBody className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {(usersQuery.data ?? []).slice(0, 25).map((u) => {
              const usr = u as {
                _id: string;
                fullName?: string;
                email: string;
                role: string;
                isSuspended?: boolean;
              };
              const sel = selectedRoleMap[usr._id] || usr.role;
              return (
                <div key={usr._id} className="flex items-center justify-between gap-2 border-b pb-2">
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {usr.fullName || usr.email}{' '}
                      {usr.isSuspended && <Badge tone="danger">SUSPENDED</Badge>}
                    </p>
                    <p className="text-[11px] text-[var(--ink-secondary)] truncate">{usr.email}</p>
                  </div>
                  <div className="flex gap-1.5 items-center shrink-0">
                    <select
                      value={sel}
                      onChange={(e) => setSelectedRoleMap((p) => ({ ...p, [usr._id]: e.target.value }))}
                      className="h-8 rounded border px-1.5 text-[11px]"
                    >
                      {(rolesQuery.data?.roles ?? ['CUSTOMER', 'VENDOR', 'DELIVERY_PARTNER', 'STAFF_ADMIN', 'FINANCE_MANAGER', 'RETURN_MANAGER', 'WAREHOUSE_MANAGER', 'ADVERTISEMENT_MANAGER', 'SUPER_ADMIN']).map((role) => (
                        <option key={role} value={role}>{role}</option>
                      ))}
                    </select>
                    <Button size="sm" onClick={() => void assignRole({ userId: usr._id, role: sel }).unwrap().then(() => setMsg(`Assigned ${sel} to ${usr.email} (old sessions invalidated).`))}>
                      Assign
                    </Button>
                    <Button
                      size="sm"
                      variant={usr.isSuspended ? 'outline' : 'danger'}
                      onClick={() =>
                        void suspendUser({
                          userId: usr._id,
                          suspended: !usr.isSuspended,
                          reason: !usr.isSuspended ? 'Suspended by Super Admin RBAC panel' : undefined,
                        })
                          .unwrap()
                          .then(() =>
                            setMsg(
                              `${usr.isSuspended ? 'Unsuspended' : 'Suspended'} ${usr.email}`,
                            ),
                          )
                      }
                    >
                      {usr.isSuspended ? 'Activate' : 'Suspend'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Notification Templates (${templatesQuery.data?.length ?? 0})`} />
          <CardBody className="space-y-3 text-xs">
            <Input label="Event Key" value={tplEventKey} onChange={(e) => setTplEventKey(e.target.value)} />
            <Input label="Title Template" value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} />
            <Input label="Body Template" value={tplBody} onChange={(e) => setTplBody(e.target.value)} />
            <Button onClick={() => void upsertTemplate({ eventKey: tplEventKey, titleTemplate: tplTitle, bodyTemplate: tplBody }).unwrap().then(() => setMsg(`Saved notification template for ${tplEventKey}`))}>
              Save Event Template
            </Button>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
