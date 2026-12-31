'use client';

import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BrandSpotlightSection } from '@/components/home/BrandSpotlightSection';
import { CategorySpotlightTabs } from '@/components/home/CategorySpotlightTabs';
import { CustomerFavoritesMosaic } from '@/components/home/CustomerFavoritesMosaic';
import { DealsOfTheDayStrip } from '@/components/home/DealsOfTheDayStrip';
import { DiscoverMoreFeed } from '@/components/home/DiscoverMoreFeed';
import { DynamicDealsBannerCarousel } from '@/components/home/DynamicDealsBannerCarousel';
import { EditorialBannersGrid } from '@/components/home/EditorialBannersGrid';
import { HeroCarousel } from '@/components/home/HeroCarousel';
import { MarketplaceGuideAndFaqSection } from '@/components/home/MarketplaceGuideAndFaqSection';
import { ProductShowcaseSection } from '@/components/home/ProductShowcaseSection';
import {
  PartnershipDealsBanner,
  ShopByCategoriesRail,
} from '@/components/home/ShopByCategoriesRail';
import { TrendingNowCarousel } from '@/components/home/TrendingNowCarousel';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import { getProductPricing } from '@/lib/marketplace-meta';
import type {
  BrandItem,
  CategoryItem,
  MarketplaceBannerItem,
  ProductItem,
} from '@/lib/types';

