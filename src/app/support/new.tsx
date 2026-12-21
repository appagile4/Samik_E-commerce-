import { useRouter } from 'expo-router';
import { Paperclip } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import { useCreateSupportTicketMutation } from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

const CATEGORIES = [
  'KYC_VERIFICATION',
  'ORDER_ASSIGNMENT',
  'PAYOUT_WALLET',
  'COD_DISPUTE',
  'PENALTY_DISPUTE',
  'APP_ISSUE',
] as const;

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

export default function NewSupportTicketScreen() {
  const router = useRouter();
  const [createTicket, { isLoading }] = useCreateSupportTicketMutation();

  const [category, setCategory] = useState<string>('ORDER_ASSIGNMENT');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [relatedOrderId, setRelatedOrderId] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const handleAddAttachment = async () => {
    try {
      const file = await pickImageAsset('gallery');
      if (!file) return;
      setUploading(true);
      const uploaded = await uploadSupportOrProofMedia(file);
      setAttachments((prev) => [...prev, uploaded.secureUrl]);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!subject.trim() || !description.trim()) {
      Alert.alert('Required Fields', 'Enter ticket subject and clear issue description.');
      return;
    }

    try {
      const created = await createTicket({
        subject: subject.trim(),
        category,
        priority,
        description: description.trim(),
        relatedOrderId: relatedOrderId.trim() || undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      }).unwrap();

      Alert.alert('Ticket Created', 'Assigned to Delivery Partner Support department.');
      router.replace(`/support/${created._id}` as never);
    } catch (err) {
      Alert.alert('Creation Failed', extractApiErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="New Support Ticket"
        subtitle="Routed strictly to Delivery Support"
        dark
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <SectionCard>
          <Text style={styles.label}>Issue Category</Text>
          <View style={styles.wrapRow}>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={[styles.chip, category === c && styles.chipActive]}
              >
                <Text style={[styles.chipText, category === c && { color: SHOPIXO_COLORS.white }]}>
                  {c.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Priority</Text>
          <View style={styles.row}>
            {PRIORITIES.map((p) => (
              <Pressable
                key={p}
                onPress={() => setPriority(p)}
                style={[styles.prioChip, priority === p && styles.chipActive]}
              >
                <Text style={[styles.chipText, priority === p && { color: SHOPIXO_COLORS.white }]}>
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Subject *</Text>
          <TextInput
            value={subject}
            onChangeText={setSubject}
            placeholder="Brief summary of the issue"
            style={styles.input}
          />

          <Text style={styles.label}>Related Order / Suborder ID (Optional)</Text>
          <TextInput
            value={relatedOrderId}
            onChangeText={setRelatedOrderId}
            placeholder="e.g. ORD-..."
            style={styles.input}
          />

          <Text style={styles.label}>Detailed Description *</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Provide exact details, timings, or payout reference..."
            multiline
            style={styles.textArea}
          />

          <Pressable
            disabled={uploading}
            onPress={() => void handleAddAttachment()}
            style={styles.attachBtn}
          >
            <Paperclip size={16} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.attachText}>
              {uploading
                ? 'Uploading attachment...'
                : `Attach Screenshot / Receipt (${attachments.length})`}
            </Text>
          </Pressable>

          <PrimaryButton
            title="Submit Support Ticket"
            variant="success"
            loading={isLoading}
            onPress={() => void handleSubmit()}
            style={{ marginTop: SPACING.xl }}
          />
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  row: { flexDirection: 'row', gap: SPACING.xs + 2 },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADIUS.pill,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
  },
  prioChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  chipText: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textSecondary },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
  },
  textArea: {
    minHeight: 110,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    padding: SPACING.md,
    textAlignVertical: 'top',
    ...TYPOGRAPHY.bodyRegular,
  },
  attachBtn: {
    marginTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
  },
  attachText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
});
