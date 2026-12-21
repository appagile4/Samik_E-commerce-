import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PublicBlogListingClient } from '@/components/blog/PublicBlogListingClient';

export const metadata: Metadata = {
  title: 'Topic Tags | Shopixo Blog',
  description: 'Explore Shopixo Blog articles by topic tag.',
};

async function TagStream({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicBlogListingClient initialTag={slug} />;
}

export default function BlogTagPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[#64748B]">
          Loading tagged articles...
        </div>
      }
    >
      <TagStream params={params} />
    </Suspense>
  );
}
