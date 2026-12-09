import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { NEPAL_DELIVERY_HUBS } from '@/constants/nepal';
import type { ThemePreference } from '@/theme/ThemeProvider';
import { clearAuthSession, sessionExpired } from '@/features/auth/authSlice';

export interface CustomerPreferencesState {
  themePreference: ThemePreference;
  selectedAddressId: string | null;
  selectedHubId: string;
  customPinCode: string;
  pushNotificationsEnabled: boolean;
  language: 'en' | 'ne';
}

const initialState: CustomerPreferencesState = {
  themePreference: 'light',
  selectedAddressId: null,
  selectedHubId: NEPAL_DELIVERY_HUBS[0].id,
  customPinCode: NEPAL_DELIVERY_HUBS[0].pinCode,
  pushNotificationsEnabled: true,
  language: 'en',
};

const customerSlice = createSlice({
  name: 'customer',
  initialState,
  reducers: {
    setThemePreference(state, action: PayloadAction<ThemePreference>) {
      state.themePreference = action.payload;
    },
    setSelectedAddressId(state, action: PayloadAction<string | null>) {
      state.selectedAddressId = action.payload;
    },
    setSelectedHubId(state, action: PayloadAction<string>) {
      state.selectedHubId = action.payload;
      const hub = NEPAL_DELIVERY_HUBS.find((h) => h.id === action.payload);
      if (hub) {
        state.customPinCode = hub.pinCode;
      }
      state.selectedAddressId = null;
    },
    setCustomPinCode(state, action: PayloadAction<string>) {
      state.customPinCode = action.payload;
    },
    setPushNotificationsEnabled(state, action: PayloadAction<boolean>) {
      state.pushNotificationsEnabled = action.payload;
    },
    setLanguagePreference(state, action: PayloadAction<'en' | 'ne'>) {
      state.language = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuthSession, (state) => {
      state.selectedAddressId = null;
    });
    builder.addCase(sessionExpired, (state) => {
      state.selectedAddressId = null;
    });
  },
});

export const {
  setThemePreference,
  setSelectedAddressId,
  setSelectedHubId,
  setCustomPinCode,
  setPushNotificationsEnabled,
  setLanguagePreference,
} = customerSlice.actions;

export default customerSlice.reducer;
