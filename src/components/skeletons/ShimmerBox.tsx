import React, { useEffect } from 'react';
import { DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useThemeTokens } from '@/theme/ThemeProvider';

interface ShimmerBoxProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function ShimmerBox({
  width = '100%',
  height = 16,
  borderRadius = 10,
  style,
}: ShimmerBoxProps) {
  const { colors, reducedMotion } = useThemeTokens();
  const opacity = useSharedValue(0.55);

  useEffect(() => {
    if (reducedMotion) return;
    opacity.set(
      withRepeat(
        withTiming(1, { duration: 820, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      ),
    );
  }, [opacity, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        animStyle,
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.surfaceMuted,
        },
        style,
      ]}
    />
  );
}

export function ProductCardSkeleton({ width = 164 }: { width?: number }) {
  const { colors, radii } = useThemeTokens();
  return (
    <View
      style={[
        styles.card,
        {
          width,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
        },
      ]}
    >
      <ShimmerBox width="100%" height={140} borderRadius={radii.sm} />
      <ShimmerBox width="85%" height={14} borderRadius={6} />
      <ShimmerBox width="55%" height={12} borderRadius={6} />
      <ShimmerBox width="65%" height={18} borderRadius={6} />
    </View>
  );
}

export function OrderCardSkeleton() {
  const { colors, radii } = useThemeTokens();
  return (
    <View
      style={[
        styles.orderCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
        },
      ]}
    >
      <View style={styles.rowBetween}>
        <ShimmerBox width={120} height={14} />
        <ShimmerBox width={80} height={22} borderRadius={999} />
      </View>
      <View style={styles.rowGap}>
        <ShimmerBox width={58} height={58} borderRadius={10} />
        <View style={{ flex: 1, gap: 8 }}>
          <ShimmerBox width="80%" height={14} />
          <ShimmerBox width="45%" height={12} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  orderCard: {
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowGap: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
});
