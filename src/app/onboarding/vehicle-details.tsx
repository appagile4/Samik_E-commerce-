import { useRouter } from 'expo-router';
import { Bike, CheckCircle2, Info, Truck } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import {
  useGetCompensationRulesQuery,
  useGetProfileQuery,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { getResponsiveTileWidth, KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import {
  type DeliveryVehicleCategory,
  VEHICLE_CATEGORY_OPTIONS,
} from '@/types/delivery';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';

export default function VehicleDetailsScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data: profile } = useGetProfileQuery();
  const [submitStep, { isLoading }] = useSubmitOnboardingStepMutation();

  const existingV = profile?.application?.vehicleInfo;

  const [category, setCategory] = useState<DeliveryVehicleCategory>(
    existingV?.category || 'MOTORCYCLE',
  );
  const [registrationNumber, setRegistrationNumber] = useState(
    existingV?.registrationNumber || '',
  );
  const [brand, setBrand] = useState(existingV?.brand || '');
  const [model, setModel] = useState(existingV?.model || '');
  const [fuelType, setFuelType] = useState(existingV?.fuelType || 'PETROL');
  const [bicycleType, setBicycleType] = useState(existingV?.bicycleType || 'City / Hybrid');
  const [capacityKg, setCapacityKg] = useState(
    existingV?.capacityKg ? String(existingV.capacityKg) : '',
  );
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(
    existingV?.ownershipConfirmed ?? true,
  );

  const selectedMeta = useMemo(
    () => VEHICLE_CATEGORY_OPTIONS.find((v) => v.category === category)!,
    [category],
  );

  const { data: compRules } = useGetCompensationRulesQuery({ vehicleType: category });
  const rule = compRules?.applicableRule;

  const handleSave = useCallback(async () => {
    if (selectedMeta.requiresMotorizedDocs && (!registrationNumber.trim() || !model.trim())) {
      Alert.alert(
        'Vehicle Details Needed',
        'Please enter your vehicle registration number and model for motorized delivery vehicles.',
      );
      return;
    }

    try {
      await submitStep({
        step: 2,
        vehicleInfo: {
          category,
          requiresMotorizedDocs: selectedMeta.requiresMotorizedDocs,
          registrationNumber: selectedMeta.requiresMotorizedDocs
            ? registrationNumber.trim().toUpperCase()
            : undefined,
          brand: brand.trim() || undefined,
          model: model.trim() || undefined,
          fuelType: selectedMeta.requiresMotorizedDocs ? fuelType : 'HUMAN_POWERED',
          bicycleType: !selectedMeta.requiresMotorizedDocs ? bicycleType.trim() : undefined,
          capacityKg: Number(capacityKg) || selectedMeta.maxWeightKg,
          ownershipConfirmed,
        },
      }).unwrap();
      router.push('/onboarding/document-upload');
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  }, [
    bicycleType,
    brand,
    capacityKg,
    category,
    fuelType,
    model,
    ownershipConfirmed,
    registrationNumber,
    router,
    selectedMeta,
    submitStep,
  ]);

  const cardWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding,
    spacing.sm,
    layout.isTablet ? 4 : 2,
    layout.contentMaxWidth,
  );

  const inputStyle = [
    styles.input,
    typography.bodyRegular,
    {
      borderRadius: radius.md,
      borderColor: colors.borderStrong,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.md,
      color: colors.textPrimary,
    },
  ];

  const labelStyle = [
    typography.caption,
    {
      fontWeight: '700' as const,
      color: colors.textPrimary,
      marginTop: spacing.md,
      marginBottom: spacing.xs,
    },
  ];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Step 2 · Vehicle Category"
        subtitle="Eligibility, capacity & pay tier"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={layout.contentContainerStyle}>
          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.md }]}>
            Choose Your Delivery Vehicle
          </Text>
          <View style={[styles.grid, { gap: spacing.sm }]}>
            {VEHICLE_CATEGORY_OPTIONS.map((opt) => {
              const active = opt.category === category;
              const Icon =
                opt.category === 'FOUR_WHEELER' || opt.category === 'THREE_WHEELER'
                  ? Truck
                  : Bike;
              return (
                <Pressable
                  key={opt.category}
                  onPress={() => setCategory(opt.category)}
                  style={[
                    styles.vehicleCard,
                    {
                      width: cardWidth,
                      backgroundColor: active ? colors.brandSky : colors.surface,
                      borderRadius: radius.lg,
                      padding: spacing.md,
                      borderColor: active ? colors.brandRoyal : colors.border,
                    },
                  ]}
                >
                  <View style={styles.vehicleTop}>
                    <Icon
                      size={20}
                      color={active ? colors.brandRoyal : colors.textSecondary}
                    />
                    {active ? <CheckCircle2 size={18} color={colors.brandRoyal} /> : null}
                  </View>
                  <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                    {opt.label}
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                    numberOfLines={2}
                  >
                    {opt.subtitle}
                  </Text>
                  <Text
                    style={[
                      typography.micro,
                      tabularNums,
                      { color: colors.brandRoyal, marginTop: spacing.xs },
                    ]}
                  >
                    Max {opt.maxWeightKg}kg · Up to {opt.maxDistanceKm}km
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {rule ? (
            <SectionCard tone="brand" style={{ marginTop: spacing.md }}>
              <View style={[styles.rateRow, { gap: spacing.sm }]}>
                <Info size={18} color={colors.brandRoyal} />
                <Text
                  style={[
                    typography.caption,
                    tabularNums,
                    { color: colors.textPrimary, flex: 1 },
                  ]}
                >
                  Live Pay Tier ({selectedMeta.label}): {formatCurrency(rule.basePayPerDelivery)} base/order + {formatCurrency(rule.perKmRate)}/km
                  {rule.fixedSalaryAmount
                    ? ` · Fixed salary option ${formatCurrency(rule.fixedSalaryAmount)}`
                    : ''}
                </Text>
              </View>
            </SectionCard>
          ) : null}

          <SectionCard style={{ marginTop: spacing.lg }}>
            {selectedMeta.requiresMotorizedDocs ? (
              <>
                <Text style={labelStyle}>Vehicle Registration Number *</Text>
                <TextInput
                  value={registrationNumber}
                  onChangeText={setRegistrationNumber}
                  placeholder="BA-2-PA-4821"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  style={inputStyle}
                />

                <View style={{ flexDirection: layout.isCompact ? 'column' : 'row', gap: layout.isCompact ? 0 : spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Text style={labelStyle}>Brand</Text>
                    <TextInput
                      value={brand}
                      onChangeText={setBrand}
                      placeholder="Honda / Yamaha"
                      placeholderTextColor={colors.textMuted}
                      style={inputStyle}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={labelStyle}>Model *</Text>
                    <TextInput
                      value={model}
                      onChangeText={setModel}
                      placeholder="Dio 125 / FZ"
                      placeholderTextColor={colors.textMuted}
                      style={inputStyle}
                    />
                  </View>
                </View>

                <Text style={labelStyle}>Fuel / Power Type</Text>
                <View style={[styles.fuelRow, { gap: spacing.xs }]}>
                  {['PETROL', 'ELECTRIC', 'DIESEL', 'CNG'].map((f) => {
                    const active = fuelType === f;
                    return (
                      <Pressable
                        key={f}
                        onPress={() => setFuelType(f)}
                        style={[
                          styles.fuelPill,
                          {
                            paddingVertical: spacing.sm,
                            borderRadius: radius.md,
                            backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                            borderColor: active ? colors.brandNavy : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.micro,
                            { color: active ? colors.white : colors.textSecondary },
                          ]}
                        >
                          {f}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {category === 'FOUR_WHEELER' || category === 'THREE_WHEELER' ? (
                  <>
                    <Text style={labelStyle}>Cargo Capacity (kg)</Text>
                    <TextInput
                      value={capacityKg}
                      onChangeText={setCapacityKg}
                      placeholder={String(selectedMeta.maxWeightKg)}
                      placeholderTextColor={colors.textMuted}
                      keyboardType="numeric"
                      style={inputStyle}
                    />
                  </>
                ) : null}
              </>
            ) : (
              <>
                <Text style={labelStyle}>Bicycle / Carrier Type</Text>
                <TextInput
                  value={bicycleType}
                  onChangeText={setBicycleType}
                  placeholder="City Geared / Cargo E-Bike"
                  placeholderTextColor={colors.textMuted}
                  style={inputStyle}
                />
                <View style={[styles.switchRow, { marginTop: spacing.lg, gap: spacing.md }]}>
                  <Text style={[typography.bodyRegular, { color: colors.textPrimary, flex: 1 }]}>
                    I confirm lawful ownership/authorized usage of this carrier
                  </Text>
                  <Switch
                    value={ownershipConfirmed}
                    onValueChange={setOwnershipConfirmed}
                    trackColor={{ true: colors.dutyOnline, false: colors.borderStrong }}
                  />
                </View>
              </>
            )}

            <PrimaryButton
              title="Save & Upload Documents"
              onPress={handleSave}
              loading={isLoading}
              style={{ marginTop: spacing.xl }}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  vehicleCard: { borderWidth: 1.5 },
  vehicleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  rateRow: { flexDirection: 'row', alignItems: 'center' },
  input: { height: 46, borderWidth: 1 },
  fuelRow: { flexDirection: 'row' },
  fuelPill: { flex: 1, alignItems: 'center', borderWidth: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
