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

function normalizeDevHost(rawUrl: string): string {
  if (!rawUrl.includes('://localhost') && !rawUrl.includes('://127.0.0.1')) {
    return rawUrl;
  }

  // Prefer active Expo dev host IP (works for physical Android/iOS Expo Go over LAN)
  const devHost = Platform.OS !== 'web' ? extractExpoDevHost() : null;
  if (devHost) {
    return rawUrl
      .replace('://localhost', `://${devHost}`)
      .replace('://127.0.0.1', `://${devHost}`);
  }

  // Fallback for Android Emulators where localhost maps to the emulator loopback itself
  if (Platform.OS === 'android') {
    return rawUrl
      .replace('://localhost', '://10.0.2.2')
      .replace('://127.0.0.1', '://10.0.2.2');
  }

  return rawUrl;
}

function sanitizeGoogleClientId(rawValue: string | undefined): string {
  const cleaned = (rawValue || '').trim();
  if (!cleaned || /^your-google/i.test(cleaned) || !cleaned.endsWith('.apps.googleusercontent.com')) {
    return '';
  }
  return cleaned;
}

// const rawApiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1';
const rawApiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://api.samikshopping.com/api/v1';
// const rawSocketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:3010';
const rawSocketUrl =
  process.env.EXPO_PUBLIC_SOCKET_URL ||
  rawApiUrl.replace(/\/api\/v\d+\/?$/i, '') ||
  'https://api.samikshopping.com';

export const APP_CONFIG = {
  apiUrl: normalizeDevHost(rawApiUrl).replace(/\/+$/, ''),
  socketUrl: normalizeDevHost(rawSocketUrl).replace(/\/+$/, ''),
  socketNamespace: '/realtime',
  googleWebClientId: sanitizeGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
  googleAndroidClientId: sanitizeGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
  googleIosClientId: sanitizeGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
  appScheme: 'samik',
  requestTimeoutMs: 15000,
} as const;
