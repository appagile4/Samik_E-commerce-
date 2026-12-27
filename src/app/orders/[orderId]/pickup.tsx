import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Barcode,
  Camera,
  CheckCircle2,
  KeyRound,
  RefreshCw,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import {
  useConfirmPickupMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

const OUT_FOR_DELIVERY_STATUSES = [
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'IN_TRANSIT',
  'REACHED_CUSTOMER',
  'DELIVERY_VERIFICATION_PENDING',
];

export default function PickupWorkflowScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const socketConnected = useSelector((s: RootState) => s.duty.socketConnected);
  const redirectedRef = useRef(false);

  const {
    data: job,
    isFetching,
    refetch,
  } = useGetOrderDetailQuery(orderId || '', {
    skip: !orderId,
    // Socket.IO pushes `delivery:pickup:verified` live; poll gently only if socket disconnects
    pollingInterval: !socketConnected ? 8000 : 0,
    refetchOnReconnect: true,
  });
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [confirmPickup, { isLoading: savingProof }] = useConfirmPickupMutation();

  const [barcode, setBarcode] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const reachedSeller = job?.status === 'REACHED_PICKUP';
  const handoverCompleted = Boolean(
    job &&
      (job.pickupOtpVerifiedBySeller ||
        OUT_FOR_DELIVERY_STATUSES.includes(job.status)),
  );

  useEffect(() => {
    if (!orderId || !handoverCompleted || redirectedRef.current) return;
    redirectedRef.current = true;
    router.replace(`/orders/${orderId}/delivery` as never);
  }, [handoverCompleted, orderId, router]);

  const handleCaptureProof = useCallback(async () => {
    try {
      const file = await pickImageAsset('camera');
      if (!file) return;
      setUploading(true);
      const uploaded = await uploadSupportOrProofMedia(file);
      setProofUri(file.uri);
      setProofUrl(uploaded.secureUrl);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }, []);

  const handleMarkStatus = useCallback(
    async (status: string) => {
      if (!orderId) return;
      try {
        await updateStatus({ deliveryId: orderId, status }).unwrap();
        void refetch();
      } catch (err) {
        Alert.alert('Status Error', extractApiErrorMessage(err));
      }
    },
    [orderId, refetch, updateStatus],
  );

  const handleSaveProof = useCallback(async () => {
    if (!orderId) return;
    try {
      await confirmPickup({
        deliveryId: orderId,
        barcodeScanned: barcode.trim() || undefined,
        pickupProofUrl: proofUrl || undefined,
        packageCount: Number(packageCount) || 1,
        saveProofOnly: true,
      }).unwrap();
      Alert.alert(
        'Parcel Proof Saved',
        'Optional barcode/photo proof saved. Share your 6-digit Pickup OTP with the Seller to start delivery.',
      );
      void refetch();
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  }, [barcode, confirmPickup, orderId, packageCount, proofUrl, refetch]);

  const otpDigits = useMemo(() => (job?.pickupOtp || '').split(''), [job?.pickupOtp]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Pickup Handover OTP"
        subtitle={job?.sellerName || 'Merchant / Warehouse'}
        rightSlot={job ? <StatusPill label={job.status} /> : null}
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
          <SectionCard style={{ marginBottom: spacing.md }}>
            <Text style={[typography.micro, { color: colors.textMuted }]}>PICKUP ADDRESS</Text>
            <Text style={[typography.body, { color: colors.textPrimary, marginTop: 4 }]}>
              {job?.pickupAddress || 'Seller Pickup Point'}
            </Text>

            {job?.preparationStatus || job?.packingReadyAt ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  padding: spacing.sm,
                  borderRadius: radius.sm,
                  backgroundColor: colors.brandSky,
                  gap: 2,
                }}
              >
                <Text style={[typography.caption, { fontWeight: '700', color: colors.textPrimary }]}>
                  Seller Prep: {job.preparationStatus || 'PACKING'}
                  {job.packingReadyAt
                    ? ` · Est. Ready ${new Date(job.packingReadyAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </Text>
                {typeof job.waitingAtSellerMinutes === 'number' &&
                job.waitingAtSellerMinutes > 0 ? (
                  <Text style={[typography.micro, { color: colors.warning, fontWeight: '700' }]}>
                    Waiting at Seller: {job.waitingAtSellerMinutes} min
                  </Text>
                ) : null}
                {job.packingDelayReason ? (
                  <Text style={[typography.micro, { color: colors.danger }]}>
                    Seller Delay Note: {job.packingDelayReason}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {!reachedSeller && !handoverCompleted ? (
              <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                  Reach the seller pickup shop and tap the button below to generate your 6-digit Pickup Handover OTP.
                </Text>
                <View style={[styles.stepBtns, { gap: spacing.sm }]}>
                  {job?.status !== 'ARRIVING_AT_PICKUP' ? (
                    <PrimaryButton
                      title="On the Way"
                      variant="outline"
                      loading={updating}
                      onPress={() => void handleMarkStatus('ARRIVING_AT_PICKUP')}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  <PrimaryButton
                    title="Reached Seller Pickup"
                    variant="success"
                    loading={updating}
                    onPress={() => void handleMarkStatus('REACHED_PICKUP')}
                    style={{ flex: 1.3 }}
                  />
                </View>
              </View>
            ) : null}
          </SectionCard>

          {reachedSeller && !handoverCompleted ? (
            <SectionCard tone="brand" style={{ marginBottom: spacing.md }}>
              <View style={[styles.otpHeaderRow, { gap: spacing.sm, marginBottom: spacing.md }]}>
                <View style={[styles.otpIconBadge, { backgroundColor: colors.surface }]}>
                  <KeyRound size={18} color={colors.brandRoyal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.micro, { color: colors.brandRoyal, fontWeight: '800' }]}>
                    PICKUP HANDOVER OTP
                  </Text>
                  <Text style={[typography.h3, { color: colors.textPrimary, marginTop: 2 }]}>
                    Tell this 6-digit OTP to the Seller
                  </Text>
                </View>
              </View>

              {otpDigits.length === 6 ? (
                <View style={[styles.otpDigitsRow, { gap: spacing.xs, marginVertical: spacing.sm }]}>
                  {otpDigits.map((digit, index) => (
                    <View
                      key={`${digit}-${index}`}
                      style={[
                        styles.otpDigitBox,
                        {
                          borderRadius: radius.md,
                          backgroundColor: colors.surface,
                          borderColor: colors.brandRoyal,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          tabularNums,
                          { fontSize: 24, fontWeight: '800', color: colors.brandRoyal },
                        ]}
                      >
                        {digit}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={[styles.otpLoadingBox, { gap: spacing.sm, paddingVertical: spacing.lg }]}>
                  <ActivityIndicator color={colors.brandRoyal} />
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Loading Pickup OTP...
                  </Text>
                </View>
              )}

              <View
                style={[
                  styles.waitingBanner,
                  {
                    gap: spacing.sm,
                    marginTop: spacing.md,
                    padding: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: colors.surface,
                    borderColor: colors.brandBorder,
                  },
                ]}
              >
                <ActivityIndicator size="small" color={colors.brandRoyal} />
                <Text
                  style={[
                    typography.caption,
                    { flex: 1, color: colors.textPrimary, lineHeight: 18 },
                  ]}
                >
                  Waiting for Seller to enter this OTP in their portal. As soon as confirmed, this order transitions Out for Delivery automatically.
                </Text>
              </View>

              <PrimaryButton
                title={isFetching ? 'Checking Seller Confirmation...' : 'Check Verification Status'}
                variant="outline"
                icon={<RefreshCw size={15} color={colors.textPrimary} />}
                onPress={() => void refetch()}
                style={{ marginTop: spacing.md }}
              />
            </SectionCard>
          ) : null}

          <SectionCard>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Optional Parcel Handover Proof
            </Text>
            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.md,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Order / Shipment Barcode (Optional)
            </Text>
            <View
              style={[
                styles.inputWrap,
                {
                  gap: spacing.sm,
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Barcode size={18} color={colors.textMuted} />
              <TextInput
                value={barcode}
                onChangeText={setBarcode}
                placeholder="Scan or enter package barcode"
                placeholderTextColor={colors.textMuted}
                style={[typography.bodyRegular, { flex: 1, color: colors.textPrimary }]}
              />
            </View>

            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.md,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Package Count
            </Text>
            <TextInput
              value={packageCount}
              onChangeText={setPackageCount}
              keyboardType="number-pad"
              style={[
                styles.plainInput,
                typography.bodyRegular,
                tabularNums,
                {
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  paddingHorizontal: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Text
              style={[
                typography.caption,
                {
                  fontWeight: '700',
                  color: colors.textPrimary,
                  marginTop: spacing.md,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              Parcel Photo Proof (Optional)
            </Text>
            <Pressable
              onPress={handleCaptureProof}
              disabled={uploading}
              style={[
                styles.cameraBtn,
                {
                  gap: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor: colors.brandSky,
                },
              ]}
            >
              <Camera size={18} color={colors.brandRoyal} />
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                {uploading
                  ? 'Uploading...'
                  : proofUrl
                    ? 'Photo Uploaded (Tap to Retake)'
                    : 'Take Parcel Pickup Photo'}
              </Text>
              {proofUrl ? <CheckCircle2 size={16} color={colors.dutyOnline} /> : null}
            </Pressable>

            {proofUri ? (
              <Image
                source={{ uri: proofUri }}
                style={[styles.previewImg, { borderRadius: radius.md, marginTop: spacing.md }]}
              />
            ) : null}

            <PrimaryButton
              title="Save Optional Parcel Proof"
              variant="secondary"
              loading={savingProof}
              onPress={handleSaveProof}
              style={{ marginTop: spacing.lg }}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stepBtns: { flexDirection: 'row' },
  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  otpIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  otpDigitBox: {
    flex: 1,
    height: 52,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderWidth: 1,
  },
  plainInput: {
    height: 46,
    borderWidth: 1,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
  },
  previewImg: {
    width: '100%',
    height: 160,
  },
});
