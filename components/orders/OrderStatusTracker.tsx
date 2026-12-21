'use client';

import React from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Package,
  RotateCcw,
  Truck,
  XCircle,
} from 'lucide-react';

export type StatusBadgeTone = 'neutral' | 'emerald' | 'amber' | 'danger' | 'blue';

export interface OrderTimelineTimestamps {
  createdAt?: string | null;
  acceptedAt?: string | null;
  readyForPickupAt?: string | null;
  dispatchedAt?: string | null;
  deliveredAt?: string | null;
}

const ORDER_STATUS_META: Record<string, { label: string; tone: StatusBadgeTone }> = {
  PENDING_PAYMENT: { label: 'Payment Pending', tone: 'amber' },
  CONFIRMED: { label: 'Order Confirmed', tone: 'blue' },
  PARTIALLY_FULFILLED: { label: 'Partially Shipped', tone: 'blue' },
  COMPLETED: { label: 'Delivered', tone: 'emerald' },
  DELIVERED: { label: 'Delivered', tone: 'emerald' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
};

const SUBORDER_STATUS_META: Record<
  string,
  { label: string; tone: StatusBadgeTone; description: string }
> = {
  PENDING_PAYMENT: {
    label: 'Payment Pending',
    tone: 'amber',
    description: 'Complete your payment so we can confirm your order.',
  },
  PLACED: {
    label: 'Order Placed',
    tone: 'amber',
    description: 'Order received. Waiting for the store to pack your items.',
  },
  ACCEPTED: {
    label: 'Confirmed',
    tone: 'blue',
    description: 'Your order is confirmed and being prepared.',
  },
  PROCESSING: {
    label: 'Packing',
    tone: 'blue',
    description: 'Your items are currently being packed.',
  },
  READY_FOR_PICKUP: {
    label: 'Shipped',
    tone: 'blue',
    description: 'Packed and handed over for shipping.',
  },
  DISPATCHED: {
    label: 'Out for Delivery',
    tone: 'blue',
    description: 'Your delivery partner is on the way to your address.',
  },
  DELIVERED: {
    label: 'Delivered',
    tone: 'emerald',
    description: 'Your package has been delivered.',
  },
  CANCELLED: {
    label: 'Cancelled',
    tone: 'danger',
    description: 'This item was cancelled.',
  },
  RETURN_REQUESTED: {
    label: 'Return Requested',
    tone: 'amber',
    description: 'Your return request is being reviewed.',
  },
  RETURNED: {
    label: 'Returned',
    tone: 'neutral',
    description: 'Returned item has been picked up and received.',
  },
  REFUNDED: {
    label: 'Refunded',
    tone: 'emerald',
    description: 'Your refund has been completed.',
  },
};

const PAYMENT_METHOD_NAMES: Record<string, string> = {
  COD: 'Cash on Delivery',
  ESEWA: 'eSewa',
  KHALTI: 'Khalti',
  FONEPAY: 'Fonepay',
  RAZORPAY: 'Razorpay',
  CASHFREE: 'Cashfree',
  PAYU: 'PayU',
  UPI: 'UPI',
  CREDIT_CARD: 'Credit Card',
  DEBIT_CARD: 'Debit Card',
  NET_BANKING: 'Net Banking',
};

export function getOrderStatusMeta(status?: string | null): {
  label: string;
  tone: StatusBadgeTone;
} {
  const key = (status || '').toUpperCase();
  return (
    ORDER_STATUS_META[key] || {
      label: key ? key.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : 'Processing',
      tone: 'neutral',
    }
  );
}

export function getSuborderStatusMeta(status?: string | null): {
  label: string;
  tone: StatusBadgeTone;
  description: string;
} {
  const key = (status || '').toUpperCase();
  return (
    SUBORDER_STATUS_META[key] || {
      label: key ? key.replace(/_/g, ' ') : 'Processing',
      tone: 'neutral',
      description: 'Order status is updating.',
    }
  );
}

export function formatPaymentSummary(method?: string | null, paymentStatus?: string | null): string {
  const rawMethod = (method || '').toUpperCase();
  const methodLabel = PAYMENT_METHOD_NAMES[rawMethod] || rawMethod || 'Online Payment';
  const payKey = (paymentStatus || '').toUpperCase();

  if (rawMethod === 'COD') {
    if (payKey === 'PAID' || payKey === 'SUCCESS') return `${methodLabel} · Paid`;
    if (payKey === 'FAILED') return `${methodLabel} · Payment Failed`;
    return `${methodLabel} · Pay when delivered`;
  }

  if (payKey === 'PAID' || payKey === 'SUCCESS') return `${methodLabel} · Paid`;
  if (payKey === 'FAILED') return `${methodLabel} · Payment Failed`;
  return `${methodLabel} · Payment Pending`;
}

export function formatShortOrderDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
  });
}