export default function StorefrontHomePage() {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/public', { skipAuth: true }),
  });

  const brandsQuery = useQuery({
    queryKey: ['public-brands'],
    queryFn: () => apiRequest<BrandItem[]>('/brands/public', { skipAuth: true }),
  });

  const bannersQuery = useQuery({
    queryKey: ['public-banners', 'WEBSITE', near],
    queryFn: () =>
      apiRequest<MarketplaceBannerItem[]>(`/catalog/public/banners?platform=WEBSITE&${near}`, {
        skipAuth: true,
      }),
  });

  const popularQuery = useQuery({
    queryKey: ['public-products-home-popular', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=24&sort=popular&${near}`, {
        skipAuth: true,
      }),
  });

  const topRatedQuery = useQuery({
    queryKey: ['public-products-home-rating', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=8&sort=rating&${near}`, {
        skipAuth: true,
      }),
  });

  const newestQuery = useQuery({
    queryKey: ['public-products-home-newest', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(`/products/public?limit=8&sort=newest&${near}`, {
        skipAuth: true,
      }),
  });

  const budgetQuery = useQuery({
    queryKey: ['public-products-home-budget', near],
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(
        `/products/public?limit=8&maxPrice=2500&sort=popular&${near}`,
        { skipAuth: true },
      ),
  });

  const popularItems = useMemo(() => popularQuery.data?.items ?? [], [popularQuery.data?.items]);
  const topRatedItems = useMemo(() => topRatedQuery.data?.items ?? [], [topRatedQuery.data?.items]);
  const newestItems = useMemo(() => newestQuery.data?.items ?? [], [newestQuery.data?.items]);
  const budgetItems = useMemo(() => budgetQuery.data?.items ?? [], [budgetQuery.data?.items]);

  const allWebsiteBanners = bannersQuery.data ?? [];
  const homeTopBanners = allWebsiteBanners.filter((b) => b.placement === 'HOME_TOP');
  const dealsBanners = allWebsiteBanners.filter((b) => b.placement === 'DEALS_BANNER');

  const dealItems = useMemo(
    () =>
      popularItems
        .filter((p) => getProductPricing(p).hasDiscount)
        .sort((a, b) => getProductPricing(b).discountPct - getProductPricing(a).discountPct),
    [popularItems],
  );

  const dealsToShow = dealItems.length >= 5 ? dealItems.slice(0, 5) : popularItems.slice(0, 5);
  const megaDiscountShowcase = dealItems.length > 0 ? dealItems.slice(0, 8) : popularItems.slice(0, 8);
  const trendingItems = popularItems.slice(0, 12);
  const favoriteProducts = topRatedItems.length > 0 ? topRatedItems : popularItems.slice(0, 4);

  return (
    <div className="bg-[#FFFFFF] pb-10">
      {/* 1. Main Festival Hero Carousel (Dynamic SuperAdmin Top Banners + Curated Showcase Trio) */}
      <HeroCarousel showcaseProducts={popularItems} dynamicBanners={homeTopBanners} />

      {/* 2. Shop by Categories Rail */}
      {categoriesQuery.isLoading ? (
        <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        </section>
      ) : categoriesQuery.data && categoriesQuery.data.length > 0 ? (
        <ShopByCategoriesRail categories={categoriesQuery.data} />
      ) : null}

      {/* 4. Dynamic Deals Promotional Banners */}
      <DynamicDealsBannerCarousel banners={dealsBanners} fallbackProducts={dealsToShow} />

      {/* 5. Top Offers & Deals of the Day */}
      {popularQuery.isLoading ? (
        <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        </section>
      ) : popularQuery.isError ? (
        <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          <ErrorState
            title="Unable to load deals right now"
            message={(popularQuery.error as Error).message}
            onRetry={() => void popularQuery.refetch()}
          />
        </section>
      ) : dealsToShow.length > 0 ? (
        <DealsOfTheDayStrip products={dealsToShow} />
      ) : (
        <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          <EmptyState
            title="No deals available yet"
            description={`Showing shops that deliver to ${deliveryZone.name}. You can change your area at the top of the page.`}
          />
        </section>
      )}

      {/* 6. Curated Editorial Spotlights */}
      <EditorialBannersGrid
        popularProducts={popularItems}
        topRatedProducts={topRatedItems}
        newestProducts={newestItems}
        budgetProducts={budgetItems}
      />

      {/* 7. Mega Savings & Best Sellers Interactive Grid */}
      <ProductShowcaseSection
        title="Biggest Savings & Best Sellers"
        subtitle="Top-ordered products with active markdowns and instant cart actions"
        badgeText="Hot Picks"
        badgeTone="rose"
        products={megaDiscountShowcase}
        isLoading={popularQuery.isLoading}
        viewAllHref="/sales/flash-deals"
        viewAllLabel="See All Deals"
        actionTone="orange"
        maxItems={8}
      />

      {/* 8. Interactive Category Explorer (Live Switchable Tabs + Subcategories) */}
      {categoriesQuery.data && categoriesQuery.data.length > 0 ? (
        <CategorySpotlightTabs categories={categoriesQuery.data} />
      ) : null}

      {/* 9. Exclusive Partnership Deals Banner */}
      <PartnershipDealsBanner />

      {/* 10. Trending Now Horizontal Carousel */}
      {trendingItems.length > 0 && <TrendingNowCarousel products={trendingItems} />}

      {/* 11. Just Dropped: New Arrivals */}
      <ProductShowcaseSection
        title="Just Dropped: New Arrivals"
        subtitle="Freshly listed products recently approved across all marketplace categories"
        badgeText="New In"
        badgeTone="emerald"
        products={newestItems}
        isLoading={newestQuery.isLoading}
        viewAllHref="/sales/new-arrivals"
        viewAllLabel="Browse All Newest"
        actionTone="orange"
        maxItems={8}
      />

      {/* 12. Shop Top Brands Showcase */}
      <BrandSpotlightSection brands={brandsQuery.data ?? []} isLoading={brandsQuery.isLoading} />

      {/* 13. Budget Finds Under NPR 2,500 */}
      <ProductShowcaseSection
        title="Smart Budget Buys Under रू 2,500"
        subtitle="Everyday value essentials priced thoughtfully for quick picks"
        badgeText="Value Tier"
        badgeTone="yellow"
        products={budgetItems}
        isLoading={budgetQuery.isLoading}
        viewAllHref="/sales/budget-finds"
        viewAllLabel="All Under रू 2,500"
        actionTone="blue"
        maxItems={8}
      />

      {/* 14. Customer Favorites Mosaic */}
      <CustomerFavoritesMosaic
        brands={brandsQuery.data ?? []}
        products={favoriteProducts}
      />

      {/* 15. Top Rated by Customers */}
      <ProductShowcaseSection
        title="Top Rated by Customers"
        subtitle="Highest-rated products backed by verified buyer feedback"
        badgeText="4.5★ Favorites"
        badgeTone="blue"
        products={topRatedItems}
        isLoading={topRatedQuery.isLoading}
        viewAllHref="/sales/top-rated"
        viewAllLabel="View Highest Rated"
        actionTone="blue"
        maxItems={8}
      />

      {/* 16. Discover More Interactive Load-More Feed */}
      <DiscoverMoreFeed />

      {/* 17. Delivery Coverage Hub Selector, Shopping FAQs & Support CTA */}
      <MarketplaceGuideAndFaqSection />
    </div>
  );
}
