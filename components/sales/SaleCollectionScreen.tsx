'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, Search, SlidersHorizontal, Star, Tag } from 'lucide-react';
import { CountdownPill } from '@/components/home/CountdownPill';
import { DynamicDealsBannerCarousel } from '@/components/home/DynamicDealsBannerCarousel';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PaginationBar, paginateSlice } from '@/components/ui/PaginationBar';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import { getProductPricing } from '@/lib/marketplace-meta';
import {
  SALE_COLLECTION_LIST,
  SALE_COLLECTIONS,
  type SaleCollectionSlug,
} from '@/lib/sales-collections';
import type { BrandItem, CategoryItem, MarketplaceBannerItem, ProductItem } from '@/lib/types';

type SortOption = 'popular' | 'newest' | 'rating' | 'price_asc' | 'price_desc';

const BUDGET_CAPS = [
  { label: 'Under रू 2,500', value: 2500 },
  { label: 'Under रू 1,500', value: 1500 },
  { label: 'Under रू 1,000', value: 1000 },
  { label: 'Under रू 500', value: 500 },
];

const RATING_TIERS = [
  { label: 'All Top Rated', value: 0 },
  { label: '4.5★ & Above', value: 4.5 },
  { label: '4.0★ & Above', value: 4.0 },
];

const DISCOUNT_TIERS = [
  { label: 'All Markdowns', value: 0 },
  { label: '10%+ OFF', value: 10 },
  { label: '20%+ OFF', value: 20 },
  { label: '35%+ OFF', value: 35 },
];

