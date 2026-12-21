import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Barcode,
  Camera,
  CheckCircle2,
  KeyRound,
  RefreshCw,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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
  const redirectedRef = useRef(false);

  const {
    data: job,
    isFetching,
    refetch,
  } = useGetOrderDetailQuery(orderId || '', {
    skip: !orderId,
    pollingInterval: 3000,
    refetchOnFocus: true,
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

  const handleCaptureProof = async () => {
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
  };

  const handleMarkStatus = async (status: string) => {
    if (!orderId) return;
    try {
      await updateStatus({ deliveryId: orderId, status }).unwrap();
      void refetch();
    } catch (err) {
      Alert.alert('Status Error', extractApiErrorMessage(err));
    }
  };

  const handleSaveProof = async () => {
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
  };

  const otpDigits = (job?.pickupOtp || '').split('');

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Pickup Handover OTP"
        subtitle={job?.sellerName || 'Merchant / Warehouse'}
        dark
        rightSlot={job ? <StatusPill label={job.status} /> : null}
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <Text style={styles.label}>PICKUP ADDRESS</Text>
          <Text style={styles.addr}>{job?.pickupAddress || 'Seller Pickup Point'}</Text>

          {job?.preparationStatus || job?.packingReadyAt ? (
            <View style={{ marginTop: SPACING.sm, padding: SPACING.sm, borderRadius: RADIUS.sm, backgroundColor: '#F5F9FF', gap: 2 }}>
              <Text style={{ ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy }}>
                Seller Prep: {job.preparationStatus || 'PACKING'}
                {job.packingReadyAt
                  ? ` · Est. Ready ${new Date(job.packingReadyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </Text>
              {typeof job.waitingAtSellerMinutes === 'number' && job.waitingAtSellerMinutes > 0 ? (
                <Text style={{ ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.warning, fontWeight: '700' }}>
                  Waiting at Seller: {job.waitingAtSellerMinutes} min
                </Text>
              ) : null}
              {job.packingDelayReason ? (
                <Text style={{ ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.danger }}>
                  Seller Delay Note: {job.packingDelayReason}
                </Text>
              ) : null}
            </View>
          ) : null}

          {!reachedSeller && !handoverCompleted ? (
            <View style={{ marginTop: SPACING.md, gap: SPACING.sm }}>
              <Text style={styles.stepHelper}>
                Reach the seller pickup shop and tap the button below to generate your 6-digit Pickup Handover OTP.
              </Text>
              <View style={styles.stepBtns}>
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
          <SectionCard style={styles.otpCard}>
            <View style={styles.otpHeaderRow}>
              <View style={styles.otpIconBadge}>
                <KeyRound size={18} color={SHOPIXO_COLORS.brandNavy} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.otpEyebrow}>PICKUP HANDOVER OTP</Text>
                <Text style={styles.otpTitle}>Tell this 6-digit OTP to the Seller</Text>
              </View>
            </View>

            {otpDigits.length === 6 ? (
              <View style={styles.otpDigitsRow}>
                {otpDigits.map((digit, index) => (
                  <View key={`${digit}-${index}`} style={styles.otpDigitBox}>
                    <Text style={styles.otpDigitText}>{digit}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.otpLoadingBox}>
                <ActivityIndicator color={SHOPIXO_COLORS.brandRoyal} />
                <Text style={styles.otpLoadingText}>Loading Pickup OTP...</Text>
              </View>
            )}

            <View style={styles.waitingBanner}>
              <ActivityIndicator size="small" color={SHOPIXO_COLORS.brandRoyal} />
              <Text style={styles.waitingText}>
                Waiting for Seller to enter this OTP in their portal. As soon as the Seller verifies it, this order moves Out for Delivery automatically.
              </Text>
            </View>

            <PrimaryButton
              title={isFetching ? 'Checking Seller Confirmation...' : 'Check Verification Status'}
              variant="outline"
              icon={<RefreshCw size={15} color={SHOPIXO_COLORS.brandNavy} />}
              onPress={() => void refetch()}
              style={{ marginTop: SPACING.md }}
            />
          </SectionCard>
        ) : null}

        <SectionCard>
          <Text style={styles.sectionTitle}>Optional Parcel Handover Proof</Text>
          <Text style={styles.inputLabel}>Order / Shipment Barcode (Optional)</Text>
          <View style={styles.inputWrap}>
            <Barcode size={18} color={SHOPIXO_COLORS.textMuted} />
            <TextInput
              value={barcode}
              onChangeText={setBarcode}
              placeholder="Scan or enter package barcode"
              placeholderTextColor={SHOPIXO_COLORS.textMuted}
              style={styles.input}
            />
          </View>

          <Text style={styles.inputLabel}>Package Count</Text>
          <TextInput
            value={packageCount}
            onChangeText={setPackageCount}
            keyboardType="number-pad"
            style={styles.plainInput}
          />

          <Text style={styles.inputLabel}>Parcel Photo Proof (Optional)</Text>
          <Pressable
            onPress={() => void handleCaptureProof()}
            disabled={uploading}
            style={styles.cameraBtn}
          >
            <Camera size={18} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.cameraText}>
              {uploading
                ? 'Uploading...'
                : proofUrl
                  ? 'Photo Uploaded (Tap to Retake)'
                  : 'Take Parcel Pickup Photo'}
            </Text>
            {proofUrl ? <CheckCircle2 size={16} color={SHOPIXO_COLORS.dutyOnline} /> : null}
          </Pressable>

          {proofUri ? (
            <Image source={{ uri: proofUri }} style={styles.previewImg} />
          ) : null}

          <PrimaryButton
            title="Save Optional Parcel Proof"
            variant="secondary"
            loading={savingProof}
            onPress={() => void handleSaveProof()}
            style={{ marginTop: SPACING.lg }}
          />
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  label: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  addr: { ...TYPOGRAPHY.body, color: SHOPIXO_COLORS.textPrimary, marginTop: 4 },
  stepHelper: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    lineHeight: 18,
  },
  stepBtns: { flexDirection: 'row', gap: SPACING.sm },
  otpCard: {
    marginBottom: SPACING.md,
    borderWidth: 1.5,
    borderColor: SHOPIXO_COLORS.brandRoyal,
    backgroundColor: '#F5F9FF',
  },
  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  otpIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpEyebrow: {
    ...TYPOGRAPHY.micro,
    color: SHOPIXO_COLORS.brandRoyal,
    fontWeight: '800',
  },
  otpTitle: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.brandNavy,
    marginTop: 2,
  },
  otpDigitsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    marginVertical: SPACING.sm,
  },
  otpDigitBox: {
    flex: 1,
    height: 54,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.white,
    borderWidth: 1.5,
    borderColor: SHOPIXO_COLORS.brandRoyal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitText: {
    fontSize: 24,
    fontWeight: '800',
    color: SHOPIXO_COLORS.brandNavy,
  },
  otpLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
  },
  otpLoadingText: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
  },
  waitingBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.white,
    borderWidth: 1,
    borderColor: '#D6E4FF',
  },
  waitingText: {
    flex: 1,
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.brandNavy,
    lineHeight: 18,
  },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  inputLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
  },
  input: { flex: 1, ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary },
  plainInput: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textPrimary,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  cameraText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  previewImg: {
    width: '100%',
    height: 160,
    borderRadius: RADIUS.md,
    marginTop: SPACING.md,
  },
});
