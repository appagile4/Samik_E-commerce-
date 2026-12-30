import { useRouter } from 'expo-router';
import {
  BarChart3,
  Bell,
  Car,
  ChevronRight,
  FileText,
  Headphones,
  Landmark,
  LogOut,
  MapPin,
  Moon,
  Shield,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react-native';
import React, { memo, useCallback, useMemo } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { teardownPushOnLogout } from '@/services/socketAndPushService';
import {
  useGetProfileQuery,
  useLogoutPartnerMutation,
} from '@/store/deliveryApi';
import { logout } from '@/store/slices/authSlice';
import { resetDutyState } from '@/store/slices/dutySlice';
import type { ThemePreference } from '@/store/slices/themeSlice';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import { secureTokenStorage } from '@/utils/secureStorage';

interface MenuItemConfig {
  title: string;
  subtitle: string;
  route: string;
  icon: typeof BarChart3;
  danger?: boolean;
}

const ProfileMenuRow = memo(function ProfileMenuRow({
  item,
  onPress,
}: {
  item: MenuItemConfig;
  onPress: (route: string) => void;
}) {
  const { colors, radius, spacing, typography } = useAppTheme();
  const IconComp = item.icon;
  const isDanger = Boolean(item.danger);

  return (
    <Pressable
      onPress={() => onPress(item.route)}
      style={({ pressed }) => [
        styles.menuCard,
        {
          backgroundColor: colors.surface,
          padding: spacing.md,
          borderRadius: radius.lg,
          borderColor: isDanger ? colors.danger : colors.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.menuIcon,
          { backgroundColor: isDanger ? colors.dangerSoft : colors.brandSky },
        ]}
      >
        <IconComp size={19} color={isDanger ? colors.danger : colors.brandRoyal} />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={[
            typography.body,
            { fontWeight: '700', color: isDanger ? colors.danger : colors.textPrimary },
          ]}
        >
          {item.title}
        </Text>
        <Text
          style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
          numberOfLines={1}
        >
          {item.subtitle}
        </Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );
});

const THEME_MODES: { key: ThemePreference; label: string; icon: typeof Sun }[] = [
  { key: 'system', label: 'System', icon: Smartphone },
  { key: 'light', label: 'Light', icon: Sun },
  { key: 'dark', label: 'Dark', icon: Moon },
];

export default function PartnerAccountTabScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { colors, radius, spacing, typography, layout, mode, setMode } = useAppTheme();
  const authUser = useSelector((s: RootState) => s.auth.user);
  const { data: profile } = useGetProfileQuery();
  const [logoutApi, { isLoading: loggingOut }] = useLogoutPartnerMutation();

  const partner = profile?.partner;
  const fullName = partner?.fullName || authUser?.name || 'Delivery Partner';

  const menuItems = useMemo<MenuItemConfig[]>(
    () => [
      {
        title: 'Performance & Ratings',
        subtitle: 'Acceptance rate, on-time rate, deliveries & rating',
        route: '/performance',
        icon: BarChart3,
      },
      {
        title: 'Security Deposit Ledger & Refunds',
        subtitle: 'Deposit balance, deductions, refund eligibility & disputes',
        route: '/wallet/security-deposit',
        icon: Shield,
      },
      {
        title: 'Payout Bank Account',
        subtitle:
          profile?.application?.bankInfo?.maskedAccountNumber || 'Manage bank details',
        route: '/onboarding/bank-details',
        icon: Landmark,
      },
      {
        title: 'Vehicle & Capacity Details',
        subtitle: partner?.vehicleCategory
          ? `${partner.vehicleCategory.replace(/_/g, ' ')} ${partner.vehicleNumber || ''}`
          : 'View vehicle setup',
        route: '/settings/vehicle',
        icon: Car,
      },
      {
        title: 'KYC Documents & Verification',
        subtitle: 'Licence, RC, Insurance & national ID status',
        route: '/settings/documents',
        icon: FileText,
      },
      {
        title: 'Location & GPS Permissions',
        subtitle: partner?.assignedZoneName
          ? `Zone: ${partner.assignedZoneName}`
          : 'Manage GPS accuracy & zone status',
        route: '/settings/location',
        icon: MapPin,
      },
      {
        title: 'Notification & Sound Preferences',
        subtitle: 'Order offer alerts, push channels & sound toggle',
        route: '/settings/notifications',
        icon: Bell,
      },
      {
        title: 'Delivery Partner Support & Tickets',
        subtitle: 'Knowledge base & ticket chat with Delivery Support',
        route: '/support',
        icon: Headphones,
      },
      {
        title: 'Delete Partner Account',
        subtitle: 'Eligibility checklist & permanent rider account removal',
        route: '/settings/delete-account',
        icon: Trash2,
        danger: true,
      },
    ],
    [partner, profile?.application?.bankInfo?.maskedAccountNumber],
  );

  const handleOpenMenu = useCallback(
    (route: string) => {
      router.push(route as never);
    },
    [router],
  );

  const handleLogout = useCallback(() => {
    Alert.alert('Sign Out', 'Confirm switching off duty and signing out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            const { refreshToken } = await secureTokenStorage.getTokens();
            if (refreshToken) {
              await logoutApi({ refreshToken }).unwrap().catch(() => null);
            }
          } finally {
            await teardownPushOnLogout();
            await secureTokenStorage.clearTokens();
            dispatch(resetDutyState());
            dispatch(logout());
            router.replace('/(auth)/login');
          }
        },
      },
    ]);
  }, [dispatch, logoutApi, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Partner Account"
        subtitle={partner?.partnerCode || authUser?.email || undefined}
        showBack={false}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ marginBottom: spacing.md }}>
            <View style={[styles.profileRow, { gap: spacing.md }]}>
              {partner?.profilePhotoUrl ? (
                <Image source={{ uri: partner.profilePhotoUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: colors.brandSky }]}>
                  <Text style={[typography.h1, { color: colors.brandRoyal }]}>
                    {fullName.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>{fullName}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {partner?.mobile || authUser?.mobile || authUser?.email}
                </Text>
                <View style={{ marginTop: spacing.xs }}>
                  <StatusPill label={partner?.kycStatus || 'PENDING'} />
                </View>
              </View>
            </View>
          </SectionCard>

          <SectionCard style={{ marginBottom: spacing.md }}>
            <Text style={[typography.caption, { fontWeight: '700', color: colors.textMuted }]}>
              APPEARANCE
            </Text>
            <View style={[styles.themeRow, { gap: spacing.xs + 2, marginTop: spacing.sm }]}>
              {THEME_MODES.map((opt) => {
                const active = mode === opt.key;
                const IconComp = opt.icon;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setMode(opt.key)}
                    style={[
                      styles.themeChip,
                      {
                        borderRadius: radius.md,
                        backgroundColor: active ? colors.brandNavy : colors.background,
                        borderColor: active ? colors.brandNavy : colors.border,
                        paddingVertical: spacing.sm + 2,
                      },
                    ]}
                  >
                    <IconComp
                      size={15}
                      color={active ? colors.white : colors.textSecondary}
                    />
                    <Text
                      style={[
                        typography.caption,
                        {
                          fontWeight: '700',
                          color: active ? colors.white : colors.textPrimary,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </SectionCard>

          <View style={{ gap: spacing.sm }}>
            {menuItems.map((item) => (
              <ProfileMenuRow key={item.route} item={item} onPress={handleOpenMenu} />
            ))}
          </View>

          <PrimaryButton
            title="Sign Out"
            variant="danger"
            icon={<LogOut size={16} color={colors.white} />}
            loading={loggingOut}
            onPress={handleLogout}
            style={{ marginTop: spacing.xl }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  profileRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeRow: { flexDirection: 'row' },
  themeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
