import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_ENV, normalizeDevHost } from '../src/constants/env';
import { unwrapApiEnvelope } from '../src/store/deliveryApi';
import authReducer, {
  logout,
  sessionExpired,
  setCredentials,
} from '../src/store/slices/authSlice';
import dutyReducer, {
  dismissOffer,
  enqueueOffer,
  resetDutyState,
  setDutyState,
  setSocketStatus,
} from '../src/store/slices/dutySlice';
import themeReducer, { setThemeMode } from '../src/store/slices/themeSlice';
import { DARK_COLORS, getThemeColors, LIGHT_COLORS } from '../src/theme/tokens';
import offlineQueueReducer, {
  enqueueOfflineAction,
  incrementActionAttempt,
  removeOfflineAction,
} from '../src/store/slices/offlineQueueSlice';
import type { DeliveryJob } from '../src/types/delivery';
import {
  decodePolyline,
  extractApiErrorMessage,
  formatCurrency,
  formatDistanceKm,
  formatPhoneNumber,
  haversineDistanceKm,
} from '../src/utils/formatters';

test('APP_ENV & normalizeDevHost resolves dev host URLs without localhost lockups', () => {
  assert.equal(APP_ENV.appScheme, 'samikrider');
  const normalized = normalizeDevHost('http://localhost:3000/api/v1');
  assert.ok(normalized.includes('3000/api/v1'));
  const remote = normalizeDevHost('https://api.shopixo.np/api/v1');
  assert.equal(remote, 'https://api.shopixo.np/api/v1');
});

test('unwrapApiEnvelope extracts Shopixo backend data payload safely', () => {
  const payload = unwrapApiEnvelope<{ partnerCode: string }>({
    success: true,
    statusCode: 200,
    data: { partnerCode: 'DLV-1009' },
  });
  assert.equal(payload.partnerCode, 'DLV-1009');
});

test('formatters compute distance, decode polyline, format currency and phone cleanly', () => {
  assert.equal(formatCurrency(1500), 'Rs 1,500');
  assert.equal(formatDistanceKm(0.75), '750 m');
  assert.equal(formatDistanceKm(4.26), '4.3 km');
  assert.equal(formatPhoneNumber('9812345678'), '+9779812345678');

  const dist = haversineDistanceKm(27.7172, 85.324, 27.671, 85.324);
  assert.ok(dist > 4.5 && dist < 5.6);

  // Standard Google polyline "_p~iF~ps|U_ulLnnqC_mqNvxq`@" -> 3 coordinates
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(pts.length, 3);
  assert.ok(Math.abs(pts[0].latitude - 38.5) < 0.01);
});

test('authSlice handles login credentials, expiration notice, and clean logout', () => {
  const authed = authReducer(
    undefined,
    setCredentials({
      accessToken: 'jwt-123',
      user: {
        id: 'u1',
        name: 'Rider One',
        email: 'rider@shopixo.np',
        role: 'DELIVERY_PARTNER',
      },
    }),
  );
  assert.equal(authed.accessToken, 'jwt-123');
  assert.equal(authed.user?.role, 'DELIVERY_PARTNER');

  const expired = authReducer(authed, sessionExpired('Role changed by admin'));
  assert.equal(expired.accessToken, null);
  assert.equal(expired.sessionExpiredReason, 'Role changed by admin');

  const loggedOut = authReducer(authed, logout());
  assert.equal(loggedOut.user, null);
  assert.equal(loggedOut.accessToken, null);
});

test('dutySlice enqueues incoming offers uniquely and promotes queued offer on dismiss', () => {
  const job1 = {
    _id: 'dlv-1',
    suborderId: 'sub-1',
    orderId: 'ord-1',
    jobType: 'FORWARD',
    status: 'OFFERED',
    pickupAddress: 'New Road Hub',
    dropAddress: 'Jawalakhel',
  } satisfies DeliveryJob;

  const job2 = {
    ...job1,
    _id: 'dlv-2',
    orderId: 'ord-2',
  } satisfies DeliveryJob;

  let state = dutyReducer(
    undefined,
    setDutyState({ dutyStatus: 'ONLINE', isOnline: true }),
  );
  state = dutyReducer(state, enqueueOffer(job1));
  state = dutyReducer(state, enqueueOffer(job2));
  assert.equal(state.incomingOffer?._id, 'dlv-1');
  assert.equal(state.offerQueue.length, 1);

  state = dutyReducer(state, dismissOffer('dlv-1'));
  assert.equal(state.incomingOffer?._id, 'dlv-2');
  assert.equal(state.offerQueue.length, 0);

  state = dutyReducer(state, resetDutyState());
  assert.equal(state.dutyStatus, 'OFFLINE');
  assert.equal(state.isOnline, false);
});

