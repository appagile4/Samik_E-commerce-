'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import type { MarketplaceBannerItem, ProductItem } from '@/lib/types';
import { formatNpr } from '@/lib/utils';
import { CountdownPill } from './CountdownPill';

function computeSecondsRemaining(targetIso?: string | null): number {
  if (!targetIso) return 28800;
  const diff = Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000);
  return diff > 0 ? diff : 3600;
}

export function DynamicDealsBannerCarousel({
  banners,
  fallbackProducts = [],
}: {
  banners: MarketplaceBannerItem[];
  fallbackProducts?: ProductItem[];
}) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (banners.length <= 1) return;
    const t = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % banners.length);
    }, 5500);
    return () => window.clearInterval(t);
  }, [banners.length]);

  if (!banners || banners.length === 0) return null;

  const safeIdx = idx % banners.length;
  const active = banners[safeIdx];
  const featured =
    active.featuredProducts && active.featuredProducts.length > 0
      ? active.featuredProducts.slice(0, 3)
      : fallbackProducts.slice(0, 3);
  const gradFrom = active.gradientFrom || '#0B4CD4';
  const gradTo = active.gradientTo || '#1662F0';
  const accent = active.accentColor || '#FFD400';

  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
      <div
        className="relative overflow-hidden rounded-2xl px-6 py-6 text-white shadow-md sm:px-8"
        style={{
          background: `linear-gradient(110deg, ${gradFrom} 0%, ${gradTo} 100%)`,
        }}
      >
        {active.bannerImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={active.bannerImageUrl}
            alt={active.headline}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          />
        ) : null}

        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-[1.2fr_0.95fr]">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-[#0F172A]"
                style={{ backgroundColor: accent }}
              >
                <Zap className="h-3 w-3" />
                {active.eyebrow}
              </span>
              {active.countdownEndsAt ? (
                <CountdownPill initialSeconds={computeSecondsRemaining(active.countdownEndsAt)} />
              ) : null}
            </div>

            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              {active.headline}
            </h2>
            {active.subline ? (
              <p className="max-w-xl text-xs text-white/85 sm:text-sm">{active.subline}</p>
            ) : null}

            <div className="pt-1">
              <Link
                href={active.ctaHref || '/deals'}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-[#00266B] shadow transition-all hover:brightness-95"
                style={{ backgroundColor: accent }}
              >
                <span>{active.ctaLabel || 'Shop Flash Deals'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {featured.length > 0 ? (
            <div className="grid grid-cols-3 gap-2.5">
              {featured.map((prod) => (
                <Link
                  key={prod._id}
                  href={`/products/${prod._id}`}
                  className="group overflow-hidden rounded-xl border border-white/25 bg-white p-2 text-[#0F172A] shadow-md transition-transform hover:-translate-y-0.5"
                >
                  <div className="aspect-square overflow-hidden rounded-lg bg-[#F8FAFC]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={prod.mainImageUrl}
                      alt={prod.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] font-bold">{prod.name}</p>
                  <p className="text-[11px] font-extrabold text-[#0049C9] tabular-nums">
                    {formatNpr(prod.discountPrice ?? prod.basePrice)}
                  </p>
                </Link>
              ))}
            </div>
          ) : active.bannerImageUrl ? (
            <div className="overflow-hidden rounded-xl border border-white/25 bg-white/10 shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={active.bannerImageUrl}
                alt={active.headline}
                className="h-36 w-full object-cover"
              />
            </div>
          ) : null}
        </div>

        {banners.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous deals banner"
              onClick={() => setIdx((prev) => (prev - 1 + banners.length) % banners.length)}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/25 p-1 text-white hover:bg-black/45 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next deals banner"
              onClick={() => setIdx((prev) => (prev + 1) % banners.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/25 p-1 text-white hover:bg-black/45 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <div className="relative z-10 mt-4 flex items-center justify-center gap-1.5">
              {banners.map((b, bIdx) => (
                <button
                  key={b._id}
                  type="button"
                  onClick={() => setIdx(bIdx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    bIdx === safeIdx ? 'w-6' : 'w-1.5 bg-white/45'
                  }`}
                  style={bIdx === safeIdx ? { backgroundColor: accent } : undefined}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
