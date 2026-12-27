export interface AppColorPalette {
  brandNavy: string;
  brandRoyal: string;
  brandSky: string;
  brandBorder: string;
  dutyOnline: string;
  dutyOnlineBg: string;
  dutyOffline: string;
  dutyOfflineBg: string;
  dutyBreak: string;
  dutyBreakBg: string;
  accentAmber: string;
  accentOrange: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  info: string;
  infoSoft: string;
  infoBorder: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  headerBg: string;
  headerText: string;
  headerSubtext: string;
  headerBorder: string;
  tabBg: string;
  tabBorder: string;
  tabActive: string;
  tabInactive: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  white: string;
  black: string;
  overlay: string;
}

export const LIGHT_COLORS: AppColorPalette = {
  brandNavy: '#10244A',
  brandRoyal: '#1D56D0',
  brandSky: '#EDF3FF',
  brandBorder: '#C7D7FE',
  dutyOnline: '#15803D',
  dutyOnlineBg: '#DCFCE7',
  dutyOffline: '#475569',
  dutyOfflineBg: '#E2E8F0',
  dutyBreak: '#B45309',
  dutyBreakBg: '#FEF3C7',
  accentAmber: '#D97706',
  accentOrange: '#EA580C',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  warningBorder: '#FDE68A',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dangerBorder: '#FECACA',
  info: '#0369A1',
  infoSoft: '#E0F2FE',
  infoBorder: '#BAE6FD',
  background: '#F4F5F7',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#ECEFF4',
  headerBg: '#FFFFFF',
  headerText: '#0F172A',
  headerSubtext: '#475569',
  headerBorder: '#E2E6ED',
  tabBg: '#FFFFFF',
  tabBorder: '#E2E6ED',
  tabActive: '#10244A',
  tabInactive: '#64748B',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E6ED',
  borderStrong: '#CBD2DC',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(15, 23, 42, 0.56)',
};

export const DARK_COLORS: AppColorPalette = {
  brandNavy: '#1E3A70',
  brandRoyal: '#4F8BFF',
  brandSky: 'rgba(79, 139, 255, 0.16)',
  brandBorder: 'rgba(79, 139, 255, 0.34)',
  dutyOnline: '#22C55E',
  dutyOnlineBg: 'rgba(34, 197, 94, 0.16)',
  dutyOffline: '#94A3B8',
  dutyOfflineBg: '#1F2937',
  dutyBreak: '#F59E0B',
  dutyBreakBg: 'rgba(245, 158, 11, 0.16)',
  accentAmber: '#F59E0B',
  accentOrange: '#FB923C',
  success: '#4ADE80',
  successSoft: 'rgba(34, 197, 94, 0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  warningBorder: 'rgba(245, 158, 11, 0.34)',
  danger: '#F87171',
  dangerSoft: 'rgba(239, 68, 68, 0.16)',
  dangerBorder: 'rgba(239, 68, 68, 0.35)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.16)',
  infoBorder: 'rgba(56, 189, 248, 0.34)',
  background: '#0B0F17',
  surface: '#131A26',
  surfaceElevated: '#1A2333',
  surfaceMuted: '#1E283A',
  headerBg: '#111722',
  headerText: '#F1F5F9',
  headerSubtext: '#94A3B8',
  headerBorder: '#1F2A3C',
  tabBg: '#111722',
  tabBorder: '#1F2A3C',
  tabActive: '#4F8BFF',
  tabInactive: '#7A89A0',
  textPrimary: '#F1F5F9',
  textSecondary: '#A8B5C9',
  textMuted: '#7A89A0',
  border: '#222E42',
  borderStrong: '#33435C',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(2, 6, 16, 0.78)',
};

// Backwards-compatible default light palette reference
export const SHOPIXO_COLORS = LIGHT_COLORS;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 10,
  lg: 14,
  xl: 18,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  hero: { fontSize: 26, lineHeight: 32, fontWeight: '800' as const, letterSpacing: -0.4 },
  h1: { fontSize: 21, lineHeight: 27, fontWeight: '700' as const, letterSpacing: -0.3 },
  h2: { fontSize: 17, lineHeight: 23, fontWeight: '700' as const, letterSpacing: -0.2 },
  h3: { fontSize: 15, lineHeight: 21, fontWeight: '700' as const },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  bodyRegular: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '500' as const },
  micro: { fontSize: 11, lineHeight: 15, fontWeight: '700' as const },
} as const;

export const TABULAR_NUMS = {
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};

export function getThemeColors(isDark: boolean): AppColorPalette {
  return isDark ? DARK_COLORS : LIGHT_COLORS;
}

export function getThemeShadows(isDark: boolean) {
  if (isDark) {
    return {
      card: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.28,
        shadowRadius: 4,
        elevation: 1,
      },
      floating: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.45,
        shadowRadius: 16,
        elevation: 8,
      },
    } as const;
  }

  return {
    card: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      elevation: 1,
    },
    floating: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.1,
      shadowRadius: 14,
      elevation: 5,
    },
  } as const;
}

export const SHADOWS = getThemeShadows(false);
