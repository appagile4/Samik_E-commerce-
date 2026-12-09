import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import {
  DarkPalette,
  LightPalette,
  MotionConfig,
  Radii,
  Shadows,
  ShopixoPalette,
  Spacing,
  Typography,
} from './tokens';

export type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  colors: ShopixoPalette;
  isDark: boolean;
  reducedMotion: boolean;
  spacing: typeof Spacing;
  radii: typeof Radii;
  typography: typeof Typography;
  shadows: typeof Shadows;
  motion: typeof MotionConfig;
}

const ShopixoThemeContext = createContext<ThemeContextValue>({
  colors: LightPalette,
  isDark: false,
  reducedMotion: false,
  spacing: Spacing,
  radii: Radii,
  typography: Typography,
  shadows: Shadows,
  motion: MotionConfig,
});

export function ShopixoThemeProvider({
  preference = 'system',
  children,
}: {
  preference?: ThemePreference;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const reducedMotion = Boolean(useReducedMotion());

  const resolvedMode =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({
      colors: resolvedMode === 'dark' ? DarkPalette : LightPalette,
      isDark: resolvedMode === 'dark',
      reducedMotion,
      spacing: Spacing,
      radii: Radii,
      typography: Typography,
      shadows: Shadows,
      motion: MotionConfig,
    }),
    [resolvedMode, reducedMotion],
  );

  return <ShopixoThemeContext.Provider value={value}>{children}</ShopixoThemeContext.Provider>;
}

export function useThemeTokens(): ThemeContextValue {
  return useContext(ShopixoThemeContext);
}
