import { router, useLocalSearchParams } from 'expo-router';
import { Briefcase, Check, Edit3, Home as HomeIcon, MapPin, Plus, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import {
  useDeleteAddressMutation,
  useGetAddressesQuery,
  useSetDefaultAddressMutation,
} from '@/features/addresses/addressApi';
import { setSelectedAddressId } from '@/features/customer/customerSlice';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function SavedAddressesScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ mode?: string }>();
  const selectMode = params.mode === 'select';
  const activeAddressId = useAppSelector((s) => s.customer.selectedAddressId);

  const addressesQuery = useGetAddressesQuery();
  const [setDefault, { isLoading: settingDefault }] = useSetDefaultAddressMutation();
  const [deleteAddr, { isLoading: deleting }] = useDeleteAddressMutation();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const handleSelectAddress = (id: string) => {
    dispatch(setSelectedAddressId(id));
    showToast('Delivery address selected.', 'success');
    if (selectMode) {
      router.back();
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      await setDefault(id).unwrap();
      dispatch(setSelectedAddressId(id));
      showToast('Default delivery address updated.', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not update default address.'), 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteId) return;
    try {
      await deleteAddr(pendingDeleteId).unwrap();
      if (activeAddressId === pendingDeleteId) {
        dispatch(setSelectedAddressId(null));
      }
      setPendingDeleteId(null);
      showToast('Address deleted.', 'info');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not delete address.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Saved Addresses"
        subtitle="Manage home, office & delivery instructions"
        rightAction={
          <ShopixoButton
            title="Add New"
            size="sm"
            variant="soft"
            icon={<Plus size={14} color={colors.primary} />}
            onPress={() => router.push('/addresses/form')}
          />
        }
      />

      {addressesQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : addressesQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(addressesQuery.error)}
            onRetry={() => void addressesQuery.refetch()}
          />
        </View>
      ) : (addressesQuery.data || []).length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<MapPin size={26} color={colors.primary} />}
            title="No saved addresses yet"
            message="Add your delivery address across Nepal for faster checkout and shipping fee accuracy."
            actionLabel="Add Delivery Address"
            onAction={() => router.push('/addresses/form')}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {(addressesQuery.data || []).map((addr) => {
            const isSelected = activeAddressId === addr._id || (!activeAddressId && addr.isDefault);
            const Icon =
              addr.label === 'HOME'
                ? HomeIcon
                : addr.label === 'OFFICE'
                  ? Briefcase
                  : MapPin;

            return (
              <Pressable
                key={addr._id}
                onPress={() => handleSelectAddress(addr._id)}
                style={[
                  styles.card,
                  shadows.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 1.6 : 1,
                    borderRadius: radii.lg,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.labelRow}>
                    <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }]}>
                      <Icon size={16} color={colors.primary} />
                    </View>
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>
                      {addr.fullName}
                    </Text>
                    <BadgePill label={addr.label} tone="neutral" />
                    {addr.isDefault ? <BadgePill label="Default" tone="success" /> : null}
                  </View>
                  {isSelected ? <Check size={18} color={colors.primary} /> : null}
                </View>

                <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {addr.houseNumber ? `${addr.houseNumber}, ` : ''}
                  {addr.street}, Ward {addr.wardNumber}, {addr.municipality}, {addr.district},{' '}
                  {addr.province} Province
                </Text>
                {addr.landmark ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Landmark: {addr.landmark}
                  </Text>
                ) : null}
                <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '700' }}>
                  Phone: {addr.phone}
                </Text>

                <View style={[styles.actionsRow, { borderTopColor: colors.border }]}>
                  {!addr.isDefault ? (
                    <Pressable
                      onPress={() => void handleSetDefault(addr._id)}
                      disabled={settingDefault}
                      hitSlop={6}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '800' }}>
                        Set Default
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={{ color: colors.success, fontSize: 12, fontWeight: '700' }}>
                      Primary Address
                    </Text>
                  )}

                  <View style={styles.rightBtns}>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/addresses/form', params: { id: addr._id } })
                      }
                      style={styles.miniBtn}
                      hitSlop={6}
                    >
                      <Edit3 size={14} color={colors.textSecondary} />
                      <Text style={{ color: colors.textSecondary, fontSize: 12.5, fontWeight: '700' }}>
                        Edit
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPendingDeleteId(addr._id)}
                      style={styles.miniBtn}
                      hitSlop={6}
                    >
                      <Trash2 size={14} color={colors.danger} />
                      <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '700' }}>
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Modal
        visible={Boolean(pendingDeleteId)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDeleteId(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.modalBox, { backgroundColor: colors.surface, borderRadius: radii.lg }]}
          >
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>
              Delete Address?
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
              This address will be removed from your saved delivery locations.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <ShopixoButton
                title="Cancel"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setPendingDeleteId(null)}
              />
              <ShopixoButton
                title="Delete"
                variant="danger"
                loading={deleting}
                style={{ flex: 1 }}
                onPress={() => void confirmDelete()}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { padding: 14, gap: 8 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1 },
  iconCircle: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 4,
  },
  rightBtns: { flexDirection: 'row', gap: 16 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.54)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalBox: { width: '100%', maxWidth: 360, padding: 20, gap: 14 },
});
