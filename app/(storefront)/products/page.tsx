'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, LayoutGrid, List, Star } from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import { getProductPricing } from '@/lib/marketplace-meta';
import type { BrandItem, CategoryItem, ProductItem } from '@/lib/types';

function FilterSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[#E2E8F0] pb-3.5 last:border-b-0 last:pb-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between py-1 text-left text-xs font-extrabold text-[#0B235B] cursor-pointer"
      >
        <span>{title}</span>
        <ChevronDown
          className={`h-4 w-4 text-[#64748B] transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="mt-2.5 space-y-2">{children}</div>}
    </div>
  );
}

function ProductsBrowserContent() {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') || '');
  const [subcategoryId, setSubcategoryId] = useState(searchParams.get('subcategoryId') || '');
  const [brandId, setBrandId] = useState(searchParams.get('brandId') || '');
  const [vendorId, setVendorId] = useState(searchParams.get('vendorId') || '');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') || '');
  const [minDiscountPct, setMinDiscountPct] = useState<number>(0);
  const [minRating, setMinRating] = useState<number>(0);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const urlSort = searchParams.get('sort');
  const initialSort =
    urlSort === 'newest' ||
    urlSort === 'price_asc' ||
    urlSort === 'price_desc' ||
    urlSort === 'popular' ||
    urlSort === 'rating'
      ? urlSort
      : 'popular';
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating'>(
    initialSort,
  );
  const [page, setPage] = useState(1);
  const [pagedArea, setPagedArea] = useState(near);
  if (pagedArea !== near) {
    // A new area has its own list, so start from its first page
    setPagedArea(near);
    setPage(1);
  }

  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/public', { skipAuth: true }),
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const selectedCatObj = useMemo(
    () => categories.find((c) => c._id === categoryId),
    [categories, categoryId],
  );
  const resolvedRootId = selectedCatObj?.parentCategoryId || categoryId;
  const resolvedSubcatId =
    subcategoryId || (selectedCatObj?.parentCategoryId ? selectedCatObj._id : '');
  const brandFilterCategoryId = resolvedSubcatId || resolvedRootId;

  const brandsQuery = useQuery({
    queryKey: ['public-brands', brandFilterCategoryId || 'ALL'],
    queryFn: () =>
      apiRequest<BrandItem[]>(
        brandFilterCategoryId
          ? `/brands/public?categoryId=${encodeURIComponent(brandFilterCategoryId)}`
          : '/brands/public',
        { skipAuth: true },
      ),
  });

  const productsQuery = useQuery({
    queryKey: [
      'catalog-search',
      q,
      resolvedRootId,
      resolvedSubcatId,
      brandId,
      vendorId,
      minPrice,
      maxPrice,
      sort,
      page,
      near,
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (resolvedRootId) qs.set('categoryId', resolvedRootId);
      if (resolvedSubcatId) qs.set('subcategoryId', resolvedSubcatId);
      if (brandId) qs.set('brandId', brandId);
      if (vendorId) qs.set('vendorId', vendorId);
      if (minPrice) qs.set('minPrice', minPrice);
      if (maxPrice) qs.set('maxPrice', maxPrice);
      qs.set('sort', sort);
      qs.set('page', String(page));
      qs.set('limit', '20');
      return apiRequest<{
        items: ProductItem[];
        meta: { page: number; totalPages: number; total: number };
      }>(`/products/public?${qs.toString()}&${near}`, { skipAuth: true });
    },
  });

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentCategoryId),
    [categories],
  );
  const childrenByParent = useMemo(() => {
    const map = new Map<string, CategoryItem[]>();
    for (const c of categories) {
      if (c.parentCategoryId) {
        const list = map.get(c.parentCategoryId) ?? [];
        list.push(c);
        map.set(c.parentCategoryId, list);
      }
    }
    return map;
  }, [categories]);
  const brands = brandsQuery.data ?? [];
  const activeCategory = categories.find((c) => c._id === (resolvedSubcatId || resolvedRootId));

  const filteredItems = useMemo(() => {
    const raw = productsQuery.data?.items ?? [];
    return raw.filter((item) => {
      if (minDiscountPct > 0) {
        const { discountPct } = getProductPricing(item);
        if (discountPct < minDiscountPct) return false;
      }
      if (minRating > 0 && (item.ratingAvg ?? 0) < minRating) return false;
      if (featuredOnly && !item.isFeatured) return false;
      return true;
    });
  }, [productsQuery.data, minDiscountPct, minRating, featuredOnly]);

  const totalPages = productsQuery.data?.meta?.totalPages ?? 1;
  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, idx) => idx + 1),
    [totalPages],
  );

  const resetAllFilters = () => {
    setQ('');
    setCategoryId('');
    setSubcategoryId('');
    setBrandId('');
    setVendorId('');
    setMinPrice('');
    setMaxPrice('');
    setMinDiscountPct(0);
    setMinRating(0);
    setFeaturedOnly(false);
    setPage(1);
  };

  return (
    <div className="bg-[#FFFFFF]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-2 flex items-center gap-1.5 text-xs text-[#64748B]"
        >
          <Link href="/" className="hover:text-[#1A46B2]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link href="/products" onClick={resetAllFilters} className="hover:text-[#1A46B2]">
            Marketplace
          </Link>
          {activeCategory && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-[#0F172A]">{activeCategory.name}</span>
            </>
          )}
        </nav>

        {/* Title + Toolbar Row */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0B235B]">
              {activeCategory ? activeCategory.name : q ? `Results for "${q}"` : 'All Marketplace Products'}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#64748B] tabular-nums">
              {productsQuery.data?.meta?.total ?? 0} items found
              {vendorId ? ' · Filtered selection' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
              <span>Sort by:</span>
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as typeof sort);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-bold text-[#0F172A] focus:border-[#1A46B2] focus:outline-none"
              >
                <option value="popular">Popularity</option>
                <option value="newest">Newest Arrivals</option>
                <option value="price_asc">Price: Low to High (NPR)</option>
                <option value="price_desc">Price: High to Low (NPR)</option>
                <option value="rating">Customer Ratings</option>
              </select>
            </label>

            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#1A46B2] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Grid View</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white text-[#1A46B2] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
          {/* Collapsible Sidebar Filters */}
          <aside className="h-fit space-y-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-[0_2px_8px_rgba(15,23,42,0.03)]">
            <FilterSection title="Categories & Subcategories">
              <div className="grid grid-cols-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setCategoryId('');
                    setSubcategoryId('');
                    setBrandId('');
                    setPage(1);
                  }}
                  className={`rounded-md px-2 py-1 text-left text-xs transition-colors cursor-pointer ${
                    !resolvedRootId
                      ? 'bg-[#EBF1FD] font-bold text-[#1A46B2]'
                      : 'text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  All Categories
                </button>
                {rootCategories.map((cat) => {
                  const subcats = childrenByParent.get(cat._id) ?? [];
                  const isRootSelected = resolvedRootId === cat._id && !resolvedSubcatId;
                  const isRootExpanded = resolvedRootId === cat._id;
                  return (
                    <div key={cat._id} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryId(cat._id);
                          setSubcategoryId('');
                          setBrandId('');
                          setPage(1);
                        }}
                        className={`w-full rounded-md px-2 py-1 text-left text-xs transition-colors cursor-pointer ${
                          isRootSelected
                            ? 'bg-[#EBF1FD] font-bold text-[#1A46B2]'
                            : isRootExpanded
                              ? 'bg-[#F8FAFC] font-bold text-[#0F172A]'
                              : 'text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {cat.name}
                      </button>
                      {isRootExpanded && subcats.length > 0 && (
                        <div className="ml-2.5 space-y-0.5 border-l border-[#E2E8F0] pl-2">
                          {subcats.map((sub) => (
                            <button
                              key={sub._id}
                              type="button"
                              onClick={() => {
                                setCategoryId(cat._id);
                                setSubcategoryId(resolvedSubcatId === sub._id ? '' : sub._id);
                                setBrandId('');
                                setPage(1);
                              }}
                              className={`w-full rounded-md px-2 py-1 text-left text-[11px] transition-colors cursor-pointer ${
                                resolvedSubcatId === sub._id
                                  ? 'bg-[#EBF1FD] font-bold text-[#1A46B2]'
                                  : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                              }`}
                            >
                              {sub.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </FilterSection>

            <FilterSection title="Brand">
              {brandsQuery.isFetching ? (
                <p className="text-[11px] text-[#64748B]">Loading brands...</p>
              ) : brands.length === 0 ? (
                <p className="text-[11px] text-[#64748B]">No brands assigned to this category yet.</p>
              ) : (
                <div className="flex gap-1.5 overflow-x-auto pb-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBrandId('');
                      setPage(1);
                    }}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      !brandId
                        ? 'border-[#1A46B2] bg-[#1A46B2] text-white'
                        : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#1A46B2]'
                    }`}
                  >
                    All
                  </button>
                  {brands.map((brand) => {
                    const checked = brandId === brand._id;
                    return (
                      <button
                        key={brand._id}
                        type="button"
                        onClick={() => {
                          setBrandId(checked ? '' : brand._id);
                          setPage(1);
                        }}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          checked
                            ? 'border-[#1A46B2] bg-[#1A46B2] text-white'
                            : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#1A46B2]'
                        }`}
                      >
                        {brand.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={brand.logoUrl}
                            alt={brand.name}
                            className="h-4 w-4 rounded-full bg-white object-contain p-0.5"
                          />
                        ) : null}
                        {brand.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </FilterSection>

            <FilterSection title="Price (NPR)">
              <input
                type="range"
                min={0}
                max={15000}
                step={250}
                value={Number(maxPrice || 15000)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMaxPrice(val >= 15000 ? '' : String(val));
                  setPage(1);
                }}
                className="w-full accent-[#FF7300] cursor-pointer"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Min"
                  className="h-8 w-full rounded-md border border-[#CBD5E1] px-2 text-xs focus:border-[#1A46B2] focus:outline-none"
                />
                <span className="text-[11px] text-[#64748B]">to</span>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Max"
                  className="h-8 w-full rounded-md border border-[#CBD5E1] px-2 text-xs focus:border-[#1A46B2] focus:outline-none"
                />
              </div>
            </FilterSection>

            <FilterSection title="Discount">
              {[
                { label: '25% or more', pct: 25 },
                { label: '15% or more', pct: 15 },
                { label: '10% or more', pct: 10 },
              ].map((opt) => {
                const checked = minDiscountPct === opt.pct;
                return (
                  <label
                    key={opt.pct}
                    className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setMinDiscountPct(checked ? 0 : opt.pct)}
                      className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#1A46B2]"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </FilterSection>

            <FilterSection title="Customer Ratings">
              {[4.5, 4.0].map((r) => {
                const checked = minRating === r;
                return (
                  <label
                    key={r}
                    className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setMinRating(checked ? 0 : r)}
                      className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#1A46B2]"
                    />
                    <span className="inline-flex items-center gap-1">
                      <span>{r}</span>
                      <Star className="h-3 w-3 fill-[#FF7300] text-[#FF7300]" />
                      <span>& above</span>
                    </span>
                  </label>
                );
              })}
            </FilterSection>

            <FilterSection title="Availability">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={featuredOnly}
                  onChange={(e) => setFeaturedOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#1A46B2]"
                />
                <span>Featured Bestsellers Only</span>
              </label>
            </FilterSection>

            <Button variant="outline" size="sm" fullWidth onClick={resetAllFilters}>
              Reset All Filters
            </Button>
          </aside>

          {/* Product Results Grid / List */}
          <div>
            {productsQuery.isLoading ? (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            ) : productsQuery.isError ? (
              <ErrorState
                title="Search unavailable"
                message={(productsQuery.error as Error).message}
                onRetry={() => void productsQuery.refetch()}
              />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                title="No matching products found"
                description={`Try clearing filters. Showing shops that deliver to ${deliveryZone.name}. You can change your area at the top of the page.`}
                actionLabel="Clear All Filters"
                onAction={resetAllFilters}
              />
            ) : (
              <>
                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {filteredItems.map((product, idx) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        layout="grid"
                        actionTone={idx % 3 === 2 ? 'blue' : 'orange'}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredItems.map((product) => (
                      <ProductCard key={product._id} product={product} layout="list" />
                    ))}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#475569] hover:border-[#1A46B2] disabled:opacity-45 cursor-pointer"
                    >
                      Previous
                    </button>

                    {pageNumbers.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPage(num)}
                        className={`h-9 min-w-[36px] rounded-lg px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                          page === num
                            ? 'bg-[#1A46B2] text-white shadow-xs'
                            : 'border border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#1A46B2]'
                        }`}
                      >
                        {num}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#475569] hover:border-[#1A46B2] disabled:opacity-45 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductsBrowserShell() {
  const searchParams = useSearchParams();
  return <ProductsBrowserContent key={searchParams.toString()} />;
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 grid grid-cols-2 gap-4 sm:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      }
    >
      <ProductsBrowserShell />
    </Suspense>
  );
}
