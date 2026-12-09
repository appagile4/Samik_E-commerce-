import {
  BookOpen,
  Footprints,
  Layers,
  MonitorSmartphone,
  Pill,
  Shirt,
  ShoppingBasket,
  Sofa,
  Sparkles,
  Watch,
} from 'lucide-react-native';

export function getCategoryIcon(name: string) {
  const lower = name.toLowerCase();
  if (
    lower.includes('electr') ||
    lower.includes('mobile') ||
    lower.includes('phone') ||
    lower.includes('laptop') ||
    lower.includes('gadget')
  ) {
    return MonitorSmartphone;
  }
  if (lower.includes('fashion') || lower.includes('cloth') || lower.includes('apparel') || lower.includes('wear')) {
    return Shirt;
  }
  if (lower.includes('home') || lower.includes('kitchen') || lower.includes('furni') || lower.includes('living')) {
    return Sofa;
  }
  if (lower.includes('beauty') || lower.includes('care') || lower.includes('cosmetic')) {
    return Sparkles;
  }
  if (lower.includes('sport') || lower.includes('shoe') || lower.includes('fit') || lower.includes('outdoor')) {
    return Footprints;
  }
  if (lower.includes('grocer') || lower.includes('food') || lower.includes('daily')) {
    return ShoppingBasket;
  }
  if (lower.includes('pharm') || lower.includes('well') || lower.includes('health') || lower.includes('med')) {
    return Pill;
  }
  if (lower.includes('book') || lower.includes('station')) {
    return BookOpen;
  }
  if (lower.includes('watch') || lower.includes('access')) {
    return Watch;
  }
  return Layers;
}
