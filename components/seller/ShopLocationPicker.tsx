'use client';

import React, { useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface ShopLocation {
  latitude: string;
  longitude: string;
}

/** Returns the position as numbers, `null` when both fields are empty, or an error message. */
export function parseShopLocation(
  value: ShopLocation,
): { latitude: number; longitude: number } | null | string {
  const latText = value.latitude.trim();
  const lngText = value.longitude.trim();
  if (!latText && !lngText) return null;
  const latitude = Number(latText);
  const longitude = Number(lngText);
  // Nepal lies between these lines
  if (
    !latText ||
    !lngText ||
    !(latitude >= 26 && latitude <= 31) ||
    !(longitude >= 80 && longitude <= 89)
  ) {
    return 'The shop location must be inside Nepal (for example 27.7172 and 85.3240).';
  }
  return { latitude, longitude };
}

export function ShopLocationPicker({
  value,
  onChange,
  hint,
}: {
  value: ShopLocation;
  onChange: (next: ShopLocation) => void;
  hint: string;
}) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = () => {
    setError(null);
    if (!('geolocation' in navigator)) {
      setError('This browser cannot find your location. Please type the numbers instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        });
        setLocating(false);
      },
      () => {
        setError('We could not get your location. Allow location access or type the numbers.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Latitude"
          inputMode="decimal"
          value={value.latitude}
          onChange={(e) => onChange({ ...value, latitude: e.target.value })}
          placeholder="27.7172"
        />
        <Input
          label="Longitude"
          inputMode="decimal"
          value={value.longitude}
          onChange={(e) => onChange({ ...value, longitude: e.target.value })}
          placeholder="85.3240"
        />
      </div>
      <Button type="button" size="sm" variant="outline" loading={locating} onClick={locate}>
        <LocateFixed className="h-3.5 w-3.5" /> Use My Current Location
      </Button>
      <p className="text-[11px] text-[#64748B]">{hint}</p>
      {error && (
        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
          {error}
        </p>
      )}
    </div>
  );
}
