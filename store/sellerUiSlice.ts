import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type AnalyticsDatePreset = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'custom';

export interface SellerUiState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  globalSearch: string;
  analyticsRange: AnalyticsDatePreset;
  customDateFrom: string | null;
  customDateTo: string | null;
  selectedStoreId: string | null;
}

const initialState: SellerUiState = {
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  globalSearch: '',
  analyticsRange: '30d',
  customDateFrom: null,
  customDateTo: null,
  selectedStoreId: null,
};

export const sellerUiSlice = createSlice({
  name: 'sellerUi',
  initialState,
  reducers: {
    toggleSidebarCollapsed(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setMobileSidebarOpen(state, action: PayloadAction<boolean>) {
      state.mobileSidebarOpen = action.payload;
    },
    setGlobalSearch(state, action: PayloadAction<string>) {
      state.globalSearch = action.payload;
    },
    setAnalyticsRange(state, action: PayloadAction<AnalyticsDatePreset>) {
      state.analyticsRange = action.payload;
    },
    setCustomDateRange(
      state,
      action: PayloadAction<{ from: string | null; to: string | null }>,
    ) {
      state.analyticsRange = 'custom';
      state.customDateFrom = action.payload.from;
      state.customDateTo = action.payload.to;
    },
    setSelectedStoreId(state, action: PayloadAction<string | null>) {
      state.selectedStoreId = action.payload;
    },
  },
});

export const {
  toggleSidebarCollapsed,
  setMobileSidebarOpen,
  setGlobalSearch,
  setAnalyticsRange,
  setCustomDateRange,
  setSelectedStoreId,
} = sellerUiSlice.actions;

export default sellerUiSlice.reducer;
