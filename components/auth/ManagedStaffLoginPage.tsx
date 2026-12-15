'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  buildPortalUnauthorizedMessage,
  getPortalDashboardPath,
  getRoleDisplayName,
  isRoleAllowedForPortal,
  type PortalKind,
} from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

export interface ManagedStaffLoginProps {
  portal: 'CUSTOMER_SUPPORT' | 'SELLER_SUPPORT' | 'DELIVERY_SUPPORT' | 'BLOGGER';
  title: string;
  subtitle: string;
  loginEndpoint: string;
  destinationPath: string;
  identifierLabel?: string;
  identifierPlaceholder?: string;
  badgeText: string;
}

function ManagedLoginInner(props: ManagedStaffLoginProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setSession, clearSession, logout } = useAppContext();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );

  // Inline Forgot Password OTP modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fpEmail, setFpEmail] = useState('');
  const [fpOtp, setFpOtp] = useState('');
  const [fpNewPass, setFpNewPass] = useState('');
  const [fpResetToken, setFpResetToken] = useState<string | null>(null);
  const [fpBusy, setFpBusy] = useState(false);
  const [fpMsg, setFpMsg] = useState<string | null>(null);

  const portalIcon =
    props.portal === 'BLOGGER' ? (
      <BookOpen className="h-6 w-6" />
    ) : props.portal === 'SELLER_SUPPORT' ? (
      <Store className="h-6 w-6" />
    ) : props.portal === 'DELIVERY_SUPPORT' ? (
      <Truck className="h-6 w-6" />
    ) : (
      <Headphones className="h-6 w-6" />
    );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>(props.loginEndpoint, {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          deviceInfo: `shopixo-${props.portal.toLowerCase()}-web`,
        }),
      });

      if (!isRoleAllowedForPortal(res.user.role, props.portal as PortalKind, res.user.supportDepartment)) {
        clearSession();
        setErrorMsg(
          buildPortalUnauthorizedMessage(
            res.user.role,
            props.portal as PortalKind,
            res.user.supportDepartment,
          ),
        );
        return;
      }

      setSession(res.accessToken, res.refreshToken, res.user);
      router.replace(props.destinationPath);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : `Unable to sign in to ${props.title}. Please verify your credentials.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendForgotOtp = async () => {
    setFpBusy(true);
    setFpMsg(null);
    try {
      await apiRequest('/auth/password/forgot', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: fpEmail.trim() }),
      });
      setFpMsg('Verification code sent to your email address.');
    } catch (err) {
      setFpMsg(err instanceof ApiClientError ? err.message : 'Unable to send reset code.');
    } finally {
      setFpBusy(false);
    }
  };

  const handleVerifyForgotOtp = async () => {
    setFpBusy(true);
    setFpMsg(null);
    try {
      const res = await apiRequest<{ resetToken?: string }>('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: fpEmail.trim(),
          otp: fpOtp.trim(),
          purpose: 'PASSWORD_RESET',
        }),
      });
      if (res.resetToken) {
        setFpResetToken(res.resetToken);
        setFpMsg('OTP verified. Set a strong new password below.');
      }
    } catch (err) {
      setFpMsg(err instanceof ApiClientError ? err.message : 'Invalid or expired OTP.');
    } finally {
      setFpBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!fpResetToken) return;
    setFpBusy(true);
    setFpMsg(null);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ resetToken: fpResetToken, newPassword: fpNewPass }),
      });
      setFpMsg('Password updated! You can now sign in with your new password.');
      setForgotOpen(false);
      setFpResetToken(null);
      setFpOtp('');
      setFpNewPass('');
    } catch (err) {
      setFpMsg(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setFpBusy(false);
    }
  };

  const alreadyMatchingSession = Boolean(
    user &&
      isRoleAllowedForPortal(user.role, props.portal as PortalKind, user.supportDepartment),
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F1F5F9] via-[#FFFFFF] to-[#EFF6FF] flex flex-col">
      <header className="border-b border-[#E2E8F0] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0049C9] text-white font-black text-lg">
              S
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
                SHOPIXO
              </span>
              <span className="ml-2 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                {props.badgeText}
              </span>
            </div>
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <Link href="/" className="font-semibold text-[#475569] hover:text-[#0F172A]">
              Marketplace Home
            </Link>
            <Link href="/activate-account" className="font-semibold text-[#0049C9] hover:underline">
              Have an Activation Invite?
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="mb-6 text-center space-y-2.5">
          <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-2xl bg-[#0049C9] text-white shadow-md shadow-blue-900/15">
            {portalIcon}
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {props.title}
          </h1>
          <p className="text-xs leading-relaxed text-[#475569]">{props.subtitle}</p>
        </div>

        <Card className="shadow-lg shadow-slate-900/5 border-[#E2E8F0]">
          <CardHeader
            title="Authorized Employee Sign-In"
            subtitle="Accounts are strictly provisioned by Super Admin. Public registration is disabled."
          />
          <CardBody className="space-y-4">
            {alreadyMatchingSession && user && (
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-xs font-semibold text-[#065F46] flex items-center justify-between gap-3">
                <span>Signed in as {user.fullName}</span>
                <Link href={props.destinationPath}>
                  <Button size="sm" variant="primary">
                    Open Workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            )}

            {user && !alreadyMatchingSession && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B] space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Current session: {getRoleDisplayName(user.role, user.supportDepartment)} ({user.email})
                </p>
                <p>
                  {buildPortalUnauthorizedMessage(
                    user.role,
                    props.portal as PortalKind,
                    user.supportDepartment,
                  )}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href={getPortalDashboardPath(user.role, user.supportDepartment)}>
                    <Button size="sm" variant="outline">
                      Go to My Dashboard
                    </Button>
                  </Link>
                  <Button size="sm" variant="danger" onClick={() => void logout()}>
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </Button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <Input
                label={props.identifierLabel || 'Work Email or Employee ID'}
                placeholder={props.identifierPlaceholder || 'name@shopixo.com or EMP-XXXXXX'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                autoComplete="username"
              />

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#334155]">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#0F172A] outline-none focus:border-[#0049C9] focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-[#64748B]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  Department-locked JWT
                </span>
                <button
                  type="button"
                  onClick={() => setForgotOpen((v) => !v)}
                  className="font-semibold text-[#0049C9] hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                <Lock className="h-4 w-4" />
                {busy ? 'Authenticating...' : `Sign In to ${props.title}`}
              </Button>
            </form>

            {forgotOpen && (
              <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FAFC] p-4 space-y-3">
                <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#0049C9]" />
                  Reset Portal Password via Email OTP
                </p>
                {fpMsg && <p className="text-xs font-medium text-[#1D4ED8]">{fpMsg}</p>}
                {!fpResetToken ? (
                  <>
                    <Input
                      label="Registered Email"
                      type="email"
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      placeholder="staff@shopixo.com"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={fpBusy || !fpEmail.trim()}
                        onClick={handleSendForgotOtp}
                      >
                        Send OTP
                      </Button>
                    </div>
                    <div className="flex gap-2 items-end">
                      <Input
                        label="6-Digit OTP"
                        value={fpOtp}
                        onChange={(e) => setFpOtp(e.target.value)}
                        placeholder="123456"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={fpBusy || fpOtp.trim().length !== 6}
                        onClick={handleVerifyForgotOtp}
                      >
                        Verify OTP
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <Input
                      label="New Strong Password"
                      type="password"
                      value={fpNewPass}
                      onChange={(e) => setFpNewPass(e.target.value)}
                      placeholder="Min 8 chars, uppercase, number, symbol"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={fpBusy || fpNewPass.length < 8}
                      onClick={handleResetPassword}
                    >
                      Save New Password
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      </main>
    </div>
  );
}

export function ManagedStaffLoginPage(props: ManagedStaffLoginProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[#475569]">
          Loading portal authentication...
        </div>
      }
    >
      <ManagedLoginInner {...props} />
    </Suspense>
  );
}
