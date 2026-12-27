import React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5',
        className,
      )}
    >
      <div>
        <h3 className="text-[15px] font-bold tracking-tight text-[var(--ink-primary)]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function CardBody({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('p-5', className)}>{children}</div>;
}
