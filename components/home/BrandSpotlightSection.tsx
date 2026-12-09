'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import type { BrandItem } from '@/lib/types';

export function BrandSpotlightSection({
  brands,
  isLoading = false,
}: {
  brands: BrandItem[];
  isLoading?: boolean;
}) {
  if (!isLoading && brands.length === 0) {
    return null;
  }

  const visibleBrands = brands.slice(0, 12);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">Shop Top Brands</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FEFCE8] px-2.5 py-0.5 text-[10px] font-extrabold text-[#8A6400]">
              <Sparkles className="h-3 w-3" />
              Brand Store
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Explore authentic products organized by leading brands
          </p>
        </div>

        <Link
          href="/products"
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0049C9] transition-colors hover:text-[#8A6400]"
        >
          <span>View All Products</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {visibleBrands.map((brand) => (
            <Link
              key={brand._id}
              href={`/products?brandId=${brand._id}`}
              className="group flex flex-col items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 text-center shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-[#0049C9] hover:shadow-md"
            >
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-1.5">
                {brand.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brand.logoUrl}
                    alt={brand.name}
                    className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center rounded-lg bg-[#E8F0FE] text-base font-black text-[#0049C9]">
                    {brand.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="mt-2.5">
                <p className="line-clamp-1 text-xs font-extrabold text-[#0F172A] group-hover:text-[#0049C9]">
                  {brand.name}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-[#64748B]">
                  Explore Collection →
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
