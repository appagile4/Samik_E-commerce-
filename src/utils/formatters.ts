export function formatCurrency(amount: number | undefined | null, currency = 'NPR'): string {
  const numeric = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  const formatted = numeric.toLocaleString('en-IN', {
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return currency === 'NPR' || currency === 'Rs' ? `Rs ${formatted}` : `${currency} ${formatted}`;
}

export function formatDistanceKm(distanceKm?: number | null): string {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm)) return '--';
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function formatDurationMin(minutes?: number | null): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return '--';
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '--';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '--';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function extractApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!err || typeof err !== 'object') return fallback;
  const maybeRtk = err as {
    data?: { message?: string | string[]; errorCode?: string };
    error?: string;
    message?: string;
  };
  if (maybeRtk.data?.message) {
    return Array.isArray(maybeRtk.data.message)
      ? maybeRtk.data.message.join(', ')
      : maybeRtk.data.message;
  }
  if (maybeRtk.error && typeof maybeRtk.error === 'string') return maybeRtk.error;
  if (maybeRtk.message && typeof maybeRtk.message === 'string') return maybeRtk.message;
  return fallback;
}

export function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('977') && digits.length === 13) return `+${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+977${digits}`;
  return raw.trim();
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function decodePolyline(encoded?: string | null): { latitude: number; longitude: number }[] {
  if (!encoded) return [];
  const points: { latitude: number; longitude: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

const OFFER_STATUS_SET = new Set([
  'ASSIGNMENT_OFFERED',
  'OFFERED',
  'AVAILABLE',
  'PENDING_ACCEPTANCE',
  'SEARCHING_PARTNER',
  'CREATED',
]);

const ACTIVE_DELIVERY_STATUS_SET = new Set([
  'ASSIGNED',
  'ACCEPTED',
  'ARRIVING_AT_PICKUP',
  'REACHED_PICKUP',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'REACHED_CUSTOMER',
  'DELIVERY_VERIFICATION_PENDING',
  'RETURN_PICKUP_ASSIGNED',
  'RETURN_PICKED_UP',
  'RETURN_IN_TRANSIT',
]);

export function isOfferJobStatus(status?: string | null): boolean {
  return Boolean(status && OFFER_STATUS_SET.has(status.toUpperCase()));
}

export function isActiveDeliveryStatus(status?: string | null): boolean {
  return Boolean(status && ACTIVE_DELIVERY_STATUS_SET.has(status.toUpperCase()));
}
