import { AlertTriangle, WifiOff } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { useThemeTokens } from '@/theme/ThemeProvider';

export function EmptyStateView({
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors, radii } = useThemeTokens();
  return (
    <View
      style={[
        styles.centerBox,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.lg,
        },
      ]}
    >
      {icon ? (
        <View style={[styles.iconWrap, { backgroundColor: colors.primarySoft }]}>{icon}</View>
      ) : null}
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.msg, { color: colors.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <ShopixoButton title={actionLabel} onPress={onAction} size="md" />
      ) : null}
    </View>
  );
}

export function ErrorStateView({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  const { colors, radii } = useThemeTokens();
  return (
    <View
      style={[
        styles.centerBox,
        {
          backgroundColor: colors.surface,
          borderColor: colors.dangerSoft,
          borderRadius: radii.lg,
        },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.dangerSoft }]}>
        <AlertTriangle size={24} color={colors.danger} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.msg, { color: colors.textSecondary }]}>{message}</Text>
      {onRetry ? <ShopixoButton title="Try Again" onPress={onRetry} variant="outline" /> : null}
    </View>
  );
}

export function OfflineBanner({ onRetry }: { onRetry: () => void }) {
  const { colors, radii } = useThemeTokens();
  return (
    <View
      style={[
        styles.offlineBar,
        {
          backgroundColor: colors.warningSoft,
          borderColor: colors.warning,
          borderRadius: radii.md,
        },
      ]}
    >
      <WifiOff size={16} color={colors.warning} />
      <Text style={[styles.offlineText, { color: colors.text }]} numberOfLines={2}>
        No internet connection. Reconnect to sync live prices, cart, and orders.
      </Text>
      <ShopixoButton title="Retry" size="sm" variant="soft" onPress={onRetry} />
    </View>
  );
}

export type ToneKind = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'deal';

export function BadgePill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: ToneKind;
}) {
  const { colors, radii } = useThemeTokens();

  const map: Record<ToneKind, { bg: string; text: string }> = {
    primary: { bg: colors.primarySoft, text: colors.primary },
    success: { bg: colors.successSoft, text: colors.success },
    warning: { bg: colors.warningSoft, text: colors.warning },
    danger: { bg: colors.dangerSoft, text: colors.danger },
    deal: { bg: colors.dealSoft, text: colors.deal },
    neutral: { bg: colors.surfaceMuted, text: colors.textSecondary },
  };

  return (
    <View style={[styles.pill, { backgroundColor: map[tone].bg, borderRadius: radii.pill }]}>
      <Text style={[styles.pillText, { color: map[tone].text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginVertical: 8,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  msg: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 300,
    marginBottom: 4,
  },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 8,
  },
  offlineText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
