import AsyncStorage from '@react-native-async-storage/async-storage';
import { combineReducers } from '@reduxjs/toolkit';
import { persistReducer } from 'redux-persist';
import authReducer from '@/features/auth/authSlice';
import cartUiReducer from '@/features/cart/cartSlice';
import checkoutReducer from '@/features/checkout/checkoutSlice';
import customerReducer from '@/features/customer/customerSlice';
import notificationsLiveReducer from '@/features/notifications/notificationSlice';
import recentlyViewedReducer from '@/features/products/recentlyViewedSlice';
import searchReducer from '@/features/search/searchSlice';
import wishlistReducer from '@/features/wishlist/wishlistSlice';
import { baseApi } from '@/services/api/baseApi';

// Only persist the non-sensitive onboarding flag inside auth slice; tokens belong exclusively in SecureStore.
const persistedAuthReducer = persistReducer(
  {
    key: 'shopixo-auth-prefs',
    storage: AsyncStorage,
    whitelist: ['hasCompletedOnboarding'],
  },
  authReducer,
);

export const rootReducer = combineReducers({
  auth: persistedAuthReducer,
  customer: customerReducer,
  search: searchReducer,
  recentlyViewed: recentlyViewedReducer,
  wishlist: wishlistReducer,
  cartUi: cartUiReducer,
  checkout: checkoutReducer,
  notificationsLive: notificationsLiveReducer,
  [baseApi.reducerPath]: baseApi.reducer,
});
