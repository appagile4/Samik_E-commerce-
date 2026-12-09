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
  { name: 'Kathmandu Valley', district: 'Kathmandu', lat: 27.7172, lng: 85.324 },
  { name: 'Lalitpur (Patan)', district: 'Lalitpur', lat: 27.6644, lng: 85.3188 },
  { name: 'Bhaktapur', district: 'Bhaktapur', lat: 27.671, lng: 85.4298 },
  { name: 'Pokhara', district: 'Kaski', lat: 28.2096, lng: 83.9856 },
  { name: 'Biratnagar', district: 'Morang', lat: 26.4525, lng: 87.2718 },
  { name: 'Chitwan (Bharatpur)', district: 'Chitwan', lat: 27.6833, lng: 84.4333 },
] as const;
