'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SALE_COLLECTION_LIST } from '@/lib/sales-collections';
import type { ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';

export function EditorialBannersGrid({
  popularProducts,
  topRatedProducts,
  newestProducts,
  budgetProducts,
}: {
  popularProducts: ProductItem[];
  topRatedProducts: ProductItem[];
  newestProducts: ProductItem[];
  budgetProducts: ProductItem[];
}) {
  const previewBySlug = {
    'budget-finds': budgetProducts[0] || popularProducts[0],
    'new-arrivals': newestProducts[0] || popularProducts[1],
    'top-rated': topRatedProducts[0] || popularProducts[2],
    'flash-deals': popularProducts[3] || popularProducts[0],
  };

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
            Curated Shopping Spotlights
          </h2>
          <p className="text-xs text-[#64748B]">
            Jump straight into budget buys, latest launches, top-rated hits &amp; markdowns
          </p>
        </div>
        <Link
          href="/sales"
          className="text-xs font-bold text-[#0049C9] transition-colors hover:text-[#8A6400]"
        >
          View All Spotlights
        </Link>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {SALE_COLLECTION_LIST.map((card) => {
          const Icon = card.icon;
          const preview = previewBySlug[card.slug];
          return (
            <Link
              key={card.slug}
              href={card.href}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br ${card.gradient} p-5 text-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg`}
            >
              <div className="space-y-2.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${card.pillClass}`}
                >
                  <Icon className="h-3 w-3" />
                  {card.eyebrow}
                </span>
                <h3 className="text-base font-black leading-snug">{card.title}</h3>
                <p className="text-xs leading-relaxed text-white/85">{card.description}</p>
              </div>

              {preview ? (
                <div className="my-4 flex items-center gap-2.5 rounded-xl border border-white/20 bg-white/10 p-2 backdrop-blur-xs">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={preview.mainImageUrl}
                      alt={preview.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="line-clamp-1 text-xs font-bold text-white">{preview.name}</p>
                    <p className="text-xs font-black text-[#FFEA05] tabular-nums">
                      {formatNpr(preview.discountPrice ?? preview.basePrice)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="my-4" />
              )}

              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FFEA05]">
                <span>{card.cta}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
