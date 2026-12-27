import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export type PillTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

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
    s === 'NOT_REQUIRED' ||
    s === 'DONE'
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
    s.includes('EXPIRED') ||
    s.includes('DENIED')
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
    s.includes('REPLACE') ||
    s.includes('ACCEPTED') ||
    s.includes('GRANTED')
  ) {
    return 'info';
  }
  return 'neutral';
}

interface StatusPillProps {
  label?: string | null;
  tone?: PillTone;
}

export const StatusPill = memo(function StatusPill({ label, tone }: StatusPillProps) {
  const { colors } = useAppTheme();
  const safeLabel = (label || 'UNKNOWN').toString();
  const resolved = tone || inferStatusTone(safeLabel);

  const toneColors = useMemo(() => {
    switch (resolved) {
      case 'success':
        return { bg: colors.successSoft, fg: colors.success };
      case 'warning':
        return { bg: colors.warningSoft, fg: colors.warning };
      case 'danger':
        return { bg: colors.dangerSoft, fg: colors.danger };
      case 'info':
        return { bg: colors.infoSoft, fg: colors.info };
      case 'brand':
        return { bg: colors.brandSky, fg: colors.brandRoyal };
      default:
        return { bg: colors.surfaceMuted, fg: colors.textSecondary };
    }
  }, [colors, resolved]);

  return (
    <View style={[styles.pill, { backgroundColor: toneColors.bg }]}>
      <Text style={[styles.text, { color: toneColors.fg }]} numberOfLines={1}>
        {safeLabel.replace(/_/g, ' ')}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
    alignSelf: 'flex-start',
  },
  text: {
    ...TYPOGRAPHY.micro,
    letterSpacing: 0.25,
  },
});
