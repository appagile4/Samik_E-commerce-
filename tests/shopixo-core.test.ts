import test from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import authReducer, {
  clearAuthSession,
  markOnboardingCompleted,
  sessionExpired,
  setCredentials,
} from '@/features/auth/authSlice';
import { assertCustomerRoleAuthTokens } from '@/features/auth/authRolePolicy';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import cartUiReducer, {
  deselectAllCartItems,
  getCartItemKey,
  saveItemForLater,
  selectAllCartItems,
  setAppliedCouponCode,
  toggleItemSelected,
} from '@/features/cart/cartSlice';
import {
  applyOptimisticAddItem,
  applyOptimisticQtyUpdate,
  applyOptimisticRemoveItem,
  buildAdjustedCartItems,
  flattenCartItems,
} from '@/features/cart/cartApi';
import checkoutReducer, {
  resetCheckout,
  setCheckoutCouponCode,
  setCheckoutStep,
  setSelectedPaymentMethod,
} from '@/features/checkout/checkoutSlice';
import customerReducer, {
  setSelectedAddressId,
  setSelectedHubId,
} from '@/features/customer/customerSlice';
import notificationsLiveReducer, {
  markLiveNotificationsRead,
  pushLiveNotification,
} from '@/features/notifications/notificationSlice';
import recentlyViewedReducer, {
  clearRecentlyViewed,
  recordProductViewed,
} from '@/features/products/recentlyViewedSlice';
import searchReducer, {
  addRecentSearch,
  clearRecentSearches,
  resetFilters,
  updateFilters,
} from '@/features/search/searchSlice';
import wishlistReducer, {
  removeLocalWishlistItem,
  syncWishlistFromServer,
  toggleLocalWishlist,
} from '@/features/wishlist/wishlistSlice';
import { baseApi } from '@/services/api/baseApi';
import type { CartResponse } from '@/types/api';
import {
  calcDiscountPercentage,
  createIdempotencyKey,
  extractApiErrorMessage,
  formatNPR,
  formatStatusLabel,
  formatUserFriendlyErrorMessage,
  isValidNepalPhone,
  normalizeNepalPhone,
  validateCustomerProfileFields,
  validateStrongPassword,
} from '@/utils/formatters';

function createTestStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      customer: customerReducer,
      search: searchReducer,
      recentlyViewed: recentlyViewedReducer,
      wishlist: wishlistReducer,
      cartUi: cartUiReducer,
      checkout: checkoutReducer,
      notificationsLive: notificationsLiveReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (gdm) => gdm().concat(baseApi.middleware),
  });
}

test('Nepal phone validation, formatting, discount & password strength helpers', () => {
  assert.equal(formatNPR(1250), 'Rs. 1,250');
  assert.equal(formatNPR('999.50'), 'Rs. 999.50');
  assert.equal(calcDiscountPercentage(2000, 1500), 25);
  assert.equal(calcDiscountPercentage(1000, 1200), 0);

  assert.equal(isValidNepalPhone('+9779841234567'), true);
  assert.equal(isValidNepalPhone('9812345678'), true);
  assert.equal(isValidNepalPhone('12345'), false);
  assert.equal(normalizeNepalPhone('9841234567'), '+9779841234567');

  assert.notEqual(validateStrongPassword('weak'), null);
  assert.notEqual(validateStrongPassword('NoSymbol123'), null);
  assert.equal(validateStrongPassword('Shopixo@2026'), null);

  const errMsg = extractApiErrorMessage({
    status: 400,
    data: {
      message: 'Validation failed',
      errors: [{ field: 'phone', constraints: ['phone must be a valid Nepal mobile number'] }],
    },
  });
  assert.equal(errMsg, 'phone must be a valid Nepal mobile number');
  assert.equal(
    extractApiErrorMessage({ status: 404, data: { message: 'Cannot GET /support/tickets/' } }),
    'We could not find what you requested. Please check your details and try again.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 500,
      data: { message: 'Cast to ObjectId failed for value "123" at path "_id"' },
    }),
    'The reference ID entered is not valid. Please check it and try again.',
  );
  assert.equal(formatStatusLabel('OUT_FOR_DELIVERY'), 'Out For Delivery');
  assert.notEqual(createIdempotencyKey(), createIdempotencyKey());
});

