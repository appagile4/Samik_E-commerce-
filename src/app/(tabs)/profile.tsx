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
  Shield,
} from 'lucide-react-native';
import React from 'react';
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
import type { RootState } from '@/store/store';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { secureTokenStorage } from '@/utils/secureStorage';

export default function PartnerAccountTabScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const authUser = useSelector((s: RootState) => s.auth.user);
  const { data: profile } = useGetProfileQuery();
  const [logoutApi, { isLoading: loggingOut }] = useLogoutPartnerMutation();

  const partner = profile?.partner;
  const fullName = partner?.fullName || authUser?.name || 'Delivery Partner';

  const menuItems = [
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
  ];

  const handleLogout = () => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Partner Account"
        subtitle={partner?.partnerCode || authUser?.email || undefined}
        showBack={false}
        dark
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.profileRow}>
            {partner?.profilePhotoUrl ? (
              <Image source={{ uri: partner.profilePhotoUrl }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>
                  {fullName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{fullName}</Text>
              <Text style={styles.contact}>
                {partner?.mobile || authUser?.mobile || authUser?.email}
              </Text>
              <View style={{ marginTop: SPACING.xs }}>
                <StatusPill label={partner?.kycStatus || 'PENDING'} />
              </View>
            </View>
          </View>
        </SectionCard>

        <View style={styles.menuList}>
          {menuItems.map((item) => {
            const IconComp = item.icon;
            return (
              <Pressable
                key={item.route}
                onPress={() => router.push(item.route as never)}
                style={styles.menuCard}
              >
                <View style={styles.menuIcon}>
                  <IconComp size={19} color={SHOPIXO_COLORS.brandNavy} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuTitle}>{item.title}</Text>
                  <Text style={styles.menuSub} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                </View>
                <ChevronRight size={18} color={SHOPIXO_COLORS.textMuted} />
              </Pressable>
            );
          })}
        </View>

        <PrimaryButton
          title="Sign Out"
          variant="danger"
          icon={<LogOut size={16} color={SHOPIXO_COLORS.white} />}
          loading={loggingOut}
          onPress={handleLogout}
          style={{ marginTop: SPACING.xl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  avatar: { width: 58, height: 58, borderRadius: 29 },
  avatarFallback: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { ...TYPOGRAPHY.h1, color: SHOPIXO_COLORS.brandNavy },
  name: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  contact: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
  menuList: { gap: SPACING.sm },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  menuSub: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
});