function resolveStageIndex(status?: string | null): number {
  switch ((status || '').toUpperCase()) {
    case 'PENDING_PAYMENT':
      return -1;
    case 'PLACED':
      return 0;
    case 'ACCEPTED':
    case 'PROCESSING':
      return 1;
    case 'READY_FOR_PICKUP':
      return 2;
    case 'DISPATCHED':
      return 3;
    case 'DELIVERED':
    case 'COMPLETED':
      return 4;
    default:
      return 0;
  }
}

interface OrderStatusTrackerProps {
  status: string;
  timestamps?: OrderTimelineTimestamps;
  compact?: boolean;
}

export function OrderStatusTracker({
  status,
  timestamps,
  compact = false,
}: OrderStatusTrackerProps) {
  const normalized = (status || '').toUpperCase();
  const meta = getSuborderStatusMeta(normalized);

  if (normalized === 'CANCELLED') {
    return (
      <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-800">
        <XCircle className="h-4 w-4 shrink-0 text-red-600" />
        <span>
          <strong className="font-semibold">Order Cancelled</strong> — {meta.description}
        </span>
      </div>
    );
  }

  if (
    normalized === 'RETURN_REQUESTED' ||
    normalized === 'RETURNED' ||
    normalized === 'REFUNDED'
  ) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-slate-800">
        <RotateCcw className="h-4 w-4 shrink-0 text-[#0049C9]" />
        <span>
          <strong className="font-semibold">{meta.label}</strong> — {meta.description}
        </span>
      </div>
    );
  }

  const activeStage = resolveStageIndex(normalized);
  const steps = [
    {
      key: 'placed',
      label: 'Order Placed',
      icon: ClipboardCheck,
      date: formatShortOrderDate(timestamps?.createdAt),
    },
    {
      key: 'packing',
      label: 'Packing',
      icon: Package,
      date: formatShortOrderDate(timestamps?.acceptedAt),
    },
    {
      key: 'shipped',
      label: 'Shipped',
      icon: Package,
      date: formatShortOrderDate(timestamps?.readyForPickupAt),
    },
    {
      key: 'out_for_delivery',
      label: 'Out for Delivery',
      icon: Truck,
      date: formatShortOrderDate(timestamps?.dispatchedAt),
    },
    {
      key: 'delivered',
      label: 'Delivered',
      icon: CheckCircle2,
      date: formatShortOrderDate(timestamps?.deliveredAt),
    },
  ];

  const progressPct =
    activeStage <= 0 ? 0 : Math.min(100, (activeStage / (steps.length - 1)) * 100);

  return (
    <div
      className={`rounded-md border border-[var(--border-hairline)] bg-white ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3.5'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ink-primary)]">{meta.description}</span>
      </div>

      <div className="relative">
        {/* Progress rail on sm+ screens */}
        <div className="hidden sm:block absolute left-4 right-4 top-3.5 h-1 rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-[#059669] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-1">
          {steps.map((step, index) => {
            const completed = activeStage > index || (activeStage === 4 && index === 4);
            const current = activeStage === index && !completed;
            const Icon = step.icon;

            return (
              <div
                key={step.key}
                className="relative z-10 flex items-center gap-2.5 sm:flex-col sm:text-center"
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                    completed
                      ? 'border-[#059669] bg-[#059669] text-white'
                      : current
                        ? 'border-[#0049C9] bg-[#E8F0FE] text-[#0049C9]'
                        : 'border-slate-300 bg-white text-slate-400'
                  }`}
                >
                  {completed ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </div>

                <div className="min-w-0">
                  <p
                    className={`text-[11px] leading-tight ${
                      completed
                        ? 'font-bold text-[#059669]'
                        : current
                          ? 'font-bold text-[#0049C9]'
                          : 'font-medium text-slate-400'
                    }`}
                  >
                    {step.label}
                  </p>
                  {(completed || current) && step.date && (
                    <p className="text-[10px] text-[var(--ink-muted)] mt-0.5">{step.date}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
