'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#0049C9] text-white hover:bg-[#00389E] border border-transparent shadow-xs',
      accent:
        'bg-[#FFEA05] text-[#00266B] font-bold hover:bg-[#F0D400] border border-[#E5CE00] shadow-xs',
      secondary:
        'bg-[#0F172A] text-white hover:bg-[#1E293B] border border-transparent',
      outline:
        'bg-white text-[#0F172A] border border-[var(--border-hairline)] hover:border-[#0049C9] hover:bg-[#E8F0FE]/50',
      ghost: 'bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]',
      danger: 'bg-[#b91c1c] text-white hover:bg-[#991b1b] border border-transparent',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs font-semibold rounded-md',
      md: 'h-10 px-4 text-sm font-semibold rounded-md',
      lg: 'h-11 px-6 text-sm font-semibold rounded-md',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center gap-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0049C9] disabled:opacity-55 disabled:pointer-events-none cursor-pointer',
          variants[variant],
          sizes[size],
          fullWidth && 'w-full',
          className,
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';
