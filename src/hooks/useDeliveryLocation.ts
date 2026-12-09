import { useMemo } from 'react';
import { NEPAL_DELIVERY_HUBS } from '@/constants/nepal';
import { useAppSelector } from '@/store/hooks';
import { useGetAddressesQuery } from '@/features/addresses/addressApi';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import type { CustomerAddress } from '@/types/api';

export interface ActiveDeliveryLocation {
  source: 'ADDRESS' | 'HUB';
  label: string;
  city: string;
  district: string;
  province: string;
  pinCode: string;
  lat: number;
  lng: number;
  address: CustomerAddress | null;
}

export function useDeliveryLocation(): ActiveDeliveryLocation {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { selectedAddressId, selectedHubId, customPinCode } = useAppSelector(
    (state) => state.customer,
  );
  const { data: addresses = [] } = useGetAddressesQuery(undefined, {
    skip: !isAuthenticated,
  });

  return useMemo(() => {
    if (isAuthenticated && addresses.length > 0) {
      const chosen =
        addresses.find((a) => a._id === selectedAddressId) ||
        addresses.find((a) => a.isDefault) ||
        addresses[0];
      if (chosen) {
        return {
          source: 'ADDRESS',
          label: `${chosen.label} · ${chosen.municipality}`,
          city: chosen.municipality,
          district: chosen.district,
          province: chosen.province,
          pinCode: customPinCode || `Ward ${chosen.wardNumber}`,
          lat: chosen.latitude,
          lng: chosen.longitude,
          address: chosen,
        };
      }
    }

    const hub = NEPAL_DELIVERY_HUBS.find((h) => h.id === selectedHubId) || NEPAL_DELIVERY_HUBS[0];
    return {
      source: 'HUB',
      label: hub.label,
      city: hub.city,
      district: hub.district,
      province: hub.province,
      pinCode: customPinCode || hub.pinCode,
      lat: hub.lat,
      lng: hub.lng,
      address: null,
    };
  }, [isAuthenticated, addresses, selectedAddressId, selectedHubId, customPinCode]);
}
