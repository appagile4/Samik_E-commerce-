// @ts-check
/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');

const TARGET_ANDROID_PACKAGE = 'com.samik.app';

/**
 * Resolves google-services.json only when its Firebase client matches `com.samik.app`.
 * @returns {string | undefined}
 */
function resolveValidGoogleServicesFile() {
  const easSecretFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  if (easSecretFile && fs.existsSync(easSecretFile)) {
    return easSecretFile;
  }

  const localCandidate = path.resolve(__dirname, 'google-services.json');
  if (!fs.existsSync(localCandidate)) {
    return undefined;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(localCandidate, 'utf8'));
    const clients = Array.isArray(raw?.client) ? raw.client : [];
    const matchesTarget = clients.some(
      (entry) => entry?.client_info?.android_client_info?.package_name === TARGET_ANDROID_PACKAGE,
    );
    return matchesTarget ? './google-services.json' : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {import('expo/config').ConfigContext} ctx
 * @returns {import('expo/config').ExpoConfig}
 */
module.exports = ({ config }) => {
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
