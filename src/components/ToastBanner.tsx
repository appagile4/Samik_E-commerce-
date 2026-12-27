import { useRouter } from 'expo-router';
import { Bell, X } from 'lucide-react-native';
import React, { memo, useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { clearToast } from '@/store/slices/notificationSlice';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';

export const ToastBanner = memo(function ToastBanner() {
  const toast = useSelector((s: RootState) => s.notifications.latestToast);
  const dispatch = useDispatch();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadows, radius, spacing, typography, layout } = useAppTheme();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      dispatch(clearToast());
    }, 4500);
    return () => clearTimeout(timer);
  }, [dispatch, toast]);

  const handleOpen = useCallback(() => {
    if (!toast) return;
    const route = toast.route;
    dispatch(clearToast());
    if (route) {
      router.push(route as never);
    }
  }, [dispatch, router, toast]);

  const handleDismiss = useCallback(() => {
    dispatch(clearToast());
  }, [dispatch]);

  if (!toast) return null;

  return (
    <Pressable
      onPress={handleOpen}
      style={[
        styles.banner,
        shadows.floating,
        {
          top: insets.top + spacing.sm,
          left: layout.isTablet ? (layout.width - 520) / 2 : spacing.md,
          right: layout.isTablet ? (layout.width - 520) / 2 : spacing.md,
          backgroundColor: colors.surfaceElevated,
          borderRadius: radius.lg,
          borderColor: colors.brandBorder,
          padding: spacing.md,
        },
      ]}
    >
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: colors.brandRoyal, marginRight: spacing.md },
        ]}
      >
        <Bell size={18} color={colors.white} />
      </View>
      <View style={styles.content}>
        <Text style={[typography.body, { color: colors.textPrimary }]} numberOfLines={1}>
          {toast.title}
        </Text>
        <Text
          style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
          numberOfLines={2}
        >
          {toast.message}
        </Text>
      </View>
      <Pressable hitSlop={10} onPress={handleDismiss} style={{ padding: spacing.xs }}>
        <X size={16} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    zIndex: 99,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
  },
});
