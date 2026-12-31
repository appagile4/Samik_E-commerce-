'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import type { ProductItem } from '@/lib/types';

interface PaginatedProductsResponse {
  items: ProductItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function DiscoverMoreFeed() {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const feedQuery = useInfiniteQuery({
    queryKey: ['home-discover-feed', near],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      apiRequest<PaginatedProductsResponse>(
        `/products/public?page=${pageParam}&limit=12&sort=popular&${near}`,
        { skipAuth: true },
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.page < lastPage.meta.totalPages ? lastPage.meta.page + 1 : undefined,
  });

  const allItems = useMemo(() => {
    const seen = new Set<string>();
    const combined: ProductItem[] = [];
    for (const page of feedQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item._id)) {
          seen.add(item._id);
          combined.push(item);
        }
      }
    }
    return combined;
  }, [feedQuery.data?.pages]);

  const totalCount = feedQuery.data?.pages[0]?.meta.total ?? allItems.length;

  if (feedQuery.isError) {
    return null;
  }

  return (
    <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-t border-[#E2E8F0] pt-8">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEFCE8] text-[#A16207]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
              More Products For You
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {totalCount > 0
              ? `Showing ${allItems.length} of ${totalCount} marketplace products`
              : 'Explore the complete Samik Shopping product catalog'}
          </p>
        </div>

        <Link
          href="/products"
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0049C9] transition-colors hover:text-[#8A6400]"
        >
          <span>Open Full Filter &amp; Sort</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {feedQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      ) : allItems.length === 0 ? null : (
        <>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {allItems.map((product, idx) => (
              <ProductCard
                key={product._id}
                product={product}
                actionTone={idx % 3 === 1 ? 'blue' : 'orange'}
              />
            ))}
          </div>

          <div className="mt-7 flex flex-col items-center justify-center gap-3">
            {feedQuery.hasNextPage ? (
              <button
                type="button"
                disabled={feedQuery.isFetchingNextPage}
                onClick={() => void feedQuery.fetchNextPage()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#0049C9] bg-white px-7 text-xs font-extrabold text-[#0049C9] shadow-xs transition-all hover:bg-[#0049C9] hover:text-white disabled:opacity-60 cursor-pointer"
              >
                {feedQuery.isFetchingNextPage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading More Products...</span>
                  </>
                ) : (
                  <span>Load More Products ({totalCount - allItems.length} remaining)</span>
                )}
              </button>
            ) : (
              <Link
                href="/products"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#00266B] px-6 text-xs font-extrabold text-white transition-colors hover:bg-[#0049C9]"
              >
                <span>Browse All With Price &amp; Brand Filters</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
