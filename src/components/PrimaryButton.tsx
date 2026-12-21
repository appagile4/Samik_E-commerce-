import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'outline';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

const VARIANT_STYLES: Record<ButtonVariant, { bg: string; text: string; border?: string }> = {
  primary: { bg: SHOPIXO_COLORS.brandNavy, text: SHOPIXO_COLORS.white },
  secondary: { bg: SHOPIXO_COLORS.brandRoyal, text: SHOPIXO_COLORS.white },
  success: { bg: SHOPIXO_COLORS.dutyOnline, text: SHOPIXO_COLORS.white },
  danger: { bg: SHOPIXO_COLORS.danger, text: SHOPIXO_COLORS.white },
  outline: {
    bg: SHOPIXO_COLORS.surface,
    text: SHOPIXO_COLORS.brandNavy,
    border: SHOPIXO_COLORS.borderStrong,
  },
};

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const scale = useSharedValue(1);
  const palette = VARIANT_STYLES[variant];
  const isDisabled = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        disabled={isDisabled}
        onPress={onPress}
        onPressIn={() => {
          scale.set(withSpring(0.97, { damping: 18, stiffness: 280 }));
        }}
        onPressOut={() => {
          scale.set(withSpring(1, { damping: 18, stiffness: 280 }));
        }}
        style={[
          styles.button,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border || palette.bg,
            borderWidth: variant === 'outline' ? 1.5 : 0,
            opacity: isDisabled ? 0.55 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={palette.text} size="small" />
        ) : (
          <View style={styles.content}>
            {icon ? <View style={styles.icon}>{icon}</View> : null}
            <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: SPACING.sm,
  },
  label: {
    ...TYPOGRAPHY.h3,
  },
});
