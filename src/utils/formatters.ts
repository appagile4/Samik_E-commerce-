import { NEPAL_PHONE_REGEX } from '@/constants/nepal';

export function formatNPR(value: number | string | undefined | null, currency = 'NPR'): string {
  const num = typeof value === 'string' ? Number.parseFloat(value) : Number(value ?? 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  const formatted = safeNum.toLocaleString('en-IN', {
    minimumFractionDigits: safeNum % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${currency === 'NPR' ? 'Rs. ' : `${currency} `}${formatted}`;
}

export function calcDiscountPercentage(
  basePrice?: number | string | null,
  discountPrice?: number | string | null,
): number {
  const base = Number(basePrice ?? 0);
  const disc = Number(discountPrice ?? 0);
  if (!Number.isFinite(base) || !Number.isFinite(disc) || base <= 0 || disc <= 0 || disc >= base) {
    return 0;
  }
  return Math.round(((base - disc) / base) * 100);
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function isValidNepalPhone(phone: string): boolean {
  return NEPAL_PHONE_REGEX.test(phone.trim());
}

export function normalizeNepalPhone(phone: string): string {
  const trimmed = phone.trim().replace(/[\s-]/g, '');
  if (/^\+977/.test(trimmed)) return trimmed;
  if (/^977\d+$/.test(trimmed)) return `+${trimmed}`;
  if (/^9[678]\d{8}$/.test(trimmed)) return `+977${trimmed}`;
  return trimmed;
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 8 || password.length > 64) {
    return 'Password must be 8–64 characters long.';
  }
  if (!/[A-Z]/.test(password)) return 'Include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Include at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Include at least one special character.';
  return null;
}

interface BackendErrorData {
  message?: string | string[];
  errorCode?: string;
  errors?: { field?: string; constraints?: string[] }[];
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
  if (
    /SMTP|BadCredentials|Invalid login|535-5\.7\.8|Email verification service|Email SMTP service|OTP email/i.test(
      msg,
    )
  ) {
    return 'Email verification delivery is temporarily unavailable due to mail server configuration. Please try Password or Google Sign-In.';
  }
  if (
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|Failed to fetch|Network request failed|NetworkError|API server/i.test(
      msg,
    ) ||
    (statusCode !== undefined && statusCode >= 502 && (!msg || /^Request failed \(\d+\)$/i.test(msg)))
  ) {
    return 'Network error or server timeout. Please check your internet connection and try again.';
  }
  if (/^Request failed \(\d+\)$/i.test(msg) || /^Not Found$/i.test(msg)) {
    return statusCode === 404 || /^Not Found$/i.test(msg)
      ? 'The requested item or record could not be found.'
      : fallback;
  }
  if (statusCode === 401 || /^Unauthorized$/i.test(msg) || /jwt expired|invalid token/i.test(msg)) {
    return 'Your session has expired. Please sign in again to continue.';
  }
  if (statusCode === 403 || /^Forbidden$/i.test(msg)) {
    return 'You do not have permission to perform this action.';
  }
  if (statusCode === 429 || /too many requests|throttler/i.test(msg)) {
    return 'Too many requests right now. Please wait a moment and try again.';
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

  const obj = err as { status?: unknown; data?: BackendErrorData; error?: string; message?: string };
  const numericStatus = typeof obj.status === 'number' ? obj.status : undefined;
  if (obj.status === 'FETCH_ERROR' || obj.status === 'TIMEOUT_ERROR') {
    return 'Network error or server timeout. Please check your internet connection and try again.';
  }
  if (obj.data && typeof obj.data === 'object') {
    const firstFieldErr = obj.data.errors?.[0]?.constraints?.[0];
    if (firstFieldErr) return formatUserFriendlyErrorMessage(firstFieldErr, numericStatus, fallback);
    if (Array.isArray(obj.data.message) && obj.data.message.length > 0) {
      return formatUserFriendlyErrorMessage(String(obj.data.message[0]), numericStatus, fallback);
    }
    if (typeof obj.data.message === 'string' && obj.data.message.trim().length > 0) {
      return formatUserFriendlyErrorMessage(obj.data.message, numericStatus, fallback);
    }
  }
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return formatUserFriendlyErrorMessage(obj.message, numericStatus, fallback);
  }
  if (typeof obj.error === 'string' && obj.error.trim()) {
    return formatUserFriendlyErrorMessage(obj.error, numericStatus, fallback);
  }
  return fallback;
}

export function createIdempotencyKey(): string {
  const rand = () =>
    Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .substring(1);
  return `${rand()}${rand()}-${rand()}-4${rand().substring(1)}-${rand()}-${rand()}${rand()}${rand()}`;
}

export function formatStatusLabel(status?: string | null): string {
  if (!status) return 'Unknown';
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
