'use client';

import React from 'react';
import Link from 'next/link';
import { CreditCard } from 'lucide-react';
import { getCategoryVisual } from '@/lib/marketplace-meta';
import type { CategoryItem } from '@/lib/types';

export function ShopByCategoriesRail({ categories }: { categories: CategoryItem[] }) {
  const rootOnly = categories.filter((c) => !c.parentCategoryId);
  const visibleCategories = (rootOnly.length > 0 ? rootOnly : categories).slice(0, 8);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">Shop by Categories</h2>
        <Link
          href="/products"
          className="text-xs font-bold text-[#0049C9] hover:text-[#8A6400] transition-colors"
        >
          View All
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {visibleCategories.map((cat) => {
          const visual = getCategoryVisual(cat.slug, cat.name);
          const Icon = visual.icon;
          return (
            <Link
              key={cat._id}
              href={`/products?categoryId=${cat._id}`}
              className="group flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5 shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-all hover:border-[#0049C9] hover:shadow-sm"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full ${visual.circleBg} transition-transform group-hover:scale-105`}
              >
                {cat.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Icon className={`h-5 w-5 ${visual.iconColor}`} />
                )}
              </span>
              <span className="line-clamp-2 text-xs font-bold text-[#0F172A] group-hover:text-[#0049C9]">
                {visual.shortLabel}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function PartnershipDealsBanner() {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-7 sm:px-6">
      <div className="grid items-center gap-6 rounded-2xl border border-[#BED4FA] bg-gradient-to-r from-[#E8F0FE] via-[#F7FAFF] to-[#FEFCE8] px-6 py-5 sm:grid-cols-[1.2fr_1fr]">
        <div className="flex items-center gap-4">
          <div className="hidden h-16 w-26 shrink-0 flex-col justify-between rounded-xl bg-gradient-to-br from-[#00266B] to-[#0049C9] p-2.5 text-white shadow-md sm:flex">
            <div className="flex items-center justify-between">
              <CreditCard className="h-4 w-4 text-[#FFEA05]" />
              <span className="text-[10px] font-black tracking-wider">PAY</span>
            </div>
            <span className="text-[10px] font-bold tracking-widest text-white/90">
              SAMIK NP
            </span>
          </div>

          <div>
            <h3 className="text-base font-extrabold text-[#00266B] sm:text-lg">
              Exclusive Partnership Deals
            </h3>
            <p className="text-sm font-bold text-[#0F172A]">10% Instant Wallet Cashback</p>
            <p className="text-xs text-[#475569]">
              on eSewa, Khalti, Fonepay & zero-fee COD within 10 km
            </p>
          </div>
        </div>

        <div className="space-y-2 sm:border-l sm:border-[#BED4FA] sm:pl-6">
          <p className="text-center text-xs font-bold text-[#00266B] sm:text-left">
            Supported Nepal Payment Partners
          </p>
          <div className="grid grid-cols-4 gap-2">
            {[
              { name: 'eSewa', tone: 'text-[#16A34A]' },
              { name: 'Khalti', tone: 'text-[#5C2D91]' },
              { name: 'Fonepay', tone: 'text-[#DC2626]' },
              { name: 'VISA / COD', tone: 'text-[#0049C9]' },
            ].map((partner) => (
              <Link
                key={partner.name}
                href="/products"
                className="flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-2 text-center text-xs font-extrabold shadow-2xs transition-colors hover:border-[#0049C9]"
              >
                <span className={partner.tone}>{partner.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
