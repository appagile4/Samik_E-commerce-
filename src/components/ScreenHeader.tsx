import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
  dark?: boolean;
}

export function ScreenHeader({
  title,
  subtitle,
  showBack = true,
  onBack,
  rightSlot,
  dark = false,
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + SPACING.sm,
          backgroundColor: dark ? SHOPIXO_COLORS.brandNavy : SHOPIXO_COLORS.surface,
          borderBottomColor: dark ? 'transparent' : SHOPIXO_COLORS.border,
        },
      ]}
    >
      <View style={styles.row}>
        {showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={handleBack}
            style={[
              styles.backBtn,
              {
                backgroundColor: dark
                  ? 'rgba(255,255,255,0.14)'
                  : SHOPIXO_COLORS.surfaceMuted,
              },
            ]}
          >
            <ChevronLeft
              size={22}
              color={dark ? SHOPIXO_COLORS.white : SHOPIXO_COLORS.textPrimary}
            />
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}

        <View style={styles.titleBlock}>
          <Text
            style={[
              styles.title,
              { color: dark ? SHOPIXO_COLORS.white : SHOPIXO_COLORS.textPrimary },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.subtitle,
                {
                  color: dark
                    ? 'rgba(255,255,255,0.75)'
                    : SHOPIXO_COLORS.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.right}>{rightSlot}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  spacer: {
    width: 0,
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  right: {
    marginLeft: SPACING.sm,
  },
});
