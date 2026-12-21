import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

type PillTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

const TONE_MAP: Record<PillTone, { bg: string; fg: string }> = {
  neutral: { bg: SHOPIXO_COLORS.surfaceMuted, fg: SHOPIXO_COLORS.textSecondary },
  success: { bg: SHOPIXO_COLORS.successSoft, fg: SHOPIXO_COLORS.success },
  warning: { bg: SHOPIXO_COLORS.warningSoft, fg: SHOPIXO_COLORS.warning },
  danger: { bg: SHOPIXO_COLORS.dangerSoft, fg: SHOPIXO_COLORS.danger },
  info: { bg: SHOPIXO_COLORS.infoSoft, fg: SHOPIXO_COLORS.info },
  brand: { bg: SHOPIXO_COLORS.brandSky, fg: SHOPIXO_COLORS.brandNavy },
};

export function inferStatusTone(status?: string | null): PillTone {
  const s = (status || '').toUpperCase();
  if (
    s.includes('APPROVED') ||
    s.includes('PAID') ||
    s.includes('ONLINE') ||
    s.includes('COMPLETED') ||
    s.includes('DELIVERED') ||
    s.includes('RESOLVED') ||
    s.includes('SETTLED') ||
    s.includes('VERIFIED') ||
    s === 'NOT_REQUIRED'
  ) {
    return 'success';
  }
  if (
    s.includes('PENDING') ||
    s.includes('REVIEW') ||
    s.includes('BREAK') ||
    s.includes('PARTIAL') ||
    s.includes('WAITING') ||
    s.includes('PROCESSING')
  ) {
    return 'warning';
  }
  if (
    s.includes('REJECT') ||
    s.includes('SUSPEND') ||
    s.includes('FAIL') ||
    s.includes('DISPUTE') ||
    s.includes('CANCEL') ||
    s.includes('EXPIRED')
  ) {
    return 'danger';
  }
  if (
    s.includes('ASSIGNED') ||
    s.includes('PICK') ||
    s.includes('OUT_FOR') ||
    s.includes('DELIVERING') ||
    s.includes('IN_PROGRESS') ||
    s.includes('OPEN') ||
    s.includes('RETURN') ||
    s.includes('REPLACE')
  ) {
    return 'info';
  }
  return 'neutral';
}

interface StatusPillProps {
  label?: string | null;
  tone?: PillTone;
}

export function StatusPill({ label, tone }: StatusPillProps) {
  const safeLabel = (label || 'UNKNOWN').toString();
  const resolved = tone || inferStatusTone(safeLabel);
  const colors = TONE_MAP[resolved];

  return (
    <View style={[styles.pill, { backgroundColor: colors.bg }]}>
      <Text style={[styles.text, { color: colors.fg }]} numberOfLines={1}>
        {safeLabel.replace(/_/g, ' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
    alignSelf: 'flex-start',
  },
  text: {
    ...TYPOGRAPHY.micro,
    letterSpacing: 0.3,
  },
});
