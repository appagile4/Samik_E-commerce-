import React, { memo, useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useAppTheme } from '@/theme/useAppTheme';

interface SkeletonBoxProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
}

export const SkeletonBox = memo(function SkeletonBox({
  width = '100%',
  height = 18,
  borderRadius = 8,
}: SkeletonBoxProps) {
  const { colors } = useAppTheme();
  const opacity = useSharedValue(0.42);

  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.82, { duration: 760 }), -1, true);
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.borderStrong,
        },
        animStyle,
      ]}
    />
  );
});

export const LoadingCardSkeleton = memo(function LoadingCardSkeleton({
  count = 3,
}: {
  count?: number;
}) {
  const { colors, radius, spacing } = useAppTheme();

  return (
    <View style={{ gap: spacing.md }}>
      {Array.from({ length: count }).map((_, idx) => (
        <View
          key={idx}
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.lg,
              padding: spacing.lg,
              borderColor: colors.border,
            },
          ]}
        >
          <SkeletonBox width="45%" height={16} />
          <View style={{ height: spacing.sm }} />
          <SkeletonBox width="85%" height={14} />
          <View style={{ height: spacing.sm }} />
          <SkeletonBox width="65%" height={14} />
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
});
