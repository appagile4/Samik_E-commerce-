import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'shopixo_delivery_access_token';
const REFRESH_TOKEN_KEY = 'shopixo_delivery_refresh_token';
const DEVICE_ID_KEY = 'shopixo_delivery_device_id';

const webMemoryFallback = new Map<string, string>();

async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryFallback.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return webMemoryFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function removeSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryFallback.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const secureTokenStorage = {
  async saveTokens(accessToken: string, refreshToken: string): Promise<void> {
    await Promise.all([
      setSecureItem(ACCESS_TOKEN_KEY, accessToken),
      setSecureItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  },

  async getTokens(): Promise<{ accessToken: string | null; refreshToken: string | null }> {
    const [accessToken, refreshToken] = await Promise.all([
      getSecureItem(ACCESS_TOKEN_KEY),
      getSecureItem(REFRESH_TOKEN_KEY),
    ]);
    return { accessToken, refreshToken };
  },

  async clearTokens(): Promise<void> {
    await Promise.all([
      removeSecureItem(ACCESS_TOKEN_KEY),
      removeSecureItem(REFRESH_TOKEN_KEY),
    ]);
  },

  async getOrCreateDeviceId(): Promise<string> {
    const existing = await getSecureItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated = `dlv_${Platform.OS}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    await setSecureItem(DEVICE_ID_KEY, generated);
    return generated;
  },
};
