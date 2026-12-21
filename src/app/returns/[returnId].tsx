import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, CheckCircle2, Navigation } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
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
  useConfirmPickupMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ReturnPickupFlowScreen() {
  const { returnId } = useLocalSearchParams<{ returnId: string }>();
  const router = useRouter();

  const { data: job, refetch } = useGetOrderDetailQuery(returnId || '', {
    skip: !returnId,
  });
  const [confirmPickup, { isLoading: picking }] = useConfirmPickupMutation();
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [completeReturn, { isLoading: completing }] = useCompleteDeliveryMutation();

  const [sealIntact, setSealIntact] = useState(true);
  const [itemMatched, setItemMatched] = useState(true);
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);

  const handlePhoto = async () => {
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

  const handleConfirmCustomerPickup = async () => {
    if (!returnId) return;
    if (!sealIntact || !itemMatched) {
      Alert.alert(
        'Condition Verification Needed',
        'Verify returned item matches manifest and packaging condition before pickup.',
      );
      return;
    }
    try {
      await confirmPickup({
        deliveryId: returnId,
        pickupProofUrl: proofUrl || undefined,
      }).unwrap();
      await updateStatus({ deliveryId: returnId, status: 'RETURN_IN_TRANSIT' })
        .unwrap()
        .catch(() => null);
      void refetch();
      Alert.alert('Return Collected', 'Proceed to seller/warehouse drop location.');
    } catch (err) {
      Alert.alert('Pickup Error', extractApiErrorMessage(err));
    }
  };

  const handleCompleteHandover = async (otp: string) => {
    if (!returnId) return;
    try {
      const coords = await captureCurrentCoordinates();
      await completeReturn({
        deliveryId: returnId,
        otp,
        deliveryProofUrl: proofUrl || undefined,
        gpsLat: coords?.lat,
        gpsLng: coords?.lng,
      }).unwrap();
      setOtpOpen(false);
      Alert.alert('Return Handed Over', 'Reverse delivery completed.');
      router.replace('/returns');
    } catch (err) {
      Alert.alert('Handover Failed', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Return Pickup Flow"
        subtitle={job?.deliveryNumber || 'Reverse Logistics'}
        dark
        rightSlot={job ? <StatusPill label={job.status} /> : null}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <Text style={styles.label}>Customer Pickup Point</Text>
          <Text style={styles.addr}>{job?.pickupAddress}</Text>
          <View style={styles.divider} />
          <Text style={styles.label}>Warehouse / Seller Return Drop</Text>
          <Text style={styles.addr}>{job?.dropAddress}</Text>

          <PrimaryButton
            title="Open Navigation Map"
            variant="outline"
            icon={<Navigation size={16} color={SHOPIXO_COLORS.brandNavy} />}
            onPress={() => router.push(`/orders/${returnId}/map` as never)}
            style={{ marginTop: SPACING.md }}
          />
        </SectionCard>

        <SectionCard>
          <Text style={styles.title}>Step 1 · Item Condition Inspection</Text>
          <View style={styles.checkRow}>
            <Text style={styles.checkLabel}>Returned item matches product manifest</Text>
            <Switch value={itemMatched} onValueChange={setItemMatched} />
          </View>
          <View style={styles.checkRow}>
            <Text style={styles.checkLabel}>Tags / accessories / box condition verified</Text>
            <Switch value={sealIntact} onValueChange={setSealIntact} />
          </View>

          <Pressable
            disabled={uploading}
            onPress={() => void handlePhoto()}
            style={styles.cameraBtn}
          >
            <Camera size={18} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.cameraText}>
              {uploading ? 'Uploading photo...' : 'Capture Returned Item Photo'}
            </Text>
            {proofUrl ? (
              <CheckCircle2 size={18} color={SHOPIXO_COLORS.dutyOnline} />
            ) : null}
          </Pressable>

          {proofUri ? <Image source={{ uri: proofUri }} style={styles.preview} /> : null}

          <View style={{ gap: SPACING.sm, marginTop: SPACING.lg }}>
            <PrimaryButton
              title="Mark Return Picked Up"
              variant="secondary"
              loading={picking || updating}
              onPress={() => void handleConfirmCustomerPickup()}
            />
            <PrimaryButton
              title="Warehouse Handover OTP & Complete"
              variant="success"
              onPress={() => setOtpOpen(true)}
            />
          </View>
        </SectionCard>
      </ScrollView>

      <OtpPinModal
        visible={otpOpen}
        title="Warehouse / Seller Handover OTP"
        subtitle="Enter the 6-digit return drop confirmation OTP."
        loading={completing}
        onClose={() => setOtpOpen(false)}
        onSubmit={(otp) => void handleCompleteHandover(otp)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  label: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  addr: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, marginTop: 2 },
  divider: { height: 1, backgroundColor: SHOPIXO_COLORS.border, marginVertical: SPACING.md },
  title: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, marginBottom: SPACING.md },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  checkLabel: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    marginTop: SPACING.sm,
  },
  cameraText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  preview: { width: '100%', height: 150, borderRadius: RADIUS.md, marginTop: SPACING.md },
});
