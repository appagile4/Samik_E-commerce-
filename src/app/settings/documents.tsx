import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useGetProfileQuery } from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';

export default function DocumentsSettingsScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data: profile } = useGetProfileQuery();
  const docs = profile?.application?.documents ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="KYC & Vehicle Documents"
        subtitle="Private signed verification records"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          {docs.length === 0 ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                No documents uploaded yet.
              </Text>
            </SectionCard>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {docs.map((doc) => (
                <SectionCard key={doc.docType}>
                  <View style={styles.row}>
                    <Text
                      style={[
                        typography.body,
                        { fontWeight: '700', color: colors.textPrimary, flex: 1 },
                      ]}
                    >
                      {doc.docType.replace(/_/g, ' ')}
                    </Text>
                    <StatusPill label={doc.status || 'SUBMITTED'} />
                  </View>
                  {doc.rejectionReason ? (
                    <Text style={[typography.caption, { color: colors.danger, marginTop: 4 }]}>
                      Reason: {doc.rejectionReason}
                    </Text>
                  ) : null}
                </SectionCard>
              ))}
            </View>
          )}

          <PrimaryButton
            title="Upload or Replace Documents"
            variant="secondary"
            onPress={() => router.push('/onboarding/document-upload')}
            style={{ marginTop: spacing.xl }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