test('Auth session lifecycle isolates & clears customer-specific state on logout or expiry', () => {
  const store = createTestStore();

  store.dispatch(markOnboardingCompleted());
  store.dispatch(
    setCredentials({
      accessToken: 'jwt-access-123',
      user: { id: 'cust-1', email: 'buyer@shopixo.test', role: 'CUSTOMER' },
    }),
  );
  store.dispatch(setSelectedAddressId('addr-1'));
  store.dispatch(toggleLocalWishlist({ productId: 'prod-1', variantId: 'var-1' }));
  store.dispatch(setAppliedCouponCode('SAVE10'));
  store.dispatch(setCheckoutStep(3));
  store.dispatch(
    pushLiveNotification({
      _id: 'n-1',
      userId: 'cust-1',
      title: 'Order Placed',
      body: 'Confirmed',
      isRead: false,
      createdAt: new Date().toISOString(),
    }),
  );

  assert.equal(store.getState().auth.hasCompletedOnboarding, true);
  assert.equal(store.getState().wishlist.productIds.length, 1);
  assert.equal(store.getState().customer.selectedAddressId, 'addr-1');

  // Trigger session expiration and confirm sensitive customer slices wipe cleanly
  store.dispatch(sessionExpired());
  assert.equal(store.getState().auth.accessToken, null);
  assert.equal(store.getState().auth.sessionExpired, true);
  assert.equal(store.getState().auth.hasCompletedOnboarding, true);
  assert.equal(store.getState().customer.selectedAddressId, null);
  assert.equal(store.getState().wishlist.productIds.length, 0);
  assert.equal(store.getState().cartUi.appliedCouponCode, '');
  assert.equal(store.getState().checkout.step, 1);
  assert.equal(store.getState().notificationsLive.liveItems.length, 0);

  store.dispatch(clearAuthSession());
  assert.equal(store.getState().auth.sessionExpired, false);
});

test('Search history, filters, recently viewed cap, and hub selection', () => {
  const store = createTestStore();

  for (let i = 1; i <= 15; i += 1) {
    store.dispatch(addRecentSearch(`Item ${i}`));
  }
  assert.equal(store.getState().search.recentQueries.length, 12);
  assert.equal(store.getState().search.recentQueries[0], 'Item 15');

  store.dispatch(updateFilters({ categoryId: 'cat-elec', minPrice: 500, sort: 'price_asc' }));
  assert.equal(store.getState().search.filters.categoryId, 'cat-elec');
  store.dispatch(resetFilters({ preserveQuery: true }));
  assert.equal(store.getState().search.filters.categoryId, null);
  store.dispatch(clearRecentSearches());
  assert.equal(store.getState().search.recentQueries.length, 0);

  for (let i = 1; i <= 20; i += 1) {
    store.dispatch(recordProductViewed(`p-${i}`));
  }
  assert.equal(store.getState().recentlyViewed.productIds.length, 16);
  assert.equal(store.getState().recentlyViewed.productIds[0], 'p-20');
  store.dispatch(clearRecentlyViewed());
  assert.equal(store.getState().recentlyViewed.productIds.length, 0);

  store.dispatch(setSelectedHubId('pokhara-hub'));
  assert.equal(store.getState().customer.customPinCode, '33700');
});

test('Wishlist sync, cart UI selections, and multi-seller item adjustment builders', () => {
  const store = createTestStore();

  store.dispatch(syncWishlistFromServer([{ productId: 'p1', variantId: 'v1' }, { productId: 'p2' }]));
  assert.deepEqual(store.getState().wishlist.productIds, ['p1', 'p2']);
  store.dispatch(removeLocalWishlistItem('p1'));
  assert.deepEqual(store.getState().wishlist.productIds, ['p2']);

  const sampleCart: CartResponse = {
    customerId: 'cust-1',
    appliedCouponCode: null,
    vendorGroups: [
      {
        vendorId: 'ven-a',
        storeId: 'store-a',
        storeLat: 27.7,
        storeLng: 85.3,
        items: [
          {
            productId: 'p1',
            variantId: 'v1',
            vendorId: 'ven-a',
            storeId: 'store-a',
            categoryId: 'c1',
            productTitle: 'Phone Case',
            variantLabel: 'Black',
            sku: 'SKU-1',
            quantity: 2,
            unitMrp: 500,
            unitSellingPrice: 400,
            storeLat: 27.7,
            storeLng: 85.3,
          },
        ],
      },
      {
        vendorId: 'ven-b',
        storeId: 'store-b',
        storeLat: 27.6,
        storeLng: 85.4,
        items: [
          {
            productId: 'p2',
            variantId: 'v2',
            vendorId: 'ven-b',
            storeId: 'store-b',
            categoryId: 'c2',
            productTitle: 'Wireless Mouse',
            variantLabel: 'White',
            sku: 'SKU-2',
            quantity: 1,
            unitMrp: 1500,
            unitSellingPrice: 1200,
            storeLat: 27.6,
            storeLng: 85.4,
          },
        ],
      },
    ],
  };

  const flat = flattenCartItems(sampleCart);
  assert.equal(flat.length, 2);

  const key1 = getCartItemKey(flat[0]);
  store.dispatch(toggleItemSelected(key1));
  assert.deepEqual(store.getState().cartUi.deselectedItemKeys, [key1]);
  store.dispatch(selectAllCartItems());
  assert.equal(store.getState().cartUi.deselectedItemKeys.length, 0);
  store.dispatch(deselectAllCartItems([key1]));
  store.dispatch(saveItemForLater(flat[0]));
  assert.equal(store.getState().cartUi.savedForLater.length, 1);

  const reduced = buildAdjustedCartItems(sampleCart, flat[0], 1);
  assert.equal(reduced.length, 2);
  assert.equal(reduced[0].quantity, 1);

  const removed = buildAdjustedCartItems(sampleCart, flat[1], 0);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].productId, 'p1');

  store.dispatch(setCheckoutCouponCode('festival15'));
  store.dispatch(setSelectedPaymentMethod('KHALTI'));
  assert.equal(store.getState().checkout.couponCode, 'FESTIVAL15');
  assert.equal(store.getState().checkout.selectedPaymentMethod, 'KHALTI');
  store.dispatch(resetCheckout());
  assert.equal(store.getState().checkout.couponCode, '');

  store.dispatch(
    pushLiveNotification({
      _id: 'n-2',
      userId: 'cust-1',
      title: 'Shipped',
      body: 'Dispatched',
      isRead: false,
      createdAt: new Date().toISOString(),
    }),
  );
  store.dispatch(markLiveNotificationsRead('n-2'));
  assert.equal(store.getState().notificationsLive.liveItems[0].isRead, true);
});

