'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import type { ProductItem } from '@/lib/types';

export function ProductShowcaseSection({
  title,
  subtitle,
  badgeText,
  badgeTone = 'blue',
  products,
  isLoading = false,
  viewAllHref,
  viewAllLabel = 'View All',
  actionTone = 'orange',
  maxItems = 8,
  skeletonCount = 4,
}: {
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeTone?: 'blue' | 'yellow' | 'emerald' | 'rose';
  products: ProductItem[];
  isLoading?: boolean;
  viewAllHref: string;
  viewAllLabel?: string;
  actionTone?: 'orange' | 'blue';
  maxItems?: number;
  skeletonCount?: number;
}) {
  if (!isLoading && products.length === 0) {
    return null;
  }

  const badgeClasses: Record<NonNullable<typeof badgeTone>, string> = {
    blue: 'bg-[#E8F0FE] text-[#0049C9]',
    yellow: 'bg-[#FFEA05] text-[#00266B]',
    emerald: 'bg-[#ECFDF5] text-[#0F766E]',
    rose: 'bg-[#FFE4E6] text-[#BE123C]',
  };

  const visibleProducts = products.slice(0, maxItems);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">{title}</h2>
            {badgeText ? (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${badgeClasses[badgeTone]}`}
              >
                {badgeText}
              </span>
            ) : null}
          </div>
          {subtitle ? <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p> : null}
        </div>

        <Link
          href={viewAllHref}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0049C9] transition-colors hover:text-[#8A6400]"
        >
          <span>{viewAllLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {visibleProducts.map((product) => (
            <ProductCard key={product._id} product={product} actionTone={actionTone} />
          ))}
        </div>
      )}
    </section>
  );
}
