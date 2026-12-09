'use client';

import React from 'react';
import Link from 'next/link';
import { Star } from 'lucide-react';
import { getProductPricing } from '@/lib/marketplace-meta';
import type { ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';
import { CountdownPill } from './CountdownPill';

const DEAL_CAPTIONS = ['Limited time', 'Trending', 'Hot Deal', 'Top selling', 'Save more'];

export function DealsOfTheDayStrip({ products }: { products: ProductItem[] }) {
  const deals = products.slice(0, 5);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
            Top Offers & Deals of the Day
          </h2>
          <CountdownPill initialSeconds={31512} />
        </div>
        <Link
          href="/deals"
          className="text-xs font-bold text-[#0049C9] hover:text-[#8A6400] transition-colors"
        >
          View All
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        {deals.map((item, idx) => {
          const { effectivePrice, hasDiscount, discountPct } = getProductPricing(item);
          const headline = hasDiscount
            ? `Save ${discountPct}%`
            : `From ${formatNpr(effectivePrice).replace('.00', '')}`;

          return (
            <Link
              key={item._id}
              href={`/products/${item._id}`}
              className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-[#0049C9]/50 hover:shadow-md"
            >
              <div>
                <p className="text-sm font-extrabold text-[#0F172A]">{headline}</p>
                <p className="text-[11px] font-medium text-[#64748B]">
                  {DEAL_CAPTIONS[idx % DEAL_CAPTIONS.length]}
                </p>

                <div className="my-2.5 aspect-[4/3] overflow-hidden rounded-lg bg-[#F8FAFC]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.mainImageUrl}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span
                  className={`inline-block rounded px-2 py-0.5 text-[10px] font-extrabold ${
                    idx === 3 ? 'bg-[#FFEA05] text-[#00266B]' : 'bg-[#0049C9] text-white'
                  }`}
                >
                  {hasDiscount ? `${discountPct}% OFF` : 'Special Deal'}
                </span>
                <p className="line-clamp-1 text-xs font-bold text-[#0F172A] group-hover:text-[#0049C9]">
                  {item.name}
                </p>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, starIdx) => (
                    <Star
                      key={starIdx}
                      className={`h-3 w-3 ${
                        starIdx < Math.round(item.ratingAvg ?? 4.5)
                          ? 'fill-[#FFEA05] text-[#D4A500]'
                          : 'text-[#CBD5E1]'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs font-extrabold text-[#00266B] tabular-nums">
                  Now {formatNpr(effectivePrice)}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
