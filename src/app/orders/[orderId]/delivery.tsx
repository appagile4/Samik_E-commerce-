import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Navigation,
  Wallet,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OtpPinModal } from '@/components/OtpPinModal';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import { captureCurrentCoordinates } from '@/services/locationService';
import {
  useCompleteDeliveryMutation,
  useFailDeliveryMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';

const FAILURE_REASONS = [
  'CUSTOMER_UNAVAILABLE',
  'WRONG_ADDRESS',
  'CUSTOMER_REFUSED',
  'COD_NOT_READY',
  'UNREACHABLE_PHONE',
] as const;

export default function DeliveryCompletionScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();

  const { data: job, refetch } = useGetOrderDetailQuery(orderId || '', { skip: !orderId });
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [completeDelivery, { isLoading: completing }] = useCompleteDeliveryMutation();
  const [failDelivery, { isLoading: failing }] = useFailDeliveryMutation();

  const expectedCod = job?.codAmountToCollect || 0;
  const [codMethod, setCodMethod] = useState<'CASH' | 'UPI' | 'QR'>('CASH');
  const [codInputOverride, setCodInputOverride] = useState<string | null>(null);
  const codCollected = codInputOverride ?? (expectedCod > 0 ? String(expectedCod) : '');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [failModalOpen, setFailModalOpen] = useState(false);
  const [failReason, setFailReason] = useState<string>('CUSTOMER_UNAVAILABLE');
  const [failNote, setFailNote] = useState('');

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
        Alert.alert('Update Error', extractApiErrorMessage(err));
      }
    },
    [orderId, refetch, updateStatus],
  );

  const handleOpenOtp = useCallback(() => {
    if (expectedCod > 0) {
      const collectedNum = Number(codCollected || 0);
      if (Math.abs(collectedNum - expectedCod) > 0.01) {
        Alert.alert(
          'COD Amount Mismatch',
          `Collect exact COD amount of ${formatCurrency(expectedCod)} before verifying OTP.`,
        );
        return;
      }
    }
    setOtpModalOpen(true);
  }, [codCollected, expectedCod]);

  const handleSubmitOtp = useCallback(
    async (otp: string) => {
      if (!orderId) return;
      try {
        const coords = await captureCurrentCoordinates();
        await completeDelivery({
          deliveryId: orderId,
          otp,
          deliveryProofUrl: proofUrl || undefined,
          gpsLat: coords?.lat,
          gpsLng: coords?.lng,
          ...(expectedCod > 0
            ? {
                codCollectedAmount: Number(codCollected),
                codCollectionMethod: codMethod,
              }
            : {}),
        }).unwrap();
        setOtpModalOpen(false);
        Alert.alert(
          'Delivery Completed',
          expectedCod > 0
            ? `Order delivered & COD ${formatCurrency(expectedCod)} logged in your reconciliation ledger.`
            : 'Order delivered and earnings credited.',
        );
        router.replace('/(tabs)/orders');
      } catch (err) {
        Alert.alert('OTP Verification Failed', extractApiErrorMessage(err));
      }
    },
    [codCollected, codMethod, completeDelivery, expectedCod, orderId, proofUrl, router],
  );

  const handleConfirmFail = useCallback(async () => {
    if (!orderId) return;
    try {
      await failDelivery({
        deliveryId: orderId,
        reason: failReason,
        note: failNote.trim() || undefined,
        proofUrl: proofUrl || undefined,
      }).unwrap();
      setFailModalOpen(false);
      Alert.alert('Reported', 'Delivery attempt failure has been recorded.');
      router.replace('/(tabs)/orders');
    } catch (err) {
      Alert.alert('Report Error', extractApiErrorMessage(err));
    }
  }, [failDelivery, failNote, failReason, orderId, proofUrl, router]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Customer Drop & Handover"
        subtitle={job?.customerName || 'Customer Drop'}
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
            <Text style={[typography.micro, { color: colors.textMuted }]}>DROP ADDRESS</Text>
            <Text style={[typography.body, { color: colors.textPrimary, marginTop: 4 }]}>
              {job?.dropAddress || 'Loading address...'}
            </Text>

            {job?.handoverStatus ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  padding: spacing.sm,
                  borderRadius: radius.sm,
                  backgroundColor:
                    job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                      ? colors.successSoft
                      : job.handoverStatus === 'ISSUE_REPORTED'
                        ? colors.dangerSoft
                        : colors.brandSky,
                }}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      fontWeight: '800',
                      color:
                        job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                          ? colors.dutyOnline
                          : job.handoverStatus === 'ISSUE_REPORTED'
                            ? colors.danger
                            : colors.textPrimary,
                    },
                  ]}
                >
                  {job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                    ? 'Customer Confirmed — Package Safely Received.'
                    : job.handoverStatus === 'ISSUE_REPORTED'
                      ? 'Customer Reported Handover Issue — Review Support Alerts'
                      : 'Customer Handover Confirmation: Pending Customer Tap'}
                </Text>
              </View>
            ) : null}

            <View style={[styles.stepBtns, { gap: spacing.sm, marginTop: spacing.md }]}>
              <PrimaryButton
                title="Out for Delivery"
                variant="outline"
                loading={updating}
                onPress={() => void handleMarkStatus('OUT_FOR_DELIVERY')}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Reached Customer"
                variant="secondary"
                loading={updating}
                onPress={() => void handleMarkStatus('REACHED_CUSTOMER')}
                style={{ flex: 1 }}
              />
            </View>

            <PrimaryButton
              title="Open Turn-by-Turn Map"
              variant="outline"
              icon={<Navigation size={16} color={colors.textPrimary} />}
              onPress={() => router.push(`/orders/${orderId}/map` as never)}
              style={{ marginTop: spacing.sm }}
            />
          </SectionCard>

          {expectedCod > 0 ? (
            <SectionCard tone="warning" style={{ marginBottom: spacing.md }}>
              <View style={[styles.codTop, { gap: spacing.sm }]}>
                <Wallet size={20} color={colors.warning} />
                <Text style={[typography.h3, tabularNums, { color: colors.warning, flex: 1 }]}>
                  Collect Cash on Delivery: {formatCurrency(expectedCod)}
                </Text>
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
                Collection Method
              </Text>
              <View style={[styles.methodRow, { gap: spacing.sm }]}>
                {(['CASH', 'UPI', 'QR'] as const).map((m) => {
                  const active = codMethod === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setCodMethod(m)}
                      style={[
                        styles.methodChip,
                        {
                          borderRadius: radius.md,
                          backgroundColor: active ? colors.brandNavy : colors.surface,
                          borderColor: active ? colors.brandNavy : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          { fontWeight: '700', color: active ? colors.white : colors.textPrimary },
                        ]}
                      >
                        {m}
                      </Text>
                    </Pressable>
                  );
                })}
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
                Exact Amount Collected (Rs)
              </Text>
              <TextInput
                value={codCollected}
                onChangeText={setCodInputOverride}
                keyboardType="numeric"
                style={[
                  styles.input,
                  typography.h3,
                  tabularNums,
                  {
                    borderRadius: radius.md,
                    borderColor: colors.borderStrong,
                    backgroundColor: colors.surface,
                    paddingHorizontal: spacing.md,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </SectionCard>
          ) : null}

          <SectionCard>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.md }]}>
              Delivery Proof &amp; Customer OTP
            </Text>

            <Pressable
              disabled={uploading}
              onPress={handleCaptureProof}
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
                  ? 'Uploading proof photo...'
                  : proofUrl
                    ? 'Retake Proof of Delivery Photo'
                    : 'Take Proof of Delivery Photo'}
              </Text>
              {proofUrl ? <CheckCircle2 size={18} color={colors.dutyOnline} /> : null}
            </Pressable>

            {proofUri ? (
              <Image
                source={{ uri: proofUri }}
                style={[styles.previewImg, { borderRadius: radius.md, marginTop: spacing.md }]}
              />
            ) : null}

            <PrimaryButton
              title="Verify Customer OTP & Complete"
              variant="success"
              onPress={handleOpenOtp}
              style={{ marginTop: spacing.lg }}
            />

            <PrimaryButton
              title="Report Delivery Issue / Unable to Deliver"
              variant="outline"
              icon={<AlertOctagon size={16} color={colors.danger} />}
              onPress={() => setFailModalOpen(true)}
              style={{ marginTop: spacing.md }}
            />
          </SectionCard>
        </View>
      </ScrollView>

      <OtpPinModal
        visible={otpModalOpen}
        title="Customer Delivery OTP"
        subtitle="Ask the customer for their 6-digit delivery verification code."
        confirmLabel="Confirm Delivery"
        loading={completing}
        onClose={() => setOtpModalOpen(false)}
        onSubmit={(otp) => void handleSubmitOtp(otp)}
      />

      <Modal
        visible={failModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFailModalOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                padding: spacing.xl,
                paddingBottom: Math.max(spacing.xxxl, insets.bottom + spacing.md),
                maxWidth: layout.isTablet ? 520 : undefined,
                width: layout.isTablet ? '100%' : undefined,
                alignSelf: 'center',
              },
            ]}
          >
            <Text style={[typography.h2, { color: colors.textPrimary, marginBottom: spacing.md }]}>
              Report Delivery Issue
            </Text>
            <View style={[styles.reasonWrap, { gap: spacing.xs + 2 }]}>
              {FAILURE_REASONS.map((r) => {
                const active = failReason === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setFailReason(r)}
                    style={[
                      styles.reasonChip,
                      {
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.sm,
                        borderRadius: radius.pill,
                        backgroundColor: active ? colors.danger : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        { fontWeight: '700', color: active ? colors.white : colors.textSecondary },
                      ]}
                    >
                      {r.replace(/_/g, ' ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={failNote}
              onChangeText={setFailNote}
              placeholder="Add factual remarks (e.g. customer requested reschedule)"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.noteInput,
                typography.bodyRegular,
                {
                  marginTop: spacing.md,
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  padding: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />
            <View style={[styles.modalBtns, { gap: spacing.md, marginTop: spacing.lg }]}>
              <PrimaryButton
                title="Cancel"
                variant="outline"
                onPress={() => setFailModalOpen(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Submit Report"
                variant="danger"
                loading={failing}
                onPress={handleConfirmFail}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stepBtns: { flexDirection: 'row' },
  codTop: { flexDirection: 'row', alignItems: 'center' },
  methodRow: { flexDirection: 'row' },
  methodChip: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  input: {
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
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  reasonWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  reasonChip: {},
  noteInput: {
    minHeight: 84,
    borderWidth: 1,
    textAlignVertical: 'top',
  },
  modalBtns: { flexDirection: 'row' },
});
