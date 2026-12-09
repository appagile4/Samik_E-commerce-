import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useThemeTokens } from '@/theme/ThemeProvider';

export type ShopixoButtonVariant =
  | 'primary'
  | 'accent'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'soft';

export type ShopixoButtonSize = 'sm' | 'md' | 'lg';

interface ShopixoButtonProps {
  title: string;
  onPress: () => void;
  variant?: ShopixoButtonVariant;
  size?: ShopixoButtonSize;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function ShopixoButton({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  icon,
  style,
  accessibilityLabel,
}: ShopixoButtonProps) {
  const { colors, radii, reducedMotion } = useThemeTokens();
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const height = size === 'sm' ? 38 : size === 'lg' ? 52 : 45;
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 15 : 14;

  const bgColor =
    variant === 'primary'
      ? colors.primary
      : variant === 'accent'
        ? colors.accent
        : variant === 'danger'
          ? colors.danger
          : variant === 'soft'
            ? colors.primarySoft
            : 'transparent';

  const borderColor =
    variant === 'outline'
      ? colors.borderStrong
      : variant === 'soft'
        ? colors.primarySoft
        : 'transparent';

  const textColor =
    variant === 'primary' || variant === 'danger'
      ? '#FFFFFF'
      : variant === 'accent'
        ? colors.accentInk
        : variant === 'soft'
          ? colors.primary
          : variant === 'outline'
            ? colors.text
            : colors.primary;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      disabled={isDisabled}
      onPressIn={() => {
        if (!reducedMotion && !isDisabled) {
          scale.set(withSpring(0.97, { damping: 18, stiffness: 320 }));
        }
      }}
      onPressOut={() => {
        if (!reducedMotion) {
          scale.set(withSpring(1, { damping: 18, stiffness: 320 }));
        }
      }}
      onPress={() => {
        if (Platform.OS !== 'web') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPress();
      }}
      style={[
        animStyle,
        styles.button,
        fullWidth && styles.fullWidth,
        {
          height,
          borderRadius: radii.md,
          backgroundColor: bgColor,
          borderColor,
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: isDisabled ? 0.55 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={[styles.label, { color: textColor, fontSize }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});
