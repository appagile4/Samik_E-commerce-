import * as SplashScreen from 'expo-splash-screen';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { View } from 'react-native';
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
import { SHOPIXO_COLORS } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function AppRuntimeCoordinator() {
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const hydrated = useSelector((s: RootState) => s.auth.hydrated);
  const isOnline = useSelector((s: RootState) => s.duty.isOnline);
  const segments = useSegments();
  const router = useRouter();

  // Keep partner profile synced in store when authenticated
  useGetProfileQuery(undefined, { skip: !accessToken });

  useEffect(() => {
    void rehydrateSecureAuth().finally(() => {
      void SplashScreen.hideAsync().catch(() => {});
    });
  }, []);

  useEffect(() => {
    if (!accessToken) {
      disconnectDeliverySocket();
      stopDutyHeartbeat();
      return;
    }

    connectDeliverySocket(accessToken);
    void initializePushNotifications((route) => {
      router.push(route as never);
    });

    return () => {
      disconnectDeliverySocket();
    };
  }, [accessToken, router]);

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

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <StatusBar style="dark" />
      <OfflineBanner />
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />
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