test('strict mobile RBAC rejects non-CUSTOMER accounts and guards selectIsAuthenticated', () => {
  const store = createTestStore();

  for (const blockedRole of ['VENDOR', 'DELIVERY_PARTNER', 'STAFF_ADMIN', 'SUPER_ADMIN']) {
    assert.throws(
      () =>
        assertCustomerRoleAuthTokens({
          accessToken: 'tok-a',
          refreshToken: 'tok-r',
          user: { id: 'u-x', email: 'x@shopixo.np', role: blockedRole },
        }),
      /registered as a/i,
    );

    store.dispatch(
      setCredentials({
        accessToken: 'tampered-or-wrong',
        user: { id: 'u-x', email: 'x@shopixo.np', role: blockedRole },
      }),
    );
    assert.equal(selectIsAuthenticated(store.getState() as never), false);
  }

  const valid = assertCustomerRoleAuthTokens({
    accessToken: 'cust-a',
    refreshToken: 'cust-r',
    user: { id: 'cust-1', email: 'buyer@shopixo.np', role: 'CUSTOMER' },
  });
  store.dispatch(setCredentials({ accessToken: valid.accessToken, user: valid.user }));
  assert.equal(selectIsAuthenticated(store.getState() as never), true);
});

test('optimistic cart cache helpers update quantities and remove empty vendor groups cleanly', () => {
  const draft: CartResponse = {
    customerId: 'cust-1',
    appliedCouponCode: null,
    vendorGroups: [],
  };

  applyOptimisticAddItem(draft, {
    productId: 'prod-1',
    variantId: 'var-1',
    vendorId: 'vend-1',
    storeId: 'store-1',
    categoryId: 'cat-1',
    productTitle: 'Smart Watch',
    variantLabel: 'Black',
    sku: 'SKU-1',
    quantity: 1,
    unitMrp: 4500,
    unitSellingPrice: 3999,
    taxRatePct: 13,
    storeLat: 27.7,
    storeLng: 85.3,
  });

  assert.equal(draft.vendorGroups.length, 1);
  assert.equal(draft.vendorGroups[0].items[0].quantity, 1);

  applyOptimisticQtyUpdate(draft, { variantId: 'var-1', storeId: 'store-1', quantity: 3 });
  assert.equal(draft.vendorGroups[0].items[0].quantity, 3);

  applyOptimisticQtyUpdate(draft, { variantId: 'var-1', storeId: 'store-1', quantity: 0 });
  assert.equal(draft.vendorGroups.length, 0);

  applyOptimisticAddItem(draft, {
    productId: 'prod-2',
    variantId: 'var-2',
    vendorId: 'vend-2',
    storeId: 'store-2',
    categoryId: 'cat-2',
    productTitle: 'Laptop Sleeve',
    variantLabel: 'Gray',
    sku: 'SKU-2',
    quantity: 2,
    unitMrp: 1800,
    unitSellingPrice: 1499,
    taxRatePct: 13,
    storeLat: 27.71,
    storeLng: 85.31,
  });
  assert.equal(flattenCartItems(draft).length, 1);

  applyOptimisticRemoveItem(draft, { variantId: 'var-2', storeId: 'store-2' });
  assert.equal(draft.vendorGroups.length, 0);
});

