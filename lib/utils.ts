import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNpr(amount: number | string | undefined | null): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return 'NPR 0.00';
  return `NPR ${num.toLocaleString('en-NP', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const NEPAL_PROVINCES = [
  'Koshi',
  'Madhesh',
  'Bagmati',
  'Gandaki',
  'Lumbini',
  'Karnali',
  'Sudurpashchim',
] as const;

export const NEPAL_DELIVERY_HUBS = [
  { name: 'Kathmandu Valley', province: 'Bagmati', district: 'Kathmandu', pinCode: '44600', lat: 27.7172, lng: 85.324 },
  { name: 'Lalitpur (Patan)', province: 'Bagmati', district: 'Lalitpur', pinCode: '44700', lat: 27.6644, lng: 85.3188 },
  { name: 'Bhaktapur', province: 'Bagmati', district: 'Bhaktapur', pinCode: '44800', lat: 27.671, lng: 85.4298 },
  { name: 'Pokhara', province: 'Gandaki', district: 'Kaski', pinCode: '33700', lat: 28.2096, lng: 83.9856 },
  { name: 'Biratnagar', province: 'Koshi', district: 'Morang', pinCode: '56613', lat: 26.4525, lng: 87.2718 },
  { name: 'Chitwan (Bharatpur)', province: 'Bagmati', district: 'Chitwan', pinCode: '44200', lat: 27.6833, lng: 84.4333 },
] as const;

export function resolveDeliveryHubFromPinCode(
  pinCode: string | undefined | null,
  fallbackZone: { name: string; district: string; lat: number; lng: number },
) {
  const cleaned = (pinCode || '').trim();
  const matched = NEPAL_DELIVERY_HUBS.find((h) => h.pinCode === cleaned);
  if (matched) return matched;
  const fallbackHub = NEPAL_DELIVERY_HUBS.find(
    (h) => h.district.toLowerCase() === fallbackZone.district.toLowerCase(),
  );
  return {
    name: fallbackZone.name || fallbackHub?.name || 'Kathmandu Metropolitan City',
    province: fallbackHub?.province || 'Bagmati',
    district: fallbackZone.district || 'Kathmandu',
    pinCode: cleaned || fallbackHub?.pinCode || '44600',
    lat: fallbackZone.lat || 27.7172,
    lng: fallbackZone.lng || 85.324,
  };
}
