/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const TARGET_ANDROID_PACKAGE = 'com.samik.app';

function resolveValidGoogleServicesFile(): string | undefined {
  const easSecretFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  if (easSecretFile && fs.existsSync(easSecretFile)) {
    return easSecretFile;
  }

  const localCandidate = path.resolve(__dirname, 'google-services.json');
  if (!fs.existsSync(localCandidate)) {
    return undefined;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(localCandidate, 'utf8')) as {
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
  const googleServicesFile = resolveValidGoogleServicesFile();

  return {
    ...config,
    name: config.name ?? 'Samik',
    slug: config.slug ?? 'Samik_App',
    android: {
      ...config.android,
      package: TARGET_ANDROID_PACKAGE,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
