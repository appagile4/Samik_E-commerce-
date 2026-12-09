'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, ShoppingBag, Sparkles } from 'lucide-react';
import type { MarketplaceBannerItem, ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';

const FALLBACK_HERO_SLIDES = [
  {
    _id: 'default-1',
    eyebrow: 'THE BIG SHOPPING FESTIVAL',
    headline: 'Up to 60% OFF on Top Brands',
    subline:
      'Exclusive deals on Electronics, Fashion, Groceries & more | Fast Ward Delivery & Easy Returns',
    ctaLabel: 'Explore Deals',
    ctaHref: '/deals',
    badgeLeft: 'New Launch',
    badgeRight: 'Best Sellers',
    gradientFrom: '#002266',
    gradientTo: '#005BE8',
    accentColor: '#FFEA05',
    bannerImageUrl: null as string | null,
    featuredProducts: [] as ProductItem[],
  },
];

export function HeroCarousel({
  showcaseProducts,
  dynamicBanners,
}: {
  showcaseProducts: ProductItem[];
  dynamicBanners?: MarketplaceBannerItem[];
}) {
  const slides =
    dynamicBanners && dynamicBanners.length > 0 ? dynamicBanners : FALLBACK_HERO_SLIDES;
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const safeIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const slide = slides[safeIdx];
  const curated =
    slide.featuredProducts && slide.featuredProducts.length > 0
      ? slide.featuredProducts.slice(0, 3)
      : showcaseProducts.slice(0, 3);

  const gradFrom = slide.gradientFrom || '#002266';
  const gradTo = slide.gradientTo || '#005BE8';
  const accent = slide.accentColor || '#FFEA05';

  return (
    <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
      <div
        className="relative overflow-hidden rounded-2xl px-6 py-8 text-white shadow-[0_12px_32px_rgba(0,73,201,0.22)] sm:px-10 sm:py-10"
        style={{
          background: `linear-gradient(90deg, ${gradFrom} 0%, ${gradTo} 100%)`,
        }}
      >
        {slide.bannerImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={slide.bannerImageUrl}
            alt={slide.headline}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          />
        ) : null}

        {/* Decorative Diagonal Geometry */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-72 w-72 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-20 bottom-0 h-44 w-44 rotate-12 rounded-3xl"
          style={{ backgroundColor: `${accent}3D` }}
        />

        <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1.25fr_0.95fr]">
          {/* Left Copy */}
          <div className="space-y-3.5">
            <p
              className="text-xl font-black tracking-tight uppercase sm:text-3xl"
              style={{ color: accent }}
            >
              {slide.eyebrow}
            </p>
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
              {slide.headline}
            </h1>
            {slide.subline ? (
              <p className="max-w-xl text-xs leading-relaxed text-white/85 sm:text-sm">
                {slide.subline}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href={slide.ctaHref || '/deals'}
                className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-extrabold text-[#00266B] shadow-md transition-all hover:brightness-95 hover:translate-y-[-1px]"
                style={{ backgroundColor: accent }}
              >
                <span>{slide.ctaLabel || 'Explore Deals'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/products"
                className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white hover:text-[#0049C9]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>All Products</span>
              </Link>
            </div>
          </div>

          {/* Right Product Showcase Trio (3 Admin-Selected / Seller-Paid Featured Products) */}
          <div className="relative flex items-center justify-center gap-3">
            {slide.badgeLeft ? (
              <span
                className="absolute -left-2 -top-3 z-20 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold text-[#00266B] shadow-md"
                style={{ backgroundColor: accent }}
              >
                <Sparkles className="h-3 w-3" />
                {slide.badgeLeft}
              </span>
            ) : null}
            {slide.badgeRight ? (
              <span
                className="absolute -right-1 -top-3 z-20 rounded-full px-3 py-1 text-[11px] font-extrabold text-[#00266B] shadow-md"
                style={{ backgroundColor: accent }}
              >
                {slide.badgeRight}
              </span>
            ) : null}

            {curated.length > 0 ? (
              <div className="grid w-full grid-cols-3 gap-2.5">
                {curated.map((item, idx) => (
                  <Link
                    key={item._id}
                    href={`/products/${item._id}`}
                    className={`group overflow-hidden rounded-xl border border-white/25 bg-white p-2 text-[#0F172A] shadow-lg transition-transform hover:-translate-y-1 ${
                      idx === 1 ? 'scale-104 z-10' : 'opacity-95'
                    }`}
                  >
                    <div className="aspect-square overflow-hidden rounded-lg bg-[#F8FAFC]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.mainImageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <p className="mt-1.5 line-clamp-1 text-[11px] font-bold text-[#0F172A]">
                      {item.name}
                    </p>
                    <p className="text-[11px] font-extrabold text-[#0049C9] tabular-nums">
                      {formatNpr(item.discountPrice ?? item.basePrice)}
                    </p>
                  </Link>
                ))}
              </div>
            ) : slide.bannerImageUrl ? (
              <div className="w-full overflow-hidden rounded-xl border border-white/25 bg-white/10 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.bannerImageUrl}
                  alt={slide.headline}
                  className="h-48 w-full object-cover"
                />
              </div>
            ) : (
              <div className="h-44 w-full rounded-xl border border-white/20 bg-white/10 backdrop-blur-xs" />
            )}
          </div>
        </div>

        {/* Carousel Controls & Dots */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous banner slide"
              onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
              className="absolute left-2.5 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/25 p-1.5 text-white/90 hover:bg-black/45 sm:block cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next banner slide"
              onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
              className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/25 p-1.5 text-white/90 hover:bg-black/45 sm:block cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="relative z-10 mt-5 flex items-center justify-center gap-2">
              {slides.map((s, idx) => (
                <button
                  key={s._id}
                  type="button"
                  aria-label={`Show banner ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === safeIdx ? 'w-7' : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                  style={idx === safeIdx ? { backgroundColor: accent } : undefined}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
