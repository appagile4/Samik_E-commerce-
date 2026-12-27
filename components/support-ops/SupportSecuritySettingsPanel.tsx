'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest, formatUserFriendlyErrorMessage } from '@/lib/api-client';
import { unregisterBrowserPushSubscription } from '@/lib/push-notifications';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;

interface ActiveSessionItem {
  id?: string;
  _id?: string;
  deviceInfo: string;
  ipAddress: string;
  createdAt: string;
  expiresAt?: string;
}

type SessionUser = NonNullable<ReturnType<typeof useAppContext>['user']>;

interface ChangePasswordResponse {
  changed: boolean;
  sessionsRevoked: boolean;
  accessToken?: string;
  refreshToken?: string;
  user?: SessionUser;
}

interface PasswordFieldErrors {
  currentPassword?: string;
  password?: string;
  confirmPassword?: string;
}

interface SupportSecuritySettingsPanelProps {
  departmentCode: 'CUSTOMER_SUPPORT' | 'SELLER_SUPPORT' | 'DELIVERY_SUPPORT';
  onNotify: (text: string, type?: 'info' | 'error') => void;
}

function formatSessionTimestamp(value?: string): string {
  if (!value) return 'Recently';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString();
}

export function SupportSecuritySettingsPanel({
  departmentCode,
  onNotify,
}: SupportSecuritySettingsPanelProps) {
  const { user, setSession, logout } = useAppContext();

  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<PasswordFieldErrors>({});
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsErr, setSessionsErr] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const sortSessions = (list: ActiveSessionItem[] | null | undefined) =>
    [...(list ?? [])].sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime();
      const tb = new Date(b.createdAt || 0).getTime();
      return tb - ta;
    });

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsErr(null);
    try {
      const list = await apiRequest<ActiveSessionItem[]>('/auth/sessions');
      setSessions(sortSessions(list));
    } catch (err) {
      setSessionsErr(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load active login sessions right now.',
      );
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<ActiveSessionItem[]>('/auth/sessions')
      .then((list) => {
        if (!active) return;
        setSessions(sortSessions(list));
        setSessionsErr(null);
      })
      .catch((err) => {
        if (!active) return;
        setSessionsErr(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load active login sessions right now.',
        );
      })
      .finally(() => {
        if (active) setSessionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const passwordRules = useMemo(
    () => [
      { label: '8–64 characters long', met: password.length >= 8 && password.length <= 64 },
      { label: 'At least one uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
      { label: 'At least one lowercase letter (a–z)', met: /[a-z]/.test(password) },
      { label: 'At least one number (0–9)', met: /\d/.test(password) },
      { label: 'At least one special symbol (!@#$...)', met: /[^A-Za-z0-9]/.test(password) },
      {
        label: 'Different from current password',
        met: password.length > 0 && password !== currentPassword,
      },
    ],
    [password, currentPassword],
  );

  const handleResetForm = () => {
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setFieldErrors({});
    setPwErr(null);
    setPwMsg(null);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);

    const nextErrors: PasswordFieldErrors = {};
    if (!currentPassword.trim()) {
      nextErrors.currentPassword = 'Please enter your current password.';
    }
    if (!password) {
      nextErrors.password = 'Please enter a new strong password.';
    } else if (!STRONG_PASSWORD_REGEX.test(password)) {
      nextErrors.password =
        'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.';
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
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      const okText =
        'Password updated cleanly. All prior sessions were revoked and your current browser session remains signed in.';
      setPwMsg(okText);
      onNotify('Password updated cleanly.');
      await loadSessions();
    } catch (err) {
      const nextServerErrors: PasswordFieldErrors = {};
      let msg = 'Unable to update your password right now. Please try again.';

      if (err instanceof ApiClientError) {
        msg = err.message;
        for (const rawItem of err.errors ?? []) {
          const item = rawItem as { field?: string; constraints?: string[] };
          const first = item?.constraints?.[0];
          if (!first) continue;
          const clean = formatUserFriendlyErrorMessage(first);
          if (item.field === 'currentPassword') nextServerErrors.currentPassword = clean;
          else if (item.field === 'password') nextServerErrors.password = clean;
          else if (item.field === 'confirmPassword') nextServerErrors.confirmPassword = clean;
        }
        if (err.errorCode === 'INVALID_CURRENT_PASSWORD') {
          nextServerErrors.currentPassword = err.message;
        } else if (err.errorCode === 'PASSWORD_MISMATCH') {
          nextServerErrors.confirmPassword = err.message;
        } else if (err.errorCode === 'PASSWORD_SAME_AS_CURRENT') {
          nextServerErrors.password = err.message;
        }
      }

      if (Object.keys(nextServerErrors).length > 0) {
        setFieldErrors(nextServerErrors);
      }
      setPwErr(msg);
      onNotify(msg, 'error');
    } finally {
      setPwBusy(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setRevokingAll(true);
    try {
      await unregisterBrowserPushSubscription(false);
      await apiRequest('/auth/logout-all', { method: 'POST' }).catch(() => undefined);
      await logout();
    } finally {
      setRevokingAll(false);
    }
  };

  const allRulesMet = passwordRules.every((rule) => rule.met);
  const confirmMatches = confirmPassword.length > 0 && confirmPassword === password;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Change Password Form */}
        <Card className="lg:col-span-7">
          <CardHeader
            title="Password & Credential Security"
            subtitle="Update your support account password with automatic session rotation across all devices"
          />
          <CardBody>
            <form noValidate onSubmit={handleChangePassword} className="space-y-4">
              {pwMsg && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-3.5 py-3 text-xs font-semibold text-[#0F766E]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{pwMsg}</span>
                </div>
              )}

              {pwErr && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-xs font-semibold text-[#B91C1C]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{pwErr}</span>
                </div>
              )}

              <Input
                name="currentPassword"
                label="Current Password *"
                type="password"
                enablePasswordToggle
                autoComplete="current-password"
                value={currentPassword}
                error={fieldErrors.currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                  if (pwErr) setPwErr(null);
                  if (pwMsg) setPwMsg(null);
                }}
                placeholder="Enter your existing support password"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  name="newPassword"
                  label="New Strong Password *"
                  type="password"
                  enablePasswordToggle
                  autoComplete="new-password"
                  value={password}
                  error={fieldErrors.password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    if (pwErr) setPwErr(null);
                    if (pwMsg) setPwMsg(null);
                  }}
                  placeholder="8–64 chars, upper, lower, digit & symbol"
                />

                <Input
                  name="confirmPassword"
                  label="Confirm New Password *"
                  type="password"
                  enablePasswordToggle
                  autoComplete="new-password"
                  value={confirmPassword}
                  error={
                    fieldErrors.confirmPassword ||
                    (confirmPassword.length > 0 && confirmPassword !== password
                      ? 'Confirmation password does not match the new password.'
                      : undefined)
                  }
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    if (pwErr) setPwErr(null);
                    if (pwMsg) setPwMsg(null);
                  }}
                  placeholder="Re-enter your new password"
                />
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    Security Policy Requirements
                  </p>
                  {password.length > 0 && (
                    <Badge tone={allRulesMet && confirmMatches ? 'emerald' : 'amber'}>
                      {allRulesMet && confirmMatches ? 'Ready to Save' : 'Check Criteria'}
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 text-xs ${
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

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button type="submit" variant="primary" loading={pwBusy}>
                  <Shield className="h-4 w-4" /> Update Password
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pwBusy}
                  onClick={handleResetForm}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Right: Security Posture & Active Sessions */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader
              title="Portal Security Verification"
              subtitle="Server-verified JWT claims & role guardrails"
            />
            <CardBody className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 font-semibold text-[#334155]">
                  <KeyRound className="h-4 w-4 text-[#0049C9]" /> Account Status
                </span>
                <Badge tone={user?.accountStatus === 'ACTIVE' ? 'emerald' : 'amber'}>
                  {user?.accountStatus || 'ACTIVE'}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 font-semibold text-[#334155]">
                  <Lock className="h-4 w-4 text-[#0049C9]" /> Portal Lock Scope
                </span>
                <span className="font-mono font-bold text-[#0F172A]">
                  {user?.supportDepartment || departmentCode}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 font-semibold text-[#334155]">
                  <ShieldCheck className="h-4 w-4 text-[#0F766E]" /> Session Protection
                </span>
                <Badge tone="blue">Token Rotation Active</Badge>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={`Active Login Sessions (${sessions.length})`}
              subtitle="Changing your password revokes all older sessions immediately"
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sessionsLoading}
                  onClick={() => void loadSessions()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />{' '}
                  Refresh
                </Button>
              }
            />
            <CardBody className="space-y-3">
              {sessionsErr && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]"
                >
                  {sessionsErr}
                </div>
              )}

              {sessionsLoading ? (
                <p className="text-xs text-[#64748B]">Loading active sessions...</p>
              ) : sessions.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No active session records found for this account.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {sessions.slice(0, 8).map((sess, idx) => (
                    <div
                      key={sess.id || sess._id || `${sess.createdAt}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <Laptop className="h-4 w-4 shrink-0 text-[#475569] mt-0.5" />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#0F172A]">
                            {sess.deviceInfo || 'Web Browser Session'}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            IP: {sess.ipAddress || '—'} · Started{' '}
                            {formatSessionTimestamp(sess.createdAt)}
                          </p>
                        </div>
                      </div>
                      <Badge tone={idx === 0 ? 'emerald' : 'neutral'}>
                        {idx === 0 ? 'CURRENT' : 'ACTIVE'}
                      </Badge>
                    </div>
                  ))}
                  {sessions.length > 8 && (
                    <p className="text-[11px] text-[#64748B] px-1">
                      Showing 8 most recent of {sessions.length} active sessions.
                    </p>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                <p className="text-[11px] text-[#64748B]">
                  Sign out everywhere if you suspect unrecognized access.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  loading={revokingAll}
                  onClick={() => void handleRevokeAllSessions()}
                >
                  <LogOut className="h-3.5 w-3.5" /> Revoke All Sessions
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
