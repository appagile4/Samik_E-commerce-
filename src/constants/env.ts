import Constants from 'expo-constants';
import { Platform } from 'react-native';

function extractExpoDevHost(): string | null {
  const rawHostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig
      ?.debuggerHost ||
    null;

  if (!rawHostUri || typeof rawHostUri !== 'string') return null;
  const host = rawHostUri.split(':')[0]?.trim();
  if (!host || host === 'localhost' || host === '127.0.0.1') {
    return null;
  }
  return host;
}

export function normalizeDevHost(rawUrl: string): string {
  if (!rawUrl.includes('://localhost') && !rawUrl.includes('://127.0.0.1')) {
    return rawUrl;
  }

  const devHost = Platform.OS !== 'web' ? extractExpoDevHost() : null;
  if (devHost) {
    return rawUrl
      .replace('://localhost', `://${devHost}`)
      .replace('://127.0.0.1', `://${devHost}`);
  }

  if (Platform.OS === 'android') {
    return rawUrl
      .replace('://localhost', '://10.0.2.2')
      .replace('://127.0.0.1', '://10.0.2.2');
  }

  return rawUrl;
}

// const rawApiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1';
const rawApiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://api.samikshopping.com/api/v1';

function deriveDefaultSocketOrigin(apiUrl: string): string {
  try {
    const parsed = new URL(apiUrl);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return `${parsed.protocol}//${parsed.hostname}:3010`;
    }
    return parsed.origin;
  } catch {
    return 'https://api.samikshopping.com';
  }
}

// const rawSocketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:3010';
const rawSocketUrl =
  process.env.EXPO_PUBLIC_SOCKET_URL || deriveDefaultSocketOrigin(rawApiUrl);

export const APP_ENV = {
  apiUrl: normalizeDevHost(rawApiUrl).replace(/\/+$/, ''),
  socketUrl: normalizeDevHost(rawSocketUrl).replace(/\/+$/, ''),
  socketNamespace: '/realtime',
  googleMapsAndroidKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY || '',
  googleMapsIosKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY || '',
  easProjectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '',
  appScheme: 'samikrider',
  requestTimeoutMs: 18000,
  heartbeatIntervalMs: 12000,
  defaultCountryCode: '+977',
  defaultCurrency: 'NPR',
} as const;
