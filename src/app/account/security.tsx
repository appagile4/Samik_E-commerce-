import { router } from 'expo-router';
import { KeyRound, Laptop, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DeleteAccountModal } from '@/components/account/DeleteAccountModal';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import {
  useChangePasswordMutation,
  useGetAuthSessionsQuery,
  useLogoutAllMutation,
} from '@/features/auth/authApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatDateTime, validateStrongPassword } from '@/utils/formatters';

export default function AccountSecurityScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();

  const sessionsQuery = useGetAuthSessionsQuery();
  const [changePassword, { isLoading: changing }] = useChangePasswordMutation();
  const [logoutAll, { isLoading: loggingOutAll }] = useLogoutAllMutation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const handleChangePassword = async () => {
    setErrMsg(null);
    if (!currentPassword) {
      setErrMsg('Enter your current password.');
      return;
    }
    const pwdIssue = validateStrongPassword(newPassword);
    if (pwdIssue) {
      setErrMsg(pwdIssue);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrMsg('New passwords do not match.');
      return;
    }

    try {
      await changePassword({
        currentPassword,
        password: newPassword,
        confirmPassword,
      }).unwrap();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated. Active sessions refreshed.', 'success');
    } catch (err) {
      setErrMsg(extractApiErrorMessage(err, 'Could not change password.'));
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Security & Sessions" subtitle="Password & active devices" />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View
          style={[
            styles.card,
            shadows.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          <View style={styles.inline}>
            <KeyRound size={18} color={colors.primary} />
            <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '800' }}>
              Change Password
            </Text>
          </View>

          {errMsg ? (
            <View style={[styles.errBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
              <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '600' }}>
                {errMsg}
              </Text>
            </View>
          ) : null}

          <ShopixoInput
            label="Current Password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            isPassword
          />
          <ShopixoInput
            label="New Password"
            value={newPassword}
            onChangeText={setNewPassword}
            isPassword
            helperText="8+ chars including upper, lower, digit, and symbol"
          />
          <ShopixoInput
            label="Confirm New Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            isPassword
          />
          <ShopixoButton
            title="Update Password"
            size="lg"
            fullWidth
            loading={changing}
            onPress={() => void handleChangePassword()}
          />
        </View>

        <View
          style={[
            styles.card,
            shadows.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={styles.inline}>
              <ShieldCheck size={18} color={colors.success} />
              <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '800' }}>
                Active Sessions ({(sessionsQuery.data || []).length})
              </Text>
            </View>
            <ShopixoButton
              title="Revoke All"
              size="sm"
              variant="danger"
              loading={loggingOutAll}
              onPress={async () => {
                setErrMsg(null);
                try {
                  await logoutAll().unwrap();
                } catch (err) {
                  setErrMsg(
                    extractApiErrorMessage(err, 'Unable to revoke active sessions right now.'),
                  );
                }
              }}
            />
          </View>

          {sessionsQuery.isError ? (
            <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '600' }}>
              {extractApiErrorMessage(
                sessionsQuery.error,
                'Unable to load active sessions right now.',
              )}
            </Text>
          ) : null}

          {(sessionsQuery.data || []).map((sess) => (
            <View
              key={sess._id}
              style={[styles.sessRow, { borderTopColor: colors.border }]}
            >
              <Laptop size={16} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                  {sess.deviceInfo || 'Authenticated Session'}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                  IP: {sess.ipAddress || '—'} · Created {formatDateTime(sess.createdAt)}
                </Text>
              </View>
              <BadgePill label="Active" tone="success" />
            </View>
          ))}
        </View>

        <View
          style={[
            styles.card,
            shadows.card,
            { backgroundColor: colors.surface, borderColor: colors.danger, borderRadius: radii.lg },
          ]}
        >
          <View style={styles.inline}>
            <Trash2 size={18} color={colors.danger} />
            <Text style={{ color: colors.danger, fontSize: 15.5, fontWeight: '800' }}>
              Delete Account Permanently
            </Text>
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
            Remove your personal profile, saved Nepal addresses, wishlist, and sessions across all
            devices once active orders and returns are settled.
          </Text>
          <ShopixoButton
            title="Delete Account"
            variant="danger"
            onPress={() => setDeleteModalOpen(true)}
          />
        </View>
      </ScrollView>

      <DeleteAccountModal
        visible={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={() => router.replace('/auth/login')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  errBox: { padding: 10 },
  sessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
});
