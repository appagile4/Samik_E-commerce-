import React, { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { RADIUS, SHOPIXO_COLORS, SPACING } from '@/theme/tokens';

interface SkeletonBoxProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
}

export function SkeletonBox({
  width = '100%',
  height = 18,
  borderRadius = RADIUS.sm,
}: SkeletonBoxProps) {
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.85, { duration: 780 }), -1, true);
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.box,
        { width, height, borderRadius },
        animStyle,
      ]}
    />
  );
}

export function LoadingCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.card}>
          <SkeletonBox width="45%" height={16} />
          <View style={styles.gapSm} />
          <SkeletonBox width="85%" height={14} />
          <View style={styles.gapSm} />
          <SkeletonBox width="65%" height={14} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: SHOPIXO_COLORS.border,
  },
  list: {
    gap: SPACING.md,
  },
  card: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  gapSm: {
    height: SPACING.sm,
  },
});
