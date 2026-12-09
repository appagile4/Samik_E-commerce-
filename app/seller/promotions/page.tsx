'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, Tag } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { extractRtkError } from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatNpr } from '@/lib/utils';
import {
  useGetSellerCouponsQuery,
  useGetSellerProductsQuery,
  useUpdateProductMutation,
} from '@/store/sellerApi';

export default function SellerPromotionsPage() {
  const productsQuery = useGetSellerProductsQuery({ approvalStatus: 'APPROVED' });
  const couponsQuery = useGetSellerCouponsQuery();
  const [updateProduct, { isLoading: saving }] = useUpdateProductMutation();

  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const products = productsQuery.data?.items ?? [];
  const activeCoupons = (couponsQuery.data ?? []).filter((c) => c.isActive);

  const handleApplyPromoPrice = async (productId: string, basePrice: number) => {
    const raw = priceEdits[productId];
    if (!raw) return;
    const promo = Number(raw);
    if (Number.isNaN(promo) || promo <= 0 || promo >= basePrice) {
      setErrMsg(`Promotional price must be greater than NPR 0 and strictly below MRP (${formatNpr(basePrice)}).`);
      return;
    }
    setErrMsg(null);
    try {
      await updateProduct({
        productId,
        data: { discountPrice: promo },
      }).unwrap();
      setMsg('Promotional sale price live on storefront.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Price Promotions & Deal Campaigns"
      subtitle="Launch flash sale markdowns on approved catalog listings and manage active coupon offers"
      actions={
        <Link href="/seller/coupons">
          <Button size="sm" variant="outline">
            <Tag className="h-3.5 w-3.5" /> Store Coupons ({activeCoupons.length})
          </Button>
        </Link>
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

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-[#0049C9]" />
              <h2 className="text-sm font-extrabold text-[#0F172A]">
                Approved Catalog Flash Markdown Tool
              </h2>
            </div>
            <Badge tone="blue">{products.length} Eligible Products</Badge>
          </div>

          {products.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              Approved products appear here so you can launch temporary discount pricing anytime.
            </p>
          ) : (
            <div className="space-y-2.5">
              {products.map((p) => {
                const currentPromo = p.discountPrice ?? null;
                const pct =
                  currentPromo && currentPromo < p.basePrice
                    ? Math.round(((p.basePrice - currentPromo) / p.basePrice) * 100)
                    : 0;
                return (
                  <div
                    key={p._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3.5 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.mainImageUrl}
                        alt={p.name}
                        className="h-10 w-10 rounded-lg object-cover border"
                      />
                      <div>
                        <p className="font-bold text-[#0F172A]">{p.name}</p>
                        <p className="text-[11px] text-[#64748B]">
                          MRP: <strong>{formatNpr(p.basePrice)}</strong>
                          {currentPromo ? ` · Live Sale: ${formatNpr(currentPromo)} (${pct}% OFF)` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={p.basePrice - 1}
                        placeholder="Sale NPR"
                        value={priceEdits[p._id] ?? (currentPromo ? String(currentPromo) : '')}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({ ...prev, [p._id]: e.target.value }))
                        }
                        className="h-8 w-28 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs"
                      />
                      <Button
                        size="sm"
                        loading={saving}
                        onClick={() => handleApplyPromoPrice(p._id, p.basePrice)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Apply Deal
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </SellerPortalShell>
  );
}
