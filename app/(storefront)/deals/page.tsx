'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flame, Tag } from 'lucide-react';
import { DynamicDealsBannerCarousel } from '@/components/home/DynamicDealsBannerCarousel';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import { getProductPricing } from '@/lib/marketplace-meta';
import type { CategoryItem, MarketplaceBannerItem, ProductItem } from '@/lib/types';

export default function DealsPage() {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');

  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/public', { skipAuth: true }),
  });

  const dealsBannersQuery = useQuery({
    queryKey: ['public-banners', 'WEBSITE', 'DEALS_BANNER', near],
    queryFn: () =>
      apiRequest<MarketplaceBannerItem[]>(
        `/catalog/public/banners?platform=WEBSITE&placement=DEALS_BANNER&${near}`,
        { skipAuth: true },
      ),
  });

  const productsQuery = useQuery({
    queryKey: ['public-deals-products', selectedCategoryId, near],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '40', sort: 'popular' });
      if (selectedCategoryId) qs.set('categoryId', selectedCategoryId);
      return apiRequest<{ items: ProductItem[] }>(`/products/public?${qs.toString()}&${near}`, {
        skipAuth: true,
      });
    },
  });

  const dealsList = useMemo(() => {
    const raw = productsQuery.data?.items ?? [];
    return raw
      .filter((p) => {
        const { hasDiscount } = getProductPricing(p);
        return hasDiscount;
      })
      .sort((a, b) => getProductPricing(b).discountPct - getProductPricing(a).discountPct);
  }, [productsQuery.data?.items]);

  const categories = categoriesQuery.data ?? [];
  const dealsBanners = dealsBannersQuery.data ?? [];

  return (
    <div className="min-h-[70vh] bg-[#FFFFFF] pb-12">
      {/* Dynamic Admin-Managed Deals Banners */}
      <DynamicDealsBannerCarousel banners={dealsBanners} fallbackProducts={dealsList} />

      <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#E11D48]">
              <Flame className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-extrabold text-[#00266B]">Hot Deals &amp; Flash Offers</h1>
              <p className="text-xs text-[#64748B]">
                Live marketplace price drops and SuperAdmin-curated campaign offers
              </p>
            </div>
          </div>

          <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('')}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                !selectedCategoryId
                  ? 'border-[#0049C9] bg-[#0049C9] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#334155]'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat._id}
                type="button"
                onClick={() => setSelectedCategoryId(cat._id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  selectedCategoryId === cat._id
                    ? 'border-[#0049C9] bg-[#0049C9] text-white'
                    : 'border-[#E2E8F0] bg-white text-[#334155]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {productsQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : dealsList.length === 0 ? (
          <EmptyState
            icon={Tag}
            title="No active discounted deals in this category"
            description={`Showing shops that deliver to ${deliveryZone.name}. You can change your area at the top of the page.`}
            actionLabel="Show All Deals"
            actionHref="/deals"
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {dealsList.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
