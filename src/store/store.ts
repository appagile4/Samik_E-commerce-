import AsyncStorage from '@react-native-async-storage/async-storage';
import { combineReducers, configureStore } from '@reduxjs/toolkit';
import {
  FLUSH,
  PAUSE,
  PERSIST,
  persistReducer,
  persistStore,
  PURGE,
  REGISTER,
  REHYDRATE,
} from 'redux-persist';
import { APP_ENV } from '@/constants/env';
import type { AuthSessionResponse } from '@/types/delivery';
import { secureTokenStorage } from '@/utils/secureStorage';
import { deliveryApi, unwrapApiEnvelope } from './deliveryApi';
import authReducer, { setCredentials, setHydrated } from './slices/authSlice';
import dutyReducer from './slices/dutySlice';
import notificationReducer from './slices/notificationSlice';
import offlineQueueReducer from './slices/offlineQueueSlice';
import themeReducer from './slices/themeSlice';

const authPersistConfig = {
  key: 'delivery_auth',
  storage: AsyncStorage,
  // Sensitive tokens are stored exclusively in OS SecureStore, never AsyncStorage.
  blacklist: ['accessToken', 'hydrated', 'sessionExpiredReason'],
};

const dutyPersistConfig = {
  key: 'delivery_duty',
  storage: AsyncStorage,
  whitelist: ['soundAlertsEnabled'],
};

const offlinePersistConfig = {
  key: 'delivery_offline_queue',
  storage: AsyncStorage,
  whitelist: ['pendingActions', 'lastSyncedAt'],
};

const themePersistConfig = {
  key: 'delivery_theme',
  storage: AsyncStorage,
  whitelist: ['mode'],
};

const rootReducer = combineReducers({
  auth: persistReducer(authPersistConfig, authReducer),
  duty: persistReducer(dutyPersistConfig, dutyReducer),
  offlineQueue: persistReducer(offlinePersistConfig, offlineQueueReducer),
  theme: persistReducer(themePersistConfig, themeReducer),
  notifications: notificationReducer,
  [deliveryApi.reducerPath]: deliveryApi.reducer,
});

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }).concat(deliveryApi.middleware),
});

export const persistor = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export async function rehydrateSecureAuth(): Promise<void> {
  try {
    const { accessToken, refreshToken } = await secureTokenStorage.getTokens();
    if (!accessToken && !refreshToken) {
      store.dispatch(setHydrated(true));
      return;
    }

    if (accessToken) {
      const meResp = await fetch(`${APP_ENV.apiUrl}/delivery/auth/me`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });
      if (meResp.ok) {
        const json = await meResp.json();
        const user = unwrapApiEnvelope<AuthSessionResponse['user']>(json);
        if (user?.role === 'DELIVERY_PARTNER') {
          store.dispatch(setCredentials({ user, accessToken }));
          return;
        }
      }
    }

    if (refreshToken) {
      const refResp = await fetch(`${APP_ENV.apiUrl}/delivery/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });
      if (refResp.ok) {
        const json = await refResp.json();
        const session = unwrapApiEnvelope<AuthSessionResponse>(json);
        if (
          session?.accessToken &&
          session?.refreshToken &&
          session.user?.role === 'DELIVERY_PARTNER'
        ) {
          await secureTokenStorage.saveTokens(session.accessToken, session.refreshToken);
          store.dispatch(
            setCredentials({ user: session.user, accessToken: session.accessToken }),
          );
          return;
        }
      }
    }

    await secureTokenStorage.clearTokens();
    store.dispatch(setHydrated(true));
  } catch {
    store.dispatch(setHydrated(true));
  }
}
