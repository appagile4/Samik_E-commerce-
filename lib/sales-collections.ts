import { Award, Flame, type LucideIcon, Sparkles, Tag } from 'lucide-react';

export type SaleCollectionSlug =
  | 'budget-finds'
  | 'new-arrivals'
  | 'top-rated'
  | 'flash-deals';

export interface SaleCollectionMeta {
  slug: SaleCollectionSlug;
  href: string;
  eyebrow: string;
  title: string;
  shortLabel: string;
  description: string;
  cta: string;
  gradient: string;
  pillClass: string;
  badgeTone: 'blue' | 'yellow' | 'emerald' | 'rose';
  actionTone: 'orange' | 'blue';
  icon: LucideIcon;
  defaultSort: 'popular' | 'newest' | 'rating' | 'price_asc' | 'price_desc';
  defaultMaxPrice?: number;
  discountedOnly?: boolean;
}

export const SALE_COLLECTIONS: Record<SaleCollectionSlug, SaleCollectionMeta> = {
  'budget-finds': {
    slug: 'budget-finds',
    href: '/sales/budget-finds',
    eyebrow: 'SMART VALUE PICKS',
    title: 'Budget Finds Under रू 2,500',
    shortLabel: 'Budget Finds',
    description: 'Everyday essentials, accessories & gifts curated to fit your budget.',
    cta: 'Shop Under रू 2,500',
    gradient: 'from-[#00266B] via-[#003F9E] to-[#005BE8]',
    pillClass: 'bg-[#FFEA05] text-[#00266B]',
    badgeTone: 'yellow',
    actionTone: 'blue',
    icon: Tag,
    defaultSort: 'popular',
    defaultMaxPrice: 2500,
  },
  'new-arrivals': {
    slug: 'new-arrivals',
    href: '/sales/new-arrivals',
    eyebrow: 'FRESHLY APPROVED',
    title: 'Just Dropped New Arrivals',
    shortLabel: 'New Arrivals',
    description: 'Explore the latest products added across electronics, fashion & home.',
    cta: 'Browse Newest',
    gradient: 'from-[#0F172A] via-[#1E293B] to-[#0049C9]',
    pillClass: 'bg-white text-[#00266B]',
    badgeTone: 'emerald',
    actionTone: 'orange',
    icon: Sparkles,
    defaultSort: 'newest',
  },
  'top-rated': {
    slug: 'top-rated',
    href: '/sales/top-rated',
    eyebrow: 'CUSTOMER CHOICE',
    title: 'Top Rated Marketplace Picks',
    shortLabel: 'Top Rated',
    description: 'Highly reviewed items trusted by shoppers across Nepal.',
    cta: 'See Top Rated',
    gradient: 'from-[#0F766E] via-[#0D9488] to-[#0284C7]',
    pillClass: 'bg-[#FFEA05] text-[#00266B]',
    badgeTone: 'blue',
    actionTone: 'blue',
    icon: Award,
    defaultSort: 'rating',
  },
  'flash-deals': {
    slug: 'flash-deals',
    href: '/sales/flash-deals',
    eyebrow: 'LIMITED TIME SAVINGS',
    title: 'Flash Deals & Price Drops',
    shortLabel: 'Flash Deals',
    description: 'Grab active markdowns before countdown timers reset.',
    cta: 'Explore All Deals',
    gradient: 'from-[#B91C1C] via-[#DC2626] to-[#F97316]',
    pillClass: 'bg-white text-[#991B1B]',
    badgeTone: 'rose',
    actionTone: 'orange',
    icon: Flame,
    defaultSort: 'popular',
    discountedOnly: true,
  },
};

export const SALE_COLLECTION_LIST: SaleCollectionMeta[] = [
  SALE_COLLECTIONS['budget-finds'],
  SALE_COLLECTIONS['new-arrivals'],
  SALE_COLLECTIONS['top-rated'],
  SALE_COLLECTIONS['flash-deals'],
];
