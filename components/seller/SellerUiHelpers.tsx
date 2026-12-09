'use client';

import React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

export function extractRtkError(err: unknown, fallback = 'Request failed'): string {
  if (!err || typeof err !== 'object') return fallback;
  if ('data' in err && err.data && typeof err.data === 'object') {
    const d = err.data as { message?: string | string[]; error?: string };
    if (Array.isArray(d.message)) return d.message.join(', ');
    if (typeof d.message === 'string') return d.message;
    if (typeof d.error === 'string') return d.error;
  }
  if ('message' in err && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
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
