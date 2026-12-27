import { useRouter } from 'expo-router';
import { Paperclip } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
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
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const [createTicket, { isLoading }] = useCreateSupportTicketMutation();

  const [category, setCategory] = useState<string>('ORDER_ASSIGNMENT');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [relatedOrderId, setRelatedOrderId] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const handleAddAttachment = useCallback(async () => {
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
  }, []);

  const handleSubmit = useCallback(async () => {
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
  }, [attachments, category, createTicket, description, priority, relatedOrderId, router, subject]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="New Support Ticket"
        subtitle="Routed strictly to Delivery Support"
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
          <SectionCard>
            <Text style={[typography.caption, { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs }]}>
              Issue Category
            </Text>
            <View style={[styles.wrapRow, { gap: spacing.xs + 2 }]}>
              {CATEGORIES.map((c) => {
                const active = category === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.chip,
                      {
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs + 3,
                        borderRadius: radius.pill,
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
                      {c.replace('_', ' ')}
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
              Priority
            </Text>
            <View style={[styles.row, { gap: spacing.xs + 2 }]}>
              {PRIORITIES.map((p) => {
                const active = priority === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setPriority(p)}
                    style={[
                      styles.prioChip,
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
                      {p}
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
              Subject *
            </Text>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder="Brief summary of the issue"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                typography.bodyRegular,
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
              Related Order / Suborder ID (Optional)
            </Text>
            <TextInput
              value={relatedOrderId}
              onChangeText={setRelatedOrderId}
              placeholder="e.g. ORD-..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                typography.bodyRegular,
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
              Detailed Description *
            </Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Provide exact details, timings, or payout reference..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.textArea,
                typography.bodyRegular,
                {
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  padding: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Pressable
              disabled={uploading}
              onPress={handleAddAttachment}
              style={[
                styles.attachBtn,
                {
                  marginTop: spacing.md,
                  borderRadius: radius.md,
                  backgroundColor: colors.brandSky,
                },
              ]}
            >
              <Paperclip size={16} color={colors.brandRoyal} />
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                {uploading
                  ? 'Uploading attachment...'
                  : `Attach Screenshot / Receipt (${attachments.length})`}
              </Text>
            </Pressable>

            <PrimaryButton
              title="Submit Support Ticket"
              variant="success"
              loading={isLoading}
              onPress={handleSubmit}
              style={{ marginTop: spacing.xl }}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row' },
  chip: { borderWidth: 1 },
  prioChip: { flex: 1, alignItems: 'center', borderWidth: 1 },
  input: { height: 46, borderWidth: 1 },
  textArea: { minHeight: 110, borderWidth: 1, textAlignVertical: 'top' },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
  },
});
