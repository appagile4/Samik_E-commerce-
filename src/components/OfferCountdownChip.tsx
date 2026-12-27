import { Clock } from 'lucide-react-native';
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

interface OfferCountdownChipProps {
  expiresAt?: string | null;
  onExpired?: () => void;
}

export const OfferCountdownChip = memo(function OfferCountdownChip({
  expiresAt,
  onExpired,
}: OfferCountdownChipProps) {
  const { colors, radius, spacing, typography, tabularNums } = useAppTheme();

  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    if (!expiresAt) return 0;
    const ms = new Date(expiresAt).getTime() - Date.now();
    return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 1000)) : 0;
  });

  useEffect(() => {
    if (!expiresAt) {
      setSecondsLeft(0);
      return;
    }
    const targetMs = new Date(expiresAt).getTime();
    if (!Number.isFinite(targetMs)) {
      setSecondsLeft(0);
      return;
    }

    const update = () => {
      const rem = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem <= 0 && onExpired) {
        onExpired();
      }
    };

    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, onExpired]);

  if (!expiresAt || secondsLeft <= 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: colors.dangerSoft,
          borderRadius: radius.pill,
          paddingHorizontal: spacing.sm + 2,
          paddingVertical: 3,
        },
      ]}
    >
      <Clock size={12} color={colors.danger} />
      <Text style={[typography.micro, tabularNums, { color: colors.danger }]}>
        {secondsLeft}s
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
