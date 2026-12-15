import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BookOpen, Clock, User } from 'lucide-react';
import { PublicBlogShareButton } from '@/components/blog/PublicBlogShareButton';
import { StorefrontFooter } from '@/components/layout/StorefrontFooter';
import { StorefrontHeader } from '@/components/layout/StorefrontHeader';
import { Badge } from '@/components/ui/Badge';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3100';

interface PublicArticlePayload {
  article: {
    _id: string;
    title: string;
    slug: string;
    shortDescription: string;
    contentHtml: string;
    featuredImage?: string;
    categoryName: string;
    categorySlug: string;
    tags: string[];
    authorName: string;
    seoTitle?: string;
    seoDescription?: string;
    canonicalUrl?: string;
    ogImage?: string;
    estimatedReadingTimeMinutes: number;
    publishedAt?: string;
  };
  author: {
    fullName: string;
    username?: string;
    profileImage?: string;
    bio?: string;
    bloggerRole?: string;
  };
  relatedArticles: Array<{
    slug: string;
    title: string;
    shortDescription: string;
    featuredImage?: string;
    categoryName: string;
    estimatedReadingTimeMinutes: number;
  }>;
}

async function fetchPublishedArticle(slug: string): Promise<PublicArticlePayload | null> {
  'use cache';
  try {
    const res = await fetch(`${API_BASE_URL}/blog/public/articles/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: PublicArticlePayload } & PublicArticlePayload;
    return json.data ?? json;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const payload = await fetchPublishedArticle(slug);
  if (!payload?.article) {
    return { title: 'Shopixo Blog' };
  }
  const art = payload.article;
  const title = art.seoTitle || art.title;
  const description = art.seoDescription || art.shortDescription;
  const image = art.ogImage || art.featuredImage;
  const url = `${SITE_URL}/blog/${art.slug}`;

  return {
    title: `${title} | Shopixo Blog`,
    description,
    alternates: { canonical: art.canonicalUrl || url },
    openGraph: {
      title,
      description,
      type: 'article',
      url,
      publishedTime: art.publishedAt,
      images: image ? [{ url: image }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

async function ArticleStreamBody({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const payload = await fetchPublishedArticle(slug);
  if (!payload?.article) {
    notFound();
  }

  const { article, author, relatedArticles } = payload;
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.shortDescription,
    image: article.featuredImage ? [article.featuredImage] : undefined,
    datePublished: article.publishedAt,
    author: { '@type': 'Person', name: author.fullName || article.authorName },
    publisher: { '@type': 'Organization', name: 'Shopixo' },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }}
      />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-10 space-y-8">
        <div className="flex items-center justify-between">
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0049C9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Shopixo Blog
          </Link>
          <PublicBlogShareButton slug={article.slug} title={article.title} />
        </div>

        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link href={`/blog/category/${article.categorySlug}`}>
              <Badge tone="blue">{article.categoryName}</Badge>
            </Link>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
              <Clock className="h-3.5 w-3.5" /> {article.estimatedReadingTimeMinutes} min read
            </span>
            {article.publishedAt && (
              <span className="text-xs text-[#64748B]">
                Published {new Date(article.publishedAt).toLocaleDateString()}
              </span>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-black leading-tight text-[#0F172A]">
            {article.title}
          </h1>
          <p className="text-base leading-relaxed text-[#475569]">{article.shortDescription}</p>
        </header>

        {article.featuredImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={article.featuredImage}
            alt={article.title}
            className="w-full max-h-[460px] rounded-3xl object-cover shadow-md"
          />
        )}

        <article
          className="prose prose-slate max-w-none text-base leading-relaxed text-[#1E293B]"
          dangerouslySetInnerHTML={{ __html: article.contentHtml }}
        />

        {article.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2">
            {article.tags.map((t) => (
              <Link key={t} href={`/blog/tag/${t}`}>
                <span className="rounded-lg bg-[#F1F5F9] px-3 py-1 text-xs font-semibold text-[#334155] hover:bg-[#DBEAFE] hover:text-[#0049C9]">
                  #{t}
                </span>
              </Link>
            ))}
          </div>
        )}

        <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0049C9] text-white font-bold">
            <User className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#0F172A]">
              {author.fullName || article.authorName}
            </p>
            <p className="text-xs text-[#64748B]">
              {author.bloggerRole || 'Editorial Contributor'}{' '}
              {author.username ? `• @${author.username}` : ''}
            </p>
            {author.bio && <p className="mt-1 text-xs text-[#475569]">{author.bio}</p>}
          </div>
        </section>

        {relatedArticles.length > 0 && (
          <section className="space-y-4 pt-4 border-t border-[#E2E8F0]">
            <h2 className="text-lg font-extrabold text-[#0F172A] flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#0049C9]" /> Related Reading
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {relatedArticles.map((rel) => (
                <Link
                  key={rel.slug}
                  href={`/blog/${rel.slug}`}
                  className="rounded-2xl border border-[#E2E8F0] p-4 hover:border-[#0049C9] transition"
                >
                  <Badge tone="blue">{rel.categoryName}</Badge>
                  <h3 className="mt-2 text-sm font-bold text-[#0F172A]">{rel.title}</h3>
                  <p className="mt-1 text-xs text-[#64748B] line-clamp-2">{rel.shortDescription}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}

export default function PublicBlogArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF]">
      <StorefrontHeader />
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-16 text-center text-sm text-[#64748B]">
            Loading Shopixo editorial article...
          </div>
        }
      >
        <ArticleStreamBody params={params} />
      </Suspense>
      <StorefrontFooter />
    </div>
  );
}
