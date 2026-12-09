import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { CartItem } from '@/types/api';
import { clearAuthSession, sessionExpired } from '@/features/auth/authSlice';

export function getCartItemKey(item: Pick<CartItem, 'storeId' | 'variantId'>): string {
  return `${item.storeId}:${item.variantId}`;
}

export interface CartUiState {
  deselectedItemKeys: string[];
  savedForLater: CartItem[];
  appliedCouponCode: string;
}

const initialState: CartUiState = {
  deselectedItemKeys: [],
  savedForLater: [],
  appliedCouponCode: '',
};

const cartSlice = createSlice({
  name: 'cartUi',
  initialState,
  reducers: {
    toggleItemSelected(state, action: PayloadAction<string>) {
      const key = action.payload;
      if (state.deselectedItemKeys.includes(key)) {
        state.deselectedItemKeys = state.deselectedItemKeys.filter((k) => k !== key);
      } else {
        state.deselectedItemKeys.push(key);
      }
    },
    selectAllCartItems(state) {
      state.deselectedItemKeys = [];
    },
    deselectAllCartItems(state, action: PayloadAction<string[]>) {
      state.deselectedItemKeys = action.payload;
    },
    saveItemForLater(state, action: PayloadAction<CartItem>) {
      const key = getCartItemKey(action.payload);
      const exists = state.savedForLater.some((i) => getCartItemKey(i) === key);
      if (!exists) {
        state.savedForLater = [action.payload, ...state.savedForLater];
      }
    },
    removeSavedForLater(state, action: PayloadAction<string>) {
      state.savedForLater = state.savedForLater.filter((i) => getCartItemKey(i) !== action.payload);
    },
    setAppliedCouponCode(state, action: PayloadAction<string>) {
      state.appliedCouponCode = action.payload.trim().toUpperCase();
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuthSession, () => initialState);
    builder.addCase(sessionExpired, () => initialState);
  },
});

export const {
  toggleItemSelected,
  selectAllCartItems,
  deselectAllCartItems,
  saveItemForLater,
  removeSavedForLater,
  setAppliedCouponCode,
} = cartSlice.actions;

export default cartSlice.reducer;
