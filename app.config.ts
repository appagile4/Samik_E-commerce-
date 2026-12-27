/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const TARGET_ANDROID_PACKAGE = 'com.shopixo.delivery';

function resolveValidGoogleServicesFile(): string | undefined {
  const candidate = path.resolve(__dirname, 'google-services.json');
  if (!fs.existsSync(candidate)) {
    return undefined;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(candidate, 'utf8')) as {
      client?: Array<{ client_info?: { android_client_info?: { package_name?: string } } }>;
    };
    const matchesTarget = raw.client?.some(
      (entry) => entry.client_info?.android_client_info?.package_name === TARGET_ANDROID_PACKAGE,
    );
    return matchesTarget ? './google-services.json' : undefined;
  } catch {
    return undefined;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const googleMapsAndroidKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY?.trim();
  const googleMapsIosKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY?.trim();
  const easProjectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim();
  const googleServicesFile = resolveValidGoogleServicesFile();

  return {
    ...config,
    name: config.name ?? 'Samik Delivery',
    slug: config.slug ?? 'samik-rider',
    ios: {
      ...config.ios,
      bundleIdentifier: TARGET_ANDROID_PACKAGE,
      ...(googleMapsIosKey
        ? {
            config: {
              ...(config.ios?.config ?? {}),
              googleMapsApiKey: googleMapsIosKey,
            },
          }
        : {}),
    },
    android: {
      ...config.android,
      package: TARGET_ANDROID_PACKAGE,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      ...(googleMapsAndroidKey
        ? {
            config: {
              ...(config.android?.config ?? {}),
              googleMaps: {
                ...(config.android?.config?.googleMaps ?? {}),
                apiKey: googleMapsAndroidKey,
              },
            },
          }
        : {}),
    },
    extra: {
      ...config.extra,
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
