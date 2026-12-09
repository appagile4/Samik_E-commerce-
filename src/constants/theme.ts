import { Platform } from 'react-native';
import { DarkPalette, LightPalette, Spacing as DesignSpacing } from '@/theme/tokens';

export const Colors = {
  light: {
    text: LightPalette.text,
    background: LightPalette.background,
    backgroundElement: LightPalette.surfaceMuted,
    backgroundSelected: LightPalette.primarySoft,
    textSecondary: LightPalette.textSecondary,
    primary: LightPalette.primary,
    accent: LightPalette.accent,
  },
  dark: {
    text: DarkPalette.text,
    background: DarkPalette.background,
    backgroundElement: DarkPalette.surfaceMuted,
    backgroundSelected: DarkPalette.primarySoft,
    textSecondary: DarkPalette.textSecondary,
    primary: DarkPalette.primary,
    accent: DarkPalette.accent,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'Inter, system-ui, sans-serif',
    serif: 'Georgia, serif',
    rounded: 'system-ui, sans-serif',
    mono: 'ui-monospace, monospace',
  },
});

export const Spacing = {
  half: DesignSpacing.xxs,
  one: DesignSpacing.xs,
  two: DesignSpacing.sm,
  three: DesignSpacing.lg,
  four: DesignSpacing.xxl,
  five: DesignSpacing.xxxl,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 56, android: 72 }) ?? 64;
export const MaxContentWidth = 960;
