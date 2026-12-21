'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BookOpen, Clock, Search, Tag, User } from 'lucide-react';
import { StorefrontHeader } from '@/components/layout/StorefrontHeader';
import { StorefrontFooter } from '@/components/layout/StorefrontFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useGetPublicBlogArticlesQuery } from '@/store/blogApi';

export function PublicBlogListingClient({
  initialCategory,
  initialTag,
}: {
  initialCategory?: string;
  initialTag?: string;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const query = useGetPublicBlogArticlesQuery({
    search: search || undefined,
    category: initialCategory,
    tag: initialTag,
    page,
    limit: 12,
  });

  const items = query.data?.items ?? [];
  const categories = query.data?.categories ?? [];
  const tags = query.data?.tags ?? [];
  const total = query.data?.total ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <StorefrontHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#0049C9] p-8 sm:p-10 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
                <BookOpen className="h-3.5 w-3.5" /> Shopixo Editorial &amp; Buying Guides
              </p>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
                {initialCategory
                  ? `Category: ${initialCategory.replace(/-/g, ' ')}`
                  : initialTag
                    ? `Tag: #${initialTag}`
                    : 'Stories, Reviews & Shopping Guides'}
              </h1>
              <p className="text-sm text-blue-100">
                Trusted product comparisons, verified seller spotlights, and smart shopping tips from our editorial desk.
              </p>
            </div>

            <div className="w-full sm:w-80">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search articles, topics..."
                  className="w-full rounded-2xl bg-white px-4 py-3 pl-10 text-sm text-[#0F172A] shadow outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Category Navigation */}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/blog">
            <span
              className={`inline-block rounded-full px-4 py-1.5 text-xs font-bold transition ${
                !initialCategory && !initialTag
                  ? 'bg-[#0049C9] text-white'
                  : 'bg-white border border-[#E2E8F0] text-[#475569] hover:border-[#0049C9]'
              }`}
            >
              All Stories
            </span>
          </Link>
          {categories.map((c) => (
            <Link key={c.slug} href={`/blog/category/${c.slug}`}>
              <span
                className={`inline-block rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  initialCategory === c.slug
                    ? 'bg-[#0049C9] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:border-[#0049C9]'
                }`}
              >
                {c.name} ({c.articleCount})
              </span>
            </Link>
          ))}
        </div>

        {query.isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-80 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-14 text-center space-y-2">
            <BookOpen className="mx-auto h-10 w-10 text-[#94A3B8]" />
            <p className="text-base font-bold text-[#0F172A]">No published articles match right now</p>
            <p className="text-xs text-[#64748B]">Check back shortly or browse another topic.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((art) => (
              <Link
                key={art._id}
                href={`/blog/${art.slug}`}
                className="group rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden shadow-sm hover:shadow-md transition flex flex-col"
              >
                {art.featuredImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={art.featuredImage}
                    alt={art.title}
                    className="h-48 w-full object-cover group-hover:scale-[1.02] transition-transform"
                  />
                ) : (
                  <div className="h-48 w-full bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] flex items-center justify-center">
                    <BookOpen className="h-10 w-10 text-[#0049C9]/40" />
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <Badge tone="blue">{art.categoryName}</Badge>
                      <span className="inline-flex items-center gap-1 text-[#64748B]">
                        <Clock className="h-3 w-3" /> {art.estimatedReadingTimeMinutes} min read
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold text-[#0F172A] group-hover:text-[#0049C9] line-clamp-2">
                      {art.title}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#475569] line-clamp-3">
                      {art.shortDescription}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[#F1F5F9] flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#334155]">
                      <User className="h-3 w-3" /> {art.authorName}
                    </span>
                    <span>
                      {art.publishedAt ? new Date(art.publishedAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        {total > 12 && (
          <div className="flex justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page * 12 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        )}

        {tags.length > 0 && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
              <Tag className="h-3.5 w-3.5" /> Popular Topics
            </p>
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => (
                <Link key={t.slug} href={`/blog/tag/${t.slug}`}>
                  <span className="inline-block rounded-lg bg-[#F1F5F9] px-3 py-1 text-xs font-semibold text-[#334155] hover:bg-[#DBEAFE] hover:text-[#0049C9]">
                    #{t.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </main>
      <StorefrontFooter />
    </div>
  );
}
