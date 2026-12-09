import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  Bell,
  ChevronRight,
  CreditCard,
  FileText,
  Headphones,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  Package,
  RotateCcw,
  Settings,
  Shield,
  Trash2,
  User,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { useToast } from '@/components/common/ToastHost';
import { useLogoutAllMutation, useLogoutMutation } from '@/features/auth/authApi';
import { selectCurrentUser, selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  useGetMyProfileQuery,
  useRequestDeletionMutation,
} from '@/features/customer/customerApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage } from '@/utils/formatters';

interface MenuRowProps {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onPress: () => void;
  danger?: boolean;
}

function MenuRow({ icon, title, subtitle, onPress, danger = false }: MenuRowProps) {
  const { colors } = useThemeTokens();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        { borderBottomColor: colors.border, opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View
        style={[
          styles.menuIconWrap,
          { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft },
        ]}
      >
        {icon}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuTitle, { color: danger ? colors.danger : colors.text }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.menuSub, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={16} color={colors.textMuted} />
    </Pressable>
  );
}

export default function AccountTabScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const authUser = useAppSelector(selectCurrentUser);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const profileQuery = useGetMyProfileQuery(undefined, { skip: !isAuthenticated });
  const [logout, { isLoading: loggingOut }] = useLogoutMutation();
  const [logoutAll, { isLoading: loggingOutAll }] = useLogoutAllMutation();
  const [requestDeletion, { isLoading: deleting }] = useRequestDeletionMutation();

  const profile = profileQuery.data;
  const displayName = profile?.fullName || authUser?.fullName || 'Samik_App Customer';
  const displayEmail = profile?.email || authUser?.email || '';

  const requireAuthNavigate = (target: string) => {
    if (!isAuthenticated) {
      router.push({ pathname: '/auth/login', params: { redirect: target } });
      return;
    }
    router.push(target as never);
  };

  const handleLogout = async (allDevices = false) => {
    try {
      if (allDevices) {
        await logoutAll().unwrap();
        showToast('Signed out from all devices.', 'info');
      } else {
        await logout().unwrap();
        showToast('Signed out cleanly.', 'info');
      }
    } catch {
      showToast('Signed out locally.', 'info');
    }
  };

  const handleConfirmDelete = async () => {
    try {
      await requestDeletion().unwrap();
      setDeleteConfirmOpen(false);
      showToast('Account deletion request recorded with support.', 'info');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not submit deletion request.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="My Profile" subtitle="Orders, wishlist, payments & preferences" showBack={false} showCart />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Customer Header Card */}
        <View
          style={[
            styles.profileCard,
            shadows.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          {isAuthenticated ? (
            <View style={styles.profileRow}>
              <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                {profile?.avatarUrl ? (
                  <Image
                    source={{ uri: profile.avatarUrl }}
                    style={styles.avatarImg}
                    contentFit="cover"
                  />
                ) : (
                  <Text style={[styles.avatarInitial, { color: colors.primary }]}>
                    {displayName.charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
                  {displayEmail}
                </Text>
                {profile?.deletionRequested ? (
                  <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '700' }}>
                    Deletion request submitted
                  </Text>
                ) : null}
              </View>
              <ShopixoButton
                title="Edit"
                variant="soft"
                size="sm"
                onPress={() => router.push('/account/profile')}
              />
            </View>
          ) : (
            <View style={styles.guestBox}>
              <Text style={[styles.name, { color: colors.text }]}>Welcome to Samik_App</Text>
              <Text style={[styles.email, { color: colors.textSecondary }]}>
                Sign in to manage orders, saved addresses, returns, and synced cart items.
              </Text>
              <View style={styles.guestBtns}>
                <ShopixoButton
                  title="Sign In"
                  size="md"
                  style={{ flex: 1 }}
                  onPress={() => router.push('/auth/login')}
                />
                <ShopixoButton
                  title="Register"
                  variant="outline"
                  size="md"
                  style={{ flex: 1 }}
                  onPress={() => router.push('/auth/register')}
                />
              </View>
            </View>
          )}
        </View>

        {/* MY ACCOUNT */}
        <Text style={[styles.sectionHead, { color: colors.textMuted }]}>MY ACCOUNT</Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <MenuRow
            icon={<User size={17} color={colors.primary} />}
            title="Profile & Edit Details"
            subtitle="Name, mobile number, gender & avatar"
            onPress={() => requireAuthNavigate('/account/profile')}
          />
          <MenuRow
            icon={<MapPin size={17} color={colors.primary} />}
            title="Saved Addresses"
            subtitle="Home, work & delivery instructions"
            onPress={() => requireAuthNavigate('/addresses')}
          />
          <MenuRow
            icon={<Package size={17} color={colors.primary} />}
            title="My Orders"
            subtitle="Order history & live status"
            onPress={() => router.push('/orders')}
          />
          <MenuRow
            icon={<RotateCcw size={17} color={colors.primary} />}
            title="Returns, Refunds & Replacements"
            subtitle="Submit return pickup or variant exchange"
            onPress={() => requireAuthNavigate('/returns')}
          />
          <MenuRow
            icon={<Heart size={17} color={colors.primary} />}
            title="Wishlist"
            subtitle="Saved items & price alerts"
            onPress={() => router.push('/wishlist')}
          />
        </View>

        {/* PAYMENTS */}
        <Text style={[styles.sectionHead, { color: colors.textMuted }]}>PAYMENTS</Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <MenuRow
            icon={<CreditCard size={17} color={colors.primary} />}
            title="Payment & Refund History"
            subtitle="Gateway transactions, retry pending & refunds"
            onPress={() => requireAuthNavigate('/account/payments')}
          />
        </View>

        {/* SUPPORT */}
        <Text style={[styles.sectionHead, { color: colors.textMuted }]}>SUPPORT</Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <MenuRow
            icon={<HelpCircle size={17} color={colors.primary} />}
            title="Help Centre, FAQs & My Tickets"
            subtitle="Order help, payment queries & ticket replies"
            onPress={() => router.push('/support')}
          />
          <MenuRow
            icon={<Headphones size={17} color={colors.primary} />}
            title="Contact Customer Support"
            subtitle="Open a ticket with image attachments"
            onPress={() => requireAuthNavigate('/support/new')}
          />
        </View>

        {/* PREFERENCES */}
        <Text style={[styles.sectionHead, { color: colors.textMuted }]}>PREFERENCES</Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <MenuRow
            icon={<Bell size={17} color={colors.primary} />}
            title="Notifications"
            subtitle="Order updates, refunds & promotions"
            onPress={() => router.push('/notifications')}
          />
          <MenuRow
            icon={<Shield size={17} color={colors.primary} />}
            title="Security & Sessions"
            subtitle="Password management & active logins"
            onPress={() => requireAuthNavigate('/account/security')}
          />
          <MenuRow
            icon={<Settings size={17} color={colors.primary} />}
            title="App Settings"
            subtitle="Appearance theme, language & notifications"
            onPress={() => router.push('/account/settings')}
          />
        </View>

        {/* LEGAL */}
        <Text style={[styles.sectionHead, { color: colors.textMuted }]}>LEGAL</Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <MenuRow
            icon={<FileText size={17} color={colors.primary} />}
            title="Terms, Privacy & Return Policies"
            subtitle="Published platform & return/replacement rules"
            onPress={() => router.push('/policies')}
          />
        </View>

        {/* ACCOUNT */}
        {isAuthenticated ? (
          <>
            <Text style={[styles.sectionHead, { color: colors.textMuted }]}>ACCOUNT</Text>
            <View
              style={[
                styles.groupCard,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <MenuRow
                icon={<LogOut size={17} color={colors.primary} />}
                title={loggingOut ? 'Signing Out...' : 'Sign Out (This Device)'}
                onPress={() => void handleLogout(false)}
              />
              <MenuRow
                icon={<LogOut size={17} color={colors.danger} />}
                title={loggingOutAll ? 'Signing Out All...' : 'Sign Out All Devices'}
                onPress={() => void handleLogout(true)}
                danger
              />
              <MenuRow
                icon={<Trash2 size={17} color={colors.danger} />}
                title="Request Account Deletion"
                subtitle="Submits soft deletion flag to Customer Compliance"
                onPress={() => setDeleteConfirmOpen(true)}
                danger
              />
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={deleteConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteConfirmOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalBox,
              { backgroundColor: colors.surface, borderRadius: radii.lg },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Request Account Deletion?
            </Text>
            <Text style={[styles.modalBody, { color: colors.textSecondary }]}>
              Samik_App will record your deletion request (`deletionRequested: true`) while preserving
              any legally required transaction or open dispute records.
            </Text>
            <View style={styles.modalRow}>
              <ShopixoButton
                title="Cancel"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setDeleteConfirmOpen(false)}
              />
              <ShopixoButton
                title="Confirm Request"
                variant="danger"
                loading={deleting}
                style={{ flex: 1 }}
                onPress={() => void handleConfirmDelete()}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 10, paddingBottom: 34 },
  profileCard: { borderWidth: 1, padding: 14, marginBottom: 4 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitial: { fontSize: 21, fontWeight: '900' },
  name: { fontSize: 16, fontWeight: '800' },
  email: { fontSize: 12.5 },
  guestBox: { gap: 10 },
  guestBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  sectionHead: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 10,
    marginLeft: 4,
  },
  groupCard: { borderWidth: 1, overflow: 'hidden' },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: { fontSize: 14, fontWeight: '700' },
  menuSub: { fontSize: 11.5, marginTop: 1 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalBox: { width: '100%', maxWidth: 360, padding: 20, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  modalBody: { fontSize: 13, lineHeight: 19 },
  modalRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
