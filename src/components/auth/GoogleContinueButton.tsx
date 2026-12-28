import * as Google from 'expo-auth-session/providers/google';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useToast } from '@/components/common/ToastHost';
import { APP_CONFIG } from '@/constants/env';
import {
  useGoogleMobileExchangeMutation,
  useGoogleTokenLoginMutation,
} from '@/features/auth/authApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatUserFriendlyErrorMessage } from '@/utils/formatters';

WebBrowser.maybeCompleteAuthSession();

interface GoogleContinueButtonProps {
  label?: string;
  onSuccess: () => void;
  onError?: (message: string) => void;
}

export function GoogleContinueButton({
  label = 'Continue with Google',
  onSuccess,
  onError,
}: GoogleContinueButtonProps) {
  const { colors, radii } = useThemeTokens();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const handledResponseRef = useRef<unknown>(null);

  const [googleTokenLogin, { isLoading: tokenLoading }] = useGoogleTokenLoginMutation();
  const [googleMobileExchange, { isLoading: exchangeLoading }] =
    useGoogleMobileExchangeMutation();

  const hasConfiguredClient = Boolean(
    APP_CONFIG.googleWebClientId ||
      APP_CONFIG.googleAndroidClientId ||
      APP_CONFIG.googleIosClientId,
  );

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: APP_CONFIG.googleWebClientId || undefined,
    androidClientId: APP_CONFIG.googleAndroidClientId || undefined,
    iosClientId: APP_CONFIG.googleIosClientId || undefined,
    scopes: ['openid', 'profile', 'email'],
    shouldAutoExchangeCode: false,
    selectAccount: true,
  });

  useEffect(() => {
    if (!response || handledResponseRef.current === response) return;
    handledResponseRef.current = response;

    if (response.type === 'dismiss' || response.type === 'cancel') {
      return;
    }

    if (response.type === 'error') {
      const rawErr =
        response.error?.message ||
        response.params?.error_description ||
        response.params?.error ||
        '';
      const msg = formatUserFriendlyErrorMessage(
        rawErr,
        undefined,
        'Unable to complete Google sign-in right now. Please try again.',
      );
      onError?.(msg);
      showToast(msg, 'error');
      return;
    }

    if (response.type !== 'success') return;

    const completeGoogleSignIn = async () => {
      setSubmitting(true);
      try {
        const idToken = response.authentication?.idToken || response.params?.id_token;
        const accessToken = response.authentication?.accessToken || response.params?.access_token;
        const code = response.params?.code;
        const deviceInfo = `Samik Mobile (${Platform.OS})`;

        if (idToken || accessToken) {
          await googleTokenLogin({
            idToken: idToken || undefined,
            accessToken: accessToken || undefined,
            deviceInfo,
          }).unwrap();
        } else if (code) {
          const clientId =
            Platform.OS === 'android'
              ? APP_CONFIG.googleAndroidClientId
              : Platform.OS === 'ios'
                ? APP_CONFIG.googleIosClientId
                : APP_CONFIG.googleWebClientId;

          await googleMobileExchange({
            code,
            codeVerifier: request?.codeVerifier,
            redirectUri: request?.redirectUri || `${APP_CONFIG.appScheme}://`,
            clientId: clientId || undefined,
            deviceInfo,
          }).unwrap();
        } else {
          throw new Error('Unable to complete Google sign-in right now. Please try again.');
        }

        showToast('Signed in with Google!', 'success');
        onSuccess();
      } catch (err) {
        const msg = extractApiErrorMessage(err, 'Google sign-in failed.');
        onError?.(msg);
        showToast(msg, 'error');
      } finally {
        setSubmitting(false);
      }
    };

    void completeGoogleSignIn();
  }, [response, request, googleTokenLogin, googleMobileExchange, onSuccess, onError, showToast]);

  if (!hasConfiguredClient) {
    return null;
  }

  const busy = submitting || tokenLoading || exchangeLoading;

  const handlePress = async () => {
    const isExpoGoAndroid = Platform.OS === 'android' && Constants.appOwnership === 'expo';
    if (!request) {
      showToast('Google sign-in is still initializing. Please try again in a moment.', 'info');
      return;
    }
    try {
      const res = await promptAsync();
      if (res.type === 'dismiss' && isExpoGoAndroid) {
        showToast(
          'Native Google redirect requires a Samik development or release build.',
          'info',
        );
      }
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to open Google Sign-In.');
      onError?.(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <Pressable
      onPress={() => void handlePress()}
      disabled={busy || !request}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
          opacity: busy ? 0.65 : pressed ? 0.85 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.leftRow}>
        <View style={styles.googleBadge}>
          <Text style={styles.googleLetter}>G</Text>
        </View>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      </View>
      {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 48,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DADCE0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleLetter: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#4285F4',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
  },
});
