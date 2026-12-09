import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { useAppSelector } from '@/store/hooks';
import { persistor, store } from '@/store/store';
import { ToastProvider } from '@/components/common/ToastHost';
import { AppRootBootstrap } from '@/components/providers/AppRootBootstrap';
import { ShopixoThemeProvider, useThemeTokens } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync();

function ThemedRootNavigator() {
  const themePreference = useAppSelector((state) => state.customer.themePreference);

  return (
    <ShopixoThemeProvider preference={themePreference}>
      <StatusAwareNavigator />
    </ShopixoThemeProvider>
  );
}

function StatusAwareNavigator() {
  const { isDark, colors } = useThemeTokens();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ToastProvider>
        <AppRootBootstrap>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'slide_from_right',
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
            <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            <Stack.Screen name="auth/login" />
            <Stack.Screen name="auth/register" />
            <Stack.Screen name="auth/forgot-password" />
            <Stack.Screen name="search" options={{ animation: 'fade_from_bottom' }} />
            <Stack.Screen name="products/index" />
            <Stack.Screen name="products/[id]" />
            <Stack.Screen name="stores/index" />
            <Stack.Screen name="stores/[vendorId]" />
            <Stack.Screen name="cart" />
            <Stack.Screen name="addresses/index" />
            <Stack.Screen name="addresses/form" />
            <Stack.Screen name="checkout/index" />
            <Stack.Screen name="checkout/payment" />
            <Stack.Screen name="orders/success" options={{ gestureEnabled: false }} />
            <Stack.Screen name="orders/[id]" />
            <Stack.Screen name="returns/index" />
            <Stack.Screen name="returns/new" />
            <Stack.Screen name="returns/[id]" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="support/index" />
            <Stack.Screen name="support/new" />
            <Stack.Screen name="support/[id]" />
            <Stack.Screen name="account/profile" />
            <Stack.Screen name="account/payments" />
            <Stack.Screen name="account/security" />
            <Stack.Screen name="account/settings" />
            <Stack.Screen name="policies" />
          </Stack>
        </AppRootBootstrap>
      </ToastProvider>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Provider store={store}>
          <PersistGate loading={null} persistor={persistor}>
            <ThemedRootNavigator />
          </PersistGate>
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
