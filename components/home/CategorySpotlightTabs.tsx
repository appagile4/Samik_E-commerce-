'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Layers } from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { useAppContext } from '@/components/providers/AppProviders';
import { nearbyQuery } from '@/lib/utils';
import { getCategoryVisual } from '@/lib/marketplace-meta';
import type { CategoryItem, ProductItem } from '@/lib/types';

export function CategorySpotlightTabs({ categories }: { categories: CategoryItem[] }) {
  const { deliveryZone } = useAppContext();
  const near = nearbyQuery(deliveryZone);
  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentCategoryId).slice(0, 8),
    [categories],
  );
  const [selectedId, setSelectedId] = useState<string>('');
  const activeCategoryId =
    selectedId && rootCategories.some((c) => c._id === selectedId)
      ? selectedId
      : (rootCategories[0]?._id ?? '');

  const activeCategory = useMemo(
    () => rootCategories.find((c) => c._id === activeCategoryId) ?? null,
    [rootCategories, activeCategoryId],
  );

  const subcategories = useMemo(
    () => categories.filter((c) => c.parentCategoryId === activeCategoryId),
    [categories, activeCategoryId],
  );

  const categoryProductsQuery = useQuery({
    queryKey: ['home-category-spotlight', activeCategoryId, near],
    enabled: Boolean(activeCategoryId),
    queryFn: () =>
      apiRequest<{ items: ProductItem[] }>(
        `/products/public?categoryId=${encodeURIComponent(activeCategoryId)}&limit=8&sort=popular&${near}`,
        { skipAuth: true },
      ),
  });

  if (rootCategories.length === 0) {
    return null;
  }

  const products = categoryProductsQuery.data?.items ?? [];

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="rounded-2xl border border-[#E2E8F0] bg-gradient-to-b from-[#F8FAFF] to-[#FFFFFF] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F0FE] text-[#0049C9]">
                <Layers className="h-4 w-4" />
              </span>
              <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
                Explore Inside Each Category
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              Switch categories to preview live best-selling products and subcategories
            </p>
          </div>

          {activeCategory ? (
            <Link
              href={`/products?categoryId=${activeCategory._id}`}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0049C9] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00389E]"
            >
              <span>Shop All {activeCategory.name}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>

        {/* Interactive Category Tabs */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1.5">
          {rootCategories.map((cat) => {
            const active = cat._id === activeCategoryId;
            const visual = getCategoryVisual(cat.slug, cat.name);
            const Icon = visual.icon;
            return (
              <button
                key={cat._id}
                type="button"
                onClick={() => setSelectedId(cat._id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'border-[#0049C9] bg-[#0049C9] text-white shadow-xs'
                    : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:border-[#0049C9]/50 hover:text-[#0049C9]'
                }`}
              >
                {cat.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="h-4.5 w-4.5 rounded-full object-cover"
                  />
                ) : (
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#FFEA05]' : visual.iconColor}`} />
                )}
                <span>{visual.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Subcategory Quick Jump Chips */}
        {subcategories.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#E2E8F0]/80 pt-3">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
              Subcategories:
            </span>
            {subcategories.slice(0, 10).map((sub) => (
              <Link
                key={sub._id}
                href={`/products?categoryId=${activeCategoryId}&subcategoryId=${sub._id}`}
                className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] transition-colors hover:border-[#0049C9] hover:bg-[#E8F0FE] hover:text-[#0049C9]"
              >
                {sub.name}
              </Link>
            ))}
          </div>
        ) : null}

        {/* Category Live Products Grid */}
        <div className="mt-5">
          {categoryProductsQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <ProductCardSkeleton key={idx} />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-8 text-center">
              <p className="text-sm font-bold text-[#0F172A]">
                No products listed under {activeCategory?.name || 'this category'} yet
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Choose another category tab above or browse our full product catalog.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product._id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
