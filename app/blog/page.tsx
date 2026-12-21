import type { Metadata } from 'next';
import { PublicBlogListingClient } from '@/components/blog/PublicBlogListingClient';

export const metadata: Metadata = {
  title: 'Shopixo Blog | Buying Guides, Product Reviews & Marketplace Stories',
  description:
    'Discover expert product reviews, tech guides, fashion trends, and trusted seller stories on the official Shopixo Blog.',
};

export default function PublicBlogPage() {
  return <PublicBlogListingClient />;
}
