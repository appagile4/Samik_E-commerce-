import * as SplashScreen from 'expo-splash-screen';
import { Stack, useRouter, useSegments } from 'expo-router';
import { setStatusBarStyle, StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useMemo, useRef } from 'react';
import { StatusBar as RNStatusBar, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider, useSelector } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { IncomingOfferModal } from '@/components/IncomingOfferModal';
import { OfflineBanner } from '@/components/OfflineBanner';
import { ToastBanner } from '@/components/ToastBanner';
import { startDutyHeartbeat, stopDutyHeartbeat } from '@/services/locationService';
import {
  connectDeliverySocket,
  disconnectDeliverySocket,
  initializePushNotifications,
} from '@/services/socketAndPushService';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { persistor, rehydrateSecureAuth, type RootState, store } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function AppRuntimeCoordinator() {
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const hydrated = useSelector((s: RootState) => s.auth.hydrated);
  const isOnline = useSelector((s: RootState) => s.duty.isOnline);
  const segments = useSegments();
  const router = useRouter();
  const routerRef = useRef(router);
  const wasAuthedRef = useRef(false);
  const { isDark, colors } = useAppTheme();

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  // Keep partner profile synced cleanly in store when authenticated
  useGetProfileQuery(undefined, { skip: !accessToken });

  useEffect(() => {
    void rehydrateSecureAuth().finally(() => {
      void SplashScreen.hideAsync().catch(() => {});
    });
  }, []);

  useEffect(() => {
    const barStyle = isDark ? 'light' : 'dark';
    try {
      setStatusBarStyle(barStyle, true);
      if (Platform.OS === 'android') {
        RNStatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', true);
      }
    } catch {
      // Ignore on unsupported web targets
    }
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background, isDark]);

  useEffect(() => {
    if (!accessToken) {
      if (wasAuthedRef.current) {
        wasAuthedRef.current = false;
        disconnectDeliverySocket();
        stopDutyHeartbeat();
      }
      return;
    }

    wasAuthedRef.current = true;
    connectDeliverySocket(accessToken);
    void initializePushNotifications((route) => {
      routerRef.current.push(route as never);
    });
  }, [accessToken]);

  useEffect(() => {
    return () => {
      disconnectDeliverySocket();
      stopDutyHeartbeat();
    };
  }, []);

  useEffect(() => {
    if (accessToken && isOnline) {
      startDutyHeartbeat();
    } else {
      stopDutyHeartbeat();
    }
    return () => {
      stopDutyHeartbeat();
    };
  }, [accessToken, isOnline]);

  useEffect(() => {
    if (!hydrated) return;
    const rootSegment = segments[0];
    const inAuthGroup = rootSegment === '(auth)';
    if (!accessToken && !inAuthGroup && rootSegment !== undefined) {
      router.replace('/(auth)/login');
    }
  }, [accessToken, hydrated, router, segments]);

  const stackScreenOptions = useMemo(
    () => ({
      headerShown: false,
      animation: 'slide_from_right' as const,
      contentStyle: { backgroundColor: colors.background },
    }),
    [colors.background],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} animated />
      <OfflineBanner />
      <Stack screenOptions={stackScreenOptions} />
      <IncomingOfferModal />
      <ToastBanner />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Provider store={store}>
          <PersistGate loading={null} persistor={persistor}>
            <AppRuntimeCoordinator />
          </PersistGate>
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
