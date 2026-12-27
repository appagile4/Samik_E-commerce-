import { KeyRound, X } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';
import { PrimaryButton } from './PrimaryButton';

interface OtpPinModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  loading?: boolean;
  onClose: () => void;
  onSubmit: (otp: string) => void;
}

export const OtpPinModal = memo(function OtpPinModal({
  visible,
  title,
  subtitle,
  confirmLabel = 'Verify & Complete',
  loading = false,
  onClose,
  onSubmit,
}: OtpPinModalProps) {
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const [otp, setOtp] = useState('');

  useEffect(() => {
    if (!visible) {
      setOtp('');
    }
  }, [visible]);

  const handleChange = useCallback((txt: string) => {
    setOtp(txt.replace(/\D/g, '').slice(0, 6));
  }, []);

  const handleConfirm = useCallback(() => {
    const clean = otp.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 4) return;
    onSubmit(clean);
  }, [onSubmit, otp]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: colors.overlay, padding: spacing.xl }]}
      >
        <View
          style={[
            styles.card,
            {
              maxWidth: layout.isTablet ? 460 : undefined,
              width: layout.isTablet ? '100%' : undefined,
              alignSelf: 'center',
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              padding: spacing.xl,
            },
          ]}
        >
          <View style={[styles.header, { marginBottom: spacing.md }]}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.brandSky },
              ]}
            >
              <KeyRound size={20} color={colors.brandRoyal} />
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <Text style={[typography.h2, { color: colors.textPrimary }]}>{title}</Text>
          {subtitle ? (
            <Text
              style={[
                typography.bodyRegular,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}

          <TextInput
            value={otp}
            onChangeText={handleChange}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="Enter 6-digit OTP"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              tabularNums,
              {
                marginTop: spacing.lg,
                borderRadius: radius.md,
                borderColor: colors.brandRoyal,
                backgroundColor: colors.background,
                color: colors.textPrimary,
              },
            ]}
            autoFocus
          />

          <View style={[styles.actions, { gap: spacing.md, marginTop: spacing.xl }]}>
            <PrimaryButton
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title={confirmLabel}
              variant="success"
              onPress={handleConfirm}
              loading={loading}
              disabled={otp.length < 4}
              style={{ flex: 1.5 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    height: 54,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 8,
  },
  actions: {
    flexDirection: 'row',
  },
});
