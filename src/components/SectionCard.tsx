import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { RADIUS, SHADOWS, SHOPIXO_COLORS, SPACING } from '@/theme/tokens';

interface SectionCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  elevated?: boolean;
}

export function SectionCard({ children, style, elevated = false }: SectionCardProps) {
  return (
    <View
      style={[
        styles.card,
        elevated ? SHADOWS.floating : SHADOWS.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
});
