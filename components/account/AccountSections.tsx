'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Edit3,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import {
  formatAddressTypeLabel,
  SimpleDeliveryAddressFields,
  type SimpleAddressFormValue,
} from '@/components/address/SimpleDeliveryAddressFields';
import {
  formatPaymentSummary,
  formatShortOrderDate,
  getOrderStatusMeta,
  getSuborderStatusMeta,
  OrderStatusTracker,
} from '@/components/orders/OrderStatusTracker';
import type { AuthUser, CustomerAddress } from '@/lib/types';
import {
  formatNpr,
  normalizeCustomerPhoneInput,
  resolveDeliveryHubFromPinCode,
  validateCustomerProfileForm,
  type CustomerProfileFieldErrors,
  type CustomerProfileFormInput,
} from '@/lib/utils';
import { useWishlist } from '@/lib/wishlist';

export interface CustomerProfileData {
  _id?: string;
  userId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  avatarUrl?: string | null;
  preferredLanguage?: 'en' | 'ne';
  preferredCurrency?: string;
  deletionRequested?: boolean;
  updatedAt?: string;
}

export interface OrderRecordItem {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  finalPayableAmount: string;
  createdAt: string;
  suborders: Array<{
    id: string;
    suborderNumber: string;
    vendorId: string;
    status: string;
    payableAmount: string;
    distanceKm: string;
    createdAt?: string | null;
    acceptedAt?: string | null;
    readyForPickupAt?: string | null;
    dispatchedAt?: string | null;
    deliveredAt?: string | null;
    items: Array<{ id: string; productTitle: string; variantLabel: string; quantity: number }>;
  }>;
}

