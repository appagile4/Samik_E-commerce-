import { useCallback, useMemo } from 'react';
import { Platform, useColorScheme, useWindowDimensions, type ViewStyle } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { setThemeMode, type ThemePreference } from '@/store/slices/themeSlice';
import type { RootState } from '@/store/store';
import {
  type AppColorPalette,
  getThemeColors,
  getThemeShadows,
  RADIUS,
  SPACING,
  TABULAR_NUMS,
  TYPOGRAPHY,
} from './tokens';

export interface ResponsiveLayoutMetrics {
  width: number;
  height: number;
  isCompact: boolean;
  isTablet: boolean;
  isLandscape: boolean;
  horizontalPadding: number;
  contentMaxWidth: number;
  gridColumns: 2 | 3 | 4;
  contentContainerStyle: ViewStyle;
}

export interface AppThemeContextValue {
  mode: ThemePreference;
  isDark: boolean;
  colors: AppColorPalette;
  shadows: ReturnType<typeof getThemeShadows>;
  spacing: typeof SPACING;
  radius: typeof RADIUS;
  typography: typeof TYPOGRAPHY;
  tabularNums: typeof TABULAR_NUMS;
  layout: ResponsiveLayoutMetrics;
  setMode: (next: ThemePreference) => void;
  cycleMode: () => void;
}

export function useAppTheme(): AppThemeContextValue {
  const dispatch = useDispatch();
  const mode = useSelector((s: RootState) => s.theme.mode);
  const systemScheme = useColorScheme();
  const { width, height } = useWindowDimensions();

  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');

  const colors = useMemo(() => getThemeColors(isDark), [isDark]);
  const shadows = useMemo(() => getThemeShadows(isDark), [isDark]);

  const layout = useMemo<ResponsiveLayoutMetrics>(() => {
    const safeWidth = Math.max(width || 375, 320);
    const isCompact = safeWidth < 360;
    const isTablet = safeWidth >= 768;
    const isLandscape = safeWidth > (height || 667);
    const horizontalPadding = isCompact ? SPACING.md : isTablet ? SPACING.xxl : SPACING.lg;
    const contentMaxWidth = isTablet ? 760 : safeWidth;
    const gridColumns: 2 | 3 | 4 = safeWidth >= 900 ? 4 : isTablet ? 3 : 2;
    const contentContainerStyle: ViewStyle = {
      width: '100%',
      maxWidth: contentMaxWidth,
      alignSelf: 'center',
    };

    return {
      width: safeWidth,
      height: height || 667,
      isCompact,
      isTablet,
      isLandscape,
      horizontalPadding,
      contentMaxWidth,
      gridColumns,
      contentContainerStyle,
    };
  }, [height, width]);

  const setMode = useCallback(
    (next: ThemePreference) => {
      dispatch(setThemeMode(next));
    },
    [dispatch],
  );

  const cycleMode = useCallback(() => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    dispatch(setThemeMode(next));
  }, [dispatch, isDark]);

  return useMemo(
    () => ({
      mode,
      isDark,
      colors,
      shadows,
      spacing: SPACING,
      radius: RADIUS,
      typography: TYPOGRAPHY,
      tabularNums: TABULAR_NUMS,
      layout,
      setMode,
      cycleMode,
    }),
    [colors, cycleMode, isDark, layout, mode, setMode, shadows],
  );
}

export function getResponsiveTileWidth(
  screenWidth: number,
  horizontalPadding: number,
  gap: number,
  columns: number,
  maxWidth?: number,
): number {
  const effectiveWidth = Math.min(Math.max(screenWidth, 320), maxWidth || screenWidth);
  const inner = effectiveWidth - horizontalPadding * 2 - gap * Math.max(0, columns - 1);
  return Math.max(120, Math.floor(inner / Math.max(1, columns)));
}

export const KEYBOARD_BEHAVIOR = Platform.OS === 'ios' ? 'padding' : undefined;
