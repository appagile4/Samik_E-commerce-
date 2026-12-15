export interface FirebaseWebClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface FirebaseMessagingRuntimeConfig {
  firebaseConfig: FirebaseWebClientConfig | null;
  vapidKey: string | null;
  configured: boolean;
  missingFields: string[];
}

export function getFirebaseWebConfigFromEnv(): {
  firebaseConfig: FirebaseWebClientConfig | null;
  vapidKey: string | null;
  missingFields: string[];
} {
  const apiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim();
  const authDomain = (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim();
  const storageBucket = (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim();
  const messagingSenderId = (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '').trim();
  const appId = (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim();
  const vapidKey = (process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '').trim() || null;

  const missingFields: string[] = [];
  if (!apiKey || apiKey.includes('your_')) missingFields.push('NEXT_PUBLIC_FIREBASE_API_KEY');
  if (!authDomain) missingFields.push('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN');
  if (!projectId) missingFields.push('NEXT_PUBLIC_FIREBASE_PROJECT_ID');
  if (!messagingSenderId) missingFields.push('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID');
  if (!appId || appId.includes('your_')) missingFields.push('NEXT_PUBLIC_FIREBASE_APP_ID');

  const firebaseConfig =
    missingFields.length === 0
      ? {
          apiKey,
          authDomain,
          projectId,
          storageBucket: storageBucket || `${projectId}.firebasestorage.app`,
          messagingSenderId,
          appId,
        }
      : null;

  return { firebaseConfig, vapidKey, missingFields };
}

export function resolveFirebaseRuntimeConfig(backendFcmVapidKey?: string | null): FirebaseMessagingRuntimeConfig {
  const envState = getFirebaseWebConfigFromEnv();
  const vapidKey = envState.vapidKey || (backendFcmVapidKey || '').trim() || null;
  const missingFields = [...envState.missingFields];
  if (!vapidKey || vapidKey.includes('your_')) {
    missingFields.push('NEXT_PUBLIC_FIREBASE_VAPID_KEY');
  }

  return {
    firebaseConfig: envState.firebaseConfig,
    vapidKey,
    configured: Boolean(envState.firebaseConfig && vapidKey && !vapidKey.includes('your_')),
    missingFields,
  };
}

export function buildFirebaseServiceWorkerUrl(config: FirebaseWebClientConfig): string {
  const encoded = encodeURIComponent(JSON.stringify(config));
  return `/firebase-messaging-sw.js?config=${encoded}`;
}

/**
 * Validates notification navigation targets strictly to same-origin / safe internal routes
 * to prevent open redirect attacks via forged push data payloads.
 */
export function resolveSafeNotificationRoute(
  rawUrl?: unknown,
  fallback = '/notifications',
): string {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return fallback;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return fallback;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? fallback : trimmed;
  }
  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(trimmed);
      if (parsed.origin === window.location.origin) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
}
