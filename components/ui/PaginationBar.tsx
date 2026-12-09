'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function paginateSlice<T>(
  items: T[],
  page: number,
  limit = 15,
): {
  pageItems: T[];
  safePage: number;
  total: number;
  totalPages: number;
} {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    pageItems: items.slice(start, start + limit),
    safePage,
    total,
    totalPages,
  };
}

function buildPageTokens(current: number, totalPages: number): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const tokens: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) tokens.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) {
    tokens.push(p);
  }
  if (right < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);
  return tokens;
}

export function PaginationBar({
  page,
  totalPages,
  total,
  limit,
  loading = false,
  onPageChange,
  itemLabel = 'records',
}: {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  loading?: boolean;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}) {
  if (total <= 0) return null;

  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const fromIdx = (safePage - 1) * limit + 1;
  const toIdx = Math.min(safePage * limit, total);
  const tokens = buildPageTokens(safePage, safeTotalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3.5 text-xs text-[var(--ink-secondary)]">
      <p className="tabular-nums">
        Showing <span className="font-bold text-[#0F172A]">{fromIdx}</span>–
        <span className="font-bold text-[#0F172A]">{toIdx}</span> of{' '}
        <span className="font-bold text-[#0F172A]">{total}</span> {itemLabel} (Page{' '}
        <span className="font-bold text-[#0F172A]">{safePage}</span> of {safeTotalPages})
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </Button>

        {tokens.map((tok) =>
          typeof tok === 'string' ? (
            <span key={tok} className="px-1.5 text-xs text-slate-400">
              …
            </span>
          ) : (
            <Button
              key={tok}
              type="button"
              size="sm"
              variant={tok === safePage ? 'primary' : 'outline'}
              disabled={loading}
              onClick={() => onPageChange(tok)}
              className="min-w-8 px-2.5 tabular-nums"
            >
              {tok}
            </Button>
          ),
        )}

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
