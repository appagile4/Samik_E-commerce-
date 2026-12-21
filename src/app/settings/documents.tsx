import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function DocumentsSettingsScreen() {
  const router = useRouter();
  const { data: profile } = useGetProfileQuery();
  const docs = profile?.application?.documents ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="KYC & Vehicle Documents"
        subtitle="Private signed verification records"
        dark
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        {docs.length === 0 ? (
          <SectionCard>
            <Text style={styles.empty}>No documents uploaded yet.</Text>
          </SectionCard>
        ) : (
          <View style={{ gap: SPACING.sm }}>
            {docs.map((doc) => (
              <SectionCard key={doc.docType}>
                <View style={styles.row}>
                  <Text style={styles.docName}>{doc.docType.replace(/_/g, ' ')}</Text>
                  <StatusPill label={doc.status || 'SUBMITTED'} />
                </View>
                {doc.rejectionReason ? (
                  <Text style={styles.reject}>Reason: {doc.rejectionReason}</Text>
                ) : null}
              </SectionCard>
            ))}
          </View>
        )}

        <PrimaryButton
          title="Upload or Replace Documents"
          variant="secondary"
          onPress={() => router.push('/onboarding/document-upload')}
          style={{ marginTop: SPACING.xl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  docName: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  reject: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.danger, marginTop: 4 },
  empty: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
});
