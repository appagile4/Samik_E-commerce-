import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { BackendPaymentMethod } from '@/types/api';
import { clearAuthSession, sessionExpired } from '@/features/auth/authSlice';

export type CheckoutStep = 1 | 2 | 3 | 4;

export interface CheckoutState {
  step: CheckoutStep;
  selectedPaymentMethod: BackendPaymentMethod;
  couponCode: string;
  pendingOrderId: string | null;
  pendingPaymentId: string | null;
}

const initialState: CheckoutState = {
  step: 1,
  selectedPaymentMethod: 'ESEWA',
  couponCode: '',
  pendingOrderId: null,
  pendingPaymentId: null,
};

const checkoutSlice = createSlice({
  name: 'checkout',
  initialState,
  reducers: {
    setCheckoutStep(state, action: PayloadAction<CheckoutStep>) {
      state.step = action.payload;
    },
    setSelectedPaymentMethod(state, action: PayloadAction<BackendPaymentMethod>) {
      state.selectedPaymentMethod = action.payload;
    },
    setCheckoutCouponCode(state, action: PayloadAction<string>) {
      state.couponCode = action.payload.trim().toUpperCase();
    },
    setPendingPaymentSession(
      state,
      action: PayloadAction<{ orderId: string; paymentId: string | null }>,
    ) {
      state.pendingOrderId = action.payload.orderId;
      state.pendingPaymentId = action.payload.paymentId;
    },
    resetCheckout(state) {
      state.step = 1;
      state.couponCode = '';
      state.pendingOrderId = null;
      state.pendingPaymentId = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearAuthSession, () => initialState);
    builder.addCase(sessionExpired, () => initialState);
  },
});

export const {
  setCheckoutStep,
  setSelectedPaymentMethod,
  setCheckoutCouponCode,
  setPendingPaymentSession,
  resetCheckout,
} = checkoutSlice.actions;

export default checkoutSlice.reducer;
