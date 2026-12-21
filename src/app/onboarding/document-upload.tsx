import { useRouter } from 'expo-router';
import { Camera, CheckCircle, Upload } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { pickImageAsset, uploadPrivateKycDocument } from '@/services/cloudinaryUpload';
import {
  useGetProfileQuery,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { VEHICLE_CATEGORY_OPTIONS } from '@/types/delivery';
import { extractApiErrorMessage } from '@/utils/formatters';

interface DocItemDef {
  docType: string;
  label: string;
  required: boolean;
}

export default function DocumentUploadScreen() {
  const router = useRouter();
  const { data: profile } = useGetProfileQuery();
  const [submitStep, { isLoading }] = useSubmitOnboardingStepMutation();

  const existingId = profile?.application?.identityInfo;
  const [nationalId, setNationalId] = useState(existingId?.aadhaarOrNationalId || '');
  const [panNumber, setPanNumber] = useState(existingId?.panNumber || '');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<
    Record<string, { cloudinaryPublicId: string; originalFileName?: string; status: string }>
  >(() => {
    const init: Record<string, { cloudinaryPublicId: string; originalFileName?: string; status: string }> = {};
    profile?.application?.documents?.forEach((d) => {
      if (d.cloudinaryPublicId) {
        init[d.docType] = {
          cloudinaryPublicId: d.cloudinaryPublicId,
          originalFileName: d.originalFileName,
          status: d.status || 'SUBMITTED',
        };
      }
    });
    return init;
  });

  const vehicleCategory =
    profile?.application?.vehicleInfo?.category ||
    profile?.partner?.vehicleCategory ||
    'MOTORCYCLE';

  const requiresMotorized =
    VEHICLE_CATEGORY_OPTIONS.find((v) => v.category === vehicleCategory)
      ?.requiresMotorizedDocs ?? true;

  const docDefinitions = useMemo<DocItemDef[]>(() => {
    const base: DocItemDef[] = [
      { docType: 'AADHAAR_OR_NATIONAL_ID', label: 'Citizenship / Aadhaar / National ID', required: true },
      { docType: 'PAN_CARD', label: 'PAN Card (Tax / TDS Compliance)', required: false },
      { docType: 'ADDRESS_PROOF', label: 'Address Verification Proof', required: true },
      { docType: 'CANCELLED_CHEQUE', label: 'Cancelled Cheque / Bank Passbook', required: true },
      { docType: 'VEHICLE_PHOTO', label: 'Clear Vehicle Photograph', required: true },
    ];
    if (requiresMotorized) {
      base.push(
        { docType: 'DRIVING_LICENCE', label: 'Valid Driving Licence', required: true },
        { docType: 'VEHICLE_RC', label: 'Vehicle RC / Bluebook', required: true },
        { docType: 'VEHICLE_INSURANCE', label: 'Vehicle Insurance Certificate', required: true },
        { docType: 'POLLUTION_CERTIFICATE', label: 'Pollution / Emission Certificate', required: false },
      );
    }
    return base;
  }, [requiresMotorized]);

  const handleUploadDoc = async (docType: string, source: 'camera' | 'gallery') => {
    try {
      const file = await pickImageAsset(source);
      if (!file) return;
      setUploadingKey(docType);
      const uploaded = await uploadPrivateKycDocument(docType, file);
      setUploadedDocs((prev) => ({
        ...prev,
        [docType]: {
          cloudinaryPublicId: uploaded.publicId,
          originalFileName: uploaded.originalFileName,
          status: 'SUBMITTED',
        },
      }));
    } catch (err) {
      Alert.alert('Private Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async () => {
    if (!nationalId.trim()) {
      Alert.alert('ID Number Required', 'Please enter your Aadhaar / National ID number.');
      return;
    }

    const missingRequired = docDefinitions.filter(
      (d) => d.required && !uploadedDocs[d.docType]?.cloudinaryPublicId,
    );
    if (missingRequired.length > 0) {
      Alert.alert(
        'Missing Required Documents',
        `Please upload: ${missingRequired.map((d) => d.label).join(', ')}`,
      );
      return;
    }

    try {
      await submitStep({
        step: 3,
        identityInfo: {
          aadhaarOrNationalId: nationalId.trim(),
          panNumber: panNumber.trim() || undefined,
        },
        documents: Object.entries(uploadedDocs).map(([docType, meta]) => ({
          docType,
          cloudinaryPublicId: meta.cloudinaryPublicId,
          originalFileName: meta.originalFileName,
        })),
      }).unwrap();
      router.push('/onboarding/bank-details');
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Step 3 · KYC Documents"
        subtitle="Encrypted private storage · Reviewed by Super Admin"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <Text style={styles.label}>Aadhaar / Citizenship / National ID Number *</Text>
          <TextInput
            value={nationalId}
            onChangeText={setNationalId}
            placeholder="Enter ID number"
            style={styles.input}
          />
          <Text style={styles.label}>PAN Number (Optional / Recommended)</Text>
          <TextInput
            value={panNumber}
            onChangeText={setPanNumber}
            placeholder="9-digit or 10-char PAN"
            autoCapitalize="characters"
            style={styles.input}
          />
        </SectionCard>

        <View style={styles.docList}>
          {docDefinitions.map((doc) => {
            const uploaded = uploadedDocs[doc.docType];
            const remoteMatch = profile?.application?.documents?.find(
              (x) => x.docType === doc.docType,
            );
            const busy = uploadingKey === doc.docType;

            return (
              <SectionCard key={doc.docType}>
                <View style={styles.docHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.docTitle}>
                      {doc.label} {doc.required ? '*' : ''}
                    </Text>
                    {remoteMatch?.rejectionReason ? (
                      <Text style={styles.rejectReason}>
                        Admin note: {remoteMatch.rejectionReason}
                      </Text>
                    ) : null}
                  </View>
                  <StatusPill label={remoteMatch?.status || uploaded?.status || 'NOT_SUBMITTED'} />
                </View>

                <View style={styles.uploadRow}>
                  <Pressable
                    disabled={busy}
                    onPress={() => void handleUploadDoc(doc.docType, 'camera')}
                    style={styles.actionBtn}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color={SHOPIXO_COLORS.brandNavy} />
                    ) : (
                      <>
                        <Camera size={16} color={SHOPIXO_COLORS.brandNavy} />
                        <Text style={styles.actionText}>Capture Photo</Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    disabled={busy}
                    onPress={() => void handleUploadDoc(doc.docType, 'gallery')}
                    style={styles.actionBtn}
                  >
                    <Upload size={16} color={SHOPIXO_COLORS.brandNavy} />
                    <Text style={styles.actionText}>Select File</Text>
                  </Pressable>
                  {uploaded ? (
                    <CheckCircle size={20} color={SHOPIXO_COLORS.dutyOnline} />
                  ) : null}
                </View>
              </SectionCard>
            );
          })}
        </View>

        <PrimaryButton
          title="Save & Add Bank Account"
          onPress={handleSave}
          loading={isLoading}
          style={{ marginTop: SPACING.xl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.sm,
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
  docList: { gap: SPACING.md },
  docHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  docTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  rejectReason: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.danger, marginTop: 4 },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  actionText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
});
