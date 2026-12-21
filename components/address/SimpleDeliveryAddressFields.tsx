'use client';

import React from 'react';
import { Briefcase, Home, MapPin } from 'lucide-react';
import { Input } from '@/components/ui/Input';

export type AddressTypeOption = 'HOME' | 'OFFICE' | 'OTHER';

export interface SimpleAddressFormValue {
  fullName: string;
  phone: string;
  street: string;
  pinCode: string;
  landmark: string;
  addressType: AddressTypeOption;
}

const ADDRESS_TYPE_OPTIONS: Array<{
  value: AddressTypeOption;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'HOME', label: 'Home', icon: Home },
  { value: 'OFFICE', label: 'Work', icon: Briefcase },
  { value: 'OTHER', label: 'Other', icon: MapPin },
];

export function formatAddressTypeLabel(value?: string | null): string {
  const upper = (value || 'HOME').toUpperCase();
  if (upper === 'OFFICE' || upper === 'WORK') return 'Work';
  if (upper === 'OTHER') return 'Other';
  return 'Home';
}

export function normalizeAddressTypeOption(value?: string | null): AddressTypeOption {
  const upper = (value || 'HOME').toUpperCase();
  if (upper === 'OFFICE' || upper === 'WORK') return 'OFFICE';
  if (upper === 'OTHER') return 'OTHER';
  return 'HOME';
}

interface SimpleDeliveryAddressFieldsProps {
  value: SimpleAddressFormValue;
  onChange: (patch: Partial<SimpleAddressFormValue>) => void;
}

export function SimpleDeliveryAddressFields({
  value,
  onChange,
}: SimpleDeliveryAddressFieldsProps) {
  return (
    <>
      <Input
        label="Name"
        placeholder="Enter full name"
        value={value.fullName}
        onChange={(e) => onChange({ fullName: e.target.value })}
        required
      />
      <Input
        label="Mobile Number"
        type="tel"
        placeholder="e.g. +9779801234567 or 9801234567"
        value={value.phone}
        onChange={(e) => onChange({ phone: e.target.value })}
        required
      />
      <div className="sm:col-span-2">
        <Input
          label="Address"
          placeholder="House / Flat No., Building, Street, Area"
          value={value.street}
          onChange={(e) => onChange({ street: e.target.value })}
          required
        />
      </div>
      <Input
        label="Pincode"
        inputMode="numeric"
        maxLength={6}
        placeholder="e.g. 44600"
        value={value.pinCode}
        onChange={(e) =>
          onChange({ pinCode: e.target.value.replace(/[^0-9]/g, '').slice(0, 6) })
        }
        required
      />
      <Input
        label="Landmark (Optional)"
        placeholder="Near bank, school, or main chowk"
        value={value.landmark}
        onChange={(e) => onChange({ landmark: e.target.value })}
      />
      <div className="sm:col-span-2 space-y-1.5">
        <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
          Address Type
        </label>
        <div className="flex flex-wrap gap-2.5">
          {ADDRESS_TYPE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = value.addressType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ addressType: opt.value })}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#0049C9] bg-[#E8F0FE] text-[#0049C9]'
                    : 'border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
