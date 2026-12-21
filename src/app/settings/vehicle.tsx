import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function VehicleSettingsScreen() {
  const router = useRouter();
  const { data: profile } = useGetProfileQuery();
  const v = profile?.application?.vehicleInfo;

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader title="Registered Vehicle" subtitle="Category & capacity limits" dark />
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard style={{ gap: SPACING.sm }}>
          <Text style={styles.row}>
            Category:{' '}
            {(profile?.partner?.vehicleCategory || v?.category || 'Not set').replace(
              /_/g,
              ' ',
            )}
          </Text>
          <Text style={styles.row}>
            Registration Number:{' '}
            {profile?.partner?.vehicleNumber || v?.registrationNumber || 'N/A'}
          </Text>
          <Text style={styles.row}>
            Model: {profile?.partner?.vehicleModel || v?.model || v?.bicycleType || 'N/A'}
          </Text>
          <Text style={styles.row}>Fuel Type: {v?.fuelType || 'N/A'}</Text>

          <PrimaryButton
            title="Update Vehicle Info"
            variant="outline"
            onPress={() => router.push('/onboarding/vehicle-details')}
            style={{ marginTop: SPACING.md }}
          />
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg },
  row: { ...TYPOGRAPHY.body, color: SHOPIXO_COLORS.textPrimary },
});
