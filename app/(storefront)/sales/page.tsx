'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, Sparkles } from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { getProductPricing } from '@/lib/marketplace-meta';
import { SALE_COLLECTION_LIST } from '@/lib/sales-collections';
import type { ProductItem } from '@/lib/types';
import { formatNpr, nearbyQuery } from '@/lib/utils';

export default function CuratedSalesHubPage() {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const popularQuery = useQuery({
    queryKey: ['public-sales-hub-popular', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=24&sort=popular&${near}`, {
        skipAuth: true,
      }),
  });

  const newestQuery = useQuery({
    queryKey: ['public-sales-hub-newest', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=4&sort=newest&${near}`, {
        skipAuth: true,
      }),
  });

  const topRatedQuery = useQuery({
    queryKey: ['public-sales-hub-rating', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=4&sort=rating&${near}`, {
        skipAuth: true,
      }),
  });

  const budgetQuery = useQuery({
    queryKey: ['public-sales-hub-budget', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(
        `/products/public?limit=4&maxPrice=2500&sort=popular&${near}`,
        { skipAuth: true },
      ),
  });

  const popular = popularQuery.data?.items ?? [];
  const flashDeals = popular.filter((p) => getProductPricing(p).hasDiscount).slice(0, 4);

  const previewsBySlug = {
    'budget-finds': budgetQuery.data?.items ?? [],
    'new-arrivals': newestQuery.data?.items ?? [],
    'top-rated': topRatedQuery.data?.items ?? [],
    'flash-deals': flashDeals.length > 0 ? flashDeals : popular.slice(0, 4),
  };

  return (
    <div className="min-h-[75vh] bg-[#FFFFFF] pb-14">
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 space-y-8">
        <nav className="flex items-center gap-1.5 text-xs text-[#64748B]">
          <Link href="/" className="font-semibold hover:text-[#0049C9]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-bold text-[#0F172A]">Curated Sales</span>
        </nav>

        <div className="rounded-2xl border border-[#BED4FA] bg-gradient-to-r from-[#00266B] via-[#0049C9] to-[#005BE8] p-6 text-white sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEA05] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[#00266B]">
            <Sparkles className="h-3.5 w-3.5" />
            Curated Sales &amp; Spotlights
          </span>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
            Explore Dedicated Sale Collections
          </h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-white/85 sm:text-sm">
            Choose a dedicated sale experience below—whether shopping budget picks under रू 2,500, checking freshly approved arrivals, browsing highest-rated customer favorites, or catching limited-time markdowns.
          </p>
        </div>

        {/* All 4 Sale Screens with Live Previews */}
        <div className="space-y-8">
          {SALE_COLLECTION_LIST.map((sale) => {
            const Icon = sale.icon;
            const sectionItems = previewsBySlug[sale.slug];
            const leadItem = sectionItems[0];

            return (
              <section
                key={sale.slug}
                className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-xs sm:p-6 space-y-5"
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-xl bg-gradient-to-r ${sale.gradient} p-5 text-white`}
                >
                  <div className="space-y-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${sale.pillClass}`}
                    >
                      <Icon className="h-3 w-3" />
                      {sale.eyebrow}
                    </span>
                    <h2 className="text-lg font-black sm:text-xl">{sale.title}</h2>
                    <p className="text-xs text-white/85">{sale.description}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    {leadItem ? (
                      <div className="hidden items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 py-2 sm:flex">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={leadItem.mainImageUrl}
                          alt={leadItem.name}
                          className="h-9 w-9 rounded object-cover bg-white"
                        />
                        <div className="text-left">
                          <p className="max-w-[140px] truncate text-[11px] font-bold">
                            {leadItem.name}
                          </p>
                          <p className="text-[11px] font-black text-[#FFEA05] tabular-nums">
                            {formatNpr(leadItem.discountPrice ?? leadItem.basePrice)}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    <Link
                      href={sale.href}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFEA05] px-4 py-2.5 text-xs font-extrabold text-[#00266B] shadow-xs transition-colors hover:bg-[#F0D400]"
                    >
                      <span>{sale.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {popularQuery.isLoading ? (
                  <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <ProductCardSkeleton key={i} />
                    ))}
                  </div>
                ) : sectionItems.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                    {sectionItems.map((product) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        actionTone={sale.actionTone}
                      />
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
