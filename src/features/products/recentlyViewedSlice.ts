import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface RecentlyViewedState {
  productIds: string[];
}

const initialState: RecentlyViewedState = {
  productIds: [],
};

const recentlyViewedSlice = createSlice({
  name: 'recentlyViewed',
  initialState,
  reducers: {
    recordProductViewed(state, action: PayloadAction<string>) {
      const id = action.payload.trim();
      if (!id) return;
      state.productIds = [id, ...state.productIds.filter((x) => x !== id)].slice(0, 16);
    },
    clearRecentlyViewed(state) {
      state.productIds = [];
    },
  },
});

export const { recordProductViewed, clearRecentlyViewed } = recentlyViewedSlice.actions;

export default recentlyViewedSlice.reducer;
