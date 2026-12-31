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
  { name: 'Birgunj', province: 'Madhesh', district: 'Parsa', pinCode: '44300', lat: 27.0104, lng: 84.8821 },
  { name: 'Butwal', province: 'Lumbini', district: 'Rupandehi', pinCode: '32907', lat: 27.7006, lng: 83.4484 },
  { name: 'Surkhet (Birendranagar)', province: 'Karnali', district: 'Surkhet', pinCode: '21700', lat: 28.6019, lng: 81.6339 },
  { name: 'Dhangadhi', province: 'Sudurpashchim', district: 'Kailali', pinCode: '10900', lat: 28.7056, lng: 80.5889 },
] as const;

/** Limits a product list to shops near the customer. Rounded to about 1 km: enough, and private. */
export function nearbyQuery(zone: { lat: number; lng: number }): string {
  return `lat=${zone.lat.toFixed(2)}&lng=${zone.lng.toFixed(2)}`;
}

export function nearestDeliveryHub(lat: number, lng: number) {
  const gap = (h: { lat: number; lng: number }) =>
    (h.lat - lat) ** 2 + ((h.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
  return NEPAL_DELIVERY_HUBS.reduce((best, h) => (gap(h) < gap(best) ? h : best));
}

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

export const CUSTOMER_GENDER_VALUES = [
  'MALE',
  'FEMALE',
  'OTHER',
  'PREFER_NOT_TO_SAY',
] as const;

export const CUSTOMER_LANGUAGE_VALUES = ['en', 'ne'] as const;

export interface CustomerProfileFormInput {
  fullName: string;
  phone: string;
  gender: string;
  preferredLanguage: string;
  avatarUrl?: string;
}

export interface CustomerProfileFieldErrors {
  fullName?: string;
  phone?: string;
  gender?: string;
  preferredLanguage?: string;
  avatarUrl?: string;
}

export function normalizeCustomerPhoneInput(rawPhone: string): string {
  let cleaned = rawPhone.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  if (/^\+9770(9[6-8]\d{8})$/.test(cleaned)) {
    return `+977${cleaned.slice(5)}`;
  }
  if (cleaned.startsWith('+')) return cleaned;
  if (/^0(9[6-8]\d{8})$/.test(cleaned)) return `+977${cleaned.slice(1)}`;
  if (/^9[6-8]\d{8}$/.test(cleaned)) return `+977${cleaned}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

export function validateCustomerProfileForm(
  input: CustomerProfileFormInput,
): CustomerProfileFieldErrors {
  const errors: CustomerProfileFieldErrors = {};

  const trimmedName = (input.fullName || '').trim();
  if (!trimmedName) {
    errors.fullName = 'Full name is required.';
  } else if (trimmedName.length < 2) {
    errors.fullName = 'Full name must be at least 2 characters long.';
  } else if (trimmedName.length > 80) {
    errors.fullName = 'Full name must not exceed 80 characters.';
  } else if (!/\p{L}/u.test(trimmedName) || !/^[ \p{L}.'-]+$/u.test(trimmedName)) {
    errors.fullName =
      'Full name can only contain letters, spaces, dots, hyphens, and apostrophes.';
  }

  const rawPhone = (input.phone || '').trim();
  if (rawPhone) {
    const normalizedPhone = normalizeCustomerPhoneInput(rawPhone);
    const isE164 = /^\+[1-9]\d{7,14}$/.test(normalizedPhone);
    const isValidNepalIf977 =
      !normalizedPhone.startsWith('+977') ||
      /^\+977(9[6-8]\d{8}|[1-9]\d{6,8})$/.test(normalizedPhone);
    if (!isE164 || !isValidNepalIf977) {
      errors.phone =
        'Please enter a valid mobile number with country code (e.g. +9779801234567 or 9801234567).';
    }
  }

  if (!CUSTOMER_GENDER_VALUES.includes(input.gender as (typeof CUSTOMER_GENDER_VALUES)[number])) {
    errors.gender = 'Please select a valid gender option.';
  }

  if (
    !CUSTOMER_LANGUAGE_VALUES.includes(
      input.preferredLanguage as (typeof CUSTOMER_LANGUAGE_VALUES)[number],
    )
  ) {
    errors.preferredLanguage = 'Please select a supported language.';
  }

  const trimmedAvatar = (input.avatarUrl || '').trim();
  if (trimmedAvatar) {
    try {
      const parsed = new URL(trimmedAvatar);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.avatarUrl = 'Please upload a valid profile photo or provide a valid image link.';
      }
    } catch {
      errors.avatarUrl = 'Please upload a valid profile photo or provide a valid image link.';
    }
  }

  return errors;
}
