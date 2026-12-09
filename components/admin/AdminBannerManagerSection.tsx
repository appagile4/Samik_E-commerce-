'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Banknote,
  Building2,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Landmark,
  Layers,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type {
  BannerListingRequestItem,
  BannerPaymentConfig,
  BannerPlacement,
  BannerPlatform,
  BannerTargetType,
  MarketplaceBannerItem,
  ProductItem,
  SuperAdminBankAccount,
} from '@/lib/types';
import { formatNpr } from '@/lib/utils';

type ManagerSubTab = 'BANNERS' | 'REQUESTS' | 'PAYMENTS';

const GRADIENT_PRESETS = [
  { label: 'Royal Blue', from: '#002266', to: '#005BE8', accent: '#FFEA05' },
  { label: 'Ocean Cobalt', from: '#0B4CD4', to: '#1662F0', accent: '#FFD400' },
  { label: 'Midnight Navy', from: '#0F172A', to: '#1253D4', accent: '#FFD400' },
  { label: 'Emerald Promo', from: '#065F46', to: '#0D9488', accent: '#FDE047' },
  { label: 'Crimson Flash', from: '#991B1B', to: '#E11D48', accent: '#FEF08A' },
];

export function AdminBannerManagerSection({ platform }: { platform: BannerPlatform }) {
  const qc = useQueryClient();
  const isWebsite = platform === 'WEBSITE';

  const [subTab, setSubTab] = useState<ManagerSubTab>('BANNERS');
  const [placementFilter, setPlacementFilter] = useState<'ALL' | BannerPlacement>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Banner Editor Form State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [sheetErrMsg, setSheetErrMsg] = useState<string | null>(null);
  const [placement, setPlacement] = useState<BannerPlacement>('HOME_TOP');
  const [eyebrow, setEyebrow] = useState('THE BIG SHOPPING FESTIVAL');
  const [headline, setHeadline] = useState('Up to 60% OFF on Top Brands');
  const [subline, setSubline] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Shop Now');
  const [ctaHref, setCtaHref] = useState('/products?sort=popular');
  const [targetType, setTargetType] = useState<BannerTargetType>('DEALS');
  const [badgeLeft, setBadgeLeft] = useState('Featured');
  const [badgeRight, setBadgeRight] = useState('Top Picks');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [gradientFrom, setGradientFrom] = useState('#002266');
  const [gradientTo, setGradientTo] = useState('#005BE8');
  const [accentColor, setAccentColor] = useState('#FFEA05');
  const [countdownEndsAt, setCountdownEndsAt] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [selectedProducts, setSelectedProducts] = useState<ProductItem[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [savingBanner, setSavingBanner] = useState(false);
  const [busyBannerId, setBusyBannerId] = useState<string | null>(null);

  // Approval Review Modal / State
  const [slotChoiceByReq, setSlotChoiceByReq] = useState<Record<string, string>>({});
  const [bannerChoiceByReq, setBannerChoiceByReq] = useState<Record<string, string>>({});
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);

  // Payment Pricing State
  const [pricingDraft, setPricingDraft] = useState<{
    loadedForPlatform: string | null;
    topBannerDailyFee: string;
    dealsBannerDailyFee: string;
    listingSetupFee: string;
    taxRatePct: string;
    maxProductsPerBanner: string;
    paymentInstructions: string;
  }>({
    loadedForPlatform: null,
    topBannerDailyFee: '1500',
    dealsBannerDailyFee: '1000',
    listingSetupFee: '500',
    taxRatePct: '13',
    maxProductsPerBanner: '3',
    paymentInstructions: '',
  });
  const [savingPricing, setSavingPricing] = useState(false);

  // Bank Account Form State
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [branchOrIfsc, setBranchOrIfsc] = useState('');
  const [swiftCode, setSwiftCode] = useState('');
  const [walletId, setWalletId] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [bankNotes, setBankNotes] = useState('');
  const [bankPrimary, setBankPrimary] = useState(true);
  const [bankActive, setBankActive] = useState(true);
  const [savingBank, setSavingBank] = useState(false);
  const [busyBankId, setBusyBankId] = useState<string | null>(null);

  const bannersQuery = useQuery({
    queryKey: ['admin-banners', platform, placementFilter],
    queryFn: () => {
      const qs = new URLSearchParams({ platform });
      if (placementFilter !== 'ALL') qs.set('placement', placementFilter);
      return apiRequest<MarketplaceBannerItem[]>(`/catalog/banners/admin?${qs.toString()}`);
    },
  });

  const allPlatformBannersQuery = useQuery({
    queryKey: ['admin-banners-all-platform', platform],
    queryFn: () => apiRequest<MarketplaceBannerItem[]>(`/catalog/banners/admin?platform=${platform}`),
  });

  const paymentConfigQuery = useQuery({
    queryKey: ['admin-banner-payment-config', platform],
    queryFn: () =>
      apiRequest<{
        config: BannerPaymentConfig;
        summary: {
          verifiedRevenue: number;
          approvedCount: number;
          pendingAmount: number;
          pendingCount: number;
          rejectedCount: number;
        };
      }>(`/catalog/banners/payment-config?platform=${platform}`),
  });

  const requestsQuery = useQuery({
    queryKey: ['admin-banner-requests', platform],
    queryFn: () =>
      apiRequest<{
        items: BannerListingRequestItem[];
        countsByStatus: Record<string, number>;
      }>(`/catalog/banners/requests/admin?platform=${platform}`),
  });

  const productSearchQuery = useQuery({
    queryKey: ['admin-banner-product-picker', productSearch],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(
        `/admin/products?approvalStatus=APPROVED&limit=30&search=${encodeURIComponent(productSearch.trim())}`,
      ),
    enabled: editorOpen,
  });

  const effectivePricing = useMemo(() => {
    const cfg = paymentConfigQuery.data?.config;
    if (cfg && pricingDraft.loadedForPlatform !== platform) {
      return {
        topBannerDailyFee: String(cfg.topBannerDailyFee ?? 1500),
        dealsBannerDailyFee: String(cfg.dealsBannerDailyFee ?? 1000),
        listingSetupFee: String(cfg.listingSetupFee ?? 500),
        taxRatePct: String(cfg.taxRatePct ?? 13),
        maxProductsPerBanner: String(cfg.maxProductsPerBanner ?? 3),
        paymentInstructions: cfg.paymentInstructions ?? '',
      };
    }
    return pricingDraft;
  }, [paymentConfigQuery.data?.config, pricingDraft, platform]);

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-banners', platform] }),
      qc.invalidateQueries({ queryKey: ['admin-banners-all-platform', platform] }),
      qc.invalidateQueries({ queryKey: ['admin-banner-payment-config', platform] }),
      qc.invalidateQueries({ queryKey: ['admin-banner-requests', platform] }),
      qc.invalidateQueries({ queryKey: ['public-banners'] }),
    ]);
  };

  const openCreateBanner = (defaultPlacement: BannerPlacement = 'HOME_TOP') => {
    setErrMsg(null);
    setFeedback(null);
    setSheetErrMsg(null);
    setEditingBannerId(null);
    setPlacement(defaultPlacement);
    setEyebrow(
      defaultPlacement === 'HOME_TOP' ? 'NEW SEASONAL SPOTLIGHT' : 'FLASH DEALS · LIMITED TIME',
    );
    setHeadline(
      defaultPlacement === 'HOME_TOP' ? 'Top Trending Marketplace Picks' : 'Up to 50% OFF Flash Deals',
    );
    setSubline('Curated products from verified Nepal sellers');
    setCtaLabel(defaultPlacement === 'DEALS_BANNER' ? 'Explore Deals' : 'Shop Now');
    setCtaHref(defaultPlacement === 'DEALS_BANNER' ? '/deals' : '/products?sort=popular');
    setTargetType(defaultPlacement === 'DEALS_BANNER' ? 'DEALS' : 'PRODUCTS');
    setBadgeLeft('Featured');
    setBadgeRight('Top Picks');
    setBannerImageUrl('');
    setGradientFrom('#002266');
    setGradientTo('#005BE8');
    setAccentColor('#FFEA05');
    setCountdownEndsAt('');
    setDisplayOrder(String((allPlatformBannersQuery.data ?? []).filter((b) => b.placement === defaultPlacement).length));
    setIsActive(true);
    setSelectedProducts([]);
    setEditorOpen(true);
  };

  const openEditBanner = (b: MarketplaceBannerItem) => {
    setErrMsg(null);
    setFeedback(null);
    setSheetErrMsg(null);
    setEditingBannerId(b._id);
    setPlacement(b.placement);
    setEyebrow(b.eyebrow);
    setHeadline(b.headline);
    setSubline(b.subline || '');
    setCtaLabel(b.ctaLabel || 'Shop Now');
    setCtaHref(b.ctaHref || '/products');
    setTargetType(b.targetType || 'PRODUCTS');
    setBadgeLeft(b.badgeLeft || 'Featured');
    setBadgeRight(b.badgeRight || 'Top Picks');
    setBannerImageUrl(b.bannerImageUrl || '');
    setGradientFrom(b.gradientFrom || '#002266');
    setGradientTo(b.gradientTo || '#005BE8');
    setAccentColor(b.accentColor || '#FFEA05');
    setCountdownEndsAt(
      b.countdownEndsAt ? new Date(b.countdownEndsAt).toISOString().slice(0, 16) : '',
    );
    setDisplayOrder(String(b.displayOrder ?? 0));
    setIsActive(b.isActive !== false);
    setSelectedProducts(b.featuredProducts ?? []);
    setEditorOpen(true);
  };

  const handleToggleProductInBanner = (prod: ProductItem) => {
    setSelectedProducts((prev) => {
      if (prev.some((p) => p._id === prod._id)) {
        return prev.filter((p) => p._id !== prod._id);
      }
      return [...prev, prod];
    });
  };

  const handleMoveSelectedProduct = (idx: number, dir: -1 | 1) => {
    setSelectedProducts((prev) => {
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
  };

  const handleDiscardBannerEditor = () => {
    setEditorOpen(false);
    setEditingBannerId(null);
    setSheetErrMsg(null);
  };

  const handleSaveBanner = async () => {
    setSheetErrMsg(null);
    setErrMsg(null);
    setFeedback(null);
    if (!eyebrow.trim() || !headline.trim()) {
      setSheetErrMsg('Eyebrow Tag and Main Headline are required.');
      return;
    }
    setSavingBanner(true);
    try {
      const payload = {
        platform,
        placement,
        eyebrow: eyebrow.trim(),
        headline: headline.trim(),
        subline: subline.trim(),
        ctaLabel: ctaLabel.trim() || 'Shop Now',
        ctaHref: ctaHref.trim() || '/products',
        targetType,
        badgeLeft: badgeLeft.trim(),
        badgeRight: badgeRight.trim(),
        bannerImageUrl: bannerImageUrl.trim() || null,
        gradientFrom: gradientFrom.trim() || '#002266',
        gradientTo: gradientTo.trim() || '#005BE8',
        accentColor: accentColor.trim() || '#FFEA05',
        countdownEndsAt: countdownEndsAt.trim()
          ? new Date(countdownEndsAt.trim()).toISOString()
          : null,
        featuredProductIds: selectedProducts.map((p) => p._id),
        displayOrder: Number(displayOrder || 0),
        isActive,
      };

      if (editingBannerId) {
        await apiRequest(`/catalog/banners/${editingBannerId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(`${isWebsite ? 'Website' : 'App'} banner updated with ${selectedProducts.length} featured product(s).`);
      } else {
        await apiRequest('/catalog/banners', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback(`New ${isWebsite ? 'Website' : 'App'} banner added.`);
      }
      setEditorOpen(false);
      setEditingBannerId(null);
      await invalidateAll();
    } catch (err) {
      setSheetErrMsg(err instanceof ApiClientError ? err.message : 'Failed to save banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleToggleBannerActive = async (b: MarketplaceBannerItem) => {
    setBusyBannerId(b._id);
    setErrMsg(null);
    try {
      await apiRequest(`/catalog/banners/${b._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !b.isActive }),
      });
      await invalidateAll();
      setFeedback(`Banner "${b.headline}" ${!b.isActive ? 'activated' : 'paused'}.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not toggle banner.');
    } finally {
      setBusyBannerId(null);
    }
  };

  const handleDeleteBanner = async (b: MarketplaceBannerItem) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete banner "${b.headline}"?`)
    ) {
      return;
    }
    setBusyBannerId(b._id);
    setErrMsg(null);
    try {
      await apiRequest(`/catalog/banners/${b._id}`, { method: 'DELETE' });
      await invalidateAll();
      setFeedback(`Banner "${b.headline}" deleted.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not delete banner.');
    } finally {
      setBusyBannerId(null);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setFeedback(null);
    setSavingPricing(true);
    try {
      await apiRequest('/catalog/banners/payment-config', {
        method: 'PUT',
        body: JSON.stringify({
          platform,
          topBannerDailyFee: Number(effectivePricing.topBannerDailyFee || 0),
          dealsBannerDailyFee: Number(effectivePricing.dealsBannerDailyFee || 0),
          listingSetupFee: Number(effectivePricing.listingSetupFee || 0),
          taxRatePct: Number(effectivePricing.taxRatePct || 0),
          maxProductsPerBanner: Number(effectivePricing.maxProductsPerBanner || 3),
          paymentInstructions: effectivePricing.paymentInstructions,
        }),
      });
      await invalidateAll();
      setFeedback(`${isWebsite ? 'Website' : 'App'} banner pricing & fee rules saved.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not update payment pricing.');
    } finally {
      setSavingPricing(false);
    }
  };

  const resetBankForm = () => {
    setEditingBankId(null);
    setBankHolderName('');
    setBankName('');
    setAccountNumber('');
    setBranchOrIfsc('');
    setSwiftCode('');
    setWalletId('');
    setQrImageUrl('');
    setBankNotes('');
    setBankPrimary(false);
    setBankActive(true);
  };

  const startEditBank = (acc: SuperAdminBankAccount) => {
    setEditingBankId(acc.id);
    setBankHolderName(acc.accountHolderName);
    setBankName(acc.bankName);
    setAccountNumber(acc.accountNumber);
    setBranchOrIfsc(acc.branchOrIfsc);
    setSwiftCode(acc.swiftCode || '');
    setWalletId(acc.walletId || '');
    setQrImageUrl(acc.qrImageUrl || '');
    setBankNotes(acc.notes || '');
    setBankPrimary(acc.isPrimary);
    setBankActive(acc.isActive);
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setFeedback(null);
    setSavingBank(true);
    try {
      const payload = {
        platform,
        accountHolderName: bankHolderName.trim(),
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        branchOrIfsc: branchOrIfsc.trim(),
        swiftCode: swiftCode.trim() || undefined,
        walletId: walletId.trim() || undefined,
        qrImageUrl: qrImageUrl.trim() || undefined,
        notes: bankNotes.trim() || undefined,
        isPrimary: bankPrimary,
        isActive: bankActive,
      };
      if (editingBankId) {
        await apiRequest(`/catalog/banners/payment-config/banks/${editingBankId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(`Updated bank account ${payload.bankName}.`);
      } else {
        await apiRequest('/catalog/banners/payment-config/banks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback(`Added SuperAdmin bank account (${payload.bankName}) for ${platform} banners.`);
      }
      resetBankForm();
      await invalidateAll();
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not save bank account.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleDeleteBank = async (bankId: string, bName: string) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Remove bank account "${bName}"?`)
    ) {
      return;
    }
    setBusyBankId(bankId);
    setErrMsg(null);
    try {
      await apiRequest(`/catalog/banners/payment-config/banks/${bankId}?platform=${platform}`, {
        method: 'DELETE',
      });
      await invalidateAll();
      setFeedback(`Removed bank account "${bName}".`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to delete bank.');
    } finally {
      setBusyBankId(null);
    }
  };

  const handleReviewRequest = async (
    reqItem: BannerListingRequestItem,
    decision: 'APPROVED_LISTED' | 'REJECTED',
  ) => {
    setReviewingReqId(reqItem._id);
    setErrMsg(null);
    setFeedback(null);
    try {
      const rawSlot = slotChoiceByReq[reqItem._id];
      const slotIndex = rawSlot !== undefined && rawSlot !== '' ? Number(rawSlot) : 0;
      const targetBannerId =
        bannerChoiceByReq[reqItem._id] || reqItem.targetBannerId || undefined;
      const reason =
        decision === 'REJECTED' && typeof window !== 'undefined'
          ? window.prompt('Reason for rejecting banner payment/listing:') ||
            'Payment proof could not be verified'
          : undefined;

      await apiRequest(`/catalog/banners/requests/${reqItem._id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          targetBannerId,
          slotIndex: decision === 'APPROVED_LISTED' ? slotIndex : undefined,
          reviewNote: reason,
        }),
      });
      await invalidateAll();
      setFeedback(
        decision === 'APPROVED_LISTED'
          ? `Payment verified! "${reqItem.productName}" is now listed live in ${platform} Slot #${slotIndex + 1}.`
          : `Request for "${reqItem.productName}" rejected.`,
      );
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to process review.');
    } finally {
      setReviewingReqId(null);
    }
  };

  const pendingReqCount =
    requestsQuery.data?.countsByStatus?.PENDING_PAYMENT_VERIFICATION ?? 0;
  const bankAccounts = paymentConfigQuery.data?.config?.bankAccounts ?? [];
  const summary = paymentConfigQuery.data?.summary;

  return (
    <div className="space-y-6">
      {/* Platform Header Strip & Internal Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EBF1FD] text-[#0049C9]">
            {isWebsite ? <Monitor className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              {isWebsite ? 'Website Banner & Payment Management' : 'Mobile App Banner & Payment Management'}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isWebsite
                ? 'Edit the 3 listed Top Banner products, add Website Hero/Deals banners, and manage SuperAdmin Bank accounts for Seller payments.'
                : 'Manage App Home Top Banner products & slides, dynamic App Deals banners, and SuperAdmin Bank accounts for Seller payments.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={subTab === 'BANNERS' ? 'primary' : 'outline'}
            onClick={() => setSubTab('BANNERS')}
          >
            <Layers className="h-3.5 w-3.5" /> Banners &amp; 3 Products ({bannersQuery.data?.length ?? 0})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'REQUESTS' ? 'primary' : 'outline'}
            onClick={() => setSubTab('REQUESTS')}
          >
            <Sparkles className="h-3.5 w-3.5" /> Seller Requests{' '}
            {pendingReqCount > 0 ? `(${pendingReqCount})` : ''}
          </Button>
          <Button
            size="sm"
            variant={subTab === 'PAYMENTS' ? 'primary' : 'outline'}
            onClick={() => setSubTab('PAYMENTS')}
          >
            <Landmark className="h-3.5 w-3.5" /> Bank &amp; Payment System ({bankAccounts.length})
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
          {feedback}
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {errMsg}
        </div>
      )}

      {/* SUB-TAB 1: BANNERS & FEATURED PRODUCTS */}
      {subTab === 'BANNERS' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'ALL', label: 'All Placements' },
                  { id: 'HOME_TOP', label: 'Top Hero Banners' },
                  { id: 'DEALS_BANNER', label: 'Deals Banners' },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={placementFilter === tab.id ? 'primary' : 'outline'}
                  onClick={() => setPlacementFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => openCreateBanner('DEALS_BANNER')}>
                <Plus className="h-3.5 w-3.5" /> Add Deals Banner
              </Button>
              <Button size="sm" onClick={() => openCreateBanner('HOME_TOP')}>
                <Plus className="h-3.5 w-3.5" /> Add Top Banner
              </Button>
            </div>
          </div>

          <BottomSheetModal
            open={editorOpen}
            title={
              editingBannerId
                ? `Edit ${isWebsite ? 'Website' : 'App'} Banner & Featured Products`
                : `Create New ${isWebsite ? 'Website' : 'App'} Banner`
            }
            subtitle="Assign top showcase products, campaign copy, and theme. Click Save or Discard to exit."
            saveLabel={editingBannerId ? 'Save Banner & Products' : 'Publish Banner'}
            discardLabel="Discard"
            saving={savingBanner}
            onSave={handleSaveBanner}
            onDiscard={handleDiscardBannerEditor}
          >
            <div className="space-y-5">
              {sheetErrMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {sheetErrMsg}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#0F172A]">Placement</label>
                      <select
                        value={placement}
                        onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
                        className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                      >
                        <option value="HOME_TOP">Top Hero Banner (HOME_TOP)</option>
                        <option value="DEALS_BANNER">Deals Banner (DEALS_BANNER)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                        App / Web Action Target
                      </label>
                      <select
                        value={targetType}
                        onChange={(e) => setTargetType(e.target.value as BannerTargetType)}
                        className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                      >
                        <option value="DEALS">Open Deals Page / Tab</option>
                        <option value="PRODUCTS">Open Catalog Listing</option>
                        <option value="STORES">Open Verified Stores</option>
                      </select>
                    </div>
                    <Input
                      label="Display Order"
                      type="number"
                      min={0}
                      value={displayOrder}
                      onChange={(e) => setDisplayOrder(e.target.value)}
                    />
                    <div className="flex items-end pb-1">
                      <label className="flex w-full items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold cursor-pointer">
                        <span>Active Live</span>
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="h-4 w-4 accent-[#0049C9]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <Input
                      label="Eyebrow Tag *"
                      required
                      value={eyebrow}
                      onChange={(e) => setEyebrow(e.target.value)}
                      placeholder="THE BIG SHOPPING FESTIVAL"
                    />
                    <Input
                      label="Main Headline *"
                      required
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="Up to 60% OFF on Top Brands"
                    />
                  </div>

                  <Input
                    label="Subtitle / Description"
                    value={subline}
                    onChange={(e) => setSubline(e.target.value)}
                    placeholder="Exclusive deals on Electronics, Fashion, Groceries & more"
                  />

                  <div className="grid gap-4 sm:grid-cols-4">
                    <Input
                      label="CTA Button Label"
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                    />
                    <Input
                      label="Banner Navigation Path"
                      value={ctaHref}
                      onChange={(e) => setCtaHref(e.target.value)}
                    />
                    <Input
                      label="Badge Left"
                      value={badgeLeft}
                      onChange={(e) => setBadgeLeft(e.target.value)}
                    />
                    <Input
                      label="Badge Right"
                      value={badgeRight}
                      onChange={(e) => setBadgeRight(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-[#0F172A]">
                        Gradient Theme Presets
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {GRADIENT_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setGradientFrom(preset.from);
                              setGradientTo(preset.to);
                              setAccentColor(preset.accent);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer hover:border-[#0049C9]"
                          >
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ background: `linear-gradient(135deg, ${preset.from}, ${preset.to})` }}
                            />
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Input
                          label="Gradient From"
                          value={gradientFrom}
                          onChange={(e) => setGradientFrom(e.target.value)}
                        />
                        <Input
                          label="Gradient To"
                          value={gradientTo}
                          onChange={(e) => setGradientTo(e.target.value)}
                        />
                        <Input
                          label="Accent Color"
                          value={accentColor}
                          onChange={(e) => setAccentColor(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <ImageUploadField
                        label="Banner Artwork Image"
                        value={bannerImageUrl}
                        onChange={setBannerImageUrl}
                        subFolder="banners"
                        previewShape="banner"
                        hint="Upload banner image file directly (PNG, JPG, WebP)"
                      />
                      {placement === 'DEALS_BANNER' && (
                        <div>
                          <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                            Deals Countdown End Time (Optional)
                          </label>
                          <input
                            type="datetime-local"
                            value={countdownEndsAt}
                            onChange={(e) => setCountdownEndsAt(e.target.value)}
                            className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Product Showcase Picker (3 Top Listed Products) */}
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold text-[#0F172A]">
                          Listed Showcase Products ({selectedProducts.length} selected — first 3 show in top cards)
                        </h3>
                        <p className="text-[11px] text-[#64748B]">
                          Reorder with arrows to set Slot #1, Slot #2, Slot #3 or click products below to add/remove.
                        </p>
                      </div>
                    </div>

                    {selectedProducts.length > 0 && (
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        {selectedProducts.map((prod, idx) => (
                          <div
                            key={prod._id}
                            className="flex items-center gap-2 rounded-lg border border-[#0049C9]/40 bg-white p-2 shadow-2xs"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={prod.mainImageUrl}
                              alt={prod.name}
                              className="h-11 w-11 shrink-0 rounded-md object-cover border border-[#E2E8F0]"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="inline-block rounded bg-[#EBF1FD] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0049C9]">
                                Slot #{idx + 1}
                              </span>
                              <p className="truncate text-xs font-bold text-[#0F172A]">{prod.name}</p>
                              <p className="text-[11px] font-semibold text-[#64748B]">
                                {formatNpr(prod.discountPrice ?? prod.basePrice)}
                              </p>
                            </div>
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveSelectedProduct(idx, -1)}
                                disabled={idx === 0}
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Move Left"
                              >
                                <ArrowLeft className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveSelectedProduct(idx, 1)}
                                disabled={idx === selectedProducts.length - 1}
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Move Right"
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleProductInBanner(prod)}
                              className="rounded p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                              title="Remove from banner"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                      <input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search approved marketplace products by name or SKU to add to this banner..."
                        className="h-9 w-full rounded-md border border-[#E2E8F0] bg-white pl-9 pr-3 text-xs"
                      />
                    </div>

                    <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                      {(productSearchQuery.data?.items ?? []).map((prod) => {
                        const isPicked = selectedProducts.some((p) => p._id === prod._id);
                        return (
                          <button
                            key={prod._id}
                            type="button"
                            onClick={() => handleToggleProductInBanner(prod)}
                            className={`flex items-center gap-2 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                              isPicked
                                ? 'border-[#0049C9] bg-[#EBF1FD]'
                                : 'border-[#E2E8F0] bg-white hover:border-[#0049C9]/60'
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={prod.mainImageUrl}
                              alt={prod.name}
                              className="h-10 w-10 shrink-0 rounded object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-[#0F172A]">{prod.name}</p>
                              <p className="text-[11px] text-[#64748B]">
                                {formatNpr(prod.discountPrice ?? prod.basePrice)}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isPicked ? 'bg-[#0049C9] text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {isPicked ? 'Added' : '+ Add'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
            </div>
          </BottomSheetModal>

          {/* Active Banners List */}
          <div className="space-y-4">
            {(bannersQuery.data ?? []).map((b) => (
              <Card key={b._id}>
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    {/* Gradient Live Miniature */}
                    <div
                      className="flex-1 min-w-[260px] rounded-xl p-4 text-white"
                      style={{
                        background: `linear-gradient(135deg, ${b.gradientFrom || '#0B4CD4'}, ${b.gradientTo || '#1662F0'})`,
                      }}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <span
                          className="rounded px-2 py-0.5 text-[10px] font-black text-[#0F172A]"
                          style={{ backgroundColor: b.accentColor || '#FFD400' }}
                        >
                          {b.placement === 'HOME_TOP' ? 'TOP BANNER' : 'DEALS BANNER'}
                        </span>
                        <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                          Order #{b.displayOrder}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            b.isActive ? 'bg-emerald-500/80 text-white' : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {b.isActive ? 'ACTIVE' : 'PAUSED'}
                        </span>
                      </div>
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/85">
                        {b.eyebrow}
                      </p>
                      <h3 className="text-base font-black">{b.headline}</h3>
                      {b.subline ? <p className="mt-0.5 text-xs text-white/80">{b.subline}</p> : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEditBanner(b)}>
                        <Edit3 className="h-3.5 w-3.5" /> Change Products / Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyBannerId === b._id}
                        onClick={() => void handleToggleBannerActive(b)}
                      >
                        {b.isActive ? 'Pause' : 'Activate'}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyBannerId === b._id}
                        onClick={() => void handleDeleteBanner(b)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Listed Showcase Products Row */}
                  <div>
                    <p className="mb-2 text-xs font-bold text-[#0F172A]">
                      Listed Products on This Banner ({b.featuredProducts.length})
                    </p>
                    {b.featuredProducts.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                        No specific products pinned yet (falls back automatically to popular items). Click{' '}
                        <button
                          type="button"
                          onClick={() => openEditBanner(b)}
                          className="font-bold text-[#0049C9] underline cursor-pointer"
                        >
                          Change Products / Edit
                        </button>{' '}
                        to assign 3 custom products.
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-3">
                        {b.featuredProducts.map((p, idx) => (
                          <div
                            key={p._id}
                            className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.mainImageUrl}
                              alt={p.name}
                              className="h-12 w-12 shrink-0 rounded-md border border-[#E2E8F0] bg-white object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="inline-block rounded bg-[#EBF1FD] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#0049C9]">
                                Slot #{idx + 1}
                              </span>
                              <p className="truncate text-xs font-bold text-[#0F172A]">{p.name}</p>
                              <p className="text-[11px] font-extrabold text-[#0049C9]">
                                {formatNpr(p.discountPrice ?? p.basePrice)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SELLER REQUESTS & PAYMENT VERIFICATION */}
      {subTab === 'REQUESTS' && (
        <Card>
          <CardHeader
            title={`Seller Banner Listing Requests (${requestsQuery.data?.items?.length ?? 0})`}
            subtitle={`Sellers pay extra listing fees directly to your ${platform} SuperAdmin Bank Account — verify payment to list their product in the banner.`}
            action={
              <Button size="sm" variant="outline" onClick={() => void invalidateAll()}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            }
          />
          <CardBody className="space-y-4">
            {(requestsQuery.data?.items ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
                No seller banner listing requests submitted yet for {platform}.
              </div>
            ) : (
              (requestsQuery.data?.items ?? []).map((reqItem) => {
                const matchingBanners = (allPlatformBannersQuery.data ?? []).filter(
                  (b) => b.placement === reqItem.placement,
                );
                const selectedBanner =
                  bannerChoiceByReq[reqItem._id] ??
                  reqItem.targetBannerId ??
                  matchingBanners[0]?._id ??
                  '';
                const selectedSlot = slotChoiceByReq[reqItem._id] ?? '0';

                return (
                  <div
                    key={reqItem._id}
                    className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {reqItem.productImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={reqItem.productImageUrl}
                            alt={reqItem.productName}
                            className="h-14 w-14 rounded-lg border border-[#E2E8F0] object-cover"
                          />
                        ) : null}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-[#0F172A]">
                              {reqItem.productName}
                            </span>
                            <Badge
                              tone={
                                reqItem.status === 'APPROVED_LISTED'
                                  ? 'emerald'
                                  : reqItem.status === 'REJECTED'
                                    ? 'danger'
                                    : 'amber'
                              }
                            >
                              {reqItem.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-[#64748B]">
                            Store: <strong>{reqItem.storeName}</strong> · Placement:{' '}
                            <strong>{reqItem.placement === 'HOME_TOP' ? 'Top Banner' : 'Deals Banner'}</strong>{' '}
                            · {reqItem.durationDays} day(s)
                          </p>
                          <p className="text-xs text-[#475569]">
                            Paid Amount: <strong className="text-[#0049C9]">{formatNpr(reqItem.totalAmount)}</strong>{' '}
                            (incl. setup {formatNpr(reqItem.setupFeeSnapshot)} + tax {formatNpr(reqItem.taxAmount)}) ·
                            Bank: <strong>{reqItem.bankAccountSummary}</strong> · Ref/UTR:{' '}
                            <span className="font-mono font-bold">{reqItem.transactionRef}</span>
                          </p>
                        </div>
                      </div>

                      {reqItem.paymentProofUrl && (
                        <a
                          href={reqItem.paymentProofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-bold text-[#0049C9] hover:border-[#0049C9]"
                        >
                          View Receipt <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    {reqItem.status === 'PENDING_PAYMENT_VERIFICATION' ? (
                      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
                        <div className="flex flex-wrap gap-3">
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-[#334155]">
                              List Inside Banner
                            </label>
                            <select
                              value={selectedBanner}
                              onChange={(e) =>
                                setBannerChoiceByReq((prev) => ({
                                  ...prev,
                                  [reqItem._id]: e.target.value,
                                }))
                              }
                              className="h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs"
                            >
                              {matchingBanners.map((b) => (
                                <option key={b._id} value={b._id}>
                                  #{b.displayOrder} — {b.headline}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-[#334155]">
                              Assign Showcase Slot
                            </label>
                            <select
                              value={selectedSlot}
                              onChange={(e) =>
                                setSlotChoiceByReq((prev) => ({
                                  ...prev,
                                  [reqItem._id]: e.target.value,
                                }))
                              }
                              className="h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs"
                            >
                              <option value="0">Slot #1 (Primary Position)</option>
                              <option value="1">Slot #2 (Center Position)</option>
                              <option value="2">Slot #3 (Third Position)</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            loading={reviewingReqId === reqItem._id}
                            onClick={() => void handleReviewRequest(reqItem, 'APPROVED_LISTED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verify Payment &amp; List Product
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={reviewingReqId === reqItem._id}
                            onClick={() => void handleReviewRequest(reqItem, 'REJECTED')}
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </div>
                      </div>
                    ) : reqItem.adminReviewNote ? (
                      <p className="text-xs text-[#64748B]">
                        Admin Note: {reqItem.adminReviewNote}
                        {reqItem.assignedSlotIndex !== null && reqItem.assignedSlotIndex !== undefined
                          ? ` · Slot #${reqItem.assignedSlotIndex + 1}`
                          : ''}
                      </p>
                    ) : null}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>
      )}

      {/* SUB-TAB 3: PAYMENT PRICING & SUPERADMIN BANK ACCOUNTS */}
      {subTab === 'PAYMENTS' && (
        <div className="space-y-6">
          {/* Revenue Summary */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#64748B]">Verified {platform} Banner Revenue</p>
                  <p className="text-xl font-extrabold text-[#0049C9] tabular-nums">
                    {formatNpr(summary?.verifiedRevenue ?? 0)}
                  </p>
                </div>
                <Banknote className="h-7 w-7 text-[#0049C9]" />
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#64748B]">Pending Verification Amount</p>
                  <p className="text-xl font-extrabold text-amber-600 tabular-nums">
                    {formatNpr(summary?.pendingAmount ?? 0)} ({summary?.pendingCount ?? 0})
                  </p>
                </div>
                <Award className="h-7 w-7 text-amber-500" />
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#64748B]">Approved Seller Placements</p>
                  <p className="text-xl font-extrabold text-emerald-700 tabular-nums">
                    {summary?.approvedCount ?? 0}
                  </p>
                </div>
                <Building2 className="h-7 w-7 text-emerald-600" />
              </CardBody>
            </Card>
          </div>

          {/* Pricing / Extra Charge Settings */}
          <Card>
            <CardHeader
              title={`${platform} Banner Extra Charge & Slot Settings`}
              subtitle="Set extra listing charges that sellers pay SuperAdmin to feature their product in Top or Deals banners"
            />
            <CardBody>
              <form onSubmit={handleSavePricing} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <Input
                    label="Top Banner Daily Fee (NPR)"
                    type="number"
                    min={0}
                    value={effectivePricing.topBannerDailyFee}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: e.target.value,
                        dealsBannerDailyFee: effectivePricing.dealsBannerDailyFee,
                        listingSetupFee: effectivePricing.listingSetupFee,
                        taxRatePct: effectivePricing.taxRatePct,
                        maxProductsPerBanner: effectivePricing.maxProductsPerBanner,
                        paymentInstructions: effectivePricing.paymentInstructions,
                      })
                    }
                  />
                  <Input
                    label="Deals Banner Daily Fee (NPR)"
                    type="number"
                    min={0}
                    value={effectivePricing.dealsBannerDailyFee}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: effectivePricing.topBannerDailyFee,
                        dealsBannerDailyFee: e.target.value,
                        listingSetupFee: effectivePricing.listingSetupFee,
                        taxRatePct: effectivePricing.taxRatePct,
                        maxProductsPerBanner: effectivePricing.maxProductsPerBanner,
                        paymentInstructions: effectivePricing.paymentInstructions,
                      })
                    }
                  />
                  <Input
                    label="One-Time Listing Fee (NPR)"
                    type="number"
                    min={0}
                    value={effectivePricing.listingSetupFee}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: effectivePricing.topBannerDailyFee,
                        dealsBannerDailyFee: effectivePricing.dealsBannerDailyFee,
                        listingSetupFee: e.target.value,
                        taxRatePct: effectivePricing.taxRatePct,
                        maxProductsPerBanner: effectivePricing.maxProductsPerBanner,
                        paymentInstructions: effectivePricing.paymentInstructions,
                      })
                    }
                  />
                  <Input
                    label="VAT / Tax (%)"
                    type="number"
                    min={0}
                    max={50}
                    value={effectivePricing.taxRatePct}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: effectivePricing.topBannerDailyFee,
                        dealsBannerDailyFee: effectivePricing.dealsBannerDailyFee,
                        listingSetupFee: effectivePricing.listingSetupFee,
                        taxRatePct: e.target.value,
                        maxProductsPerBanner: effectivePricing.maxProductsPerBanner,
                        paymentInstructions: effectivePricing.paymentInstructions,
                      })
                    }
                  />
                  <Input
                    label="Max Products Per Banner"
                    type="number"
                    min={1}
                    max={10}
                    value={effectivePricing.maxProductsPerBanner}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: effectivePricing.topBannerDailyFee,
                        dealsBannerDailyFee: effectivePricing.dealsBannerDailyFee,
                        listingSetupFee: effectivePricing.listingSetupFee,
                        taxRatePct: effectivePricing.taxRatePct,
                        maxProductsPerBanner: e.target.value,
                        paymentInstructions: effectivePricing.paymentInstructions,
                      })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#0F172A]">
                    Payment Instructions Shown to Sellers
                  </label>
                  <textarea
                    rows={2}
                    value={effectivePricing.paymentInstructions}
                    onChange={(e) =>
                      setPricingDraft({
                        loadedForPlatform: platform,
                        topBannerDailyFee: effectivePricing.topBannerDailyFee,
                        dealsBannerDailyFee: effectivePricing.dealsBannerDailyFee,
                        listingSetupFee: effectivePricing.listingSetupFee,
                        taxRatePct: effectivePricing.taxRatePct,
                        maxProductsPerBanner: effectivePricing.maxProductsPerBanner,
                        paymentInstructions: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-[#E2E8F0] p-2.5 text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" loading={savingPricing}>
                    Save {platform} Fee Settings
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          {/* Add / Edit SuperAdmin Bank Account */}
          <Card>
            <CardHeader
              title={
                editingBankId
                  ? `Edit SuperAdmin Bank Account (${platform})`
                  : `Add SuperAdmin Bank Account for ${platform} Banner Payments`
              }
              subtitle="Sellers transfer banner fees directly into these SuperAdmin bank details"
              action={
                editingBankId ? (
                  <Button size="sm" variant="outline" onClick={resetBankForm}>
                    Cancel Edit
                  </Button>
                ) : undefined
              }
            />
            <CardBody className="space-y-6">
              <form onSubmit={handleSaveBank} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Account Holder / Beneficiary Name *"
                    required
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    placeholder="Samik Marketplace Pvt. Ltd."
                  />
                  <Input
                    label="Bank Name *"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Nabil Bank Ltd. / Global IME Bank"
                  />
                  <Input
                    label="Bank Account Number *"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="00101234567890"
                  />
                  <Input
                    label="Branch / IFSC / Routing Code *"
                    required
                    value={branchOrIfsc}
                    onChange={(e) => setBranchOrIfsc(e.target.value)}
                    placeholder="Kathmandu Main Branch"
                  />
                  <Input
                    label="SWIFT Code (Optional)"
                    value={swiftCode}
                    onChange={(e) => setSwiftCode(e.target.value)}
                    placeholder="NABILNPKA"
                  />
                  <Input
                    label="eSewa / Khalti / Fonepay Merchant ID (Optional)"
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    placeholder="Merchant wallet / ID"
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2 items-start">
                  <ImageUploadField
                    label="Payment QR Code Image (Optional)"
                    value={qrImageUrl}
                    onChange={setQrImageUrl}
                    subFolder="bank-qr"
                  />
                  <div className="space-y-3">
                    <Input
                      label="Bank Payment Note (Optional)"
                      value={bankNotes}
                      onChange={(e) => setBankNotes(e.target.value)}
                      placeholder="Include your Store Name in transfer remarks"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold cursor-pointer">
                        <span>Primary Account</span>
                        <input
                          type="checkbox"
                          checked={bankPrimary}
                          onChange={(e) => setBankPrimary(e.target.checked)}
                          className="h-4 w-4 accent-[#0049C9]"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold cursor-pointer">
                        <span>Active</span>
                        <input
                          type="checkbox"
                          checked={bankActive}
                          onChange={(e) => setBankActive(e.target.checked)}
                          className="h-4 w-4 accent-[#0049C9]"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" loading={savingBank}>
                    <Plus className="h-3.5 w-3.5" />{' '}
                    {editingBankId ? 'Save Bank Account' : 'Add SuperAdmin Bank Account'}
                  </Button>
                </div>
              </form>

              {/* Saved SuperAdmin Banks List */}
              <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#475569]">
                  Configured {platform} Receiving Bank Accounts ({bankAccounts.length})
                </h3>
                {bankAccounts.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
                    No bank accounts added yet for {platform}. Add your receiving bank account above so sellers can pay banner listing fees.
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {bankAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-extrabold text-[#0F172A]">
                                {acc.bankName}
                              </span>
                              {acc.isPrimary && <Badge tone="blue">Primary</Badge>}
                              <Badge tone={acc.isActive ? 'emerald' : 'neutral'}>
                                {acc.isActive ? 'ACTIVE' : 'DISABLED'}
                              </Badge>
                            </div>
                            <p className="font-semibold text-[#334155]">{acc.accountHolderName}</p>
                            <p className="font-mono text-[#0049C9] font-bold">
                              A/C: {acc.accountNumber}
                            </p>
                            <p className="text-[#64748B]">
                              Branch/IFSC: {acc.branchOrIfsc}
                              {acc.swiftCode ? ` · SWIFT: ${acc.swiftCode}` : ''}
                              {acc.walletId ? ` · Wallet: ${acc.walletId}` : ''}
                            </p>
                          </div>
                          {acc.qrImageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={acc.qrImageUrl}
                              alt="Bank QR"
                              className="h-16 w-16 rounded-lg border border-[#E2E8F0] bg-white object-contain p-1"
                            />
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => startEditBank(acc)}>
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={busyBankId === acc.id}
                            onClick={() => void handleDeleteBank(acc.id, acc.bankName)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
