'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Mail, Phone, ShieldCheck, User, UserPlus } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { buildPortalUnauthorizedMessage, isCustomerRole } from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export default function CustomerRegisterPage() {
  const router = useRouter();
  const { user, setSession, clearSession } = useAppContext();

  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'COMPLETE'>('EMAIL');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+97798');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    setInfoMsg(null);
    try {
      await apiRequest('/auth/email/otp/request', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: email.trim(), purpose: 'EMAIL_AUTH' }),
      });
      setInfoMsg(`A 6-digit verification code was sent to ${email.trim()}.`);
      setStep('OTP');
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Unable to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiRequest<{
        status?: string;
        requiresRegistration?: boolean;
        registrationToken?: string;
        accessToken?: string;
        refreshToken?: string;
        user?: AuthTokensResponse['user'];
      }>('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
          purpose: 'EMAIL_AUTH',
        }),
      });
      if ((res.requiresRegistration || res.status === 'REGISTRATION_REQUIRED') && res.registrationToken) {
        setRegistrationToken(res.registrationToken);
        setStep('COMPLETE');
        setInfoMsg('Email verified! Complete your Customer profile to finish registration.');
        return;
      }
      if (res.accessToken && res.refreshToken && res.user) {
        if (!isCustomerRole(res.user.role)) {
          clearSession();
          setErrMsg(buildPortalUnauthorizedMessage(res.user.role, 'CUSTOMER'));
          return;
        }
        setSession(res.accessToken, res.refreshToken, res.user);
        router.replace('/customer');
        return;
      }
      setErrMsg('Unable to verify your code right now. Please request a new code and try again.');
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'The verification code is incorrect or expired.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setErrMsg('Password and confirmation password do not match.');
      return;
    }
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiRequest<AuthTokensResponse>('/auth/customer/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          registrationToken,
          fullName: fullName.trim(),
          phone: phone.trim(),
          password,
          confirmPassword,
        }),
      });
      if (!isCustomerRole(res.user.role)) {
        clearSession();
        setErrMsg(buildPortalUnauthorizedMessage(res.user.role, 'CUSTOMER'));
        return;
      }
      setSession(res.accessToken, res.refreshToken, res.user);
      router.replace('/customer');
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Customer registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader
          title="Customer Registration"
          subtitle="Create your Samik Shopping Customer account (CUSTOMER role enforced)"
        />
        <CardBody className="space-y-4">
          {user && isCustomerRole(user.role) && (
            <div className="rounded-md border border-[#BCE5DF] bg-[#ECFDF5] p-3 text-xs font-semibold text-[#065F46]">
              Signed in as {user.email}.{' '}
              <Link href="/customer" className="underline font-bold">
                Go to Customer Hub
              </Link>
            </div>
          )}

          {errMsg && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
              {errMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-md border border-[#BCE5DF] bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]">
              {infoMsg}
            </div>
          )}

          {step === 'EMAIL' && (
            <form onSubmit={handleRequestOtp} className="space-y-3.5">
              <Input
                label="Email Address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@example.com"
                required
              />
              <Button type="submit" variant="primary" fullWidth loading={busy}>
                <Mail className="h-4 w-4" />
                Send Verification OTP
              </Button>
            </form>
          )}

          {step === 'OTP' && (
            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              <Input
                label="6-Digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                maxLength={6}
                placeholder="123456"
                required
              />
              <Button type="submit" variant="primary" fullWidth loading={busy}>
                Verify Email Code
              </Button>
            </form>
          )}

          {step === 'COMPLETE' && (
            <form onSubmit={handleCompleteRegistration} className="space-y-3">
              <div className="relative">
                <User className="hidden" />
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Shrestha"
                  required
                />
              </div>
              <div className="relative">
                <Phone className="hidden" />
                <Input
                  label="Mobile Number (+977)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+9779801234567"
                  required
                />
              </div>
              <div className="relative">
                <Lock className="hidden" />
                <Input
                  label="Password"
                  type="password"
                  enablePasswordToggle
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Input
                label="Confirm Password"
                type="password"
                enablePasswordToggle
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" fullWidth loading={busy}>
                <UserPlus className="h-4 w-4" />
                Create Customer Account
              </Button>
            </form>
          )}

          <div className="border-t border-[#E2E8F0] pt-3 space-y-2 text-xs text-[#475569]">
            <p className="flex items-center gap-1.5 text-[11px] text-[#065F46]">
              <ShieldCheck className="h-4 w-4" />
              Customer registrations always create Customer-only accounts.
            </p>
            <p className="text-[11px] leading-relaxed text-[#64748B]">
              By creating an account, you agree to our{' '}
              <Link href="/terms" className="font-semibold text-[#0049C9] hover:underline">
                Terms &amp; Conditions
              </Link>
              ,{' '}
              <Link href="/return-policy" className="font-semibold text-[#0049C9] hover:underline">
                Return Policy
              </Link>
              , and{' '}
              <Link href="/privacy" className="font-semibold text-[#0049C9] hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
            <div className="flex items-center justify-between">
              <span>Already have a Customer account?</span>
              <Link href="/customer/login" className="font-bold text-[#0049C9] hover:underline">
                Customer Login
              </Link>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
