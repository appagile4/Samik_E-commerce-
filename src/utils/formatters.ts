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

interface DeliveryBackendErrorData {
  message?: string | string[];
  error?: string;
  errorCode?: string;
  errors?: ({ field?: string; message?: string; constraints?: string[] } | string)[];
}

export function formatUserFriendlyErrorMessage(
  rawMessage: unknown,
  statusCode?: number,
  fallback = 'Something went wrong. Please try again in a moment.',
): string {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : '';

  if (/^Cannot (GET|POST|PUT|PATCH|DELETE)\b/i.test(msg)) {
    return 'We could not find what you requested. Please check your details and try again.';
  }
  if (/Cast to ObjectId failed|BSONError|ObjectId/i.test(msg)) {
    return 'The reference ID entered is not valid. Please check it and try again.';
  }
  if (/^SyntaxError\b|JSON Parse error|Unexpected token\s*['"<]|^<!DOCTYPE\b|^<html\b/i.test(msg)) {
    return 'We received an unexpected response from the server. Please try again in a moment.';
  }
  if (
    /SMTP|BadCredentials|535-5\.7\.8|EAUTH|EENVELOPE|ESOCKET|ECONNECTION|nodemailer|Username and Password not accepted|Email verification service|Email SMTP service|deliver OTP email|Failed to send OTP email/i.test(
      msg,
    )
  ) {
    return 'Unable to send the verification email right now. Please try again in a few minutes.';
  }
  if (
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|EHOSTUNREACH|EPIPE|AbortError|Aborted|Failed to fetch|fetch failed|Load failed|Network request failed|NetworkError|net::ERR_|API server|API Gateway|down or unreachable|upstream service|circuit open/i.test(
      msg,
    ) ||
    (statusCode !== undefined &&
      statusCode >= 502 &&
      (!msg ||
        /^(Request failed \(\d+\)|Request failed with status code \d+|Bad Gateway|Service Unavailable|Gateway Timeout|HTTP \d+)/i.test(
          msg,
        )))
  ) {
    return 'Network error or server timeout. Please check your internet connection and try again.';
  }
  if (
    /E11000 duplicate key|MongoServerError|Duplicate resource conflict|Duplicate resource already exists/i.test(
      msg,
    )
  ) {
    return 'This record already exists. Please use different details or sign in instead.';
  }
  if (/Database constraint error|PrismaClient/i.test(msg)) {
    return 'Unable to process your request right now. Please check your details and try again.';
  }
  if (/^ThrottlerException\b|^Too Many Requests$/i.test(msg) || (/throttler/i.test(msg) && statusCode === 429)) {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (statusCode === 429 && (!msg || /^Request failed \(\d+\)$/i.test(msg))) {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (
    /jwt expired|invalid token|token expired|invalid or expired access token|invalid or expired refresh token|refresh token reuse detected|invalid refresh token signature|Session invalidated|Authentication token required|Bearer authentication token required/i.test(
      msg,
    )
  ) {
    return 'Your session has expired. Please sign in again to continue.';
  }
  if (/^confirmPassword should not be empty/i.test(msg)) {
    return 'Please confirm your password.';
  }
  if (/^currentPassword should not be empty/i.test(msg)) {
    return 'Please enter your current password.';
  }
  if (/^resetToken should not be empty/i.test(msg)) {
    return 'Your password reset session has expired. Please request a new code.';
  }
  if (/^refreshToken should not be empty/i.test(msg)) {
    return 'Your session could not be verified. Please sign in again.';
  }
  if (/^email must be an email/i.test(msg)) {
    return 'Please enter a valid email address.';
  }
  if (/^password should not be empty/i.test(msg)) {
    return 'Please enter your password.';
  }
  if (/^fullName must be longer than/i.test(msg)) {
    return 'Full name must be at least 2 characters long.';
  }
  if (/^property .+ should not exist$/i.test(msg)) {
    return 'Some submitted fields are not supported. Please check your details and try again.';
  }

  const isGenericHttpMsg =
    !msg ||
    /^(Request failed \(\d+\)|Request failed with status code \d+|HTTP \d+|Status \d+|Validation failed|Unauthorized|Forbidden|Not Found|Bad Request|Conflict)$/i.test(
      msg,
    );

  if (isGenericHttpMsg) {
    if (statusCode === 404 || /^Not Found$/i.test(msg)) {
      return 'The requested item or record could not be found.';
    }
    if (statusCode === 401 || /^Unauthorized$/i.test(msg)) {
      return 'Your session has expired. Please sign in again to continue.';
    }
    if (statusCode === 403 || /^Forbidden$/i.test(msg)) {
      return 'You do not have permission to perform this action.';
    }
    if (statusCode === 429) {
      return 'Too many requests right now. Please wait a moment and try again.';
    }
    if (statusCode !== undefined && statusCode >= 500) {
      return 'Something went wrong on our side while processing your request. Please try again shortly.';
    }
    return fallback;
  }

  if (/^Internal server error$/i.test(msg) || statusCode === 500) {
    return 'Something went wrong on our side while processing your request. Please try again shortly.';
  }

  return msg || fallback;
}

export function extractApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return formatUserFriendlyErrorMessage(err, undefined, fallback);
  if (err instanceof Error && err.message) {
    return formatUserFriendlyErrorMessage(err.message, undefined, fallback);
  }

  const maybeRtk = err as {
    status?: unknown;
    data?: DeliveryBackendErrorData;
    error?: string;
    message?: string;
  };
  const numericStatus = typeof maybeRtk.status === 'number' ? maybeRtk.status : undefined;

  if (maybeRtk.status === 'FETCH_ERROR' || maybeRtk.status === 'TIMEOUT_ERROR') {
    return 'Network error or server timeout. Please check your internet connection and try again.';
  }
  if (maybeRtk.status === 'PARSING_ERROR') {
    return 'We received an unexpected response from the server. Please try again in a moment.';
  }

  if (maybeRtk.data && typeof maybeRtk.data === 'object') {
    const firstErr = maybeRtk.data.errors?.[0];
    const firstConstraint =
      typeof firstErr === 'string'
        ? firstErr
        : firstErr?.constraints?.[0] || firstErr?.message;
    if (firstConstraint) {
      return formatUserFriendlyErrorMessage(firstConstraint, numericStatus, fallback);
    }
    if (Array.isArray(maybeRtk.data.message) && maybeRtk.data.message.length > 0) {
      return formatUserFriendlyErrorMessage(String(maybeRtk.data.message[0]), numericStatus, fallback);
    }
    if (typeof maybeRtk.data.message === 'string' && maybeRtk.data.message.trim().length > 0) {
      return formatUserFriendlyErrorMessage(maybeRtk.data.message, numericStatus, fallback);
    }
    if (typeof maybeRtk.data.error === 'string' && maybeRtk.data.error.trim().length > 0) {
      return formatUserFriendlyErrorMessage(maybeRtk.data.error, numericStatus, fallback);
    }
  }
  if (typeof maybeRtk.error === 'string' && maybeRtk.error.trim()) {
    return formatUserFriendlyErrorMessage(maybeRtk.error, numericStatus, fallback);
  }
  if (typeof maybeRtk.message === 'string' && maybeRtk.message.trim()) {
    return formatUserFriendlyErrorMessage(maybeRtk.message, numericStatus, fallback);
  }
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
