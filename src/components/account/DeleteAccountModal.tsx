import { AlertTriangle, Trash2, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import {
  useDeleteAccountMutation,
  useLazyGetDeletionEligibilityQuery,
} from '@/features/auth/authApi';
import { unregisterCurrentDevicePushToken } from '@/services/notifications/realtimeSocket';
import { secureTokenStorage } from '@/utils/secureStorage';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage } from '@/utils/formatters';

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteAccountModal({ visible, onClose, onDeleted }: DeleteAccountModalProps) {
  const { colors, radii } = useThemeTokens();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {visible ? (
          <DeleteAccountModalBody
            onClose={onClose}
            onDeleted={onDeleted}
            surfaceColor={colors.surface}
            borderColor={colors.border}
            radiusLg={radii.lg}
          />
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function DeleteAccountModalBody({
  onClose,
  onDeleted,
  surfaceColor,
  borderColor,
  radiusLg,
}: {
  onClose: () => void;
  onDeleted: () => void;
  surfaceColor: string;
  borderColor: string;
  radiusLg: number;
}) {
  const { colors, radii } = useThemeTokens();
  const { showToast } = useToast();

  const [checkEligibility, eligibilityState] = useLazyGetDeletionEligibilityQuery();
  const [deleteAccount, { isLoading: deleting }] = useDeleteAccountMutation();

  const [reason, setReason] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void checkEligibility();
  }, [checkEligibility]);

  const eligibility = eligibilityState.data;
  const checking = eligibilityState.isFetching || eligibilityState.isLoading;
  const isBlocked = Boolean(eligibility && !eligibility.eligible);
  const requiresPassword = eligibility?.requiresPassword !== false;

  const handleConfirmDelete = async () => {
    setErrorMsg(null);
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Please type DELETE in capital letters to confirm account deletion.');
      return;
    }
    if (requiresPassword && !currentPassword.trim()) {
      setErrorMsg('Please enter your current password.');
      return;
    }

    try {
      const { accessToken } = await secureTokenStorage.getTokens();
      if (accessToken) {
        await unregisterCurrentDevicePushToken(accessToken).catch(() => undefined);
      }

      await deleteAccount({
        confirmationText: confirmText.trim(),
        ...(currentPassword.trim() ? { currentPassword } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }).unwrap();

      onClose();
      showToast('Your Samik account has been permanently deleted.', 'info');
      onDeleted();
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Unable to delete your account right now.'));
    }
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: surfaceColor,
          borderColor,
          borderRadius: radiusLg,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <View style={[styles.iconWrap, { backgroundColor: colors.dangerSoft }]}>
            <Trash2 size={18} color={colors.danger} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Delete Samik Account</Text>
        </View>
        <Pressable
          onPress={() => {
            if (!deleting) onClose();
          }}
          hitSlop={10}
          accessibilityLabel="Close delete account dialog"
        >
          <X size={20} color={colors.textMuted} />
        </Pressable>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <View
            style={[
              styles.warningBox,
              { backgroundColor: colors.dangerSoft, borderRadius: radii.md },
            ]}
          >
            <AlertTriangle size={16} color={colors.danger} style={{ marginTop: 2 }} />
            <Text style={[styles.warningText, { color: colors.danger }]}>
              Permanent action: Your profile details, saved delivery addresses, wishlist, cart,
              Google sign-in link, push tokens, and active sessions across all devices will be
              permanently removed or anonymized.
            </Text>
          </View>

          {checking ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                Checking active orders and return requests...
              </Text>
            </View>
          ) : isBlocked && eligibility ? (
            <View
              style={[
                styles.blockerBox,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '800' }}>
                Account cannot be deleted yet
              </Text>
              {eligibility.blockers.map((msg, index) => (
                <Text
                  key={index}
                  style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}
                >
                  • {msg}
                </Text>
              ))}
            </View>
          ) : (
            <>
              <ShopixoInput
                label="Reason for leaving (optional)"
                value={reason}
                onChangeText={setReason}
                placeholder="Privacy preference, switching phone..."
                maxLength={300}
              />

              {requiresPassword ? (
                <ShopixoInput
                  label="Current Password"
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  placeholder="Enter your password"
                  isPassword
                />
              ) : null}

              <ShopixoInput
                label="Type DELETE to confirm"
                value={confirmText}
                onChangeText={setConfirmText}
                placeholder="DELETE"
                autoCapitalize="characters"
              />
            </>
          )}

          {errorMsg ? (
            <View
              style={[
                styles.errBanner,
                { backgroundColor: colors.dangerSoft, borderRadius: radii.sm },
              ]}
            >
              <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '600' }}>
                {errorMsg}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footerRow}>
        <ShopixoButton
          title="Cancel"
          variant="outline"
          style={{ flex: 1 }}
          disabled={deleting}
          onPress={onClose}
        />
        <ShopixoButton
          title="Delete Forever"
          variant="danger"
          style={{ flex: 1 }}
          loading={deleting}
          disabled={checking || isBlocked}
          onPress={() => void handleConfirmDelete()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '85%',
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16.5, fontWeight: '800' },
  content: { gap: 12, paddingVertical: 4 },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 11,
  },
  warningText: { flex: 1, fontSize: 12, lineHeight: 17.5, fontWeight: '600' },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  blockerBox: {
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  errBanner: {
    padding: 10,
  },
  footerRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