export function ProfileEditorSection({
  user,
  profile,
  onSaved,
}: {
  user: AuthUser;
  profile?: CustomerProfileData;
  onSaved: () => Promise<void>;
}) {
  const { updateUser } = useAppContext();
  const initialGender: CustomerProfileFormInput['gender'] =
    profile?.gender || 'PREFER_NOT_TO_SAY';
  const initialLanguage: CustomerProfileFormInput['preferredLanguage'] =
    profile?.preferredLanguage || 'en';

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName || user.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || user.phone || '');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY'>(
    initialGender as 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY',
  );
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'ne'>(
    initialLanguage as 'en' | 'ne',
  );
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [fieldErrors, setFieldErrors] = useState<CustomerProfileFieldErrors>({});
  const [touched, setTouched] = useState<
    Partial<Record<keyof CustomerProfileFieldErrors, boolean>>
  >({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const validateSingleField = (
    field: keyof CustomerProfileFieldErrors,
    nextValues: CustomerProfileFormInput,
  ) => {
    const allErrors = validateCustomerProfileForm(nextValues);
    setFieldErrors((prev) => ({
      ...prev,
      [field]: allErrors[field],
    }));
  };

  const getCurrentFormValues = (
    overrides?: Partial<CustomerProfileFormInput>,
  ): CustomerProfileFormInput => ({
    fullName,
    phone,
    gender,
    preferredLanguage,
    avatarUrl,
    ...overrides,
  });

  const handleFieldBlur = (field: keyof CustomerProfileFieldErrors) => {
    if (!editing) return;
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateSingleField(field, getCurrentFormValues());
  };

  const handleCancelEdit = () => {
    setFullName(profile?.fullName || user.fullName || '');
    setPhone(profile?.phone || user.phone || '');
    setGender(profile?.gender || 'PREFER_NOT_TO_SAY');
    setPreferredLanguage(profile?.preferredLanguage || 'en');
    setAvatarUrl(profile?.avatarUrl || '');
    setFieldErrors({});
    setTouched({});
    setMsg(null);
    setEditing(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const currentValues = getCurrentFormValues();
    setTouched({
      fullName: true,
      phone: true,
      gender: true,
      preferredLanguage: true,
      avatarUrl: true,
    });

    const validationErrors = validateCustomerProfileForm(currentValues);
    setFieldErrors(validationErrors);
    if (Object.values(validationErrors).some(Boolean)) {
      setMsg({
        type: 'err',
        text: 'Please fix the highlighted profile fields before saving.',
      });
      return;
    }

    setBusy(true);
    try {
      const normalizedPhone = normalizeCustomerPhoneInput(phone);
      const payload: Record<string, unknown> = {
        fullName: fullName.trim(),
        gender,
        preferredLanguage,
      };
      if (normalizedPhone) payload.phone = normalizedPhone;
      if (avatarUrl.trim()) payload.avatarUrl = avatarUrl.trim();

      const updated = await apiRequest<CustomerProfileData>('/users/me', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setPhone(updated.phone ?? normalizedPhone);
      setFullName(updated.fullName || fullName.trim());
      updateUser({
        fullName: updated.fullName || fullName.trim(),
        phone: updated.phone ?? (normalizedPhone || null),
      });
      await onSaved();
      setFieldErrors({});
      setTouched({});
      setEditing(false);
      setMsg({ type: 'ok', text: 'Profile information updated cleanly.' });
    } catch (err) {
      if (err instanceof ApiClientError && Array.isArray(err.errors) && err.errors.length > 0) {
        const mapped: CustomerProfileFieldErrors = {};
        for (const item of err.errors) {
          if (item && typeof item === 'object' && 'field' in item && 'constraints' in item) {
            const f = String((item as { field?: unknown }).field || '');
            const c = (item as { constraints?: unknown }).constraints;
            const firstMsg = Array.isArray(c) && typeof c[0] === 'string' ? c[0] : '';
            if (
              firstMsg &&
              (f === 'fullName' ||
                f === 'phone' ||
                f === 'gender' ||
                f === 'preferredLanguage' ||
                f === 'avatarUrl')
            ) {
              mapped[f] = firstMsg;
            }
          }
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...mapped }));
        }
      }
      setMsg({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Personal Information"
        subtitle="Manage your Samik Shopping name, contact number, gender, and preferences"
        action={
          !editing ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setMsg(null);
                setEditing(true);
              }}
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit Profile
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={handleCancelEdit}>
              <X className="h-3.5 w-3.5" /> Cancel
            </Button>
          )
        }
      />
      <CardBody className="space-y-5">
        {msg && (
          <div
            role={msg.type === 'err' ? 'alert' : 'status'}
            className={`rounded-md border px-4 py-2.5 text-xs font-semibold ${
              msg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSave} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              name="fullName"
              label="Full Name"
              value={fullName}
              maxLength={80}
              aria-invalid={Boolean(fieldErrors.fullName)}
              error={fieldErrors.fullName}
              hint={editing ? '2–80 characters (letters and spaces)' : undefined}
              onBlur={() => handleFieldBlur('fullName')}
              onChange={(e) => {
                const next = e.target.value;
                setFullName(next);
                if (touched.fullName || fieldErrors.fullName) {
                  validateSingleField('fullName', getCurrentFormValues({ fullName: next }));
                }
              }}
              disabled={!editing}
              required
            />
            <Input
              name="phone"
              type="tel"
              label="Mobile Number (with country code)"
              value={phone}
              maxLength={20}
              aria-invalid={Boolean(fieldErrors.phone)}
              error={fieldErrors.phone}
              hint={
                editing
                  ? 'Optional. Format: +9779801234567 or 9801234567'
                  : undefined
              }
              onBlur={() => handleFieldBlur('phone')}
              onChange={(e) => {
                const next = e.target.value;
                setPhone(next);
                if (touched.phone || fieldErrors.phone) {
                  validateSingleField('phone', getCurrentFormValues({ phone: next }));
                }
              }}
              placeholder="+9779801234567"
              disabled={!editing}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Email Address (Primary)
              </label>
              <div className="flex h-10 items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[#F8FAFC] px-3 text-sm text-[var(--ink-primary)]">
                <span className="truncate">{user.email}</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-preferred-language"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
              >
                Preferred Language
              </label>
              <select
                id="profile-preferred-language"
                value={preferredLanguage}
                aria-invalid={Boolean(fieldErrors.preferredLanguage)}
                onChange={(e) => {
                  const next = e.target.value as 'en' | 'ne';
                  setPreferredLanguage(next);
                  if (touched.preferredLanguage || fieldErrors.preferredLanguage) {
                    validateSingleField(
                      'preferredLanguage',
                      getCurrentFormValues({ preferredLanguage: next }),
                    );
                  }
                }}
                disabled={!editing}
                className={`h-10 w-full rounded-md border bg-white px-3 text-sm disabled:bg-[#F8FAFC] ${
                  fieldErrors.preferredLanguage
                    ? 'border-[#b91c1c]'
                    : 'border-[var(--border-hairline)]'
                }`}
              >
                <option value="en">English</option>
                <option value="ne">Nepali</option>
              </select>
              {fieldErrors.preferredLanguage && (
                <p className="text-xs font-medium text-[#b91c1c]">
                  {fieldErrors.preferredLanguage}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Your Gender
            </label>
            <div className="flex flex-wrap gap-3 text-xs">
              {(
                [
                  { value: 'MALE', label: 'Male' },
                  { value: 'FEMALE', label: 'Female' },
                  { value: 'OTHER', label: 'Other' },
                  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer ${
                    gender === opt.value
                      ? 'border-[#0049C9] bg-[#E8F0FE]/60 font-semibold text-[#0049C9]'
                      : 'border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)]'
                  } ${!editing ? 'opacity-80 pointer-events-none' : ''}`}
                >
                  <input
                    type="radio"
                    name="gender"
                    value={opt.value}
                    checked={gender === opt.value}
                    onChange={() => {
                      setGender(opt.value);
                      if (touched.gender || fieldErrors.gender) {
                        validateSingleField('gender', getCurrentFormValues({ gender: opt.value }));
                      }
                    }}
                    disabled={!editing}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            {fieldErrors.gender && (
              <p className="text-xs font-medium text-[#b91c1c]">{fieldErrors.gender}</p>
            )}
          </div>

          {editing && (
            <div className="space-y-1.5">
              <ImageUploadField
                label="Profile Photo (Optional)"
                value={avatarUrl}
                onChange={(nextUrl) => {
                  setAvatarUrl(nextUrl);
                  if (touched.avatarUrl || fieldErrors.avatarUrl) {
                    validateSingleField('avatarUrl', getCurrentFormValues({ avatarUrl: nextUrl }));
                  }
                }}
                subFolder="avatars"
                previewShape="square"
                hint="Upload JPG, PNG, or WebP profile photo (max 10 MB)"
              />
              {fieldErrors.avatarUrl && (
                <p className="text-xs font-medium text-[#b91c1c]">{fieldErrors.avatarUrl}</p>
              )}
            </div>
          )}

          {editing && (
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={handleCancelEdit}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save Profile Changes
              </Button>
            </div>
          )}
        </form>
      </CardBody>
    </Card>
  );
}

export function AccountOrdersSection({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PLACED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'>('ALL');
  const [returnTarget, setReturnTarget] = useState<{ suborderId: string; amount: string } | null>(
    null,
  );
  const [returnReason, setReturnReason] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['orders', userId],
    queryFn: () => apiRequest<OrderRecordItem[]>('/orders/my'),
    retry: false,
  });

  const allOrders = ordersQuery.data ?? [];
  const filteredOrders =
    statusFilter === 'ALL'
      ? allOrders
      : allOrders.filter((o) => {
          if (statusFilter === 'SHIPPED') {
            return o.suborders.some((s) =>
              ['READY_FOR_PICKUP', 'DISPATCHED'].includes(s.status),
            );
          }
          return o.status === statusFilter || o.suborders.some((s) => s.status === statusFilter);
        });

  return (
    <Card>
      <CardHeader
        title="My Orders"
        subtitle="Track shipping progress, cancel eligible orders, or request a return"
        action={
          <Link href="/orders" className="text-xs font-semibold text-[#0049C9] hover:underline">
            Full Orders View ↗
          </Link>
        }
      />
      <CardBody className="space-y-4">
        {actionMsg && (
          <div
            className={`rounded-md border px-3 py-2 text-xs font-semibold ${
              actionMsg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {actionMsg.text}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'ALL', label: 'All Orders' },
              { key: 'PLACED', label: 'Placed' },
              { key: 'SHIPPED', label: 'Shipped & Out for Delivery' },
              { key: 'DELIVERED', label: 'Delivered' },
              { key: 'CANCELLED', label: 'Cancelled' },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={statusFilter === tab.key ? 'primary' : 'outline'}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {ordersQuery.isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : ordersQuery.isError ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900 space-y-2">
            <p className="font-bold">Unable to load your orders right now</p>
            <p>Please check your connection and try again.</p>
            <div className="pt-1 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => void ordersQuery.refetch()}>
                Retry
              </Button>
              <Link href="/products">
                <Button size="sm">Browse Products</Button>
              </Link>
            </div>
          </div>
        ) : filteredOrders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No orders yet"
            description="You haven't placed any orders matching this filter yet."
            actionLabel="Start Shopping"
            actionHref="/products"
          />
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const orderMeta = getOrderStatusMeta(order.status);
              const placedDate = formatShortOrderDate(order.createdAt);
              return (
                <div
                  key={order.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-white overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] px-4 py-3 border-b border-[var(--border-hairline)]">
                    <div className="text-xs">
                      <span className="font-bold text-[#0F172A]">Order #{order.orderNumber}</span>
                      <span className="ml-2 text-[var(--ink-muted)]">
                        {placedDate ? `Placed on ${placedDate} · ` : ''}
                        {formatPaymentSummary(order.paymentMethod, order.paymentStatus)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={orderMeta.tone}>{orderMeta.label}</Badge>
                      <span className="text-sm font-bold tabular-nums">
                        {formatNpr(order.finalPayableAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--border-hairline)]">
                    {order.suborders.map((sub, subIdx) => {
                      const subMeta = getSuborderStatusMeta(sub.status);
                      return (
                        <div key={sub.id} className="space-y-2.5 px-4 py-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-[#0F172A]">
                                  {order.suborders.length > 1
                                    ? `Package ${subIdx + 1} of ${order.suborders.length}`
                                    : 'Delivery Progress'}
                                </span>
                                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                                  #{sub.suborderNumber}
                                </span>
                                <Badge tone={subMeta.tone}>{subMeta.label}</Badge>
                              </div>
                              <p className="mt-1 text-[var(--ink-secondary)]">
                                {sub.items.map((i) => `${i.productTitle} x${i.quantity}`).join(', ')}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="font-bold tabular-nums">{formatNpr(sub.payableAmount)}</span>
                              {['PLACED', 'ACCEPTED', 'PROCESSING'].includes(sub.status) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={actionBusy === sub.id}
                                  onClick={async () => {
                                    setActionBusy(sub.id);
                                    setActionMsg(null);
                                    try {
                                      await apiRequest(`/orders/${order.id}/cancel`, {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          suborderId: sub.id,
                                          reason: 'Cancelled by customer',
                                        }),
                                      });
                                      await queryClient.invalidateQueries({ queryKey: ['orders'] });
                                      setActionMsg({
                                        type: 'ok',
                                        text: `Your order #${sub.suborderNumber} has been cancelled.`,
                                      });
                                    } catch (err) {
                                      setActionMsg({
                                        type: 'err',
                                        text: err instanceof ApiClientError ? err.message : 'Unable to cancel order',
                                      });
                                    } finally {
                                      setActionBusy(null);
                                    }
                                  }}
                                >
                                  Cancel Order
                                </Button>
                              )}
                              {sub.status === 'DELIVERED' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setReturnTarget({ suborderId: sub.id, amount: sub.payableAmount })
                                  }
                                >
                                  Return
                                </Button>
                              )}
                            </div>
                          </div>

                          <OrderStatusTracker
                            compact
                            status={sub.status}
                            timestamps={{
                              createdAt: sub.createdAt ?? order.createdAt,
                              acceptedAt: sub.acceptedAt,
                              readyForPickupAt: sub.readyForPickupAt,
                              dispatchedAt: sub.dispatchedAt,
                              deliveredAt: sub.deliveredAt,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Modal
          open={Boolean(returnTarget)}
          onClose={() => setReturnTarget(null)}
          title="Request Item Return"
        >
          <div className="space-y-4">
            <textarea
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              rows={3}
              placeholder="Explain why you want to return this item..."
              className="w-full rounded-md border border-[var(--border-hairline)] p-3 text-sm"
            />
            <Button
              fullWidth
              loading={actionBusy === 'return'}
              onClick={async () => {
                if (!returnTarget) return;
                setActionBusy('return');
                setActionMsg(null);
                try {
                  await apiRequest('/returns', {
                    method: 'POST',
                    body: JSON.stringify({
                      suborderId: returnTarget.suborderId,
                      quantity: 1,
                      reason: returnReason || 'Customer return request',
                      refundPreference: 'ORIGINAL_METHOD',
                      requestedAmount: Number(returnTarget.amount),
                    }),
                  });
                  setReturnTarget(null);
                  setReturnReason('');
                  await queryClient.invalidateQueries({ queryKey: ['orders'] });
                  setActionMsg({ type: 'ok', text: 'Return request submitted.' });
                } catch (err) {
                  setActionMsg({
                    type: 'err',
                    text: err instanceof ApiClientError ? err.message : 'Unable to submit return request',
                  });
                } finally {
                  setActionBusy(null);
                }
              }}
            >
              Submit Return Request
            </Button>
          </div>
        </Modal>
      </CardBody>
    </Card>
  );
}

