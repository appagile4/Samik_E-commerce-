'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Megaphone } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { formatNpr } from '@/lib/utils';
import {
  useCreateSellerAdCampaignMutation,
  useGetActiveAdPricingQuery,
} from '@/store/platformApi';
import { useGetSellerProductsQuery } from '@/store/sellerApi';

export default function CreateSellerAdCampaignPage() {
  const router = useRouter();
  const pricingQuery = useGetActiveAdPricingQuery();
  const productsQuery = useGetSellerProductsQuery({});
  const [createCampaign, { isLoading }] = useCreateSellerAdCampaignMutation();

  const [name, setName] = useState('');
  const [adType, setAdType] = useState('SPONSORED_PRODUCT');
  const [billingModel, setBillingModel] = useState<'CPC' | 'CPM' | 'FIXED_SLOT' | 'FEATURED'>('CPC');
  const [billingMode, setBillingMode] = useState<'PREPAID' | 'POSTPAID'>('PREPAID');
  const [placement, setPlacement] = useState('SEARCH');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [keywordsText, setKeywordsText] = useState('');
  const [dailyBudget, setDailyBudget] = useState('500');
  const [totalBudget, setTotalBudget] = useState('3500');
  const [bidAmount, setBidAmount] = useState('5');
  const [startDate, setStartDate] = useState('2026-12-09');
  const [endDate, setEndDate] = useState('2026-12-16');
  const [urgentApproval, setUrgentApproval] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const pricing = pricingQuery.data;
  const days = Math.max(
    1,
    Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400_000) || 1,
  );
  const baseSetup =
    Number(pricing?.campaignCreateFee ?? 0) + Number(pricing?.creativeReviewFee ?? 0);
  const slotFee =
    billingModel === 'FIXED_SLOT'
      ? (placement === 'HOMEPAGE'
          ? Number(pricing?.homepageSlotDailyFee ?? 500)
          : Number(pricing?.categorySlotDailyFee ?? 250)) * days
      : billingModel === 'FEATURED'
        ? Number(pricing?.featuredListingFee ?? 300)
        : 0;
  const urgentFee = urgentApproval ? Number(pricing?.urgentApprovalFee ?? 0) : 0;
  const extraCharges = baseSetup + slotFee + urgentFee;
  const vatAmount = ((Number(totalBudget || 0) + extraCharges) * Number(pricing?.taxRatePct ?? 13)) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      await createCampaign({
        name,
        adType,
        billingModel,
        billingMode,
        placement,
        productIds: selectedProductIds,
        targetKeywords: keywordsText.split(',').map((s) => s.trim()).filter(Boolean),
        dailyBudget: Number(dailyBudget),
        totalBudget: Number(totalBudget),
        bidAmount: Number(bidAmount),
        startDate,
        endDate,
        urgentApproval,
      }).unwrap();
      router.push('/seller/advertisements');
    } catch (err) {
      setErrMsg((err as { data?: { message?: string } })?.data?.message || 'Unable to submit campaign');
    }
  };

  return (
    <SellerPortalShell
      title="Create Sponsored Advertisement Campaign"
      subtitle="Choose products, placement, bid strategy &amp; review transparent platform fees before submitting"
    >
      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader title="Campaign Details &amp; Targeting" action={<Megaphone className="h-4 w-4 text-[#0049C9]" />} />
          <CardBody className="space-y-4">
            {errMsg && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-semibold">
                {errMsg}
              </div>
            )}

            <Input label="Campaign Name" placeholder="Dashain Electronics Boost" value={name} onChange={(e) => setName(e.target.value)} required />

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Ad Format</label>
                <select value={adType} onChange={(e) => setAdType(e.target.value)} className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs">
                  <option value="SPONSORED_PRODUCT">Sponsored Product</option>
                  <option value="SPONSORED_SEARCH">Sponsored Search</option>
                  <option value="CATEGORY_BANNER">Category Banner</option>
                  <option value="HOMEPAGE_BANNER">Homepage Banner</option>
                  <option value="FEATURED">Featured Store</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Pricing Model</label>
                <select value={billingModel} onChange={(e) => setBillingModel(e.target.value as 'CPC')} className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs">
                  <option value="CPC">Cost Per Click (CPC)</option>
                  <option value="CPM">Cost Per 1K Impr (CPM)</option>
                  <option value="FIXED_SLOT">Fixed Daily Slot</option>
                  <option value="FEATURED">Featured Listing</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Billing Mode</label>
                <select value={billingMode} onChange={(e) => setBillingMode(e.target.value as 'PREPAID')} className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs">
                  <option value="PREPAID">Prepaid Ad Wallet</option>
                  <option value="POSTPAID">Postpaid Credit Line</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Placement</label>
                <select value={placement} onChange={(e) => setPlacement(e.target.value)} className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs">
                  <option value="SEARCH">Search Results</option>
                  <option value="CATEGORY">Category Grid</option>
                  <option value="HOMEPAGE">Homepage Featured</option>
                  <option value="PRODUCT_DETAIL">Product Recommendations</option>
                </select>
              </div>
              <Input label="Daily Budget (NPR)" type="number" min={10} value={dailyBudget} onChange={(e) => setDailyBudget(e.target.value)} required />
              <Input label="Total Budget (NPR)" type="number" min={10} value={totalBudget} onChange={(e) => setTotalBudget(e.target.value)} required />
              <Input label="Bid Amount (NPR)" type="number" min={0} value={bidAmount} onChange={(e) => setBidAmount(e.target.value)} required />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              <Input label="End Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>

            <Input
              label="Target Search Keywords (comma separated)"
              placeholder="smartphone, earbuds, laptop"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
            />

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">
                Select Products to Advertise ({selectedProductIds.length} chosen)
              </label>
              <div className="max-h-40 overflow-y-auto rounded-md border border-[var(--border-hairline)] p-2 space-y-1">
                {(productsQuery.data?.items ?? []).map((p) => {
                  const checked = selectedProductIds.includes(p._id);
                  return (
                    <label key={p._id} className="flex items-center gap-2 text-xs p-1 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedProductIds((prev) =>
                            e.target.checked ? [...prev, p._id] : prev.filter((id) => id !== p._id),
                          )
                        }
                      />
                      <span className="font-medium truncate">{p.name}</span>
                      <span className="ml-auto font-mono text-[11px] text-[var(--ink-secondary)]">
                        {formatNpr(p.basePrice ?? 0)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={urgentApproval} onChange={(e) => setUrgentApproval(e.target.checked)} />
              <span>Request Priority Expedited Review (+{formatNpr(pricing?.urgentApprovalFee ?? 0)})</span>
            </label>
          </CardBody>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Upfront Cost &amp; Fee Transparency" subtitle="Calculated from Admin Pricing Rules" />
          <CardBody className="space-y-3 text-xs">
            <div className="flex justify-between"><span>Campaign Budget Allocation ({days} day(s))</span><strong>{formatNpr(totalBudget)}</strong></div>
            <div className="flex justify-between"><span>Campaign Setup + Creative Review</span><strong>{formatNpr(baseSetup)}</strong></div>
            <div className="flex justify-between"><span>Slot / Featured Placement Surcharge</span><strong>{formatNpr(slotFee)}</strong></div>
            <div className="flex justify-between"><span>Priority Urgent Review Fee</span><strong>{formatNpr(urgentFee)}</strong></div>
            <div className="flex justify-between"><span>Estimated VAT ({pricing?.taxRatePct ?? 13}%)</span><strong>{formatNpr(vatAmount)}</strong></div>
            <div className="border-t border-[var(--border-hairline)] pt-3 flex justify-between text-sm font-extrabold text-[#0049C9]">
              <span>Estimated Total Commitment</span>
              <span>{formatNpr(Number(totalBudget || 0) + extraCharges + vatAmount)}</span>
            </div>
            <Button type="submit" fullWidth size="lg" loading={isLoading}>
              <CheckCircle2 className="h-4 w-4" /> Submit Campaign for Approval
            </Button>
          </CardBody>
        </Card>
      </form>
    </SellerPortalShell>
  );
}
