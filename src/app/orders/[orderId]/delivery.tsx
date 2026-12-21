import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Navigation,
  Wallet,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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
      Alert.alert('Update Error', extractApiErrorMessage(err));
    }
  };

  const handleOpenOtp = () => {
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
  };

  const handleSubmitOtp = async (otp: string) => {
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
  };

  const handleConfirmFail = async () => {
    if (!orderId) return;
    try {
      await failDelivery({
        deliveryId: orderId,
        reason: failReason,
        note: failNote.trim() || undefined,
        proofUrl: proofUrl || undefined,
      }).unwrap();
      setFailModalOpen(false);
      Alert.alert('Reported', 'Delivery attempt failure recorded on backend.');
      router.replace('/(tabs)/orders');
    } catch (err) {
      Alert.alert('Report Error', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Customer Drop & Handover"
        subtitle={job?.customerName || 'Customer Drop'}
        dark
        rightSlot={job ? <StatusPill label={job.status} /> : null}
      />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <Text style={styles.label}>Drop Address</Text>
          <Text style={styles.addr}>{job?.dropAddress || 'Loading address...'}</Text>

          {job?.handoverStatus ? (
            <View
              style={{
                marginTop: SPACING.sm,
                padding: SPACING.sm,
                borderRadius: RADIUS.sm,
                backgroundColor:
                  job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                    ? SHOPIXO_COLORS.successSoft
                    : job.handoverStatus === 'ISSUE_REPORTED'
                      ? SHOPIXO_COLORS.dangerSoft
                      : '#F5F9FF',
              }}
            >
              <Text
                style={{
                  ...TYPOGRAPHY.caption,
                  fontWeight: '800',
                  color:
                    job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                      ? SHOPIXO_COLORS.dutyOnline
                      : job.handoverStatus === 'ISSUE_REPORTED'
                        ? SHOPIXO_COLORS.danger
                        : SHOPIXO_COLORS.brandNavy,
                }}
              >
                {job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED'
                  ? 'Customer Confirmed — Package Safely Received.'
                  : job.handoverStatus === 'ISSUE_REPORTED'
                    ? 'Customer Reported Handover Issue — Review Support Alerts'
                    : 'Customer Handover Confirmation: Pending Customer Tap'}
              </Text>
            </View>
          ) : null}

          <View style={styles.stepBtns}>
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
            icon={<Navigation size={16} color={SHOPIXO_COLORS.brandNavy} />}
            onPress={() => router.push(`/orders/${orderId}/map` as never)}
            style={{ marginTop: SPACING.sm }}
          />
        </SectionCard>

        {expectedCod > 0 ? (
          <SectionCard style={styles.codCard}>
            <View style={styles.codTop}>
              <Wallet size={20} color={SHOPIXO_COLORS.warning} />
              <Text style={styles.codHeading}>
                Collect Cash on Delivery: {formatCurrency(expectedCod)}
              </Text>
            </View>

            <Text style={styles.fieldLabel}>Collection Method</Text>
            <View style={styles.methodRow}>
              {(['CASH', 'UPI', 'QR'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setCodMethod(m)}
                  style={[styles.methodChip, codMethod === m && styles.methodActive]}
                >
                  <Text
                    style={[
                      styles.methodText,
                      codMethod === m && { color: SHOPIXO_COLORS.white },
                    ]}
                  >
                    {m}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Exact Amount Collected (Rs)</Text>
            <TextInput
              value={codCollected}
              onChangeText={setCodInputOverride}
              keyboardType="numeric"
              style={styles.input}
            />
          </SectionCard>
        ) : null}

        <SectionCard>
          <Text style={styles.sectionTitle}>Delivery Proof & Customer OTP</Text>

          <Pressable
            disabled={uploading}
            onPress={() => void handleCaptureProof()}
            style={styles.cameraBtn}
          >
            <Camera size={18} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.cameraText}>
              {uploading
                ? 'Uploading proof photo...'
                : proofUrl
                  ? 'Retake Proof of Delivery Photo'
                  : 'Take Proof of Delivery Photo'}
            </Text>
            {proofUrl ? (
              <CheckCircle2 size={18} color={SHOPIXO_COLORS.dutyOnline} />
            ) : null}
          </Pressable>

          {proofUri ? (
            <Image source={{ uri: proofUri }} style={styles.previewImg} />
          ) : null}

          <PrimaryButton
            title="Verify Customer OTP & Complete"
            variant="success"
            onPress={handleOpenOtp}
            style={{ marginTop: SPACING.lg }}
          />

          <PrimaryButton
            title="Report Delivery Issue / Unable to Deliver"
            variant="outline"
            icon={<AlertOctagon size={16} color={SHOPIXO_COLORS.danger} />}
            onPress={() => setFailModalOpen(true)}
            style={{ marginTop: SPACING.md }}
          />
        </SectionCard>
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
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Report Delivery Issue</Text>
            <View style={styles.reasonWrap}>
              {FAILURE_REASONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setFailReason(r)}
                  style={[styles.reasonChip, failReason === r && styles.reasonActive]}
                >
                  <Text
                    style={[
                      styles.reasonText,
                      failReason === r && { color: SHOPIXO_COLORS.white },
                    ]}
                  >
                    {r.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={failNote}
              onChangeText={setFailNote}
              placeholder="Add factual remarks (e.g. customer requested reschedule)"
              multiline
              style={styles.noteInput}
            />
            <View style={styles.modalBtns}>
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
                onPress={() => void handleConfirmFail()}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  label: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  addr: { ...TYPOGRAPHY.body, color: SHOPIXO_COLORS.textPrimary, marginTop: 4 },
  stepBtns: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  codCard: {
    marginBottom: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    borderColor: '#FDE68A',
  },
  codTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  codHeading: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.warning },
  fieldLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  methodRow: { flexDirection: 'row', gap: SPACING.sm },
  methodChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    alignItems: 'center',
  },
  methodActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  methodText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.surface,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.md,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: SHOPIXO_COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: SHOPIXO_COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  modalTitle: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary, marginBottom: SPACING.md },
  reasonWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  reasonChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
  },
  reasonActive: { backgroundColor: SHOPIXO_COLORS.danger },
  reasonText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textSecondary },
  noteInput: {
    marginTop: SPACING.md,
    minHeight: 84,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    padding: SPACING.md,
    textAlignVertical: 'top',
    ...TYPOGRAPHY.bodyRegular,
  },
  modalBtns: { flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.lg },
});
