'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LocateFixed, MapPin } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { NEPAL_DELIVERY_HUBS, nearestDeliveryHub } from '@/lib/utils';

/** Lets the customer say where they are; only shops that deliver there are shown. */
export function DeliveryAreaPicker() {
  const { deliveryZone, setDeliveryZone } = useAppContext();
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const locate = () => {
    setError(null);
    if (!('geolocation' in navigator)) {
      setError('This browser cannot find your location. Please choose an area.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const { latitude: lat, longitude: lng } = coords;
        if (lat < 26 || lat > 31 || lng < 80 || lng > 89) {
          setError('We deliver only in Nepal. Please choose an area.');
          return;
        }
        const hub = nearestDeliveryHub(lat, lng);
        setDeliveryZone({ name: `My location (${hub.district})`, district: hub.district, lat, lng });
        setOpen(false);
      },
      () => {
        setLocating(false);
        setError('We could not get your location. Please choose an area.');
      },
      { timeout: 15_000 },
    );
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-left hover:bg-[#F1F5F9] cursor-pointer"
      >
        <MapPin className="h-4 w-4 shrink-0 text-[#0049C9]" />
        <span className="leading-tight">
          <span className="block text-[10px] text-[#64748B]">Deliver to</span>
          <span className="block max-w-[150px] truncate text-xs font-bold text-[#0F172A]">
            {deliveryZone.name}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
          <button
            type="button"
            disabled={locating}
            onClick={locate}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold text-[#0049C9] hover:bg-[#E8F0FE] disabled:opacity-60 cursor-pointer"
          >
            <LocateFixed className="h-4 w-4" />
            {locating ? 'Finding your location...' : 'Use my current location'}
          </button>
          {error && (
            <p role="alert" className="px-3 py-1 text-[11px] font-semibold text-[#B91C1C]">
              {error}
            </p>
          )}
          <div className="my-1 border-t border-[#E2E8F0]" />
          {NEPAL_DELIVERY_HUBS.map((hub) => (
            <button
              key={hub.name}
              type="button"
              onClick={() => {
                setDeliveryZone(hub);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              {hub.name}
              {deliveryZone.name === hub.name && <Check className="h-3.5 w-3.5 text-[#0049C9]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
