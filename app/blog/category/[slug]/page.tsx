import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PublicBlogListingClient } from '@/components/blog/PublicBlogListingClient';

export const metadata: Metadata = {
  title: 'Category Articles | Shopixo Blog',
  description: 'Browse curated guides and editorial stories by category on Shopixo Blog.',
};

async function CategoryStream({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicBlogListingClient initialCategory={slug} />;
}

export default function BlogCategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[#64748B]">
          Loading category articles...
        </div>
      }
    >
      <CategoryStream params={params} />
    </Suspense>
  );
}
