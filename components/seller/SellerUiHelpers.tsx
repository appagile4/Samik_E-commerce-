'use client';

import React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { formatUserFriendlyErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { ProductVariantRecord, SellerProductRecord } from '@/store/sellerApi';

export interface ResolvedSellerProductMeta {
  productName: string;
  variantLabel: string | null;
  imageUrl: string | null;
}

/**
 * Resolves seller inventory references (`variantId`, `productId`, fallback `sku`)
 * into customer-facing product name, optional variant label, and image URL.
 */
export function buildSellerProductLookup(products: SellerProductRecord[]) {
  const productById = new Map<string, SellerProductRecord>();
  const variantById = new Map<
    string,
    { product: SellerProductRecord; variant: ProductVariantRecord }
  >();
  const bySku = new Map<
    string,
    { product: SellerProductRecord; variant?: ProductVariantRecord }
  >();

  for (const product of products) {
    if (product._id) {
      productById.set(product._id, product);
    }
    if (product.sku) {
      bySku.set(product.sku.toLowerCase(), { product });
    }
    for (const variant of product.variants ?? []) {
      if (variant._id) {
        variantById.set(variant._id, { product, variant });
      }
      if (variant.sku) {
        bySku.set(variant.sku.toLowerCase(), { product, variant });
      }
    }
  }

  return (ref: {
    productId?: string | null;
    variantId?: string | null;
    sku?: string | null;
  }): ResolvedSellerProductMeta => {
    const byVar = ref.variantId ? variantById.get(ref.variantId) : undefined;
    const directProd = !byVar && ref.productId ? productById.get(ref.productId) : undefined;
    const skuMatch =
      !byVar && !directProd && ref.sku ? bySku.get(ref.sku.toLowerCase()) : undefined;

    const product = byVar?.product ?? directProd ?? skuMatch?.product;
    const variant = byVar?.variant ?? skuMatch?.variant;

    const rawVariantName = variant?.variantName?.trim() || null;
    const variantLabel =
      rawVariantName &&
      rawVariantName.toLowerCase() !== 'default' &&
      rawVariantName !== product?.name
        ? rawVariantName
        : null;

    const imageUrl =
      variant?.images?.[0] || product?.mainImageUrl || product?.galleryImageUrls?.[0] || null;

    return {
      productName: product?.name || ref.sku || 'Product',
      variantLabel,
      imageUrl,
    };
  };
}

export function extractRtkError(
  err: unknown,
  fallback = 'Unable to complete your request. Please try again.',
): string {
  if (!err || typeof err !== 'object') return fallback;
  const rtkErr = err as {
    status?: unknown;
    data?: {
      message?: string | string[];
      error?: string;
      errors?: Array<{ constraints?: string[]; message?: string } | string>;
    };
    error?: string;
    message?: string;
  };
  const numericStatus = typeof rtkErr.status === 'number' ? rtkErr.status : undefined;

  if (rtkErr.status === 'FETCH_ERROR' || rtkErr.status === 'TIMEOUT_ERROR') {
    return 'We are having trouble reaching our servers right now. Please check your connection and try again.';
  }
  if (rtkErr.status === 'PARSING_ERROR') {
    return 'We received an unexpected response from the server. Please try again in a moment.';
  }

  if (rtkErr.data && typeof rtkErr.data === 'object') {
    const errList = rtkErr.data.errors;
    if (Array.isArray(errList) && errList.length > 0) {
      const collected = errList
        .slice(0, 3)
        .map((item) => {
          if (typeof item === 'string' && item.trim()) return item.trim();
          if (item && typeof item === 'object') {
            return item.constraints?.[0] || item.message || '';
          }
          return '';
        })
        .filter(Boolean);
      if (collected.length > 0) {
        return formatUserFriendlyErrorMessage(collected.join(' · '), numericStatus, fallback);
      }
    }
    if (Array.isArray(rtkErr.data.message) && rtkErr.data.message.length > 0) {
      return formatUserFriendlyErrorMessage(rtkErr.data.message[0], numericStatus, fallback);
    }
    if (typeof rtkErr.data.message === 'string' && rtkErr.data.message.trim()) {
      return formatUserFriendlyErrorMessage(rtkErr.data.message, numericStatus, fallback);
    }
    if (typeof rtkErr.data.error === 'string' && rtkErr.data.error.trim()) {
      return formatUserFriendlyErrorMessage(rtkErr.data.error, numericStatus, fallback);
    }
  }
  if (typeof rtkErr.error === 'string' && rtkErr.error.trim()) {
    return formatUserFriendlyErrorMessage(rtkErr.error, numericStatus, fallback);
  }
  if (typeof rtkErr.message === 'string' && rtkErr.message.trim()) {
    return formatUserFriendlyErrorMessage(rtkErr.message, numericStatus, fallback);
  }
  return fallback;
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-NP', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatShortDate(value?: string | Date | null): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-NP', { dateStyle: 'medium' });
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const STATUS_TONE_MAP: Record<string, BadgeProps['tone']> = {
  APPROVED: 'emerald',
  ACTIVE: 'emerald',
  DELIVERED: 'emerald',
  PAID: 'emerald',
  RELEASED: 'emerald',
  COMPLETED: 'emerald',
  VERIFIED: 'emerald',
  ANSWERED: 'emerald',
  RESOLVED: 'emerald',
  PLACED: 'blue',
  ACCEPTED: 'blue',
  PROCESSING: 'blue',
  READY_FOR_PICKUP: 'blue',
  DISPATCHED: 'blue',
  ASSIGNED: 'blue',
  PICKED_UP: 'blue',
  OUT_FOR_DELIVERY: 'blue',
  PICKUP_SCHEDULED: 'blue',
  CREDIT: 'emerald',
  PENDING: 'amber',
  PENDING_PAYMENT: 'amber',
  PENDING_VERIFICATION: 'amber',
  PENDING_ADMIN_APPROVAL: 'amber',
  UNDER_REVIEW: 'amber',
  REQUESTED: 'amber',
  RETURN_REQUESTED: 'amber',
  UNANSWERED: 'amber',
  OPEN: 'amber',
  RESUBMITTED: 'amber',
  INACTIVE: 'neutral',
  DRAFT: 'neutral',
  RETURNED: 'neutral',
  REJECTED: 'danger',
  CANCELLED: 'danger',
  SUSPENDED: 'danger',
  BLOCKED: 'danger',
  FAILED: 'danger',
  DEBIT: 'danger',
  EMERGENCY: 'danger',
  ESCALATED: 'danger',
};

export function SellerStatusBadge({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  const normalized = (status || 'UNKNOWN').toUpperCase();
  const displayLabel = normalized.replace(/VENDOR/g, 'SELLER').replace(/_/g, ' ');
  return (
    <Badge tone={STATUS_TONE_MAP[normalized] ?? 'neutral'} className={className}>
      {displayLabel}
    </Badge>
  );
}

export function KpiMetricCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'blue',
  href,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: LucideIcon;
  tone?: 'blue' | 'emerald' | 'amber' | 'danger' | 'neutral';
  href?: string;
}) {
  const iconToneMap: Record<NonNullable<typeof tone>, string> = {
    blue: 'bg-[#E8F0FE] text-[#0049C9]',
    emerald: 'bg-[#EFFAF8] text-[#0F766E]',
    amber: 'bg-[#FEF8EC] text-[#B45309]',
    danger: 'bg-[#FEF2F2] text-[#B91C1C]',
    neutral: 'bg-[#F1F5F9] text-[#475569]',
  };

  const inner = (
    <div
      className={cn(
        'flex items-start justify-between rounded-xl border border-[var(--border-hairline)] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-all',
        href && 'hover:border-[#0049C9] hover:shadow-sm',
      )}
    >
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          {label}
        </p>
        <p className="mt-1.5 text-xl font-extrabold tracking-tight text-[var(--ink-primary)] tabular-nums">
          {value}
        </p>
        {subtext && <p className="mt-1 text-xs text-[var(--ink-secondary)]">{subtext}</p>}
      </div>
      {Icon && (
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            iconToneMap[tone],
          )}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
      )}
    </div>
  );

  return href ? <Link href={href}>{inner}</Link> : inner;
}
