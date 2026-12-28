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
  const trimmed = phone.trim().replace(/[\s()-]/g, '');
  if (trimmed.startsWith('00')) return `+${trimmed.slice(2)}`;
  if (/^\+9770(9[6-8]\d{8})$/.test(trimmed)) return `+977${trimmed.slice(5)}`;
  if (trimmed.startsWith('+')) return trimmed;
  if (/^977\d+$/.test(trimmed)) return `+${trimmed}`;
  if (/^0(9[6-8]\d{8})$/.test(trimmed)) return `+977${trimmed.slice(1)}`;
  if (/^9[678]\d{8}$/.test(trimmed)) return `+977${trimmed}`;
  if (/^[6-9]\d{9}$/.test(trimmed)) return `+91${trimmed}`;
  return trimmed;
}

export function validateCustomerProfileFields(input: {
  fullName: string;
  phone?: string;
}): { fullName?: string; phone?: string } {
  const errors: { fullName?: string; phone?: string } = {};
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
    const normalized = normalizeNepalPhone(rawPhone);
    const isE164 = /^\+[1-9]\d{7,14}$/.test(normalized);
    const isValidNepalIf977 =
      !normalized.startsWith('+977') || /^\+977(9[6-8]\d{8}|[1-9]\d{6,8})$/.test(normalized);
    if (!isE164 || !isValidNepalIf977) {
      errors.phone = 'Enter a valid mobile number (e.g. +9779801234567 or 9801234567).';
    }
  }
  return errors;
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
  error?: string;
  errorCode?: string;
  errors?: { field?: string; message?: string; constraints?: string[] }[];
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
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|EHOSTUNREACH|EPIPE|AbortError|Failed to fetch|fetch failed|Load failed|Network request failed|NetworkError|net::ERR_|API server|API Gateway|down or unreachable|upstream service|circuit open/i.test(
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
  if (/Google sign-in declined \(access_denied\)|^access_denied$/i.test(msg)) {
    return 'Google sign-in was cancelled.';
  }
  if (
    /redirect_uri_mismatch|invalid_client|unauthorized_client|Google OAuth|audience mismatch|authorization code or state|authorization code or token|custom uri scheme|invalid_request|org_internal|access_blocked/i.test(
      msg,
    )
  ) {
    return 'Unable to complete Google sign-in right now. Please try again or use email sign-in.';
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
  if (/^registrationToken should not be empty/i.test(msg)) {
    return 'Your email verification session has expired. Please verify your email again.';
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

  const obj = err as {
    status?: unknown;
    originalStatus?: number;
    data?: BackendErrorData;
    error?: string;
    message?: string;
  };
  const numericStatus = typeof obj.status === 'number' ? obj.status : undefined;
  if (obj.status === 'FETCH_ERROR' || obj.status === 'TIMEOUT_ERROR') {
    return 'Network error or server timeout. Please check your internet connection and try again.';
  }
  if (obj.status === 'PARSING_ERROR') {
    if (typeof obj.originalStatus === 'number' && obj.originalStatus >= 502) {
      return 'Our service is temporarily unavailable. Please try again in a moment.';
    }
    return 'We received an unexpected response from the server. Please try again in a moment.';
  }
  if (obj.data && typeof obj.data === 'object') {
    const firstErr = obj.data.errors?.[0];
    const firstFieldErr =
      typeof firstErr === 'string'
        ? firstErr
        : firstErr?.constraints?.[0] || firstErr?.message;
    if (firstFieldErr) return formatUserFriendlyErrorMessage(firstFieldErr, numericStatus, fallback);
    if (Array.isArray(obj.data.message) && obj.data.message.length > 0) {
      return formatUserFriendlyErrorMessage(String(obj.data.message[0]), numericStatus, fallback);
    }
    if (typeof obj.data.message === 'string' && obj.data.message.trim().length > 0) {
      return formatUserFriendlyErrorMessage(obj.data.message, numericStatus, fallback);
    }
    if (typeof obj.data.error === 'string' && obj.data.error.trim().length > 0) {
      return formatUserFriendlyErrorMessage(obj.data.error, numericStatus, fallback);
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
