'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Power, Tag } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  extractRtkError,
  formatShortDate,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { formatNpr } from '@/lib/utils';
import {
  useCreateSellerCouponMutation,
  useGetCategoriesPublicQuery,
  useGetSellerCouponsQuery,
  useToggleSellerCouponMutation,
} from '@/store/sellerApi';

export default function SellerCouponsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [value, setValue] = useState('10');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('');
  const [minCartAmount, setMinCartAmount] = useState('500');
  const [categoryId, setCategoryId] = useState('');
  const [firstOrderOnly, setFirstOrderOnly] = useState(false);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setStartsAt(new Date().toISOString().slice(0, 10));
      setExpiresAt(new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const couponsQuery = useGetSellerCouponsQuery();
  const categoriesQuery = useGetCategoriesPublicQuery();
  const [createCoupon, { isLoading: creating }] = useCreateSellerCouponMutation();
  const [toggleCoupon] = useToggleSellerCouponMutation();

  const coupons = couponsQuery.data ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMsg(null);
    try {
      await createCoupon({
        code: code.trim().toUpperCase(),
        discountType,
        value: Number(value),
        maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : undefined,
        minCartAmount: Number(minCartAmount || 0),
        categoryId: categoryId || undefined,
        firstOrderOnly,
        startsAt: new Date(startsAt).toISOString(),
        expiresAt: new Date(`${expiresAt}T23:59:59Z`).toISOString(),
      }).unwrap();
      setModalOpen(false);
      setCode('');
      setMsg('Seller coupon created and activated.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleToggle = async (couponId: string) => {
    setErrMsg(null);
    try {
      await toggleCoupon(couponId).unwrap();
      setMsg('Coupon status updated.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Store Coupons & Promo Codes"
      subtitle="Create seller-funded discount coupons valid across your storefront checkout"
      actions={
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Create Seller Coupon
        </Button>
      }
    >
      <div className="space-y-5">
        {msg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errMsg}
          </div>
        )}

        {coupons.length === 0 ? (
          <EmptyState
            icon={Tag}
            title="No seller coupons active yet"
            description="Create store-funded percentage or fixed NPR discount codes to boost checkout conversion."
            actionLabel="Create First Coupon"
            onAction={() => setModalOpen(true)}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {coupons.map((c) => (
              <div
                key={c._id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-[#E8F0FE] px-3 py-1 font-mono text-sm font-extrabold text-[#0049C9]">
                    {c.code}
                  </span>
                  <SellerStatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} />
                </div>
                <p className="text-sm font-extrabold text-[#0F172A]">
                  {c.discountType === 'PERCENTAGE'
                    ? `${c.value}% OFF`
                    : `${formatNpr(c.value)} OFF`}
                  {c.maxDiscountAmount ? ` (up to ${formatNpr(c.maxDiscountAmount)})` : ''}
                </p>
                <div className="text-xs text-[#64748B] space-y-1">
                  <p>Min Cart: {formatNpr(c.minCartAmount)}</p>
                  <p>
                    Window: {formatShortDate(c.startsAt)} – {formatShortDate(c.expiresAt)}
                  </p>
                  <p>Funded by: Seller Store</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  fullWidth
                  onClick={() => handleToggle(c._id)}
                >
                  <Power className="h-3.5 w-3.5" /> {c.isActive ? 'Pause Coupon' : 'Activate Coupon'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Seller Store Coupon"
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          <Input
            label="Coupon Code *"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="FESTIVE15"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#0F172A]">Discount Type</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                className="h-10 w-full rounded-md border border-[#E2E8F0] px-3"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (NPR)</option>
              </select>
            </div>
            <Input
              label={discountType === 'PERCENTAGE' ? 'Discount % *' : 'Discount NPR *'}
              type="number"
              min={1}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Min Cart Spend (NPR)"
              type="number"
              min={0}
              value={minCartAmount}
              onChange={(e) => setMinCartAmount(e.target.value)}
            />
            <Input
              label="Max Discount Cap (Optional)"
              type="number"
              min={0}
              value={maxDiscountAmount}
              onChange={(e) => setMaxDiscountAmount(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#0F172A]">
              Restrict to Category (Optional)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="h-10 w-full rounded-md border border-[#E2E8F0] px-3"
            >
              <option value="">All Store Products</option>
              {(categoriesQuery.data ?? []).map((cat) => (
                <option key={cat._id} value={cat._id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Date"
              type="date"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
            <Input
              label="Expiry Date"
              type="date"
              required
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={firstOrderOnly}
              onChange={(e) => setFirstOrderOnly(e.target.checked)}
            />
            First-order shoppers only
          </label>
          <Button type="submit" fullWidth loading={creating}>
            Publish Store Coupon
          </Button>
        </form>
      </Modal>
    </SellerPortalShell>
  );
}