test('offlineQueueSlice tracks pending offline pings and prunes max-failed items', () => {
  let state = offlineQueueReducer(
    undefined,
    enqueueOfflineAction({
      id: 'act-1',
      type: 'LOCATION_PING',
      payload: { lat: 27.7, lng: 85.3 },
    }),
  );
  assert.equal(state.pendingActions.length, 1);

  for (let i = 0; i < 5; i += 1) {
    state = offlineQueueReducer(state, incrementActionAttempt('act-1'));
  }
  assert.equal(state.pendingActions.length, 0);

  state = offlineQueueReducer(
    state,
    enqueueOfflineAction({
      id: 'act-2',
      type: 'STATUS_UPDATE',
      deliveryId: 'd2',
      payload: { status: 'REACHED_PICKUP' },
    }),
  );
  state = offlineQueueReducer(state, removeOfflineAction('act-2'));
  assert.equal(state.pendingActions.length, 0);
});

test('extractApiErrorMessage sanitizes technical failures and preserves specific auth messages', () => {
  assert.equal(
    extractApiErrorMessage({ status: 'FETCH_ERROR', error: 'TypeError: Network request failed' }),
    'Network error or server timeout. Please check your internet connection and try again.',
  );
  assert.equal(
    extractApiErrorMessage({ status: 'TIMEOUT_ERROR', error: 'AbortError: Aborted' }),
    'Network error or server timeout. Please check your internet connection and try again.',
  );
  assert.equal(
    extractApiErrorMessage({ status: 'PARSING_ERROR', error: 'SyntaxError: Unexpected token <' }),
    'We received an unexpected response from the server. Please try again in a moment.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 401,
      data: { message: 'Incorrect credentials. Please check your details and try again.' },
    }),
    'Incorrect credentials. Please check your details and try again.',
  );
  assert.equal(
    extractApiErrorMessage({ status: 401, data: { message: 'Unauthorized' } }),
    'Your session has expired. Please sign in again to continue.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 429,
      data: { message: 'ThrottlerException: Too Many Requests' },
    }),
    'Too many requests right now. Please wait a moment and try again.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 400,
      data: {
        message: 'Validation failed',
        errors: [{ field: 'password', constraints: ['Please enter your password.'] }],
      },
    }),
    'Please enter your password.',
  );
});

test('themeSlice and tokens toggle cleanly between system, light, and dark modes', () => {
  let themeState = themeReducer(undefined, { type: '@@INIT' });
  assert.equal(themeState.mode, 'system');

  themeState = themeReducer(themeState, setThemeMode('dark'));
  assert.equal(themeState.mode, 'dark');

  themeState = themeReducer(themeState, setThemeMode('light'));
  assert.equal(themeState.mode, 'light');

  assert.equal(getThemeColors(false), LIGHT_COLORS);
  assert.equal(getThemeColors(true), DARK_COLORS);
  assert.notEqual(LIGHT_COLORS.background, DARK_COLORS.background);
  assert.notEqual(LIGHT_COLORS.headerBg, DARK_COLORS.headerBg);
});

test('dutySlice tracks real-time socket connectivity and resets cleanly', () => {
  let state = dutyReducer(
    undefined,
    setSocketStatus({ connected: true, syncedAt: '2026-12-27T10:00:00.000Z' }),
  );
  assert.equal(state.socketConnected, true);
  assert.equal(state.lastSocketSyncAt, '2026-12-27T10:00:00.000Z');

  state = dutyReducer(state, resetDutyState());
  assert.equal(state.socketConnected, false);
  assert.equal(state.lastSocketSyncAt, null);
});

test('deliveryApi exposes permanent Delete Account eligibility & delete endpoints and extracts 409 blockers', async () => {
  const { deliveryApi } = await import('../src/store/deliveryApi');
  assert.ok(deliveryApi.endpoints.getPartnerDeletionEligibility);
  assert.ok(deliveryApi.endpoints.deletePartnerAccount);

  assert.equal(
    extractApiErrorMessage({
      status: 409,
      data: {
        message: 'Please settle COD cash with Samik Finance first.',
        errorCode: 'ACCOUNT_DELETION_BLOCKED',
      },
    }),
    'Please settle COD cash with Samik Finance first.',
  );
});
