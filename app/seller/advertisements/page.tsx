'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Award, Megaphone, Plus, ShieldAlert, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatNpr } from '@/lib/utils';
import {
  useGetSellerAdOverviewQuery,
  useTopUpAdBalanceMutation,
} from '@/store/platformApi';

export default function SellerAdvertisementsPage() {
  const overviewQuery = useGetSellerAdOverviewQuery();
  const [topUpBalance, { isLoading: toppingUp }] = useTopUpAdBalanceMutation();
  const [topUpAmt, setTopUpAmt] = useState('1000');
  const [paymentRef, setPaymentRef] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const overview = overviewQuery.data;
  const pricing = overview?.pricingRule;
  const campaigns = overview?.account?.campaigns ?? [];

  return (
    <SellerPortalShell
      title="Seller Advertisements &amp; Sponsored Campaigns"
      subtitle="Promote your products with transparent pricing, fraud-filtered click billing, and real-time ROI analytics"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/seller/banners">
            <Button variant="outline" size="sm">
              <Sparkles className="h-4 w-4 text-amber-600" /> Feature Product in Top Banner
            </Button>
          </Link>
          <Link href="/seller/advertisements/create">
            <Button variant="primary" size="sm">
              <Plus className="h-4 w-4" /> Create Campaign
            </Button>
          </Link>
        </div>
      }
    >
      {overviewQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="space-y-6">
          {msg && (
            <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-[#0049C9]">
              {msg}
            </div>
          )}

          {/* Ad Account KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--ink-secondary)]">Prepaid Ad Wallet</p>
                  <p className="text-xl font-extrabold text-[#0049C9] tabular-nums">
                    {formatNpr(overview?.account?.prepaidBalance ?? 0)}
                  </p>
                </div>
                <Wallet className="h-7 w-7 text-[#0049C9]" />
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--ink-secondary)]">Postpaid Due / Limit</p>
                  <p className="text-xl font-extrabold tabular-nums">
                    {formatNpr(overview?.account?.postpaidOutstanding ?? 0)}
                  </p>
                </div>
                <Award className="h-7 w-7 text-amber-600" />
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--ink-secondary)]">Total Ad Spend</p>
                  <p className="text-xl font-extrabold tabular-nums">
                    {formatNpr(overview?.account?.totalSpend ?? 0)}
                  </p>
                </div>
                <Megaphone className="h-7 w-7 text-[var(--ink-secondary)]" />
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--ink-secondary)]">Active Campaigns</p>
                  <p className="text-xl font-extrabold tabular-nums">
                    {campaigns.filter((c) => c.status === 'ACTIVE').length} / {campaigns.length}
                  </p>
                </div>
                <TrendingUp className="h-7 w-7 text-[var(--trust-emerald)]" />
              </CardBody>
            </Card>
          </div>

          {/* Prepaid Wallet Top-Up + Disclosed Rate Card */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Prepaid Ad Account Top-Up" subtitle="Funds campaigns seamlessly with no billing pauses" />
              <CardBody className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Top-Up Amount (NPR)"
                    type="number"
                    min={100}
                    value={topUpAmt}
                    onChange={(e) => setTopUpAmt(e.target.value)}
                  />
                  <Input
                    label="Payment Ref (Optional)"
                    placeholder="TXN-..."
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                  />
                </div>
                <Button
                  loading={toppingUp}
                  onClick={() => {
                    void topUpBalance({ amount: Number(topUpAmt), paymentRef: paymentRef || undefined })
                      .unwrap()
                      .then(() => {
                        setPaymentRef('');
                        setMsg(`Added ${formatNpr(topUpAmt)} to your prepaid Ad Wallet.`);
                      })
                      .catch((e) => setMsg((e as { data?: { message?: string } })?.data?.message || 'Top-up failed'));
                  }}
                >
                  Add Prepaid Ad Credits
                </Button>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Transparent Advertisement Rate Card"
                subtitle={pricing?.name || 'Platform Disclosed Fees & Taxes'}
                action={<ShieldAlert className="h-4 w-4 text-[#0049C9]" />}
              />
              <CardBody className="grid grid-cols-2 gap-2 text-xs">
                <div>Setup Fee: <strong>{formatNpr(pricing?.campaignCreateFee ?? 0)}</strong></div>
                <div>Creative Review: <strong>{formatNpr(pricing?.creativeReviewFee ?? 0)}</strong></div>
                <div>Homepage Slot/day: <strong>{formatNpr(pricing?.homepageSlotDailyFee ?? 500)}</strong></div>
                <div>Category Slot/day: <strong>{formatNpr(pricing?.categorySlotDailyFee ?? 250)}</strong></div>
                <div>Featured Fee: <strong>{formatNpr(pricing?.featuredListingFee ?? 300)}</strong></div>
                <div>Urgent Review: <strong>{formatNpr(pricing?.urgentApprovalFee ?? 0)}</strong></div>
                <div>Min CPC Bid: <strong>{formatNpr(pricing?.minCpcBid ?? 2)}</strong></div>
                <div>Applicable VAT: <strong>{pricing?.taxRatePct ?? 13}%</strong></div>
              </CardBody>
            </Card>
          </div>

          {/* Campaigns Table */}
          <Card>
            <CardHeader title="My Sponsored Campaigns &amp; Analytics" />
            <CardBody className="space-y-3">
              {campaigns.length === 0 ? (
                <p className="text-xs text-[var(--ink-secondary)]">
                  No campaigns yet. Click Create Campaign above to promote products on Search, Categories, or Homepage.
                </p>
              ) : (
                campaigns.map((camp) => {
                  const ctr =
                    camp.impressionsCount > 0
                      ? ((camp.validClicksCount / camp.impressionsCount) * 100).toFixed(2)
                      : '0.00';
                  return (
                    <div
                      key={camp.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[var(--border-hairline)] p-4 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm">{camp.name}</span>
                          <Badge tone={camp.status === 'ACTIVE' ? 'emerald' : camp.status === 'REJECTED' ? 'danger' : 'amber'}>
                            {camp.status}
                          </Badge>
                          <Badge tone="neutral">{camp.billingModel} · {camp.billingMode}</Badge>
                        </div>
                        <p className="mt-1 text-[var(--ink-secondary)]">
                          Placement: {camp.placement} · Budget: {formatNpr(camp.spentAmount)} / {formatNpr(camp.totalBudget)} ·
                          Extra Fees+Tax: {formatNpr(Number(camp.extraChargesTotal) + Number(camp.taxAmount))}
                        </p>
                        {camp.rejectionReason && (
                          <p className="mt-1 text-red-600 font-semibold">Reason: {camp.rejectionReason}</p>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-4 text-right tabular-nums">
                        <div><p className="text-[var(--ink-secondary)]">Impr</p><p className="font-bold">{camp.impressionsCount}</p></div>
                        <div><p className="text-[var(--ink-secondary)]">Clicks</p><p className="font-bold">{camp.validClicksCount}</p></div>
                        <div><p className="text-[var(--ink-secondary)]">CTR</p><p className="font-bold">{ctr}%</p></div>
                        <div><p className="text-[var(--ink-secondary)]">Sales</p><p className="font-bold text-[var(--trust-emerald)]">{formatNpr(camp.attributedRevenue)}</p></div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </SellerPortalShell>
  );
}
