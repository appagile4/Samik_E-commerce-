const {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withInfoPlist,
} = require('@expo/config-plugins');

/**
 * Registers reversed Google OAuth client ID URI schemes directly in native
 * Info.plist and AndroidManifest.xml without adding multiple entries to
 * `expo.scheme` (which triggers expo-linking's ambiguous scheme warning).
 */
function withGoogleOAuthSchemes(config, props = {}) {
  const schemes = Array.isArray(props.schemes)
    ? Array.from(
        new Set(
          props.schemes
            .map((value) => (typeof value === 'string' ? value.trim() : ''))
            .filter(Boolean),
        ),
      )
    : [];

  if (schemes.length === 0) {
    return config;
  }

  let nextConfig = withInfoPlist(config, (mod) => {
    for (const scheme of schemes) {
      mod.modResults = IOSConfig.Scheme.appendScheme(scheme, mod.modResults);
    }
    return mod;
  });

  nextConfig = withAndroidManifest(nextConfig, (mod) => {
    for (const scheme of schemes) {
      if (!AndroidConfig.Scheme.hasScheme(scheme, mod.modResults)) {
        mod.modResults = AndroidConfig.Scheme.appendScheme(scheme, mod.modResults);
      }
    }
    return mod;
  });

  return nextConfig;
}

module.exports = withGoogleOAuthSchemes;
