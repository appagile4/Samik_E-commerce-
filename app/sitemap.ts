import type { MetadataRoute } from 'next';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3100';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${SITE_URL}/blog`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/support`, changeFrequency: 'weekly', priority: 0.6 },
  ];

  try {
    const res = await fetch(`${API_BASE_URL}/blog/public/sitemap`, {
      cache: 'no-store',
    });
    if (!res.ok) return staticEntries;
    const json = (await res.json()) as {
      data?: {
        articles?: Array<{ slug: string; updatedAt?: string; publishedAt?: string }>;
        categories?: Array<{ slug: string; updatedAt?: string }>;
      };
    };
    const articles = json.data?.articles ?? [];
    const categories = json.data?.categories ?? [];

    return [
      ...staticEntries,
      ...categories.map((c) => ({
        url: `${SITE_URL}/blog/category/${c.slug}`,
        lastModified: c.updatedAt ? new Date(c.updatedAt) : new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
      ...articles.map((a) => ({
        url: `${SITE_URL}/blog/${a.slug}`,
        lastModified: a.updatedAt
          ? new Date(a.updatedAt)
          : a.publishedAt
            ? new Date(a.publishedAt)
            : new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return staticEntries;
  }
}
