import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';

export default function VehicleSettingsScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data: profile } = useGetProfileQuery();
  const v = profile?.application?.vehicleInfo;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Registered Vehicle" subtitle="Category & capacity limits" />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              Category:{' '}
              {(profile?.partner?.vehicleCategory || v?.category || 'Not set').replace(
                /_/g,
                ' ',
              )}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              Registration Number:{' '}
              {profile?.partner?.vehicleNumber || v?.registrationNumber || 'N/A'}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              Model: {profile?.partner?.vehicleModel || v?.model || v?.bicycleType || 'N/A'}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              Fuel Type: {v?.fuelType || 'N/A'}
            </Text>

            <PrimaryButton
              title="Update Vehicle Info"
              variant="outline"
              onPress={() => router.push('/onboarding/vehicle-details')}
              style={{ marginTop: spacing.md }}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </View>
  );
}
