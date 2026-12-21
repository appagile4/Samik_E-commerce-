import { useRouter } from 'expo-router';
import { Bike, CheckCircle2, Info, Truck } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  type DeliveryVehicleCategory,
  VEHICLE_CATEGORY_OPTIONS,
} from '@/types/delivery';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';

export default function VehicleDetailsScreen() {
  const router = useRouter();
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

  const handleSave = async () => {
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
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="Step 2 · Vehicle Category"
        subtitle="Eligibility, capacity & pay tier"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionLabel}>Choose Your Delivery Vehicle</Text>
        <View style={styles.grid}>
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
                style={[styles.vehicleCard, active && styles.vehicleCardActive]}
              >
                <View style={styles.vehicleTop}>
                  <Icon
                    size={20}
                    color={active ? SHOPIXO_COLORS.brandRoyal : SHOPIXO_COLORS.textSecondary}
                  />
                  {active ? (
                    <CheckCircle2 size={18} color={SHOPIXO_COLORS.brandRoyal} />
                  ) : null}
                </View>
                <Text style={styles.vehicleTitle}>{opt.label}</Text>
                <Text style={styles.vehicleSub} numberOfLines={2}>
                  {opt.subtitle}
                </Text>
                <Text style={styles.vehicleMeta}>
                  Max {opt.maxWeightKg}kg · Up to {opt.maxDistanceKm}km
                </Text>
              </Pressable>
            );
          })}
        </View>

        {rule ? (
          <SectionCard style={styles.rateBanner}>
            <View style={styles.rateRow}>
              <Info size={18} color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.rateText}>
                Live Pay Tier ({selectedMeta.label}): {formatCurrency(rule.basePayPerDelivery)} base/order + {formatCurrency(rule.perKmRate)}/km
                {rule.fixedSalaryAmount
                  ? ` · Fixed salary option ${formatCurrency(rule.fixedSalaryAmount)}`
                  : ''}
              </Text>
            </View>
          </SectionCard>
        ) : null}

        <SectionCard style={{ marginTop: SPACING.lg }}>
          {selectedMeta.requiresMotorizedDocs ? (
            <>
              <Text style={styles.label}>Vehicle Registration Number *</Text>
              <TextInput
                value={registrationNumber}
                onChangeText={setRegistrationNumber}
                placeholder="BA-2-PA-4821"
                autoCapitalize="characters"
                style={styles.input}
              />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Brand</Text>
                  <TextInput
                    value={brand}
                    onChangeText={setBrand}
                    placeholder="Honda / Yamaha"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Model *</Text>
                  <TextInput
                    value={model}
                    onChangeText={setModel}
                    placeholder="Dio 125 / FZ"
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.label}>Fuel / Power Type</Text>
              <View style={styles.fuelRow}>
                {['PETROL', 'ELECTRIC', 'DIESEL', 'CNG'].map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => setFuelType(f)}
                    style={[styles.fuelPill, fuelType === f && styles.fuelActive]}
                  >
                    <Text
                      style={[
                        styles.fuelText,
                        fuelType === f && { color: SHOPIXO_COLORS.white },
                      ]}
                    >
                      {f}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {category === 'FOUR_WHEELER' || category === 'THREE_WHEELER' ? (
                <>
                  <Text style={styles.label}>Cargo Capacity (kg)</Text>
                  <TextInput
                    value={capacityKg}
                    onChangeText={setCapacityKg}
                    placeholder={String(selectedMeta.maxWeightKg)}
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </>
              ) : null}
            </>
          ) : (
            <>
              <Text style={styles.label}>Bicycle / Carrier Type</Text>
              <TextInput
                value={bicycleType}
                onChangeText={setBicycleType}
                placeholder="City Geared / Cargo E-Bike"
                style={styles.input}
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>
                  I confirm lawful ownership/authorized usage of this carrier
                </Text>
                <Switch
                  value={ownershipConfirmed}
                  onValueChange={setOwnershipConfirmed}
                  trackColor={{ true: SHOPIXO_COLORS.dutyOnline }}
                />
              </View>
            </>
          )}

          <PrimaryButton
            title="Save & Upload Documents"
            onPress={handleSave}
            loading={isLoading}
            style={{ marginTop: SPACING.xl }}
          />
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  sectionLabel: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  vehicleCard: {
    width: '48.5%',
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1.5,
    borderColor: SHOPIXO_COLORS.border,
  },
  vehicleCardActive: {
    borderColor: SHOPIXO_COLORS.brandRoyal,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  vehicleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  vehicleTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  vehicleSub: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
  vehicleMeta: {
    ...TYPOGRAPHY.micro,
    color: SHOPIXO_COLORS.brandNavy,
    marginTop: SPACING.xs,
  },
  rateBanner: {
    marginTop: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.infoSoft,
    borderColor: '#BAE6FD',
  },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rateText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.brandNavy, flex: 1 },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textPrimary,
  },
  row2: { flexDirection: 'row', gap: SPACING.md },
  fuelRow: { flexDirection: 'row', gap: SPACING.xs },
  fuelPill: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  fuelActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  fuelText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.lg,
    gap: SPACING.md,
  },
  switchLabel: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textPrimary,
    flex: 1,
  },
});
