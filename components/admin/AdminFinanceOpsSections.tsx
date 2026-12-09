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
  useGetAdminAdsOverviewQuery,
  useGetAdminCompensationRulesQuery,
  useGetAdminIncentivesQuery,
  useGetAdminLedgerOverviewQuery,
  useGetAdminMakerCheckerQuery,
  useGetAdminPartnerApplicationsQuery,
  useGetAdminPoliciesQuery,
  useGetAdminReturnsQueueQuery,
  useGetActiveGatewaysQuery,
  useGetNotificationTemplatesQuery,
  useGetRbacRolesQuery,
  useGetRbacUsersQuery,
  usePublishPolicyVersionMutation,
  useReleaseMaturedSettlementsMutation,
  useReviewAdCampaignMutation,
  useReviewMakerCheckerMutation,
  useSuspendRbacUserMutation,
  useUpsertAdPricingMutation,
  useUpsertCommissionRuleMutation,
  useUpsertCompensationRuleMutation,
  useUpsertGatewayConfigMutation,
  useUpsertMarketplaceChargeMutation,
  useUpsertNotificationTemplateMutation,
  useUpsertRefundRuleMutation,
  useUpsertReturnPolicyMutation,
} from '@/store/platformApi';
import { STAFF_ADMIN_ROLES } from '@/lib/rbac';
import { Badge } from '@/components/ui/Badge';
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
        <CardHeader title="Payment Gateways &amp; Checkout Methods" subtitle="Enable/disable gateways in Sandbox or Live mode (no secret exposure)" />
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
          <CardHeader title="Settlement Hold Release &amp; Batch Payouts" />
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
  const [reviewReturn] = useAdminReviewReturnMutation();
  const [inspectReturn] = useAdminInspectReturnMutation();
  const [executeRefund] = useAdminExecuteReturnRefundMutation();
  const [upsertPolicy] = useUpsertReturnPolicyMutation();

  const [windowDays, setWindowDays] = useState('7');
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [inspectResult, setInspectResult] = useState('ACCEPTED');
  const [inspectCondition, setInspectCondition] = useState('GOOD');
  const [msg, setMsg] = useState<string | null>(null);

  const q = queueQuery.data;

  return (
    <div className="space-y-6">
      {msg && <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">{msg}</div>}

      <Card>
        <CardHeader title="Global Return Window &amp; Eligibility Policy" />
        <CardBody className="flex flex-wrap gap-3 items-end">
          <Input label="Return Window (Days)" type="number" value={windowDays} onChange={(e) => setWindowDays(e.target.value)} />
          <Button onClick={() => void upsertPolicy({ scopeType: 'GLOBAL', returnWindowDays: Number(windowDays), isReturnable: true, replacementAllowed: true, exchangeAllowed: true }).unwrap().then(() => setMsg(`Global return window set to ${windowDays} days.`))}>
            Update Policy
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Returns, Reverse Pickup &amp; Warehouse Inspection Queue (${q?.returns?.length ?? 0})`} />
        <CardBody className="space-y-3">
          {(q?.returns ?? []).map((item) => {
            const r = item as { id: string; resolutionType: string; status: string; reason: string; requestedAmount: string; inspectionStatus?: string | null };
            return (
              <div key={r.id} className="rounded-md border border-[var(--border-hairline)] p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge tone="neutral">{r.resolutionType}</Badge>
                    <Badge tone={r.status === 'REFUNDED' ? 'emerald' : 'amber'}>{r.status}</Badge>
                    {r.inspectionStatus && <Badge tone="neutral">QC: {r.inspectionStatus}</Badge>}
                    <span className="ml-2 font-bold">{r.reason}</span>
                  </div>
                  <span className="font-bold">{formatNpr(r.requestedAmount)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void reviewReturn({ returnId: r.id, decision: 'PICKUP_SCHEDULED', reviewNote: 'Admin scheduled reverse pickup' }).unwrap().then(() => setMsg('Reverse pickup scheduled'))}>
                    Schedule Reverse Pickup
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setInspectId(r.id)}>
                    Record Warehouse Inspection
                  </Button>
                  <Button size="sm" onClick={() => void executeRefund({ returnId: r.id, reason: 'Admin refund approved' }).unwrap().then(() => setMsg('Refund executed cleanly.'))}>
                    Approve &amp; Execute Refund
                  </Button>
                </div>
                {inspectId === r.id && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-3 bg-slate-50 p-3 rounded border">
                    <select value={inspectResult} onChange={(e) => setInspectResult(e.target.value)} className="h-9 rounded border px-2">
                      <option value="ACCEPTED">QC ACCEPTED (Full Refund)</option>
                      <option value="DAMAGED">DAMAGED BY CUSTOMER</option>
                      <option value="WRONG_ITEM">WRONG ITEM RETURNED</option>
                      <option value="MISSING_ACCESSORIES">MISSING ACCESSORIES</option>
                    </select>
                    <Input label="Condition" value={inspectCondition} onChange={(e) => setInspectCondition(e.target.value)} />
                    <Button size="sm" onClick={() => void inspectReturn({ returnId: r.id, sku: 'QC-SKU', productCondition: inspectCondition, accessoriesPresent: true, packagingCondition: 'INTACT', result: inspectResult }).unwrap().then(() => { setInspectId(null); setMsg('Inspection saved.'); })}>
                      Submit Inspection Report
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardBody>
      </Card>
    </div>
  );
}

export function AdminDeliveryCompSection() {
  const appsQuery = useGetAdminPartnerApplicationsQuery();
  const rulesQuery = useGetAdminCompensationRulesQuery();
  const incentivesQuery = useGetAdminIncentivesQuery();
  const [reviewPartner] = useAdminReviewDeliveryPartnerMutation();
  const [upsertComp] = useUpsertCompensationRuleMutation();
  const [createIncentive] = useCreateIncentiveCampaignMutation();

  const [modelType, setModelType] = useState('HYBRID');
  const [planName, setPlanName] = useState('Standard 2026 Hybrid Plan');
  const [perDeliv, setPerDeliv] = useState('45');
  const [perKm, setPerKm] = useState('12');
  const [incName, setIncName] = useState('Weekly 50-Drop Bonus');
  const [incTarget, setIncTarget] = useState('50');
  const [incBonus, setIncBonus] = useState('1000');
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {msg && <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0049C9]">{msg}</div>}

      <Card>
        <CardHeader title={`Delivery Partner 7-Step KYC Queue (${appsQuery.data?.items?.length ?? 0})`} />
        <CardBody className="space-y-3">
          {(appsQuery.data?.items ?? []).map((app) => {
            const a = app as { _id: string; applicationId: string; userId: string; status: string; personalInfo?: { fullName?: string; mobile?: string } };
            return (
              <div key={a._id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] p-3 text-xs">
                <div>
                  <span className="font-bold">{a.personalInfo?.fullName || a.userId}</span> · <span className="font-mono">{a.applicationId}</span>
                  <Badge tone={a.status === 'APPROVED' || a.status === 'ACTIVE' ? 'emerald' : 'amber'}>{a.status}</Badge>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void reviewPartner({ partnerId: a._id, status: 'APPROVED' }).unwrap().then(() => setMsg(`Approved ${a.applicationId}`))}>
                    Approve Rider
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void reviewPartner({ partnerId: a._id, status: 'REJECTED', reason: 'Incomplete KYC' })}>
                    Reject
                  </Button>
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Delivery Partner Compensation Engine (Models A-G)" />
          <CardBody className="space-y-3 text-xs">
            <Input label="Rule Name" value={planName} onChange={(e) => setPlanName(e.target.value)} />
            <div className="grid grid-cols-3 gap-2">
              <select value={modelType} onChange={(e) => setModelType(e.target.value)} className="h-10 rounded border px-2">
                {['PER_DELIVERY', 'DISTANCE_BASED', 'BASE_PLUS_DISTANCE', 'FIXED_DAILY', 'FIXED_WEEKLY', 'FIXED_MONTHLY', 'HYBRID'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <Input label="Per Delivery" type="number" value={perDeliv} onChange={(e) => setPerDeliv(e.target.value)} />
              <Input label="Per Km" type="number" value={perKm} onChange={(e) => setPerKm(e.target.value)} />
            </div>
            <Button onClick={() => void upsertComp({ name: planName, modelType, perDeliveryAmount: Number(perDeliv), perKmRate: Number(perKm), baseAmount: 30 }).unwrap().then(() => setMsg('Compensation model activated.'))}>
              Save Active Salary / Pay Rule ({rulesQuery.data?.length ?? 0} total)
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Create Delivery Incentive / Bonus Campaign" />
          <CardBody className="space-y-3 text-xs">
            <Input label="Campaign Name" value={incName} onChange={(e) => setIncName(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Target Deliveries" type="number" value={incTarget} onChange={(e) => setIncTarget(e.target.value)} />
              <Input label="Bonus (NPR)" type="number" value={incBonus} onChange={(e) => setIncBonus(e.target.value)} />
            </div>
            <Button onClick={() => void createIncentive({ name: incName, incentiveType: 'WEEKLY', targetDeliveries: Number(incTarget), bonusAmount: Number(incBonus), startDate: '2026-12-01', endDate: '2026-12-31' }).unwrap().then(() => setMsg('Incentive campaign created.'))}>
              Launch Incentive ({incentivesQuery.data?.length ?? 0} active)
            </Button>
          </CardBody>
        </Card>
      </div>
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
        <CardHeader title="Configure Transparent Advertisement Pricing &amp; Surcharges" />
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
          <CardHeader title="Create &amp; Publish Legal / Platform Policy Version" />
          <CardBody className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <select value={polType} onChange={(e) => setPolType(e.target.value)} className="h-10 rounded border px-2">
                {['CUSTOMER_TERMS', 'SELLER_AGREEMENT', 'DELIVERY_PARTNER_AGREEMENT', 'RETURNS_REFUNDS_POLICY', 'PAYMENT_POLICY', 'ADVERTISEMENT_TERMS', 'PRIVACY_POLICY'].map((t) => (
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
          <CardHeader title="Published &amp; Draft Policies" />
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
                const errText =
                  (err as { data?: { message?: string } })?.data?.message ||
                  'Unable to provision Staff Admin account.';
                setMsg(errText);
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
          <CardHeader title="Staff Admin Role &amp; Suspension Management (RBAC)" subtitle="Update account roles (with immediate token invalidation) or suspend access" />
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
