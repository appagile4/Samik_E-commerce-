import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

interface SectionCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  elevated?: boolean;
  tone?: 'default' | 'muted' | 'brand' | 'success' | 'warning' | 'danger';
  compact?: boolean;
}

export const SectionCard = memo(function SectionCard({
  children,
  style,
  elevated = false,
  tone = 'default',
  compact = false,
}: SectionCardProps) {
  const { colors, shadows, radius, spacing, layout } = useAppTheme();

  let bg = elevated ? colors.surfaceElevated : colors.surface;
  let borderColor = colors.border;

  if (tone === 'muted') {
    bg = colors.surfaceMuted;
  } else if (tone === 'brand') {
    bg = colors.brandSky;
    borderColor = colors.brandBorder;
  } else if (tone === 'success') {
    bg = colors.successSoft;
    borderColor = colors.dutyOnline;
  } else if (tone === 'warning') {
    bg = colors.warningSoft;
    borderColor = colors.warningBorder;
  } else if (tone === 'danger') {
    bg = colors.dangerSoft;
    borderColor = colors.dangerBorder;
  }

  return (
    <View
      style={[
        styles.card,
        elevated ? shadows.floating : shadows.card,
        {
          backgroundColor: bg,
          borderColor,
          borderRadius: radius.lg,
          padding: compact || layout.isCompact ? spacing.md : spacing.lg,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
});
