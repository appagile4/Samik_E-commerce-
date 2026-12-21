import { KeyRound, X } from 'lucide-react-native';
import React, { useState } from 'react';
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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

export function OtpPinModal({
  visible,
  title,
  subtitle,
  confirmLabel = 'Verify & Complete',
  loading = false,
  onClose,
  onSubmit,
}: OtpPinModalProps) {
  const [otp, setOtp] = useState('');

  const handleConfirm = () => {
    const clean = otp.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 4) return;
    onSubmit(clean);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <KeyRound size={20} color={SHOPIXO_COLORS.brandNavy} />
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={SHOPIXO_COLORS.textMuted} />
            </Pressable>
          </View>

          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

          <TextInput
            value={otp}
            onChangeText={(txt) => setOtp(txt.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="Enter 6-digit OTP"
            placeholderTextColor={SHOPIXO_COLORS.textMuted}
            style={styles.input}
            autoFocus
          />

          <View style={styles.actions}>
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
              disabled={otp.replace(/\D/g, '').length < 4}
              style={{ flex: 1.5 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.overlay,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  card: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: SHOPIXO_COLORS.textPrimary,
  },
  subtitle: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
  input: {
    marginTop: SPACING.lg,
    height: 56,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: SHOPIXO_COLORS.brandRoyal,
    backgroundColor: SHOPIXO_COLORS.background,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 8,
    color: SHOPIXO_COLORS.textPrimary,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xl,
  },
});
