export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';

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
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|EHOSTUNREACH|EPIPE|AbortError|Failed to fetch|fetch failed|Load failed|Network request failed|NetworkError|net::ERR_|API Gateway|down or unreachable|upstream service|circuit open/i.test(
      msg,
    ) ||
    (statusCode !== undefined &&
      statusCode >= 502 &&
      (!msg ||
        /^(Request failed \(\d+\)|Request failed with status code \d+|Bad Gateway|Service Unavailable|Gateway Timeout|HTTP \d+)/i.test(
          msg,
        )))
  ) {
    return 'We are having trouble reaching our servers right now. Please check your connection and try again.';
  }
  if (/Google sign-in declined \(access_denied\)|^access_denied$/i.test(msg)) {
    return 'Google sign-in was cancelled.';
  }
  if (
    /redirect_uri_mismatch|invalid_client|unauthorized_client|Google OAuth|audience mismatch|authorization code or state|authorization code or token/i.test(
      msg,
    )
  ) {
    return 'Unable to complete Google Sign-In right now. Please try again or sign in with email.';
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
  if (/^password must match regular expression/i.test(msg)) {
    return 'Password must be 8–64 characters and include uppercase, lowercase, a number, and a special character.';
  }
  if (/^fullName must be longer than/i.test(msg)) {
    return 'Full name must be at least 2 characters long.';
  }
  if (/^property .+ should not exist$/i.test(msg)) {
    return 'Some submitted fields are not supported. Please check your details and try again.';
  }
  if (/^(mainImageUrl|storeId|categoryId) should not be empty/i.test(msg)) {
    if (/mainImageUrl/i.test(msg)) return 'Please upload a primary product display image.';
    if (/categoryId/i.test(msg)) return 'Please choose a product category.';
    return 'Store profile is still loading. Please try again in a moment.';
  }
  if (/^sku should not be empty/i.test(msg)) {
    return 'Please provide a valid product SKU.';
  }
  if (/^basePrice must not be less than/i.test(msg)) {
    return 'Maximum Retail Price (MRP) must be greater than zero.';
  }
  if (/^discountPrice must not be less than/i.test(msg)) {
    return 'Selling price cannot be negative.';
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

export class ApiClientError extends Error {
  statusCode: number;
  errorCode: string;
  errors: unknown[];
  isNetworkError: boolean;

  constructor(
    message: string,
    statusCode = 500,
    errorCode = 'API_ERROR',
    errors: unknown[] = [],
    isNetworkError = false,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.errors = errors;
    this.isNetworkError = isNetworkError;
  }
}

const TOKEN_STORAGE_KEY = 'shopixo_auth_tokens';
/** Fired when the server ends the session, so the page stops showing a signed-in user. */
export const SESSION_EXPIRED_EVENT = 'shopixo-session-expired';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export function getStoredTokens(): StoredTokens | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredTokens;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens: StoredTokens | null) {
  if (typeof window === 'undefined') return;
  if (!tokens) {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

let inFlightRefreshPromise: Promise<{
  accessToken: string;
  refreshToken: string;
  user?: unknown;
} | null> | null = null;

/** Only one tab may refresh at a time: a refresh token works once, and reusing it ends the session. */
async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('shopixo_auth_refresh', task) as Promise<T>;
  }
  return task();
}

/**
 * @param rejectedAccessToken the token the server just refused. When another tab has replaced it in
 * the meantime, the new one is returned without refreshing again.
 */
export async function refreshAuthSession<TUser = unknown>(rejectedAccessToken?: string): Promise<{
  accessToken: string;
  refreshToken: string;
  user?: TUser;
} | null> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise as Promise<{
      accessToken: string;
      refreshToken: string;
      user?: TUser;
    } | null>;
  }

  if (!getStoredTokens()?.refreshToken) return null;

  inFlightRefreshPromise = withRefreshLock(async () => {
    try {
      const current = getStoredTokens();
      if (!current?.refreshToken) return null;
      if (rejectedAccessToken && current.accessToken !== rejectedAccessToken) return current;

      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          // Browsers without locks: another tab may have refreshed while we were waiting
          const latest = getStoredTokens();
          if (latest && latest.refreshToken !== current.refreshToken) return latest;
          setStoredTokens(null);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
          }
        }
        return null;
      }
      const json = (await res.json()) as {
        data?: { accessToken?: string; refreshToken?: string; user?: TUser };
        accessToken?: string;
        refreshToken?: string;
        user?: TUser;
      };
      const accessToken = json.data?.accessToken || json.accessToken;
      const refreshToken = json.data?.refreshToken || json.refreshToken;
      const user = json.data?.user || json.user;
      if (!accessToken || !refreshToken) {
        setStoredTokens(null);
        return null;
      }
      setStoredTokens({ accessToken, refreshToken });
      return { accessToken, refreshToken, user };
    } catch {
      return null;
    } finally {
      inFlightRefreshPromise = null;
    }
  });

  return inFlightRefreshPromise as Promise<{
    accessToken: string;
    refreshToken: string;
    user?: TUser;
  } | null>;
}

