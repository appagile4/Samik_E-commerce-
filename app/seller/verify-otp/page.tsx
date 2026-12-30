'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { AuthUser } from '@/lib/types';

export default function SellerVerifyOtpPage() {
  const { user, refreshSession, updateUser } = useAppContext();
  const [email, setEmail] = useState(user?.email || '');
  const [emailOtp, setEmailOtp] = useState('');
  const [mobile, setMobile] = useState(user?.phone || '');
  const [mobileOtp, setMobileOtp] = useState('');
  const [emailDone, setEmailDone] = useState(Boolean(user?.emailVerified));
  const [mobileDone, setMobileDone] = useState(Boolean(user?.phoneVerified));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const handleSendEmailOtp = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy('send-email');
    try {
      await apiRequest('/seller/verify-email/send-otp', {
        method: 'POST',
        body: JSON.stringify({ email: (email || user?.email || '').trim() }),
      });
      setStatusMsg('Verification OTP sent to your registered email address.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send email OTP');
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmEmailOtp = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy('confirm-email');
    try {
      const res = await apiRequest<{ user?: AuthUser }>('/seller/verify-email/confirm-otp', {
        method: 'POST',
        body: JSON.stringify({ email: (email || user?.email || '').trim(), otp: emailOtp.trim() }),
      });
      setEmailDone(true);
      updateUser({ emailVerified: true, ...(res.user ?? {}) });
      await refreshSession();
      setStatusMsg('Email verification completed!');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Invalid email OTP');
    } finally {
      setBusy(null);
    }
  };

  const handleSendMobileOtp = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy('send-mobile');
    try {
      await apiRequest('/seller/verify-mobile/send-otp', {
        method: 'POST',
        body: JSON.stringify({ mobile: (mobile || user?.phone || '').trim() }),
      });
      setStatusMsg('Mobile verification OTP dispatched.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send mobile OTP');
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmMobileOtp = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy('confirm-mobile');
    try {
      const res = await apiRequest<{ user?: AuthUser }>('/seller/verify-mobile/confirm-otp', {
        method: 'POST',
        body: JSON.stringify({
          mobile: (mobile || user?.phone || '').trim(),
          otp: mobileOtp.trim(),
        }),
      });
      setMobileDone(true);
      updateUser({ phoneVerified: true, ...(res.user ?? {}) });
      await refreshSession();
      setStatusMsg('Mobile verification completed!');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Invalid mobile OTP');
    } finally {
      setBusy(null);
    }
  };

  return (
    <SellerPortalShell
      title="Email & Mobile OTP Verification"
      subtitle="Verify your primary contact channels to activate onboarding and security notifications"
      allowPendingSeller
    >
      <div className="mx-auto max-w-3xl space-y-5">
        {statusMsg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          {/* Email OTP */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Email Verification</h2>
              {emailDone ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4" /> Verified
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#B45309]">Pending</span>
              )}
            </div>
            <Input
              label="Seller Email"
              type="email"
              value={email || user?.email || ''}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              loading={busy === 'send-email'}
              onClick={handleSendEmailOtp}
            >
              Send Email OTP
            </Button>
            <Input
              label="6-Digit Email OTP"
              value={emailOtp}
              onChange={(e) => setEmailOtp(e.target.value)}
              placeholder="123456"
            />
            <Button
              fullWidth
              size="sm"
              loading={busy === 'confirm-email'}
              onClick={handleConfirmEmailOtp}
              disabled={!emailOtp.trim()}
            >
              Verify Email OTP
            </Button>
          </div>

          {/* Mobile OTP */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Mobile Verification</h2>
              {mobileDone ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4" /> Verified
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#B45309]">Pending</span>
              )}
            </div>
            <Input
              label="Nepal Mobile Number"
              value={mobile || user?.phone || ''}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="+97798XXXXXXXX"
            />
            <Button
              size="sm"
              variant="outline"
              loading={busy === 'send-mobile'}
              onClick={handleSendMobileOtp}
            >
              Send Mobile OTP
            </Button>
            <Input
              label="6-Digit Mobile OTP"
              value={mobileOtp}
              onChange={(e) => setMobileOtp(e.target.value)}
              placeholder="123456"
            />
            <Button
              fullWidth
              size="sm"
              loading={busy === 'confirm-mobile'}
              onClick={handleConfirmMobileOtp}
              disabled={!mobileOtp.trim()}
            >
              Verify Mobile OTP
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 text-[#475569]">
            <ShieldCheck className="h-4 w-4 text-[#0049C9]" />
            <span>Both channels verified? Continue with Seller Onboarding or Dashboard.</span>
          </div>
          <Link
            href="/seller/onboarding"
            className="inline-flex items-center gap-1 font-bold text-[#0049C9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Return to Onboarding
          </Link>
        </div>
      </div>
    </SellerPortalShell>
  );
}
