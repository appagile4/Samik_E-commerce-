import { useRouter } from 'expo-router';
import { Bell, X } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { clearToast } from '@/store/slices/notificationSlice';
import type { RootState } from '@/store/store';
import { RADIUS, SHADOWS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export function ToastBanner() {
  const toast = useSelector((s: RootState) => s.notifications.latestToast);
  const dispatch = useDispatch();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      dispatch(clearToast());
    }, 4500);
    return () => clearTimeout(timer);
  }, [dispatch, toast]);

  if (!toast) return null;

  return (
    <Pressable
      onPress={() => {
        const route = toast.route;
        dispatch(clearToast());
        if (route) {
          router.push(route as never);
        }
      }}
      style={[
        styles.banner,
        SHADOWS.floating,
        { top: insets.top + SPACING.sm },
      ]}
    >
      <View style={styles.iconWrap}>
        <Bell size={18} color={SHOPIXO_COLORS.white} />
      </View>
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={1}>
          {toast.title}
        </Text>
        <Text style={styles.body} numberOfLines={2}>
          {toast.message}
        </Text>
      </View>
      <Pressable
        hitSlop={10}
        onPress={() => dispatch(clearToast())}
        style={styles.closeBtn}
      >
        <X size={16} color={SHOPIXO_COLORS.textMuted} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    zIndex: 99,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.brandSky,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: SHOPIXO_COLORS.brandRoyal,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  content: {
    flex: 1,
  },
  title: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
  },
  body: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: SPACING.xs,
    marginLeft: SPACING.xs,
  },
});
