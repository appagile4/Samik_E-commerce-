'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Circle, KeyRound, Laptop, LogOut, ShieldCheck } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { formatDateTime } from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { unregisterBrowserPushSubscription } from '@/lib/push-notifications';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;

interface ActiveSessionItem {
  id?: string;
  _id?: string;
  deviceInfo: string;
  ipAddress: string;
  createdAt: string;
}

type SessionUser = NonNullable<ReturnType<typeof useAppContext>['user']>;

interface ChangePasswordResponse {
  changed: boolean;
  sessionsRevoked: boolean;
  accessToken?: string;
  refreshToken?: string;
  user?: SessionUser;
}

export default function SellerSettingsPage() {
  const { user, setSession, logout } = useAppContext();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  const refreshSessionsList = useCallback(async () => {
    try {
      const res = await apiRequest<ActiveSessionItem[]>('/auth/sessions');
      setSessions(res ?? []);
    } catch {
      // Keep UI graceful if session list cannot load
    }
  }, []);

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

  const passwordRules = [
    { label: '8–64 characters long', met: password.length >= 8 && password.length <= 64 },
    { label: 'At least one uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
    { label: 'At least one lowercase letter (a–z)', met: /[a-z]/.test(password) },
    { label: 'At least one number (0–9)', met: /\d/.test(password) },
    { label: 'At least one special symbol (!@#$...)', met: /[^A-Za-z0-9]/.test(password) },
    {
      label: 'Different from your current password',
      met: password.length > 0 && password !== currentPassword,
    },
  ];

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);

    const nextErrors: {
      currentPassword?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    if (!currentPassword.trim()) {
      nextErrors.currentPassword = 'Please enter your current password.';
    }
    if (!password) {
      nextErrors.password = 'Please enter a new password.';
    } else if (!STRONG_PASSWORD_REGEX.test(password)) {
      nextErrors.password =
        'Password must be 8–64 characters and include uppercase, lowercase, a number, and a special character.';
    } else if (currentPassword && password === currentPassword) {
      nextErrors.password = 'Your new password must be different from your current password.';
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your new password.';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'New password and confirmation password do not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setPwErr('Please correct the highlighted password fields below.');
      return;
    }

    setFieldErrors({});
    setPwBusy(true);
    try {
      const res = await apiRequest<ChangePasswordResponse>('/auth/password/change', {
        method: 'POST',
        retryOn401: false,
        body: JSON.stringify({ currentPassword, password, confirmPassword }),
      });
      if (res.accessToken && res.refreshToken && (res.user || user)) {
        setSession(res.accessToken, res.refreshToken, res.user ?? (user as SessionUser));
      }
      setPwMsg(
        'Your seller password has been updated. All previous sessions have been revoked and this browser session remains signed in.',
      );
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      await refreshSessionsList();
    } catch (err) {
      const errMsg = err instanceof ApiClientError ? err.message : 'Unable to change password.';
      setPwErr(errMsg);
      if (err instanceof ApiClientError && err.errorCode === 'INVALID_CURRENT_PASSWORD') {
        setFieldErrors({ currentPassword: errMsg });
      }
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
          noValidate
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4.5 w-4.5 text-[#0049C9]" />
              <h2 className="text-sm font-extrabold text-[#0F172A]">Change Seller Password</h2>
            </div>
            <Link
              href="/seller/forgot-password"
              className="text-xs font-semibold text-[#0049C9] hover:underline"
            >
              Forgot current password?
            </Link>
          </div>

          {pwMsg && (
            <div
              role="status"
              className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-3.5 py-2.5 text-xs font-semibold text-[#0F766E]"
            >
              {pwMsg}
            </div>
          )}
          {pwErr && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
            >
              {pwErr}
            </div>
          )}

          <Input
            label="Current Password"
            type="password"
            enablePasswordToggle
            autoComplete="current-password"
            value={currentPassword}
            error={fieldErrors.currentPassword}
            onChange={(e) => {
              setCurrentPassword(e.target.value);
              setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
              if (pwErr) setPwErr(null);
            }}
            placeholder="Enter your existing password"
          />
          <Input
            label="New Strong Password"
            type="password"
            enablePasswordToggle
            autoComplete="new-password"
            value={password}
            error={fieldErrors.password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
              if (pwErr) setPwErr(null);
            }}
            placeholder="8–64 chars, upper, lower, number & symbol"
          />

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
              Password Requirements
            </p>
            <div className="grid gap-1 sm:grid-cols-2">
              {passwordRules.map((rule) => (
                <div
                  key={rule.label}
                  className={`flex items-center gap-1.5 text-[11px] ${
                    rule.met ? 'font-semibold text-[#0F766E]' : 'text-[#64748B]'
                  }`}
                >
                  {rule.met ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                  ) : (
                    <Circle className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                  )}
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>

          <Input
            label="Confirm New Password"
            type="password"
            enablePasswordToggle
            autoComplete="new-password"
            value={confirmPassword}
            error={
              fieldErrors.confirmPassword ||
              (confirmPassword.length > 0 && confirmPassword !== password
                ? 'Confirmation does not match the new password.'
                : undefined)
            }
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              if (pwErr) setPwErr(null);
            }}
            placeholder="Re-enter your new password"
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
              {sessions.map((s, idx) => (
                <div
                  key={s.id || s._id || `${s.createdAt}-${idx}`}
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
