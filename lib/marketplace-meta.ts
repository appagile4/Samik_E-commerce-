import type { LucideIcon } from 'lucide-react';
import {
  Apple,
  BookOpen,
  Compass,
  HeartPulse,
  Home,
  Laptop,
  Package,
  Shirt,
  Sparkles,
} from 'lucide-react';
import type { ProductItem } from './types';

export interface CategoryVisualMeta {
  shortLabel: string;
  icon: LucideIcon;
  circleBg: string;
  iconColor: string;
}

const CATEGORY_VISUALS: Record<string, CategoryVisualMeta> = {
  groceries: {
    shortLabel: 'Daily Essentials',
    icon: Apple,
    circleBg: 'bg-[#FFF4EB]',
    iconColor: 'text-[#FF7300]',
  },
  electronics: {
    shortLabel: 'Electronics',
    icon: Laptop,
    circleBg: 'bg-[#EBF1FD]',
    iconColor: 'text-[#1A46B2]',
  },
  clothing: {
    shortLabel: 'Fashion',
    icon: Shirt,
    circleBg: 'bg-[#FFF4EB]',
    iconColor: 'text-[#FF7300]',
  },
  cosmetics: {
    shortLabel: 'Beauty & Care',
    icon: Sparkles,
    circleBg: 'bg-[#EBF1FD]',
    iconColor: 'text-[#1A46B2]',
  },
  pharmacy: {
    shortLabel: 'Pharmacy',
    icon: HeartPulse,
    circleBg: 'bg-[#EFFAF8]',
    iconColor: 'text-[#0F766E]',
  },
  'home-kitchen': {
    shortLabel: 'Home & Kitchen',
    icon: Home,
    circleBg: 'bg-[#FFF4EB]',
    iconColor: 'text-[#FF7300]',
  },
  'sports-outdoors': {
    shortLabel: 'Sports & Trek',
    icon: Compass,
    circleBg: 'bg-[#EBF1FD]',
    iconColor: 'text-[#1A46B2]',
  },
  'books-stationery': {
    shortLabel: 'Books & Desk',
    icon: BookOpen,
    circleBg: 'bg-[#FFF4EB]',
    iconColor: 'text-[#FF7300]',
  },
};

export function getCategoryVisual(slug: string, fallbackName?: string): CategoryVisualMeta {
  return (
    CATEGORY_VISUALS[slug] ?? {
      shortLabel: fallbackName || 'Shop',
      icon: Package,
      circleBg: 'bg-[#EBF1FD]',
      iconColor: 'text-[#1A46B2]',
    }
  );
}

export function getProductPricing(product: ProductItem) {
  const effectivePrice = product.discountPrice ?? product.basePrice;
  const hasDiscount =
    product.discountPrice !== null &&
    product.discountPrice !== undefined &&
    product.discountPrice < product.basePrice;
  const discountPct = hasDiscount
    ? Math.round(((product.basePrice - effectivePrice) / product.basePrice) * 100)
    : 0;
  return { effectivePrice, hasDiscount, discountPct };
}
