'use client';

import React, { useEffect, useState } from 'react';
import { KeyRound, Laptop, LogOut, ShieldCheck } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { formatDateTime } from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { unregisterBrowserPushSubscription } from '@/lib/push-notifications';

interface ActiveSessionItem {
  id: string;
  deviceInfo: string;
  ipAddress: string;
  createdAt: string;
}

export default function SellerSettingsPage() {
  const { logout } = useAppContext();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<ActiveSessionItem[]>('/auth/sessions')
      .then((res) => {
        if (active) setSessions(res ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setSessionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    if (password !== confirmPassword) {
      setPwErr('New passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await apiRequest('/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, password, confirmPassword }),
      });
      setPwMsg('Password updated cleanly across your Seller account.');
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwErr(err instanceof ApiClientError ? err.message : 'Unable to change password.');
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <SellerPortalShell
      title="Seller Account Security & Settings"
      subtitle="Manage password rotation, multi-device login sessions, and account safety controls"
      allowPendingSeller
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Password Change */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
            <KeyRound className="h-4.5 w-4.5 text-[#0049C9]" />
            <h2 className="text-sm font-extrabold text-[#0F172A]">Change Seller Password</h2>
          </div>

          {pwMsg && (
            <div className="rounded-lg border border-[#BCE5DF] bg-[#EFFAF8] px-3 py-2 text-xs font-semibold text-[#0F766E]">
              {pwMsg}
            </div>
          )}
          {pwErr && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
              {pwErr}
            </div>
          )}

          <Input
            label="Current Password"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="New Strong Password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="8-64 chars, upper, lower, number & symbol"
          />
          <Input
            label="Confirm New Password"
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          <Button type="submit" loading={pwBusy}>
            Update Seller Password
          </Button>
        </form>

        {/* Active Login Sessions */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-[#0F766E]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#0F172A]">Active Login Sessions</h2>
                <p className="text-[11px] text-[#64748B]">JWT refresh-token rotation active</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                await unregisterBrowserPushSubscription(false);
                await apiRequest('/auth/logout-all', { method: 'POST' }).catch(() => undefined);
                await logout();
              }}
            >
              <LogOut className="h-3.5 w-3.5" /> Revoke All Sessions
            </Button>
          </div>

          {sessionsLoading ? (
            <p className="text-xs text-[#64748B]">Loading active sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-[#64748B]">Only current session active.</p>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <Laptop className="h-4 w-4 text-[#475569]" />
                    <div>
                      <p className="font-bold text-[#0F172A]">{s.deviceInfo || 'Web Session'}</p>
                      <p className="text-[11px] text-[#64748B]">
                        IP: {s.ipAddress || '—'} · Started {formatDateTime(s.createdAt)}
                      </p>
                    </div>
                  </div>
                  <Badge tone="emerald">ACTIVE</Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SellerPortalShell>
  );
}
