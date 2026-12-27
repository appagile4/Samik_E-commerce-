'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';

export default function SellerForgotPasswordPage() {
  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'RESET' | 'DONE'>('EMAIL');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiRequest('/auth/password/forgot', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: email.trim(), purpose: 'PASSWORD_RESET' }),
      });
      setStep('OTP');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send reset OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ resetToken?: string }>('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
          purpose: 'PASSWORD_RESET',
        }),
      });
      if (!res.resetToken) {
        setErrorMsg('Verification could not be completed. Please request a new verification code.');
        return;
      }
      setResetToken(res.resetToken);
      setStep('RESET');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'The verification code is incorrect or expired. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/.test(password)) {
      setErrorMsg(
        'Password must be 8–64 characters and include uppercase, lowercase, a number, and a special character.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('New password and confirmation password do not match.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ resetToken, password, confirmPassword }),
      });
      setStep('DONE');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-7 shadow-sm">
        <div className="mb-5 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2">
            <Image
              src="/samik-icon.png"
              alt="Samik Seller Hub"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
            <span className="text-sm font-extrabold text-[#0F172A]">
              Samik <span className="text-[#0049C9]">Seller Hub</span>
            </span>
          </Link>
          <KeyRound className="h-5 w-5 text-[#0049C9]" />
        </div>

        <h1 className="text-lg font-extrabold text-[#0F172A]">Reset Seller Password</h1>
        <p className="mt-1 text-xs text-[#64748B]">
          Verify your registered seller email with a 6-digit OTP to set a new password.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#B91C1C]">
            {errorMsg}
          </div>
        )}

        {step === 'EMAIL' && (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
            <Input
              label="Registered Seller Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seller@yourstore.com.np"
            />
            <Button type="submit" fullWidth loading={busy}>
              Send 6-Digit Recovery OTP
            </Button>
          </form>
        )}

        {step === 'OTP' && (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            <p className="rounded-lg bg-[#EFF6FF] px-3 py-2 text-xs text-[#0049C9]">
              A 6-digit recovery code was sent to <strong>{email.trim()}</strong> via email.
            </p>
            <Input
              label="Enter 6-Digit Email OTP"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
            />
            <Button type="submit" fullWidth loading={busy}>
              Verify Recovery OTP
            </Button>
          </form>
        )}

        {step === 'RESET' && (
          <form noValidate onSubmit={handleResetPassword} className="mt-5 space-y-4">
            <Input
              label="New Strong Password"
              type="password"
              enablePasswordToggle
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 chars, upper, lower, number & symbol"
            />
            <Input
              label="Confirm New Password"
              type="password"
              enablePasswordToggle
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
            />
            <Button type="submit" fullWidth loading={busy}>
              Reset Seller Password
            </Button>
          </form>
        )}

        {step === 'DONE' && (
          <div className="mt-5 space-y-4 rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] p-4 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#0F766E]" />
            <p className="text-sm font-bold text-[#0F172A]">Password updated successfully</p>
            <Link href="/seller/login" className="block">
              <Button fullWidth size="sm">
                Continue to Seller Sign In
              </Button>
            </Link>
          </div>
        )}

        <div className="mt-5 border-t border-[#E2E8F0] pt-4 text-center">
          <Link
            href="/seller/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0049C9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Seller Login
          </Link>
        </div>
      </div>
    </div>
  );
}
