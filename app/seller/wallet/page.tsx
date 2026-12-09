'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Landmark, ShieldCheck, Wallet } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  KpiMetricCard,
  SellerStatusBadge,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatNpr } from '@/lib/utils';
import {
  useGetSellerFinanceSummaryQuery,
  useRequestSellerWithdrawalMutation,
} from '@/store/sellerApi';

export default function SellerWalletPage() {
  const financeQuery = useGetSellerFinanceSummaryQuery();
  const [requestWithdrawal, { isLoading: requesting }] = useRequestSellerWithdrawalMutation();

  const [amount, setAmount] = useState('500');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const summary = financeQuery.data?.summary;
  const withdrawals = financeQuery.data?.wallet.withdrawals ?? [];
  const bankAccounts = financeQuery.data?.bankAccounts ?? [];
  const availableNum = Number(summary?.availableBalance ?? 0);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    const num = Number(amount);
    if (Number.isNaN(num) || num < 100) {
      setErrMsg('Minimum payout withdrawal amount is NPR 100.');
      return;
    }
    if (num > availableNum) {
      setErrMsg(`Amount exceeds your available balance of ${formatNpr(availableNum)}.`);
      return;
    }
    try {
      await requestWithdrawal({
        amount: num,
        idempotencyKey: `seller-wd-${Date.now()}`,
      }).unwrap();
      setMsg('Withdrawal request submitted cleanly and queued for Finance payout release.');
      setAmount('500');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Seller Wallet & Payout Withdrawals"
      subtitle="PostgreSQL double-entry seller balance, linked verified settlement bank account, and payout transfers"
      actions={
        <Link href="/seller/transactions">
          <Button size="sm" variant="outline">
            Full Ledger Entries
          </Button>
        </Link>
      }
    >
      {financeQuery.isLoading ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <div className="space-y-6">
          {msg && (
            <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
              {msg}
            </div>
          )}
          {errMsg && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
              {errMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              label="Available Balance"
              value={formatNpr(summary?.availableBalance ?? 0)}
              subtext="Ready for withdrawal"
              icon={Wallet}
              tone="emerald"
            />
            <KpiMetricCard
              label="Pending Settlement"
              value={formatNpr(summary?.pendingBalance ?? 0)}
              subtext={`${summary?.pendingSettlements ?? 0} awaiting delivery`}
              tone="amber"
            />
            <KpiMetricCard
              label="Reserved / Processing"
              value={formatNpr(summary?.reservedBalance ?? 0)}
              subtext="In payout review"
              tone="blue"
            />
            <KpiMetricCard
              label="Total Withdrawn"
              value={formatNpr(summary?.withdrawnBalance ?? 0)}
              subtext="Settled to bank"
              tone="neutral"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Withdraw Form */}
            <form
              onSubmit={handleWithdraw}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h2 className="text-sm font-extrabold text-[#0F172A]">
                  Request Bank Payout Withdrawal
                </h2>
                <span className="text-xs font-bold text-[#0F766E]">
                  Max: {formatNpr(availableNum)}
                </span>
              </div>

              <Input
                label="Withdrawal Amount (NPR)"
                type="number"
                min={100}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />

              <p className="rounded-xl bg-[#F8FAFC] p-3 text-xs text-[#475569]">
                Funds transfer exclusively to your verified seller settlement bank account on file.
              </p>

              <Button
                type="submit"
                fullWidth
                loading={requesting}
                disabled={availableNum < 100}
              >
                <ArrowUpRight className="h-4 w-4" /> Request Payout Transfer
              </Button>
            </form>

            {/* Linked Bank Account */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                  <Landmark className="h-4.5 w-4.5 text-[#0049C9]" /> Linked Settlement Bank Account
                </h2>
                <Link href="/seller/profile" className="text-xs font-bold text-[#0049C9] hover:underline">
                  View KYC Profile
                </Link>
              </div>
              {bankAccounts.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No separate SQL bank record linked yet — verify bank details inside onboarding.
                </p>
              ) : (
                bankAccounts.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-[#0F172A]">{b.bankName}</p>
                      <SellerStatusBadge status={b.verificationStatus} />
                    </div>
                    <p className="text-[#475569]">
                      Holder: <strong>{b.accountHolderName}</strong> · Branch: {b.branchName}
                    </p>
                    <p className="font-mono font-bold text-[#0049C9]">
                      Account: {b.maskedAccountNumber} ({b.accountType})
                    </p>
                    {b.verifiedAt && (
                      <p className="inline-flex items-center gap-1 text-[11px] text-[#0F766E]">
                        <ShieldCheck className="h-3.5 w-3.5" /> Verified {formatDateTime(b.verifiedAt)}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Withdrawal History */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="mb-3 text-sm font-extrabold text-[#0F172A]">
              Payout & Withdrawal History ({withdrawals.length})
            </h2>
            {withdrawals.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                No payout withdrawals requested yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#64748B]">
                    <tr>
                      <th className="py-2 pr-3">Requested At</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Payout Reference</th>
                      <th className="py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {withdrawals.map((w) => (
                      <tr key={w.id}>
                        <td className="py-2.5 pr-3 text-[#64748B]">
                          {formatDateTime(w.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3 font-extrabold text-[#0F172A] tabular-nums">
                          {formatNpr(w.amount)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <SellerStatusBadge status={w.status} />
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#0049C9]">
                          {w.payout?.payoutRef || 'Pending release'}
                        </td>
                        <td className="py-2.5 text-[#475569]">{w.rejectionReason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </SellerPortalShell>
  );
}
