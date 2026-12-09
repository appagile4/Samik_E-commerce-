'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, ShieldCheck, Smartphone, UserPlus } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { buildPortalUnauthorizedMessage, isSellerRole } from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

interface DualOtpResponse {
  channel: string;
  targetMasked: string;
  expiresAt: string;
  cooldownSeconds: number;
  message: string;
}

interface ConfirmOtpResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  emailVerified: boolean;
  mobileVerified: boolean;
  bothVerified: boolean;
  onboardingStatus: string;
}

export function Step1AccountSection({
  onRegisteredOrSignedIn,
}: {
  onRegisteredOrSignedIn: (signedInUser?: AuthUser) => void;
}) {
  const { setSession, clearSession } = useAppContext();
  const [mode, setMode] = useState<'REGISTER' | 'LOGIN'>('REGISTER');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('+977');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === 'REGISTER') {
      if (fullName.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      const cleanedMobile = mobile.trim().replace(/[\s()-]/g, '');
      if (
        !/^(\+[1-9]\d{7,14}|0?9[6-8]\d{8}|[6-9]\d{9})$/.test(cleanedMobile)
      ) {
        setErrorMsg(
          'Enter a valid mobile number with country code (e.g. +9779801234567 or +919876543210).',
        );
        return;
      }
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/.test(password)) {
        setErrorMsg(
          'Password must be 8–64 chars with at least 1 uppercase, 1 lowercase, 1 number, and 1 symbol (e.g. Seller@2026).',
        );
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Password and confirm password must match.');
        return;
      }
    }

    setBusy(true);
    try {
      let signedInUser: AuthUser | undefined;
      if (mode === 'REGISTER') {
        const res = await apiRequest<{
          accessToken: string;
          refreshToken: string;
          user: AuthUser;
        }>('/seller/register', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            fullName: fullName.trim(),
            mobile: mobile.trim().replace(/[\s()-]/g, ''),
            email: email.trim(),
            password,
            confirmPassword,
            deviceInfo: 'samik-seller-wizard',
          }),
        });
        if (!isSellerRole(res.user.role)) {
          clearSession();
          setErrorMsg(buildPortalUnauthorizedMessage(res.user.role, 'SELLER'));
          return;
        }
        setSession(res.accessToken, res.refreshToken, res.user);
        signedInUser = res.user;
      } else {
        const res = await apiRequest<{
          accessToken: string;
          refreshToken: string;
          user: AuthUser;
        }>('/auth/seller/login', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            email: email.trim(),
            password,
            deviceInfo: 'samik-seller-wizard',
          }),
        });
        if (!isSellerRole(res.user.role)) {
          clearSession();
          setErrorMsg(buildPortalUnauthorizedMessage(res.user.role, 'SELLER'));
          return;
        }
        setSession(res.accessToken, res.refreshToken, res.user);
        signedInUser = res.user;
      }
      onRegisteredOrSignedIn(signedInUser);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to proceed with seller account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Step 1: Seller Account Registration"
        subtitle="Create your Flipkart-style Seller Hub account or sign in to resume onboarding"
        action={
          <div className="flex gap-1.5">
            <Button
              size="sm"
              type="button"
              variant={mode === 'REGISTER' ? 'primary' : 'outline'}
              onClick={() => {
                setMode('REGISTER');
                setErrorMsg(null);
              }}
            >
              New Seller
            </Button>
            <Button
              size="sm"
              type="button"
              variant={mode === 'LOGIN' ? 'primary' : 'outline'}
              onClick={() => {
                setMode('LOGIN');
                setErrorMsg(null);
              }}
            >
              Resume Existing
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          {mode === 'REGISTER' && (
            <>
              <Input
                label="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Bikram Shrestha"
                required
              />
              <Input
                label="Mobile Number with Country Code"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+9779801234567 or +919876543210"
                hint="Example: +9779801234567 (Nepal) or +919876543210 (India)"
                required
              />
            </>
          )}
          <div className={mode === 'LOGIN' ? 'sm:col-span-2' : ''}>
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seller@himalayanmart.com"
              required
            />
          </div>
          <Input
            label="Password"
            type="password"
            enablePasswordToggle
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="e.g. Seller@2026"
            hint={
              mode === 'REGISTER'
                ? '8–64 chars with uppercase, lowercase, number & symbol'
                : undefined
            }
            required
          />
          {mode === 'REGISTER' && (
            <Input
              label="Confirm Password"
              type="password"
              enablePasswordToggle
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              required
            />
          )}

          <div className="sm:col-span-2 flex items-center justify-between pt-2">
            <p className="text-xs text-[var(--ink-muted)]">
              Both Email OTP and Mobile SMS OTP verification are mandatory after account creation.
            </p>
            <Button type="submit" loading={busy}>
              <UserPlus className="h-4 w-4" />{' '}
              {mode === 'REGISTER' ? 'Create Account & Verify OTPs' : 'Sign In & Resume'}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function Step2EmailOtpSection({
  email,
  emailVerified,
  onVerified,
  onNext,
}: {
  email: string;
  emailVerified: boolean;
  onVerified: () => Promise<void>;
  onNext: () => void;
}) {
  const { setSession } = useAppContext();
  const [targetEmail, setTargetEmail] = useState(email);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const sendOtp = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await apiRequest<DualOtpResponse>('/seller/verify-email/send-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: targetEmail.trim() }),
      });
      setCooldown(res.cooldownSeconds || 60);
      setInfoMsg(`${res.message} (${res.targetMasked}). Expires in 5 minutes.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send email OTP');
    } finally {
      setBusy(false);
    }
  };

  const confirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<ConfirmOtpResponse>('/seller/verify-email/confirm-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: targetEmail.trim(), otp: otp.trim() }),
      });
      setSession(res.accessToken, res.refreshToken, res.user);
      setInfoMsg('Email verified successfully (mobile verification remains independent).');
      await onVerified();
      onNext();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Invalid or expired Email OTP');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Step 2: Email OTP Verification"
        subtitle="Verify your business contact email independently via 6-digit OTP (5m expiry, 5 max attempts)"
        action={
          <Badge tone={emailVerified ? 'emerald' : 'amber'}>
            {emailVerified ? 'EMAIL VERIFIED' : 'VERIFICATION REQUIRED'}
          </Badge>
        }
      />
      <CardBody className="space-y-4">
        {emailVerified ? (
          <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Email <strong>{targetEmail}</strong> is verified.
            </span>
            <Button size="sm" onClick={onNext}>
              Continue to Step 3 (Mobile OTP)
            </Button>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
                {infoMsg}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label="Seller Email Address"
                type="email"
                value={targetEmail}
                onChange={(e) => setTargetEmail(e.target.value)}
                required
              />
              <Button
                type="button"
                variant="outline"
                disabled={cooldown > 0 || !targetEmail}
                loading={busy}
                onClick={() => void sendOtp()}
              >
                <Mail className="h-4 w-4" />
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Send 6-Digit Email OTP'}
              </Button>
            </div>

            <form onSubmit={confirmOtp} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label="Enter 6-Digit Email OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit numeric OTP"
                maxLength={6}
                required
              />
              <Button type="submit" loading={busy}>
                <ShieldCheck className="h-4 w-4" /> Verify Email OTP
              </Button>
            </form>
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function Step3MobileOtpSection({
  mobile,
  mobileVerified,
  emailVerified,
  onVerified,
  onNext,
}: {
  mobile: string;
  mobileVerified: boolean;
  emailVerified: boolean;
  onVerified: () => Promise<void>;
  onNext: () => void;
}) {
  const { setSession } = useAppContext();
  const [targetMobile, setTargetMobile] = useState(mobile);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const sendOtp = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await apiRequest<DualOtpResponse>('/seller/verify-mobile/send-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ mobile: targetMobile.trim() }),
      });
      setCooldown(res.cooldownSeconds || 60);
      setInfoMsg(`${res.message} (${res.targetMasked}). Expires in 5 minutes.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send mobile SMS OTP');
    } finally {
      setBusy(false);
    }
  };

  const confirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<ConfirmOtpResponse>('/seller/verify-mobile/confirm-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ mobile: targetMobile.trim(), otp: otp.trim() }),
      });
      setSession(res.accessToken, res.refreshToken, res.user);
      setInfoMsg('Mobile SMS OTP verified successfully.');
      await onVerified();
      if (res.bothVerified) onNext();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Invalid or expired Mobile OTP');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Step 3: Mobile SMS OTP Verification"
        subtitle="Verify your mobile number via SMS independently from email verification"
        action={
          <Badge tone={mobileVerified ? 'emerald' : 'amber'}>
            {mobileVerified ? 'MOBILE VERIFIED' : 'VERIFICATION REQUIRED'}
          </Badge>
        }
      />
      <CardBody className="space-y-4">
        {!emailVerified && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Reminder: Step 4 unlocks ONLY after BOTH Email OTP and Mobile OTP are verified.
          </div>
        )}

        {mobileVerified ? (
          <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Mobile <strong>{targetMobile}</strong> is verified.
            </span>
            {emailVerified && (
              <Button size="sm" onClick={onNext}>
                Proceed to Step 4 (Business Details)
              </Button>
            )}
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0049C9]">
                {infoMsg}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label="Mobile Number (with country code)"
                value={targetMobile}
                onChange={(e) => setTargetMobile(e.target.value)}
                required
              />
              <Button
                type="button"
                variant="outline"
                disabled={cooldown > 0 || !targetMobile}
                loading={busy}
                onClick={() => void sendOtp()}
              >
                <Smartphone className="h-4 w-4" />
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Send 6-Digit SMS OTP'}
              </Button>
            </div>

            <form onSubmit={confirmOtp} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label="Enter 6-Digit SMS OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit numeric OTP"
                maxLength={6}
                required
              />
              <Button type="submit" loading={busy}>
                <ShieldCheck className="h-4 w-4" /> Verify Mobile OTP
              </Button>
            </form>
          </>
        )}
      </CardBody>
    </Card>
  );
}
