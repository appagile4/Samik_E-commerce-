import React, { memo, useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useAppTheme } from '@/theme/useAppTheme';

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'outline';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  accessibilityLabel?: string;
}

export const PrimaryButton = memo(function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
  compact = false,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const palette = useMemo(() => {
    switch (variant) {
      case 'secondary':
        return { bg: colors.brandRoyal, text: colors.white, border: colors.brandRoyal };
      case 'success':
        return { bg: colors.dutyOnline, text: colors.white, border: colors.dutyOnline };
      case 'danger':
        return { bg: colors.danger, text: colors.white, border: colors.danger };
      case 'outline':
        return { bg: colors.surface, text: colors.textPrimary, border: colors.borderStrong };
      default:
        return { bg: colors.brandNavy, text: colors.white, border: colors.brandNavy };
    }
  }, [colors, variant]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    scale.set(withSpring(0.98, { damping: 20, stiffness: 320 }));
  }, [scale]);

  const handlePressOut = useCallback(() => {
    scale.set(withSpring(1, { damping: 20, stiffness: 320 }));
  }, [scale]);

  const buttonHeight = compact || layout.isCompact ? 44 : 48;

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        disabled={isDisabled}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.button,
          {
            minHeight: buttonHeight,
            borderRadius: radius.md,
            paddingHorizontal: spacing.lg,
            backgroundColor: palette.bg,
            borderColor: palette.border,
            borderWidth: variant === 'outline' ? 1 : 0,
            opacity: isDisabled ? 0.55 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={palette.text} size="small" />
        ) : (
          <View style={styles.content}>
            {icon ? <View style={[styles.icon, { marginRight: spacing.sm }]}>{icon}</View> : null}
            <Text style={[typography.h3, { color: palette.text }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
