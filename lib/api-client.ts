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
  if (
    /SMTP|BadCredentials|Invalid login|535-5\.7\.8|Email verification service|Email SMTP service|OTP email/i.test(
      msg,
    )
  ) {
    return 'Email verification delivery is temporarily unavailable due to mail server authentication. Please use Password or Google Sign-In, or ask an administrator to refresh Backend SMTP credentials.';
  }
  if (
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|Failed to fetch|fetch failed|NetworkError|API Gateway|down or unreachable/i.test(
      msg,
    ) ||
    (statusCode !== undefined && statusCode >= 502 && (!msg || /^Request failed \(\d+\)$/i.test(msg)))
  ) {
    return 'We are having trouble reaching our servers right now. Please check your connection and try again.';
  }
  if (/^Request failed \(\d+\)$/i.test(msg)) {
    if (statusCode === 404) return 'The requested item or record could not be found.';
    if (statusCode === 401) return 'Your session has expired. Please sign in again to continue.';
    if (statusCode === 403) return 'You do not have permission to perform this action.';
    if (statusCode === 429) return 'Too many requests right now. Please wait a moment and try again.';
    return fallback;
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
  if (/^Not Found$/i.test(msg)) {
    return 'The requested record could not be found.';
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

export async function refreshAuthSession<TUser = unknown>(): Promise<{
  accessToken: string;
  refreshToken: string;
  user?: TUser;
} | null> {
  const current = getStoredTokens();
  if (!current?.refreshToken) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    });
    if (!res.ok) {
      setStoredTokens(null);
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
  }
}

async function refreshSessionTokens(): Promise<StoredTokens | null> {
  const refreshed = await refreshAuthSession();
  return refreshed ? { accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken } : null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; retryOn401?: boolean } = {},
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

  if (response.status === 401 && !options.skipAuth && options.retryOn401 !== false) {
    const refreshed = await refreshSessionTokens();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  const rawText = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const baseMsg = Array.isArray(parsed.message)
      ? parsed.message.filter((x): x is string => typeof x === 'string').join(', ')
      : typeof parsed.message === 'string'
        ? parsed.message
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

  if (parsed && typeof parsed === 'object' && 'data' in parsed && 'success' in parsed) {
    return parsed.data as T;
  }

  return parsed as T;
}
