import * as Haptics from 'expo-haptics';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react-native';
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeTokens } from '@/theme/ThemeProvider';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastPayload {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors, shadows, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const id = Date.now();
    setToast({ id, message, tone });

    if (Platform.OS !== 'web') {
      if (tone === 'success') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (tone === 'error') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    }

    timerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3200);
  }, []);

  const toneBg =
    toast?.tone === 'success'
      ? colors.success
      : toast?.tone === 'error'
        ? colors.danger
        : colors.primaryDark;

  const Icon =
    toast?.tone === 'success'
      ? CheckCircle2
      : toast?.tone === 'error'
        ? AlertCircle
        : Info;

  return (
    <ToastContext.Provider value={{ showToast }}>
      <View style={styles.root}>
        {children}
        {toast ? (
          <Animated.View
            key={toast.id}
            entering={FadeInUp.duration(220)}
            exiting={FadeOutUp.duration(180)}
            style={[
              styles.container,
              shadows.floating,
              {
                top: insets.top + 10,
                backgroundColor: toneBg,
                borderRadius: radii.md,
              },
            ]}
          >
            <Icon size={18} color="#FFFFFF" />
            <Text style={styles.text} numberOfLines={3}>
              {toast.message}
            </Text>
            <Pressable onPress={dismiss} hitSlop={8}>
              <X size={16} color="#FFFFFF" />
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
});