export function AccountAddressesSection({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient();
  const { deliveryZone } = useAppContext();
  const [showAddForm, setShowAddForm] = useState(false);
  const [addressForm, setAddressForm] = useState<SimpleAddressFormValue>({
    fullName: user.fullName || '',
    phone: user.phone || '',
    street: '',
    pinCode: '',
    landmark: '',
    addressType: 'HOME',
  });
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addressesQuery = useQuery({
    queryKey: ['addresses', user.id],
    queryFn: () => apiRequest<CustomerAddress[]>('/addresses'),
  });

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const hub = resolveDeliveryHubFromPinCode(addressForm.pinCode, deliveryZone);
      await apiRequest('/addresses', {
        method: 'POST',
        body: JSON.stringify({
          fullName: addressForm.fullName.trim(),
          phone: addressForm.phone.trim(),
          street: addressForm.street.trim(),
          pinCode: addressForm.pinCode.trim(),
          landmark: addressForm.landmark.trim() || undefined,
          label: addressForm.addressType,
          addressType: addressForm.addressType,
          province: hub.province,
          district: hub.district,
          municipality: `PIN ${addressForm.pinCode.trim()}`,
          wardNumber: 1,
          latitude: hub.lat,
          longitude: hub.lng,
          isDefault,
        }),
      });
      setAddressForm((prev) => ({
        ...prev,
        street: '',
        pinCode: '',
        landmark: '',
        addressType: 'HOME',
      }));
      setShowAddForm(false);
      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to save address');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Manage Delivery Addresses"
        subtitle="Saved delivery addresses used at Samik Shopping Checkout"
        action={
          <Button size="sm" onClick={() => setShowAddForm((v) => !v)}>
            <Plus className="h-3.5 w-3.5" /> {showAddForm ? 'Close Form' : 'Add New Address'}
          </Button>
        }
      />
      <CardBody className="space-y-4">
        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {showAddForm && (
          <form
            onSubmit={handleCreateAddress}
            className="grid gap-3 rounded-lg border border-[#BED4FA] bg-[#E8F0FE]/40 p-4 sm:grid-cols-2"
          >
            <SimpleDeliveryAddressFields
              value={addressForm}
              onChange={(patch) => setAddressForm((prev) => ({ ...prev, ...patch }))}
            />
            <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
              Set as default delivery address
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                Save Address
              </Button>
            </div>
          </form>
        )}

        {addressesQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : !(addressesQuery.data?.length) ? (
          <EmptyState
            icon={MapPin}
            title="No saved addresses yet"
            description="Add a delivery address for faster checkout."
          />
        ) : (
          <div className="space-y-3">
            {addressesQuery.data.map((a) => (
              <div
                key={a._id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-white p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">{formatAddressTypeLabel(a.label || a.addressType)}</Badge>
                    <span className="font-bold text-sm text-[#0F172A]">{a.fullName}</span>
                    <span className="font-mono text-[var(--ink-secondary)]">{a.phone}</span>
                    {a.isDefault && <Badge tone="emerald">Default</Badge>}
                  </div>
                  <p className="text-[var(--ink-secondary)]">
                    {a.street}
                    {a.pinCode ? ` · Pincode ${a.pinCode}` : ''}
                    {a.landmark ? ` (Near ${a.landmark})` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!a.isDefault && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await apiRequest(`/addresses/${a._id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isDefault: true }),
                        });
                        await queryClient.invalidateQueries({ queryKey: ['addresses'] });
                      }}
                    >
                      Set Default
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[#b91c1c]"
                    onClick={async () => {
                      await apiRequest(`/addresses/${a._id}`, { method: 'DELETE' });
                      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function AccountWishlistSection({ userId }: { userId: string }) {
  const { items, clearWishlist } = useWishlist(Boolean(userId));
  return (
    <Card>
      <CardHeader
        title="My Wishlist"
        subtitle={`${items.length} saved product(s)`}
        action={
          items.length > 0 ? (
            <Button size="sm" variant="outline" onClick={clearWishlist}>
              <Trash2 className="h-3.5 w-3.5" /> Clear Wishlist
            </Button>
          ) : undefined
        }
      />
      <CardBody>
        {items.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="Your wishlist is empty"
            description="Tap the heart icon on any product to bookmark it here."
            actionLabel="Explore Marketplace"
            actionHref="/products"
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {items.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

interface CustomerDeletionEligibility {
  eligible: boolean;
  activeSubordersCount: number;
  openReturnsCount: number;
  openReplacementsCount: number;
  blockers: string[];
  requiresPassword?: boolean;
}

export function AccountSecuritySection({
  onLogoutAll,
  onAccountDeleted,
}: {
  profile?: CustomerProfileData;
  onLogoutAll: () => Promise<void>;
  onProfileUpdated: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'SETUP' | 'CHANGE'>('CHANGE');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [checkingEligibility, setCheckingEligibility] = useState(false);
  const [eligibility, setEligibility] = useState<CustomerDeletionEligibility | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openDeleteModal = async () => {
    setDeleteError(null);
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteReason('');
    setEligibility(null);
    setDeleteModalOpen(true);
    setCheckingEligibility(true);
    try {
      const res = await apiRequest<CustomerDeletionEligibility>(
        '/auth/account/deletion-eligibility',
      );
      setEligibility(res);
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to check account deletion eligibility right now.',
      );
    } finally {
      setCheckingEligibility(false);
    }
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE in capital letters to confirm.');
      return;
    }
    if (eligibility?.requiresPassword && !deletePassword.trim()) {
      setDeleteError('Please enter your current password to confirm account deletion.');
      return;
    }

    setDeleteBusy(true);
    try {
      await apiRequest('/auth/account/delete', {
        method: 'POST',
        body: JSON.stringify({
          confirmationText: deleteConfirmText.trim(),
          ...(deletePassword.trim() ? { currentPassword: deletePassword } : {}),
          ...(deleteReason.trim() ? { reason: deleteReason.trim() } : {}),
        }),
      });
      setDeleteModalOpen(false);
      await onAccountDeleted();
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to delete your account right now. Please try again.',
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setFeedback({ type: 'err', text: 'Password and confirmation password do not match.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'SETUP') {
        await apiRequest('/auth/password/setup', {
          method: 'POST',
          body: JSON.stringify({ password, confirmPassword }),
        });
        setFeedback({ type: 'ok', text: 'Password created! You can now also sign in with email & password.' });
      } else {
        await apiRequest('/auth/password/change', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, password, confirmPassword }),
        });
        setFeedback({ type: 'ok', text: 'Password changed cleanly.' });
      }
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to update password',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Password Management"
          subtitle="Create a password (for Google OAuth logins) or update your current password"
          action={
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant={mode === 'CHANGE' ? 'primary' : 'outline'}
                onClick={() => setMode('CHANGE')}
              >
                Change Password
              </Button>
              <Button
                size="sm"
                variant={mode === 'SETUP' ? 'primary' : 'outline'}
                onClick={() => setMode('SETUP')}
              >
                Set Password (Google Users)
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-4">
          {feedback && (
            <div
              className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="grid gap-4 sm:grid-cols-2">
            {mode === 'CHANGE' && (
              <div className="sm:col-span-2">
                <Input
                  label="Current Password"
                  type="password"
                  enablePasswordToggle
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
            )}
            <Input
              label="New Password"
              type="password"
              enablePasswordToggle
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="8+ chars with uppercase, lowercase, digit & symbol"
              required
            />
            <Input
              label="Confirm New Password"
              type="password"
              enablePasswordToggle
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <div className="sm:col-span-2 flex justify-end">
              <Button type="submit" loading={busy}>
                <KeyRound className="h-4 w-4" />
                {mode === 'SETUP' ? 'Save Initial Password' : 'Update Password'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Account Controls"
          action={<ShieldCheck className="h-5 w-5 text-[#0049C9]" />}
        />
        <CardBody className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-[#0F172A]">Sign out across all devices</p>
            <p className="text-[var(--ink-muted)]">
              Revoke all active sessions across browsers immediately.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                setFeedback(null);
                try {
                  await onLogoutAll();
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text:
                      err instanceof ApiClientError
                        ? err.message
                        : 'Unable to sign out across all devices right now. Please try again.',
                  });
                }
              }}
            >
              <LogOut className="h-3.5 w-3.5" /> Logout All Devices
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => void openDeleteModal()}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Account
            </Button>
          </div>
        </CardBody>
      </Card>

      <Modal
        open={deleteModalOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteModalOpen(false);
        }}
        title="Delete Your Samik Account"
      >
        <form onSubmit={handleConfirmDeleteAccount} className="space-y-4 text-xs">
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 space-y-1.5">
            <p className="font-bold">This action cannot be undone.</p>
            <p className="leading-relaxed">
              Deleting your account permanently removes your saved delivery addresses, wishlist,
              cart, Google login link, and active sessions across all devices, and anonymizes your
              personal profile details. Completed invoice records remain anonymized for statutory
              compliance.
            </p>
          </div>

          {checkingEligibility ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <p className="text-[11px] text-[#64748B]">
                Checking active orders, returns, and exchanges...
              </p>
            </div>
          ) : eligibility && !eligibility.eligible ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1.5">
              <p className="font-bold">Account cannot be deleted yet</p>
              <ul className="list-disc pl-4 space-y-1">
                {eligibility.blockers.map((blocker, idx) => (
                  <li key={idx}>{blocker}</li>
                ))}
              </ul>
              <p className="pt-1 text-[11px]">
                Once your active orders are delivered/cancelled and return/exchange requests finish,
                you can delete your account immediately.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block font-semibold text-[#0F172A]">
                  Reason for leaving (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Privacy preference, duplicate account, switching number..."
                  className="h-10 w-full rounded-md border border-[#CBD5E1] px-3 text-xs text-[#0F172A] focus:border-[#0049C9] focus:outline-none"
                />
              </div>

              {eligibility?.requiresPassword !== false && (
                <Input
                  label="Current Password"
                  type="password"
                  enablePasswordToggle
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your current password"
                  required
                />
              )}

              <div>
                <label className="mb-1 block font-semibold text-[#0F172A]">
                  Type <span className="font-mono text-red-700">DELETE</span> to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  required
                  className="h-10 w-full rounded-md border border-[#CBD5E1] px-3 font-mono text-xs text-[#0F172A] focus:border-red-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {deleteError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {deleteError}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E2E8F0] pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={deleteBusy}
              onClick={() => setDeleteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="danger"
              loading={deleteBusy}
              disabled={checkingEligibility || (eligibility !== null && !eligibility.eligible)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Permanently Delete Account
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
