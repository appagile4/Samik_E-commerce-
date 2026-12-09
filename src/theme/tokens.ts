import { Platform } from 'react-native';

export interface ShopixoPalette {
  mode: 'light' | 'dark';
  primary: string;
  primaryDark: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  deal: string;
  dealSoft: string;
  tabBarBg: string;
  tabBarBorder: string;
  heroGradient: readonly [string, string, string];
  promoGradient: readonly [string, string];
}

export const LightPalette: ShopixoPalette = {
  mode: 'light',
  primary: '#1253D4',
  primaryDark: '#0A3B9E',
  primarySoft: '#EEF4FF',
  accent: '#FFD400',
  accentSoft: '#FFF7CC',
  accentInk: '#0F172A',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F3F5F8',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E6ECF3',
  borderStrong: '#CBD5E1',
  success: '#0D9488',
  successSoft: '#E6FAF7',
  warning: '#F59E0B',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  deal: '#E11D48',
  dealSoft: '#FFE4E8',
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#E8EEF5',
  heroGradient: ['#0B4CD4', '#1253D4', '#2171F5'],
  promoGradient: ['#0B4CD4', '#1662F0'],
};

export const DarkPalette: ShopixoPalette = {
  mode: 'dark',
  primary: '#4B8BFF',
  primaryDark: '#16377A',
  primarySoft: '#162749',
  accent: '#FFEA05',
  accentSoft: '#3A330A',
  accentInk: '#090D16',
  background: '#090D16',
  surface: '#111827',
  surfaceElevated: '#172033',
  surfaceMuted: '#1E293B',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#243044',
  borderStrong: '#334155',
  success: '#2DD4BF',
  successSoft: '#0D3330',
  warning: '#FBBF24',
  warningSoft: '#3B2C0A',
  danger: '#F87171',
  dangerSoft: '#3B1418',
  deal: '#FB7185',
  dealSoft: '#3D1520',
  tabBarBg: '#0F172A',
  tabBarBorder: '#1E293B',
  heroGradient: ['#0A1C47', '#0038A8', '#1554C7'],
  promoGradient: ['#102A6B', '#1B49B2'],
};

export const Spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const Typography = {
  hero: { fontSize: 26, fontWeight: '800' as const, lineHeight: 32, letterSpacing: -0.5 },
  h1: { fontSize: 22, fontWeight: '800' as const, lineHeight: 28, letterSpacing: -0.4 },
  h2: { fontSize: 18, fontWeight: '700' as const, lineHeight: 24, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
  body: { fontSize: 14, fontWeight: '500' as const, lineHeight: 20 },
  bodyMedium: { fontSize: 14, fontWeight: '600' as const, lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 17 },
  captionBold: { fontSize: 12, fontWeight: '700' as const, lineHeight: 16 },
  micro: { fontSize: 10, fontWeight: '700' as const, lineHeight: 14, letterSpacing: 0.3 },
} as const;

export const Shadows = {
  card: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 12,
    },
    android: { elevation: 3 },
    default: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
    },
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#00266B',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.14,
      shadowRadius: 20,
    },
    android: { elevation: 8 },
    default: {
      shadowColor: '#00266B',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.14,
      shadowRadius: 16,
    },
  }),
} as const;

export const MotionConfig = {
  fastMs: 160,
  normalMs: 260,
  slowMs: 380,
  spring: {
    damping: 18,
    stiffness: 220,
    mass: 0.9,
  },
} as const;
