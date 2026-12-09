'use client';

import React, { useMemo, useState } from 'react';
import { Clock, Download } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  downloadCsv,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn, formatNpr } from '@/lib/utils';
import { useGetSellerTransactionsQuery } from '@/store/sellerApi';

export default function SellerTransactionsPage() {
  const [dirFilter, setDirFilter] = useState<'ALL' | 'CREDIT' | 'DEBIT'>('ALL');
  const txQuery = useGetSellerTransactionsQuery();
  const entries = useMemo(() => txQuery.data?.entries ?? [], [txQuery.data]);

  const filtered = useMemo(
    () =>
      dirFilter === 'ALL' ? entries : entries.filter((e) => e.direction === dirFilter),
    [dirFilter, entries],
  );

  const exportCsv = () => {
    downloadCsv(
      `samik-seller-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Entry Type', 'Direction', 'Bucket', 'Amount NPR', 'Balance After', 'Reference', 'Description'],
      filtered.map((e) => [
        e.createdAt,
        e.entryType,
        e.direction,
        e.bucket,
        e.amount,
        e.balanceAfter,
        e.referenceId,
        e.description,
      ]),
    );
  };

  return (
    <SellerPortalShell
      title="Financial Transactions & Audit Ledger"
      subtitle="Immutable PostgreSQL double-entry credits, commission debits, settlement releases, and withdrawals"
      actions={
        <Button size="sm" variant="outline" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" /> Export Ledger CSV
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-2 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          {(['ALL', 'CREDIT', 'DEBIT'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDirFilter(d)}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-xs font-bold cursor-pointer',
                dirFilter === d ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              {d} ({d === 'ALL' ? entries.length : entries.filter((x) => x.direction === d).length})
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No ledger transactions recorded"
            description="Every order settlement and withdrawal posting appears chronologically here."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Entry Type</th>
                    <th className="px-4 py-3">Direction</th>
                    <th className="px-4 py-3">Wallet Bucket</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Balance After</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3 text-[#64748B]">{formatDateTime(e.createdAt)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                        {e.entryType}
                      </td>
                      <td className="px-4 py-3">
                        <SellerStatusBadge status={e.direction} />
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{e.bucket}</td>
                      <td
                        className={cn(
                          'px-4 py-3 font-extrabold tabular-nums',
                          e.direction === 'CREDIT' ? 'text-[#0F766E]' : 'text-[#B91C1C]',
                        )}
                      >
                        {e.direction === 'CREDIT' ? '+' : '-'}
                        {formatNpr(e.amount)}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {formatNpr(e.balanceAfter)}
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{e.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SellerPortalShell>
  );
}
