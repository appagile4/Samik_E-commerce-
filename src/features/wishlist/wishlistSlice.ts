import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { clearAuthSession, sessionExpired } from '@/features/auth/authSlice';

export interface WishlistState {
  productIds: string[];
  variantMap: Record<string, string | undefined>;
}

const initialState: WishlistState = {
  productIds: [],
  variantMap: {},
};

const wishlistSlice = createSlice({
  name: 'wishlist',
  initialState,
  reducers: {
    toggleLocalWishlist(state, action: PayloadAction<{ productId: string; variantId?: string }>) {
      const { productId, variantId } = action.payload;
      const exists = state.productIds.includes(productId);
      if (exists) {
        state.productIds = state.productIds.filter((id) => id !== productId);
        delete state.variantMap[productId];
      } else {
        state.productIds = [productId, ...state.productIds];
        if (variantId) state.variantMap[productId] = variantId;
      }
    },
    syncWishlistFromServer(
      state,
      action: PayloadAction<{ productId: string; variantId?: string }[]>,
    ) {
      state.productIds = action.payload.map((item) => item.productId);
      state.variantMap = {};
      for (const item of action.payload) {
        if (item.variantId) state.variantMap[item.productId] = item.variantId;
      }
    },
    removeLocalWishlistItem(state, action: PayloadAction<string>) {
      state.productIds = state.productIds.filter((id) => id !== action.payload);
      delete state.variantMap[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuthSession, () => initialState);
    builder.addCase(sessionExpired, () => initialState);
  },
});

export const { toggleLocalWishlist, syncWishlistFromServer, removeLocalWishlistItem } =
  wishlistSlice.actions;

export default wishlistSlice.reducer;
