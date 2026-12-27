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
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Inline Forgot Password OTP modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fpEmail, setFpEmail] = useState('');
  const [fpOtp, setFpOtp] = useState('');
  const [fpNewPass, setFpNewPass] = useState('');
  const [fpConfirmPass, setFpConfirmPass] = useState('');
  const [fpResetToken, setFpResetToken] = useState<string | null>(null);
  const [fpBusy, setFpBusy] = useState(false);
  const [fpMsg, setFpMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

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
    setErrorMsg(null);
    setInfoMsg(null);
    const nextErrs: { identifier?: string; password?: string } = {};
    if (!identifier.trim()) {
      nextErrs.identifier = `Please enter your ${props.identifierLabel || 'work email or Employee ID'}.`;
    }
    if (!password) {
      nextErrs.password = 'Please enter your portal password.';
    }
    if (Object.keys(nextErrs).length > 0) {
      setFieldErrors(nextErrs);
      setErrorMsg('Please fill in your login credentials below.');
      return;
    }

    setFieldErrors({});
    setBusy(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>(props.loginEndpoint, {
        method: 'POST',
        skipAuth: true,
        retryOn401: false,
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
    const cleanEmail = fpEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFpMsg({ type: 'error', text: 'Please enter a valid registered email address.' });
      return;
    }
    setFpBusy(true);
    setFpMsg(null);
    try {
      await apiRequest('/auth/password/forgot', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: cleanEmail }),
      });
      setFpMsg({ type: 'success', text: 'Verification code sent to your email address.' });
    } catch (err) {
      setFpMsg({
        type: 'error',
        text:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to send the verification code right now. Please try again.',
      });
    } finally {
      setFpBusy(false);
    }
  };

  const handleVerifyForgotOtp = async () => {
    const cleanEmail = fpEmail.trim();
    const cleanOtp = fpOtp.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFpMsg({ type: 'error', text: 'Please enter your registered email address first.' });
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setFpMsg({ type: 'error', text: 'Please enter the 6-digit numeric verification code.' });
      return;
    }
    setFpBusy(true);
    setFpMsg(null);
    try {
      const res = await apiRequest<{ resetToken?: string }>('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: cleanEmail,
          otp: cleanOtp,
          purpose: 'PASSWORD_RESET',
        }),
      });
      if (res.resetToken) {
        setFpResetToken(res.resetToken);
        setFpMsg({ type: 'success', text: 'Verification code confirmed. Set your new password below.' });
      } else {
        setFpMsg({
          type: 'error',
          text: 'Verification could not be completed. Please request a new code.',
        });
      }
    } catch (err) {
      setFpMsg({
        type: 'error',
        text:
          err instanceof ApiClientError
            ? err.message
            : 'The verification code is incorrect or expired.',
      });
    } finally {
      setFpBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!fpResetToken) return;
    const strongRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
    if (!strongRegex.test(fpNewPass)) {
      setFpMsg({
        type: 'error',
        text: 'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
      });
      return;
    }
    if (fpNewPass !== fpConfirmPass) {
      setFpMsg({ type: 'error', text: 'New password and confirmation password do not match.' });
      return;
    }
    setFpBusy(true);
    setFpMsg(null);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          resetToken: fpResetToken,
          password: fpNewPass,
          confirmPassword: fpConfirmPass,
        }),
      });
      setInfoMsg('Password updated cleanly. You can now sign in with your new password.');
      setForgotOpen(false);
      setFpResetToken(null);
      setFpEmail('');
      setFpOtp('');
      setFpNewPass('');
      setFpConfirmPass('');
      setFpMsg(null);
    } catch (err) {
      setFpMsg({
        type: 'error',
        text:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to reset your password right now. Please try again.',
      });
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

            {infoMsg && (
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]">
                {infoMsg}
              </div>
            )}

            <form noValidate onSubmit={handleLogin} className="space-y-4">
              <Input
                label={props.identifierLabel || 'Work Email or Employee ID'}
                placeholder={props.identifierPlaceholder || 'name@shopixo.com or EMP-XXXXXX'}
                value={identifier}
                error={fieldErrors.identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                  if (errorMsg) setErrorMsg(null);
                }}
                autoComplete="username"
              />

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#334155]">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className={`w-full rounded-xl border bg-white px-3.5 py-2.5 pr-10 text-sm text-[#0F172A] outline-none focus:ring-2 ${
                      fieldErrors.password
                        ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-red-500/20'
                        : 'border-[#CBD5E1] focus:border-[#0049C9] focus:ring-blue-500/20'
                    }`}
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
                {fieldErrors.password && (
                  <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-[#64748B]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  Role-locked portal session
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFpMsg(null);
                    setForgotOpen((v) => !v);
                  }}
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
                {fpMsg && (
                  <p
                    role={fpMsg.type === 'error' ? 'alert' : 'status'}
                    className={
                      fpMsg.type === 'error'
                        ? 'rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700'
                        : 'rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800'
                    }
                  >
                    {fpMsg.text}
                  </p>
                )}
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
                        disabled={fpBusy}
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
                        disabled={fpBusy}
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
                      enablePasswordToggle
                      value={fpNewPass}
                      onChange={(e) => setFpNewPass(e.target.value)}
                      placeholder="8–64 chars, uppercase, lowercase, number & symbol"
                    />
                    <Input
                      label="Confirm New Password"
                      type="password"
                      enablePasswordToggle
                      value={fpConfirmPass}
                      onChange={(e) => setFpConfirmPass(e.target.value)}
                      placeholder="Re-enter your new password"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={fpBusy}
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
