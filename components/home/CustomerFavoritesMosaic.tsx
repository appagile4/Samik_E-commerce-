'use client';

import React from 'react';
import Link from 'next/link';
import type { BrandItem, ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';
import { CountdownPill } from './CountdownPill';

export function CustomerFavoritesMosaic({
  brands,
  products,
}: {
  brands: BrandItem[];
  products: ProductItem[];
}) {
  const spotlightBrands = brands.slice(0, 6);
  const spotlightProducts = products.slice(0, 4);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">Customer Favorites</h2>
        <CountdownPill initialSeconds={29700} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Top Brands Pill Tiles */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {spotlightBrands.map((brand, idx) => (
            <Link
              key={brand._id}
              href={`/products?brandId=${brand._id}`}
              className={`flex h-22 flex-col items-center justify-center rounded-xl border border-[#BED4FA] px-3 text-center transition-all hover:border-[#0049C9] hover:shadow-sm ${
                idx === 1
                  ? 'bg-[#0049C9] text-white'
                  : idx === 3
                    ? 'bg-[#FFEA05] text-[#00266B]'
                    : 'bg-[#EEF4FF] text-[#00266B]'
              }`}
            >
              <span className="text-xs font-black tracking-tight">{brand.name}</span>
              <span
                className={`mt-1 text-[10px] font-semibold ${
                  idx === 1
                    ? 'text-white/85'
                    : idx === 3
                      ? 'text-[#00266B]/80'
                      : 'text-[#475569]'
                }`}
              >
                Shop Brand →
              </span>
            </Link>
          ))}
        </div>

        {/* Visual Product Tiles */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {spotlightProducts.map((item) => (
            <Link
              key={item._id}
              href={`/products/${item._id}`}
              className="group flex flex-col justify-between overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-2 transition-all hover:border-[#0049C9] hover:shadow-sm"
            >
              <div className="aspect-square overflow-hidden rounded-lg bg-[#F8FAFC]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.mainImageUrl}
                  alt={item.name}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="mt-1.5">
                <p className="line-clamp-1 text-[11px] font-bold text-[#0F172A]">{item.name}</p>
                <p className="text-[11px] font-extrabold text-[#0049C9] tabular-nums">
                  {formatNpr(item.discountPrice ?? item.basePrice)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