async function refreshSessionTokens(rejectedAccessToken?: string): Promise<StoredTokens | null> {
  const refreshed = await refreshAuthSession(rejectedAccessToken);
  return refreshed ? { accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken } : null;
}

/** Downloads a CSV report through the normal signed-in request, so an old token is renewed first. */
export async function downloadCsvReport(path: string, fileName: string): Promise<void> {
  const result = await apiRequest<unknown>(path, { rawTextOnSuccess: true });
  let csv = String(result ?? '');
  if (csv.trimStart().startsWith('{')) {
    const body = JSON.parse(csv) as { data?: string | { csv?: string }; csv?: string };
    csv =
      typeof body.data === 'string' ? body.data : (body.data?.csv ?? body.csv ?? '');
  }
  if (!csv.trim()) {
    throw new ApiClientError('There is nothing to export yet.', 404, 'EMPTY_REPORT');
  }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & {
    skipAuth?: boolean;
    retryOn401?: boolean;
    rawTextOnSuccess?: boolean;
  } = {},
): Promise<T> {
  const tokens = options.skipAuth ? null : getStoredTokens();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (tokens?.accessToken) {
    headers.set('Authorization', `Bearer ${tokens.accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiClientError(
      'We are having trouble reaching our servers right now. Please check your connection and try again.',
      503,
      'SERVICE_UNREACHABLE',
      [],
      true,
    );
  }

  const rawText = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  const parsedErrCode = typeof parsed.errorCode === 'string' ? parsed.errorCode : '';
  const skipRefreshForCredentialError = parsedErrCode === 'INVALID_CURRENT_PASSWORD';

  if (
    response.status === 401 &&
    !options.skipAuth &&
    options.retryOn401 !== false &&
    !skipRefreshForCredentialError
  ) {
    const refreshed = await refreshSessionTokens(tokens?.accessToken);
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  if (!response.ok) {
    const baseMsg = Array.isArray(parsed.message)
      ? parsed.message.filter((x): x is string => typeof x === 'string').join(', ')
      : typeof parsed.message === 'string'
        ? parsed.message
        : typeof parsed.error === 'string'
          ? parsed.error
          : `Request failed (${response.status})`;
    const code = typeof parsed.errorCode === 'string' ? parsed.errorCode : 'HTTP_ERROR';
    const errs = Array.isArray(parsed.errors) ? parsed.errors : [];
    const detailMsgs = errs
      .flatMap((item) => {
        if (typeof item === 'string') return [item];
        if (item && typeof item === 'object' && 'constraints' in item) {
          const cs = (item as { constraints?: unknown }).constraints;
          return Array.isArray(cs) ? cs.filter((c): c is string => typeof c === 'string') : [];
        }
        if (item && typeof item === 'object' && 'message' in item) {
          const m = (item as { message?: unknown }).message;
          return typeof m === 'string' ? [m] : [];
        }
        return [];
      })
      .filter(Boolean);
    const rawCombined = detailMsgs.length > 0 ? detailMsgs.join(' · ') : baseMsg;
    const msg = formatUserFriendlyErrorMessage(rawCombined, response.status);
    const isConnectivityFailure =
      code === 'SERVICE_UNREACHABLE' ||
      /We are having trouble reaching our servers/i.test(msg);
    throw new ApiClientError(msg, response.status, code, errs, isConnectivityFailure);
  }

  if (options.rawTextOnSuccess) return rawText as T;

  if (parsed && typeof parsed === 'object' && 'data' in parsed && 'success' in parsed) {
    return parsed.data as T;
  }

  return parsed as T;
}
