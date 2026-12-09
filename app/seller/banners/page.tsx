'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Landmark,
  Monitor,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type {
  BannerListingRequestItem,
  BannerPaymentConfig,
  BannerPlacement,
  BannerPlatform,
  MarketplaceBannerItem,
} from '@/lib/types';
import { formatNpr } from '@/lib/utils';
import { useGetSellerProductsQuery, useGetSellerStoreQuery } from '@/store/sellerApi';

function SellerBannersContent() {
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get('productId') || '';
  const qc = useQueryClient();

  const storeQuery = useGetSellerStoreQuery();
  const sellerProductsQuery = useGetSellerProductsQuery({ approvalStatus: 'APPROVED' });

  const [platform, setPlatform] = useState<BannerPlatform>('WEBSITE');
  const [placement, setPlacement] = useState<BannerPlacement>('HOME_TOP');
  const [targetBannerId, setTargetBannerId] = useState<string>('');
  const [productId, setProductId] = useState<string>(initialProductId);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [paymentMethod, setPaymentMethod] = useState<'BANK_TRANSFER' | 'QR_TRANSFER'>('BANK_TRANSFER');
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState('');
  const [payerAccountName, setPayerAccountName] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [sellerNotes, setSellerNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const paymentConfigQuery = useQuery({
    queryKey: ['public-banner-payment-config', platform],
    queryFn: () =>
      apiRequest<BannerPaymentConfig>(
        `/catalog/public/banner-payment-config?platform=${platform}`,
        { skipAuth: true },
      ),
  });

  const liveBannersQuery = useQuery({
    queryKey: ['public-banners', platform, placement],
    queryFn: () =>
      apiRequest<MarketplaceBannerItem[]>(
        `/catalog/public/banners?platform=${platform}&placement=${placement}`,
        { skipAuth: true },
      ),
  });

  const myRequestsQuery = useQuery({
    queryKey: ['seller-banner-requests'],
    queryFn: () => apiRequest<BannerListingRequestItem[]>('/catalog/banners/requests/my'),
  });

  const approvedProducts = useMemo(
    () =>
      (sellerProductsQuery.data?.items ?? []).filter(
        (p) => p.approvalStatus === 'APPROVED' && p.vendorActive && p.isPublished,
      ),
    [sellerProductsQuery.data?.items],
  );

  const effectiveProductId =
    approvedProducts.find((p) => p._id === productId)?._id ?? approvedProducts[0]?._id ?? '';

  const bankAccounts = useMemo(
    () => (paymentConfigQuery.data?.bankAccounts ?? []).filter((b) => b.isActive !== false),
    [paymentConfigQuery.data?.bankAccounts],
  );
  const effectiveBankId =
    bankAccounts.find((b) => b.id === selectedBankId)?.id ??
    bankAccounts.find((b) => b.isPrimary)?.id ??
    bankAccounts[0]?.id ??
    '';
  const activeBank = bankAccounts.find((b) => b.id === effectiveBankId);

  const cfg = paymentConfigQuery.data;
  const durationDays = useMemo(() => {
    const startMs = new Date(startDate).getTime();
    const endMs = new Date(endDate).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 1;
    return Math.max(1, Math.ceil((endMs - startMs) / 86400_000));
  }, [startDate, endDate]);

  const dailyFee =
    placement === 'HOME_TOP'
      ? Number(cfg?.topBannerDailyFee ?? 1500)
      : Number(cfg?.dealsBannerDailyFee ?? 1000);
  const setupFee = Number(cfg?.listingSetupFee ?? 500);
  const taxPct = Number(cfg?.taxRatePct ?? 13);
  const subTotal = durationDays * dailyFee + setupFee;
  const computedTax = Math.round(((subTotal * taxPct) / 100 + Number.EPSILON) * 100) / 100;
  const totalPayable = Math.round((subTotal + computedTax + Number.EPSILON) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrMsg(null);

    if (!effectiveProductId) {
      setErrMsg('You must have at least one approved, active product to list in a banner.');
      return;
    }
    if (!effectiveBankId) {
      setErrMsg(`SuperAdmin has not added a receiving bank account for ${platform} banners yet.`);
      return;
    }
    if (!transactionRef.trim()) {
      setErrMsg('Enter the bank transfer UTR / transaction reference number.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/catalog/banners/requests', {
        method: 'POST',
        body: JSON.stringify({
          platform,
          placement,
          targetBannerId: targetBannerId || undefined,
          productId: effectiveProductId,
          storeName: storeQuery.data?.primaryStore?.shopName || undefined,
          startDate,
          endDate,
          paymentMethod,
          bankAccountId: effectiveBankId,
          transactionRef: transactionRef.trim(),
          payerAccountName: payerAccountName.trim() || undefined,
          paymentProofUrl: paymentProofUrl.trim() || undefined,
          sellerNotes: sellerNotes.trim() || undefined,
        }),
      });
      setTransactionRef('');
      setPaymentProofUrl('');
      setSellerNotes('');
      setFeedback(
        'Banner promotion request & payment submitted! SuperAdmin will verify your bank transfer and list your product live.',
      );
      await qc.invalidateQueries({ queryKey: ['seller-banner-requests'] });
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Unable to submit banner request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SellerPortalShell
      title="Top &amp; Deals Banner Promotion"
      subtitle="Feature your approved product in Website or Mobile App Hero Top Banners &amp; Deals Banners by paying SuperAdmin extra placement fees"
    >
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
            {feedback}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {errMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.25fr_0.95fr]">
          {/* Left Column: Selection & Schedule */}
          <Card>
            <CardHeader
              title="1. Select Platform, Banner Placement &amp; Product"
              subtitle="Choose where you want your product showcased across customer Website or Mobile App"
              action={<Sparkles className="h-4 w-4 text-[#0049C9]" />}
            />
            <CardBody className="space-y-4">
              {/* Platform Toggle */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
                  Target Platform *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'WEBSITE', label: 'Website Banner', Icon: Monitor },
                      { id: 'APP', label: 'Mobile App Banner', Icon: Smartphone },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = platform === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setPlatform(id);
                          setTargetBannerId('');
                          setSelectedBankId('');
                        }}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0049C9] bg-[#EBF1FD] text-[#0049C9]'
                            : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0049C9]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Placement + Target Slide */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                    Banner Placement *
                  </label>
                  <select
                    value={placement}
                    onChange={(e) => {
                      setPlacement(e.target.value as BannerPlacement);
                      setTargetBannerId('');
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                  >
                    <option value="HOME_TOP">
                      Top Hero Banner ({formatNpr(cfg?.topBannerDailyFee ?? 1500)}/day)
                    </option>
                    <option value="DEALS_BANNER">
                      Deals Banner ({formatNpr(cfg?.dealsBannerDailyFee ?? 1000)}/day)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                    Preferred Banner Slide (Optional)
                  </label>
                  <select
                    value={targetBannerId}
                    onChange={(e) => setTargetBannerId(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                  >
                    <option value="">First Available Active Banner</option>
                    {(liveBannersQuery.data ?? []).map((b) => (
                      <option key={b._id} value={b._id}>
                        #{b.displayOrder + 1} — {b.headline} ({b.featuredProducts.length} listed)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Seller Product Selection */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
                  Select Approved Product to List in Banner *
                </label>
                {sellerProductsQuery.isLoading ? (
                  <Skeleton className="h-16 w-full" />
                ) : approvedProducts.length === 0 ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                    You do not have any approved, published products yet. Submit a product first and wait for admin approval.
                  </div>
                ) : (
                  <select
                    value={effectiveProductId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs font-semibold"
                  >
                    {approvedProducts.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.sku}) — {formatNpr(p.discountPrice ?? p.basePrice)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Dates */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Campaign Start Date *"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
                <Input
                  label="Campaign End Date *"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>

              {/* Payment Proof Inputs */}
              <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                  Payment Transfer Proof to SuperAdmin
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as 'BANK_TRANSFER' | 'QR_TRANSFER')
                      }
                      className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                    >
                      <option value="BANK_TRANSFER">Direct Bank Transfer / IPS / NEFT</option>
                      <option value="QR_TRANSFER">SuperAdmin Bank QR Scan</option>
                    </select>
                  </div>
                  <Input
                    label="Transaction Reference / UTR *"
                    required
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="e.g. TXN202612098811"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 items-start">
                  <Input
                    label="Payer Account / Sender Name"
                    value={payerAccountName}
                    onChange={(e) => setPayerAccountName(e.target.value)}
                    placeholder="Sender bank account title"
                  />
                  <ImageUploadField
                    label="Payment Screenshot (Optional)"
                    value={paymentProofUrl}
                    onChange={setPaymentProofUrl}
                    subFolder="banner-payments"
                  />
                </div>
                <Input
                  label="Remarks for SuperAdmin (Optional)"
                  value={sellerNotes}
                  onChange={(e) => setSellerNotes(e.target.value)}
                  placeholder="Preferred showcase slot or note..."
                />
              </div>
            </CardBody>
          </Card>

          {/* Right Column: Extra Charges + SuperAdmin Bank Accounts */}
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="2. Extra Charge Summary"
                subtitle={`${platform} · ${placement === 'HOME_TOP' ? 'Top Banner' : 'Deals Banner'}`}
              />
              <CardBody className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#475569]">
                    Banner Daily Rate ({durationDays} day(s) × {formatNpr(dailyFee)})
                  </span>
                  <span className="font-bold tabular-nums">{formatNpr(durationDays * dailyFee)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Extra Banner Listing Charge</span>
                  <span className="font-bold tabular-nums">{formatNpr(setupFee)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">VAT / Tax ({taxPct}%)</span>
                  <span className="font-bold tabular-nums">{formatNpr(computedTax)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E2E8F0] pt-2.5 text-sm font-extrabold text-[#0049C9]">
                  <span>Total Payable to SuperAdmin</span>
                  <span className="tabular-nums">{formatNpr(totalPayable)}</span>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="3. SuperAdmin Receiving Bank Account"
                subtitle={cfg?.paymentInstructions || 'Transfer exact total above before submitting'}
                action={<Landmark className="h-4 w-4 text-[#0049C9]" />}
              />
              <CardBody className="space-y-3 text-xs">
                {paymentConfigQuery.isLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : bankAccounts.length === 0 ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                    SuperAdmin has not added a receiving bank account for {platform} banner payments yet. Please try again later.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {bankAccounts.map((acc) => {
                      const picked = effectiveBankId === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedBankId(acc.id)}
                          className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                            picked
                              ? 'border-[#0049C9] bg-[#EBF1FD]'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0049C9]/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-extrabold text-[#0F172A]">{acc.bankName}</span>
                                {acc.isPrimary && <Badge tone="blue">Primary</Badge>}
                              </div>
                              <p className="font-semibold text-[#334155]">
                                A/C Title: {acc.accountHolderName}
                              </p>
                              <p className="font-mono font-bold text-[#0049C9]">
                                A/C No: {acc.accountNumber}
                              </p>
                              <p className="text-[#64748B]">
                                Branch/IFSC: {acc.branchOrIfsc}
                                {acc.walletId ? ` · Wallet: ${acc.walletId}` : ''}
                              </p>
                              {acc.notes && <p className="text-[11px] text-[#475569]">{acc.notes}</p>}
                            </div>
                            {picked && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0049C9]" />}
                          </div>
                        </button>
                      );
                    })}

                    {activeBank?.qrImageUrl && (
                      <div className="flex flex-col items-center rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <p className="mb-2 text-[11px] font-bold text-[#334155]">
                          Scan SuperAdmin Payment QR ({activeBank.bankName})
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeBank.qrImageUrl}
                          alt="SuperAdmin Payment QR"
                          className="h-40 w-40 rounded-lg border border-[#E2E8F0] object-contain p-1"
                        />
                      </div>
                    )}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  loading={submitting}
                  disabled={!effectiveProductId || !effectiveBankId}
                >
                  Submit Payment &amp; Banner Listing Request ({formatNpr(totalPayable)})
                </Button>
              </CardBody>
            </Card>
          </div>
        </form>

        {/* My Banner Requests History */}
        <Card>
          <CardHeader
            title={`My Banner Promotion Requests (${myRequestsQuery.data?.length ?? 0})`}
            subtitle="Track SuperAdmin payment verification and live slot placement"
          />
          <CardBody className="space-y-3 text-xs">
            {(myRequestsQuery.data ?? []).length === 0 ? (
              <p className="text-[#64748B]">You have not submitted any top banner listing requests yet.</p>
            ) : (
              (myRequestsQuery.data ?? []).map((r) => (
                <div
                  key={r._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                >
                  <div className="flex items-center gap-3">
                    {r.productImageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={r.productImageUrl}
                        alt={r.productName}
                        className="h-12 w-12 rounded-lg border border-[#E2E8F0] bg-white object-cover"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-[#0F172A]">{r.productName}</span>
                        <Badge tone="blue">{r.platform}</Badge>
                        <Badge tone="neutral">
                          {r.placement === 'HOME_TOP' ? 'Top Banner' : 'Deals Banner'}
                        </Badge>
                        <Badge
                          tone={
                            r.status === 'APPROVED_LISTED'
                              ? 'emerald'
                              : r.status === 'REJECTED'
                                ? 'danger'
                                : 'amber'
                          }
                        >
                          {r.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[#475569]">
                        Paid <strong className="text-[#0049C9]">{formatNpr(r.totalAmount)}</strong> ({r.durationDays}d) · Ref:{' '}
                        <span className="font-mono font-bold">{r.transactionRef}</span> · {r.bankAccountSummary}
                      </p>
                      {r.adminReviewNote && (
                        <p className="text-[11px] text-[#64748B]">
                          Admin Note: {r.adminReviewNote}
                          {r.assignedSlotIndex !== null && r.assignedSlotIndex !== undefined
                            ? ` (Slot #${r.assignedSlotIndex + 1})`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  {r.paymentProofUrl && (
                    <a
                      href={r.paymentProofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#0049C9] hover:underline"
                    >
                      Receipt <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </SellerPortalShell>
  );
}

export default function SellerBannersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs">Loading Banner Promotion Portal...</div>}>
      <SellerBannersContent />
    </Suspense>
  );
}