test('Auth error formatter preserves specific login errors while sanitizing technical errors', () => {
  assert.equal(
    extractApiErrorMessage({
      status: 401,
      data: { message: 'Incorrect email or password. Please check your credentials and try again.' },
    }),
    'Incorrect email or password. Please check your credentials and try again.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 403,
      data: { message: 'Your account has been suspended or disabled. Please contact support.' },
    }),
    'Your account has been suspended or disabled. Please contact support.',
  );
  assert.equal(
    extractApiErrorMessage({ status: 401, data: { message: 'Unauthorized' } }),
    'Your session has expired. Please sign in again to continue.',
  );
  assert.equal(
    extractApiErrorMessage({ status: 401, data: { message: 'Invalid login credentials' } }),
    'Invalid login credentials',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 502,
      data: { message: 'Failed to deliver OTP email via SMTP: 535 BadCredentials' },
    }),
    'Unable to send the verification email right now. Please try again in a few minutes.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 429,
      data: { message: 'ThrottlerException: Too Many Requests' },
    }),
    'Too many requests right now. Please wait a moment and try again.',
  );

  const profileErrors = validateCustomerProfileFields({
    fullName: '1',
    phone: '12345',
  });
  assert.ok(profileErrors.fullName);
  assert.ok(profileErrors.phone);
  assert.deepEqual(
    validateCustomerProfileFields({ fullName: 'Aarav Shrestha', phone: '9801234567' }),
    {},
  );
  assert.equal(normalizeNepalPhone('+919801234567'), '+919801234567');
});

test('Delete account cleanup resets customer Redux state and extracts conflict blockers cleanly', () => {
  const store = createTestStore();
  store.dispatch(
    setCredentials({
      accessToken: 'cust-token-del',
      user: {
        id: 'cust-del-1',
        email: 'cust.del@samik.np',
        fullName: 'Aarav Shrestha',
        role: 'CUSTOMER',
        hasPasswordConfigured: true,
      },
    }),
  );
  assert.equal(selectIsAuthenticated(store.getState() as never), true);

  store.dispatch(clearAuthSession());
  assert.equal(selectIsAuthenticated(store.getState() as never), false);
  assert.equal(store.getState().auth.user, null);

  assert.equal(
    extractApiErrorMessage({
      status: 409,
      data: {
        message: 'You still have 1 active order in progress.',
        errorCode: 'ACCOUNT_DELETION_BLOCKED',
      },
    }),
    'You still have 1 active order in progress.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 401,
      data: {
        message: 'Incorrect current password. Please try again.',
        errorCode: 'INVALID_CURRENT_PASSWORD',
      },
    }),
    'Incorrect current password. Please try again.',
  );
});

test('Auth OAuth error formatting, 502 parsing fallback, and strict CUSTOMER role guard', () => {
  assert.equal(
    formatUserFriendlyErrorMessage('Custom URI scheme is not enabled for your Android client'),
    'Unable to complete Google sign-in right now. Please try again or use email sign-in.',
  );
  assert.equal(
    formatUserFriendlyErrorMessage('invalid_request'),
    'Unable to complete Google sign-in right now. Please try again or use email sign-in.',
  );
  assert.equal(
    formatUserFriendlyErrorMessage('access_denied'),
    'Google sign-in was cancelled.',
  );
  assert.equal(
    extractApiErrorMessage({
      status: 'PARSING_ERROR',
      originalStatus: 502,
      data: '<!DOCTYPE html><title>502</title>',
      error: 'SyntaxError: Unexpected token <',
    }),
    'Our service is temporarily unavailable. Please try again in a moment.',
  );
  assert.doesNotThrow(() =>
    assertCustomerRoleAuthTokens({
      accessToken: 'access-cust',
      refreshToken: 'refresh-cust',
      user: { id: 'u1', email: 'customer@example.com', role: 'CUSTOMER' },
    }),
  );
  assert.throws(
    () =>
      assertCustomerRoleAuthTokens({
        accessToken: 'access-rider',
        refreshToken: 'refresh-rider',
        user: { id: 'u2', email: 'rider@example.com', role: 'DELIVERY_PARTNER' },
      }),
    /exclusively for Customers/i,
  );
  assert.throws(
    () =>
      assertCustomerRoleAuthTokens({
        accessToken: 'access-seller',
        refreshToken: 'refresh-seller',
        user: { id: 'u3', email: 'seller@example.com', role: 'VENDOR' },
      }),
    /Seller Portal/i,
  );
});
