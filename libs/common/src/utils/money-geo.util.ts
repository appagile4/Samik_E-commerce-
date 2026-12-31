import Decimal from 'decimal.js';

export function toDecimal(value: Decimal.Value): Decimal {
  return new Decimal(value);
}

export function roundMoney(value: Decimal.Value): string {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(3));
}

export function getKathmanduTimeParts(date = new Date()): {
  hour: number;
  minute: number;
  dayOfWeek: number;
  hhmm: string;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    hour,
    minute,
    dayOfWeek: weekdayMap[map.weekday] ?? 0,
    hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    isoDate: `${map.year}-${map.month}-${map.day}`,
  };
}

export interface SimplifiedAddressInput {
  fullName?: string;
  phone?: string;
  province?: string;
  district?: string;
  municipality?: string;
  wardNumber?: number;
  street?: string;
  pinCode?: string | null;
  houseNumber?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  deliveryInstructions?: string;
  label?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';
  addressType?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';
}

const PIN_HUB_DEFAULTS: Record<
  string,
  { province: string; district: string; municipality: string; lat: number; lng: number }
> = {
  '44600': {
    province: 'Bagmati',
    district: 'Kathmandu',
    municipality: 'Kathmandu Metropolitan City',
    lat: 27.7172,
    lng: 85.324,
  },
  '44700': {
    province: 'Bagmati',
    district: 'Lalitpur',
    municipality: 'Lalitpur Metropolitan City',
    lat: 27.6644,
    lng: 85.3188,
  },
  '44800': {
    province: 'Bagmati',
    district: 'Bhaktapur',
    municipality: 'Bhaktapur Municipality',
    lat: 27.671,
    lng: 85.4298,
  },
  '33700': {
    province: 'Gandaki',
    district: 'Kaski',
    municipality: 'Pokhara Metropolitan City',
    lat: 28.2096,
    lng: 83.9856,
  },
  '56613': {
    province: 'Koshi',
    district: 'Morang',
    municipality: 'Biratnagar Metropolitan City',
    lat: 26.4525,
    lng: 87.2718,
  },
  '44200': {
    province: 'Bagmati',
    district: 'Chitwan',
    municipality: 'Bharatpur Metropolitan City',
    lat: 27.6833,
    lng: 84.4333,
  },
};

export function normalizeAddressLabel(
  value?: string | null,
): 'HOME' | 'OFFICE' | 'OTHER' {
  const upper = (value || 'HOME').trim().toUpperCase();
  if (upper === 'WORK' || upper === 'OFFICE') return 'OFFICE';
  if (upper === 'OTHER') return 'OTHER';
  return 'HOME';
}

export function resolveDeliveryAddressDefaults(input: SimplifiedAddressInput) {
  const pinCode = input.pinCode?.trim() || null;
  const hub = (pinCode && PIN_HUB_DEFAULTS[pinCode]) || PIN_HUB_DEFAULTS['44600'];
  const label = normalizeAddressLabel(input.label || input.addressType);
  const rawInstructions = input.deliveryInstructions?.trim();
  const typeTag = label === 'OFFICE' ? 'Work' : label === 'OTHER' ? 'Other' : 'Home';
  const generatedInstructions = [typeTag, pinCode ? `Pincode: ${pinCode}` : null]
    .filter(Boolean)
    .join(' · ');

  return {
    province: input.province?.trim() || hub.province,
    district: input.district?.trim() || hub.district,
    municipality:
      input.municipality?.trim() ||
      (pinCode ? `PIN ${pinCode}` : hub.municipality),
    wardNumber:
      typeof input.wardNumber === 'number' && !Number.isNaN(input.wardNumber)
        ? input.wardNumber
        : 1,
    pinCode,
    houseNumber: input.houseNumber?.trim() || (pinCode ? `PIN ${pinCode}` : undefined),
    landmark: input.landmark?.trim() || undefined,
    latitude:
      typeof input.latitude === 'number' && !Number.isNaN(input.latitude)
        ? input.latitude
        : hub.lat,
    longitude:
      typeof input.longitude === 'number' && !Number.isNaN(input.longitude)
        ? input.longitude
        : hub.lng,
    label,
    deliveryInstructions: rawInstructions || generatedInstructions || undefined,
  };
}

/** Rough road distance: the straight line plus a quarter for bends. */
export function estimatedRoadKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return haversineDistanceKm(lat1, lon1, lat2, lon2) * 1.25;
}

/**
 * Whether a shop delivers to this point. The product list and the checkout both use this, so a
 * product shown as nearby can also be ordered. A limit of 0 means no limit.
 */
export function isWithinDeliveryRange(
  store: { latitude: number; longitude: number },
  customer: { latitude: number; longitude: number },
  maxKm: number,
): boolean {
  if (!(maxKm > 0)) return true;
  return (
    estimatedRoadKm(store.latitude, store.longitude, customer.latitude, customer.longitude) <= maxKm
  );
}
