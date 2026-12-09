'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getProductPricing } from '@/lib/marketplace-meta';
import type { ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';

export function TrendingNowCarousel({ products }: { products: ProductItem[] }) {
  const [offset, setOffset] = useState(0);
  const pageSize = 6;
  const maxOffset = Math.max(0, products.length - pageSize);
  const visible = products.slice(offset, offset + pageSize);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">Trending Now</h2>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              aria-label="Previous trending items"
              disabled={offset === 0}
              onClick={() => setOffset((p) => Math.max(0, p - 3))}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#00266B] disabled:opacity-40 hover:border-[#0049C9] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next trending items"
              disabled={offset >= maxOffset}
              onClick={() => setOffset((p) => Math.min(maxOffset, p + 3))}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#00266B] disabled:opacity-40 hover:border-[#0049C9] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Link
            href="/products?sort=popular"
            className="text-xs font-bold text-[#0049C9] hover:text-[#8A6400] transition-colors"
          >
            View All
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {visible.map((item, idx) => {
          const { effectivePrice, hasDiscount, discountPct } = getProductPricing(item);
          return (
            <Link
              key={item._id}
              href={`/products/${item._id}`}
              className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3 shadow-[0_2px_6px_rgba(15,23,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-[#0049C9]/50 hover:shadow-md"
            >
              <div>
                <div className="relative aspect-square overflow-hidden rounded-lg bg-[#F8FAFC]">
                  <span className="absolute left-1.5 top-1.5 z-10 rounded bg-[#0049C9] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    Trending
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.mainImageUrl}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
              </div>

              <div className="mt-2.5 space-y-1">
                <span
                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                    idx % 2 === 0 ? 'bg-[#FFEA05] text-[#00266B]' : 'bg-[#0049C9] text-white'
                  }`}
                >
                  {hasDiscount ? `${discountPct}% OFF` : 'Special Offer'}
                </span>
                <p className="line-clamp-1 text-xs font-bold text-[#0F172A] group-hover:text-[#0049C9]">
                  {item.name}
                </p>
                <p className="text-xs font-extrabold text-[#00266B] tabular-nums">
                  From {formatNpr(effectivePrice)}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
