import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_KEY = 'shopixo_access_token';
const REFRESH_KEY = 'shopixo_refresh_token';

const memoryStore: Record<string, string> = {};

async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(key, value);
        return;
      }
    } catch {
      // ignore storage errors in restricted web contexts
    }
    memoryStore[key] = value;
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(key);
      }
    } catch {
      // ignore
    }
    return memoryStore[key] ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function removeSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
    delete memoryStore[key];
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const secureTokenStorage = {
  async saveTokens(accessToken: string, refreshToken: string): Promise<void> {
    await Promise.all([setSecureItem(ACCESS_KEY, accessToken), setSecureItem(REFRESH_KEY, refreshToken)]);
  },
  async getTokens(): Promise<{ accessToken: string | null; refreshToken: string | null }> {
    const [accessToken, refreshToken] = await Promise.all([
      getSecureItem(ACCESS_KEY),
      getSecureItem(REFRESH_KEY),
    ]);
    return { accessToken, refreshToken };
  },
  async clearTokens(): Promise<void> {
    await Promise.all([removeSecureItem(ACCESS_KEY), removeSecureItem(REFRESH_KEY)]);
  },
};
