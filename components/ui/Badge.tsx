import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps {
  children: React.ReactNode;
  tone?: 'neutral' | 'blue' | 'orange' | 'crimson' | 'emerald' | 'amber' | 'danger';
  className?: string;
}

export function Badge({ children, tone = 'neutral', className }: BadgeProps) {
  const tones: Record<NonNullable<BadgeProps['tone']>, string> = {
    neutral: 'bg-[var(--surface-muted)] text-[var(--ink-secondary)] border-[var(--border-hairline)]',
    blue: 'bg-[#E8F0FE] text-[#0049C9] border-[#BED4FA]',
    orange: 'bg-[#FEFCE8] text-[#8A6400] border-[#FDE047]',
    crimson: 'bg-[#FEFCE8] text-[#8A6400] border-[#FDE047]',
    emerald: 'bg-[var(--trust-emerald-soft)] text-[var(--trust-emerald)] border-[#bce5df]',
    amber: 'bg-[var(--warn-amber-soft)] text-[var(--warn-amber)] border-[#f3d9a4]',
    danger: 'bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