export function SaleCollectionScreen({ slug }: { slug: SaleCollectionSlug }) {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const config = SALE_COLLECTIONS[slug];
  const Icon = config.icon;

  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sort, setSort] = useState<SortOption>(config.defaultSort);
  const [budgetCap, setBudgetCap] = useState<number>(config.defaultMaxPrice ?? 2500);
  const [minRating, setMinRating] = useState<number>(0);
  const [minDiscountPct, setMinDiscountPct] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [pagedArea, setPagedArea] = useState(near);
  if (pagedArea !== near) {
    // A new area has its own list, so start from its first page
    setPagedArea(near);
    setPage(1);
  }

  const clientSideFilterActive =
    Boolean(config.discountedOnly) || minRating > 0 || minDiscountPct > 0;
  const pageLimit = 20;

  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/public', { skipAuth: true }),
  });

  const brandsQuery = useQuery({
    queryKey: ['public-brands', selectedCategoryId || 'ALL'],
    queryFn: () =>
      apiRequest<BrandItem[]>(
        selectedCategoryId
          ? `/brands/public?categoryId=${encodeURIComponent(selectedCategoryId)}`
          : '/brands/public',
        { skipAuth: true },
      ),
  });

  const dealsBannersQuery = useQuery({
    queryKey: ['public-banners', 'WEBSITE', 'DEALS_BANNER', near],
    enabled: slug === 'flash-deals',
    queryFn: () =>
      apiRequest<MarketplaceBannerItem[]>(
        `/catalog/public/banners?platform=WEBSITE&placement=DEALS_BANNER&${near}`,
        { skipAuth: true },
      ),
  });

  const productsQuery = useQuery({
    queryKey: [
      'sale-collection-products',
      slug,
      selectedCategoryId,
      selectedBrandId,
      searchTerm,
      sort,
      slug === 'budget-finds' ? budgetCap : null,
      clientSideFilterActive ? 'client-slice' : page,
      near,
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (selectedCategoryId) qs.set('categoryId', selectedCategoryId);
      if (selectedBrandId) qs.set('brandId', selectedBrandId);
      if (searchTerm.trim()) qs.set('q', searchTerm.trim());
      if (slug === 'budget-finds') qs.set('maxPrice', String(budgetCap));
      qs.set('sort', sort);
      qs.set('page', clientSideFilterActive ? '1' : String(page));
      qs.set('limit', clientSideFilterActive ? '60' : String(pageLimit));
      return apiRequest<{
        items: ProductItem[];
        meta: { page: number; limit: number; total: number; totalPages: number };
      }>(`/products/public?${qs.toString()}&${near}`, { skipAuth: true });
    },
  });

  const rootCategories = useMemo(
    () => (categoriesQuery.data ?? []).filter((c) => !c.parentCategoryId),
    [categoriesQuery.data],
  );
  const brands = brandsQuery.data ?? [];

  const filteredClientItems = useMemo(() => {
    const raw = productsQuery.data?.items ?? [];
    if (!clientSideFilterActive) return raw;

    return raw
      .filter((item) => {
        const { hasDiscount, discountPct } = getProductPricing(item);
        if (config.discountedOnly && !hasDiscount) return false;
        if (minDiscountPct > 0 && discountPct < minDiscountPct) return false;
        if (minRating > 0 && Number(item.ratingAvg ?? 0) < minRating) return false;
        return true;
      })
      .sort((a, b) => {
        if (slug === 'flash-deals' && sort === 'popular') {
          return getProductPricing(b).discountPct - getProductPricing(a).discountPct;
        }
        return 0;
      });
  }, [
    productsQuery.data?.items,
    clientSideFilterActive,
    config.discountedOnly,
    minDiscountPct,
    minRating,
    slug,
    sort,
  ]);

  const sliced = useMemo(() => {
    if (clientSideFilterActive) {
      return paginateSlice(filteredClientItems, page, pageLimit);
    }
    const items = productsQuery.data?.items ?? [];
    const meta = productsQuery.data?.meta;
    return {
      pageItems: items,
      safePage: meta?.page ?? page,
      total: meta?.total ?? items.length,
      totalPages: meta?.totalPages ?? 1,
    };
  }, [clientSideFilterActive, filteredClientItems, page, productsQuery.data]);

  const resetAllFilters = () => {
    setSelectedCategoryId('');
    setSelectedBrandId('');
    setSearchTerm('');
    setSort(config.defaultSort);
    setBudgetCap(config.defaultMaxPrice ?? 2500);
    setMinRating(0);
    setMinDiscountPct(0);
    setPage(1);
  };

  return (
    <div className="min-h-[75vh] bg-[#FFFFFF] pb-14">
      <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 space-y-6">
        {/* Breadcrumb + Quick Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-1.5 text-xs text-[#64748B]">
            <Link href="/" className="font-semibold hover:text-[#0049C9]">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <Link href="/sales" className="font-semibold hover:text-[#0049C9]">
              Curated Sales
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-bold text-[#0F172A]">{config.shortLabel}</span>
          </nav>

          {/* Switch cleanly between the 4 sale screens */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SALE_COLLECTION_LIST.map((sale) => {
              const active = sale.slug === slug;
              return (
                <Link
                  key={sale.slug}
                  href={sale.href}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[#0049C9] bg-[#0049C9] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0049C9]/60 hover:text-[#0049C9]'
                  }`}
                >
                  {sale.shortLabel}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Dedicated Sale Hero Banner */}
        <div
          className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${config.gradient} p-6 text-white shadow-md sm:p-8`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 rounded-full bg-white/10 blur-2xl"
          />

          <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider ${config.pillClass}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {config.eyebrow}
                </span>
                {slug === 'flash-deals' ? <CountdownPill initialSeconds={31512} /> : null}
              </div>

              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{config.title}</h1>
              <p className="text-xs leading-relaxed text-white/85 sm:text-sm">
                {config.description}
              </p>

              {/* Sale-specific quick preset bar */}
              {slug === 'budget-finds' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {BUDGET_CAPS.map((cap) => {
                    const active = budgetCap === cap.value;
                    return (
                      <button
                        key={cap.value}
                        type="button"
                        onClick={() => {
                          setBudgetCap(cap.value);
                          setPage(1);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFEA05] text-[#00266B]'
                            : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {cap.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {slug === 'top-rated' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {RATING_TIERS.map((tier) => {
                    const active = minRating === tier.value;
                    return (
                      <button
                        key={tier.label}
                        type="button"
                        onClick={() => {
                          setMinRating(tier.value);
                          setPage(1);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFEA05] text-[#00266B]'
                            : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {tier.value > 0 ? <Star className="h-3 w-3 fill-current" /> : null}
                        <span>{tier.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {slug === 'flash-deals' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {DISCOUNT_TIERS.map((tier) => {
                    const active = minDiscountPct === tier.value;
                    return (
                      <button
                        key={tier.label}
                        type="button"
                        onClick={() => {
                          setMinDiscountPct(tier.value);
                          setPage(1);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFEA05] text-[#00266B]'
                            : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col items-start gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur-xs sm:items-end">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                Matching Items
              </span>
              <span className="text-2xl font-black text-[#FFEA05] tabular-nums">
                {productsQuery.isLoading ? '...' : sliced.total}
              </span>
              <Link
                href="/products"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-white hover:underline"
              >
                <span>Open Full Catalog</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>

        {/* Dynamic Deals Banners on Flash Deals screen */}
        {slug === 'flash-deals' && (dealsBannersQuery.data?.length ?? 0) > 0 ? (
          <div className="-mx-4 sm:-mx-6">
            <DynamicDealsBannerCarousel
              banners={dealsBannersQuery.data ?? []}
              fallbackProducts={filteredClientItems.slice(0, 3)}
            />
          </div>
        ) : null}

        {/* Search + Category Pills + Brand + Sort Toolbar */}
        <div className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <div className="grid gap-3 md:grid-cols-[1fr_200px_200px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder={`Search within ${config.title}...`}
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 text-xs text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <select
              value={selectedBrandId}
              onChange={(e) => {
                setSelectedBrandId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by brand"
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
            >
              <option value="">All Brands ({brands.length})</option>
              {brands.map((brand) => (
                <option key={brand._id} value={brand._id}>
                  {brand.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#64748B]" />
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as SortOption);
                  setPage(1);
                }}
                aria-label="Sort collection"
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
              >
                <option value="popular">Most Popular</option>
                <option value="newest">Newest First</option>
                <option value="rating">Highest Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {/* Root Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('');
                setSelectedBrandId('');
                setPage(1);
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                !selectedCategoryId
                  ? 'border-[#0049C9] bg-[#0049C9] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0049C9]/60'
              }`}
            >
              All Categories
            </button>
            {rootCategories.map((cat) => (
              <button
                key={cat._id}
                type="button"
                onClick={() => {
                  setSelectedCategoryId(cat._id);
                  setSelectedBrandId('');
                  setPage(1);
                }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  selectedCategoryId === cat._id
                    ? 'border-[#0049C9] bg-[#0049C9] text-white'
                    : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0049C9]/60'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Results Grid */}
        {productsQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <ProductCardSkeleton key={idx} />
            ))}
          </div>
        ) : productsQuery.isError ? (
          <ErrorState
            title={`Unable to load ${config.title}`}
            message={(productsQuery.error as Error).message}
            onRetry={() => void productsQuery.refetch()}
          />
        ) : sliced.pageItems.length === 0 ? (
          <EmptyState
            icon={Tag}
            title={`No items match these filters in ${config.shortLabel}`}
            description={`Try resetting the filters. Showing shops that deliver to ${deliveryZone.name}. You can change your area at the top of the page.`}
            actionLabel="Reset Filters"
            onAction={resetAllFilters}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {sliced.pageItems.map((product) => (
                <ProductCard
                  key={product._id}
                  product={product}
                  actionTone={config.actionTone}
                />
              ))}
            </div>

            <PaginationBar
              page={sliced.safePage}
              totalPages={sliced.totalPages}
              total={sliced.total}
              limit={pageLimit}
              loading={productsQuery.isFetching}
              onPageChange={(nextPage) => setPage(nextPage)}
              itemLabel="products"
            />
          </>
        )}
      </div>
    </div>
  );
}
