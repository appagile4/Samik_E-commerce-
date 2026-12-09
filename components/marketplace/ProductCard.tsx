'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Heart, Loader2, Star } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { addProductDefaultVariantToCart } from '@/lib/cart-actions';
import { getProductPricing } from '@/lib/marketplace-meta';
import { buildPortalUnauthorizedMessage, isCustomerRole } from '@/lib/rbac';
import type { ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';
import { useWishlist } from '@/lib/wishlist';

export function ProductCard({
  product,
  layout = 'grid',
  actionTone = 'orange',
}: {
  product: ProductItem;
  layout?: 'grid' | 'list';
  actionTone?: 'orange' | 'blue';
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, deliveryZone } = useAppContext();
  const isCustomer = Boolean(user && isCustomerRole(user.role));
  const { isWishlisted, toggleWishlist } = useWishlist(isCustomer);

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const { effectivePrice, hasDiscount, discountPct } = getProductPricing(product);
  const saved = isWishlisted(product._id);

  const handleAction = async (mode: 'cart' | 'buy') => {
    if (!user) {
      router.push('/customer/login');
      return;
    }
    if (!isCustomer) {
      const msg = buildPortalUnauthorizedMessage(user.role, 'CUSTOMER');
      router.push(`/customer/login?unauthorized=1&message=${encodeURIComponent(msg)}`);
      return;
    }
    setAdding(true);
    try {
      await addProductDefaultVariantToCart({
        product,
        quantity: 1,
        storeLat: deliveryZone.lat,
        storeLng: deliveryZone.lng,
      });
      await queryClient.invalidateQueries({ queryKey: ['cart'] });
      if (mode === 'buy') {
        router.push('/cart');
        return;
      }
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    } catch {
      router.push(`/products/${product._id}`);
    } finally {
      setAdding(false);
    }
  };

  if (layout === 'list') {
    return (
      <div className="group flex flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-all hover:border-[#0049C9]/50 hover:shadow-md sm:flex-row sm:items-center">
        <Link
          href={`/products/${product._id}`}
          className="relative h-36 w-full shrink-0 overflow-hidden rounded-lg bg-[#F8FAFC] sm:w-36"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.mainImageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        </Link>

        <div className="flex flex-1 flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Link
                href={`/products/${product._id}`}
                className="text-sm font-bold text-[#0F172A] hover:text-[#0049C9]"
              >
                {product.name}
              </Link>
              <p className="mt-0.5 line-clamp-2 text-xs text-[#64748B]">
                {product.shortDescription || product.description}
              </p>
            </div>
            <button
              type="button"
              aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
              onClick={() => void toggleWishlist(product)}
              className="rounded-full p-1.5 text-[#64748B] hover:bg-[#E8F0FE] hover:text-[#0049C9] cursor-pointer"
            >
              <Heart className={`h-4 w-4 ${saved ? 'fill-[#0049C9] text-[#0049C9]' : ''}`} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1 font-bold text-[#0F172A]">
                  {(product.ratingAvg ?? 4.6).toFixed(1)}
                  <Star className="h-3.5 w-3.5 fill-[#FFEA05] text-[#D4A500]" />
                </span>
                <span className="text-[#64748B]">({product.salesCount ?? 120})</span>
                <span className="rounded bg-[#E8F0FE] px-2 py-0.5 text-[10px] font-bold text-[#0049C9]">
                  {product.isFeatured ? 'Top Seller' : 'Free Delivery'}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-base font-extrabold text-[#00266B] tabular-nums">
                  {formatNpr(effectivePrice)}
                </span>
                {hasDiscount && (
                  <>
                    <span className="text-xs text-[#94A3B8] line-through tabular-nums">
                      {formatNpr(product.basePrice)}
                    </span>
                    <span className="text-xs font-bold text-[#0F766E]">{discountPct}% OFF</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={adding}
                onClick={() => void handleAction('cart')}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#FFEA05] px-4 text-xs font-extrabold text-[#00266B] transition-colors hover:bg-[#F0D400] disabled:opacity-60 cursor-pointer"
              >
                {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : added ? <Check className="h-3.5 w-3.5" /> : null}
                <span>{added ? 'Added' : 'Add to Cart'}</span>
              </button>
              <button
                type="button"
                disabled={adding}
                onClick={() => void handleAction('buy')}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0049C9] px-4 text-xs font-bold text-white transition-colors hover:bg-[#00389E] disabled:opacity-60 cursor-pointer"
              >
                Buy Now
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group relative flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3 shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-[#0049C9]/50 hover:shadow-md">
      {/* Top-right Wishlist Heart */}
      <button
        type="button"
        aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
        onClick={() => void toggleWishlist(product)}
        className="absolute right-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[#64748B] shadow-xs transition-colors hover:text-[#0049C9] cursor-pointer"
      >
        <Heart className={`h-4 w-4 ${saved ? 'fill-[#0049C9] text-[#0049C9]' : ''}`} />
      </button>

      <div>
        <Link
          href={`/products/${product._id}`}
          className="relative mb-2.5 block aspect-square overflow-hidden rounded-lg bg-[#F8FAFC]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.mainImageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          {product.isFeatured && (
            <span className="absolute bottom-1.5 left-1.5 rounded bg-[#0F172A]/85 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
              Featured
            </span>
          )}
        </Link>

        <div className="flex items-center gap-1 text-[11px]">
          <span className="font-bold text-[#0F172A] tabular-nums">
            {(product.ratingAvg ?? 4.6).toFixed(1)}
          </span>
          <Star className="h-3 w-3 fill-[#FFEA05] text-[#D4A500]" />
          <span className="text-[#64748B] tabular-nums">({product.salesCount ?? 120})</span>
        </div>

        <Link
          href={`/products/${product._id}`}
          className="mt-1 line-clamp-2 min-h-[34px] text-xs font-bold leading-snug text-[#0F172A] transition-colors group-hover:text-[#0049C9]"
        >
          {product.name}
        </Link>
      </div>

      <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="text-sm font-extrabold text-[#00266B] tabular-nums">
            {formatNpr(effectivePrice)}
          </span>
          {hasDiscount && (
            <>
              <span className="text-[11px] text-[#94A3B8] line-through tabular-nums">
                {formatNpr(product.basePrice)}
              </span>
              <span className="text-[11px] font-bold text-[#0F766E]">{discountPct}% OFF</span>
            </>
          )}
        </div>

        <div>
          <span
            className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
              actionTone === 'blue'
                ? 'border border-[#FDE047] bg-[#FEFCE8] text-[#8A6400]'
                : 'bg-[#E8F0FE] text-[#0049C9]'
            }`}
          >
            {actionTone === 'blue' ? 'Top Seller' : 'Free Delivery'}
          </span>
        </div>

        <button
          type="button"
          disabled={adding}
          onClick={() => void handleAction(actionTone === 'blue' ? 'buy' : 'cart')}
          className={`flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold transition-colors disabled:opacity-60 cursor-pointer ${
            actionTone === 'blue'
              ? 'bg-[#0049C9] text-white hover:bg-[#00389E]'
              : 'bg-[#FFEA05] text-[#00266B] hover:bg-[#F0D400]'
          }`}
        >
          {adding ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : added ? (
            <Check className="h-3.5 w-3.5" />
          ) : null}
          <span>
            {added ? 'Added to Cart' : actionTone === 'blue' ? 'Buy Now' : 'Add to Cart'}
          </span>
        </button>
      </div>
    </div>
  );
}
