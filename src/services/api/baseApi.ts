import {
  BaseQueryFn,
  createApi,
  FetchArgs,
  fetchBaseQuery,
  FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { APP_CONFIG } from '@/constants/env';
import type { AuthTokensResponse } from '@/types/api';
import { secureTokenStorage } from '@/utils/secureStorage';
import { API_TAGS } from './apiTags';

interface ApiEnvelope<T = unknown> {
  success?: boolean;
  statusCode?: number;
  message?: string;
  data?: T;
}

interface RefreshAwareState {
  auth?: {
    accessToken?: string | null;
  };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: APP_CONFIG.apiUrl,
  timeout: APP_CONFIG.requestTimeoutMs,
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RefreshAwareState)?.auth?.accessToken;
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    return headers;
  },
});

function unwrapEnvelope(resultData: unknown): unknown {
  if (
    resultData &&
    typeof resultData === 'object' &&
    'success' in resultData &&
    'data' in resultData
  ) {
    return (resultData as ApiEnvelope).data;
  }
  return resultData;
}

// Single-flight lock so concurrent 401 calls share one /auth/refresh rotation request.
// Calling refresh twice with the same rotated token triggers backend REFRESH_TOKEN_REUSE_DETECTED.
let refreshInFlight: Promise<boolean> | null = null;

async function performSingleFlightRefresh(
  api: Parameters<BaseQueryFn>[1],
  extraOptions: Parameters<BaseQueryFn>[2],
): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const { refreshToken } = await secureTokenStorage.getTokens();
      if (!refreshToken) return false;

      const refreshResult = await rawBaseQuery(
        {
          url: '/auth/refresh',
          method: 'POST',
          body: { refreshToken },
        },
        api,
        extraOptions,
      );

      if (refreshResult.error || !refreshResult.data) {
        await secureTokenStorage.clearTokens();
        api.dispatch({ type: 'auth/sessionExpired' });
        return false;
      }

      const payload = unwrapEnvelope(refreshResult.data) as AuthTokensResponse;
      if (!payload?.accessToken || !payload?.refreshToken || payload.user?.role !== 'CUSTOMER') {
        await secureTokenStorage.clearTokens();
        api.dispatch({ type: 'auth/sessionExpired' });
        return false;
      }

      await secureTokenStorage.saveTokens(payload.accessToken, payload.refreshToken);
      api.dispatch({
        type: 'auth/setCredentials',
        payload: {
          accessToken: payload.accessToken,
          user: payload.user,
        },
      });
      return true;
    } catch {
      await secureTokenStorage.clearTokens();
      api.dispatch({ type: 'auth/sessionExpired' });
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

const baseQueryWithEnvelopeAndReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const urlString = typeof args === 'string' ? args : args.url;
  let result = await rawBaseQuery(args, api, extraOptions);

  const isAuthEndpoint =
    urlString.startsWith('/auth/customer/') ||
    urlString.startsWith('/auth/email') ||
    urlString.startsWith('/auth/google') ||
    urlString.startsWith('/auth/password/forgot') ||
    urlString.startsWith('/auth/password/reset') ||
    urlString.startsWith('/auth/refresh') ||
    urlString.startsWith('/auth/logout');

  const initialErrCode = (result.error?.data as { errorCode?: string } | undefined)?.errorCode;
  if (
    result.error &&
    result.error.status === 401 &&
    !isAuthEndpoint &&
    initialErrCode !== 'INVALID_CURRENT_PASSWORD'
  ) {
    const currentToken = (api.getState() as RefreshAwareState)?.auth?.accessToken;
    if (currentToken) {
      const refreshed = await performSingleFlightRefresh(api, extraOptions);
      if (refreshed) {
        result = await rawBaseQuery(args, api, extraOptions);
      }
    }
  }

  const errDataObj = result.error?.data as { errorCode?: string; message?: string } | undefined;
  const errData = errDataObj?.errorCode;
  if (
    !isAuthEndpoint &&
    result.error &&
    (errData === 'ACCOUNT_SUSPENDED' ||
      errData === 'ACCOUNT_DELETED' ||
      errData === 'SESSION_ROLE_CHANGED' ||
      errData === 'SESSION_INVALIDATED')
  ) {
    await secureTokenStorage.clearTokens();
    api.dispatch({
      type: 'auth/sessionExpired',
      payload:
        typeof errDataObj?.message === 'string' && errDataObj.message.trim()
          ? errDataObj.message.trim()
          : undefined,
    });
  }

  if (result.data !== undefined) {
    return {
      ...result,
      data: unwrapEnvelope(result.data),
    };
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: 'shopixoApi',
  baseQuery: baseQueryWithEnvelopeAndReauth,
  tagTypes: [...API_TAGS],
  keepUnusedDataFor: 60,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
