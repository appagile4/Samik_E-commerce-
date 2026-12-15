'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ApiClientError, apiRequest } from '@/lib/api-client';

interface ActivationPreview {
  valid: boolean;
  email: string;
  fullName: string;
  accountType: string;
  employeeId?: string;
  bloggerId?: string;
  supportDepartment?: string;
  supportRole?: string;
  bloggerRole?: string;
  expiresAt: string;
  loginPath: string;
}

function ActivateAccountInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') || '';

  const [token, setToken] = useState(tokenParam);
  const [preview, setPreview] = useState<ActivationPreview | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(Boolean(tokenParam));

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activatedResult, setActivatedResult] = useState<{
    email: string;
    loginPath: string;
  } | null>(null);

  const runVerify = async (rawToken: string) => {
    if (!rawToken.trim()) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const data = await apiRequest<ActivationPreview>('/auth/activation/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ token: rawToken.trim() }),
      });
      setPreview(data);
    } catch (err) {
      setPreview(null);
      setVerifyError(
        err instanceof ApiClientError
          ? err.message
          : 'This activation invitation is invalid or expired.',
      );
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (!tokenParam.trim()) return;
    let cancelled = false;
    apiRequest<ActivationPreview>('/auth/activation/verify', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ token: tokenParam.trim() }),
    })
      .then((data) => {
        if (!cancelled) {
          setPreview(data);
          setVerifyError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreview(null);
          setVerifyError(
            err instanceof ApiClientError
              ? err.message
              : 'This activation invitation is invalid or expired.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setVerifying(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tokenParam]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setSubmitError('Password and confirm password do not match.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiRequest<{ activated: boolean; email: string; loginPath: string }>(
        '/auth/activation/complete',
        {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            token: token.trim(),
            password,
            confirmPassword,
          }),
        },
      );
      setActivatedResult({ email: res.email, loginPath: res.loginPath });
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : 'Unable to complete account activation.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0049C9] text-white">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#0F172A]">
            Activate Shopixo Portal Account
          </h1>
          <p className="text-xs text-[#475569]">
            Set your private password to activate your Support Staff or Blogger invitation.
          </p>
        </div>

        <Card>
          <CardHeader
            title="Account Activation"
            subtitle="Invitations expire after 48 hours for platform security"
          />
          <CardBody className="space-y-4">
            {activatedResult ? (
              <div className="space-y-4 text-center py-2">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-extrabold text-[#0F172A]">Account Activated!</h2>
                <p className="text-xs text-[#475569]">
                  <strong>{activatedResult.email}</strong> is now active. Sign in through your assigned portal below.
                </p>
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => router.push(activatedResult.loginPath)}
                >
                  Continue to Assigned Portal Login
                </Button>
              </div>
            ) : verifying ? (
              <div className="py-6 text-center text-xs font-semibold text-[#475569]">
                Verifying activation link...
              </div>
            ) : verifyError ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{verifyError}</span>
                </div>
                <Link href="/" className="block text-center text-xs font-semibold text-[#0049C9]">
                  Return to Shopixo Home
                </Link>
              </div>
            ) : !preview ? (
              <div className="space-y-3">
                <label className="block text-xs font-bold text-[#334155]">
                  Activation Token
                </label>
                <input
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste activation token from email invitation"
                  className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
                />
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={!token.trim()}
                  onClick={() => runVerify(token)}
                >
                  Verify Invitation Token
                </Button>
              </div>
            ) : (
              <form onSubmit={handleActivate} className="space-y-4">
                <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] p-3.5 text-xs space-y-1">
                  <p className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-[#0049C9]" />
                    {preview.fullName} ({preview.email})
                  </p>
                  <p className="text-[#475569]">
                    {preview.accountType === 'BLOGGER'
                      ? `Blogger Role: ${preview.bloggerRole || 'BLOGGER'} (${preview.bloggerId || ''})`
                      : `Department: ${preview.supportDepartment || ''} • Role: ${preview.supportRole || ''} (${preview.employeeId || ''})`}
                  </p>
                </div>

                {submitError && (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
                    {submitError}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#334155]">Create Strong Password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder="Min 8 chars, upper, lower, number, symbol"
                      className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#334155]">Confirm Password</label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
                  />
                </div>

                <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? 'Activating Account...' : 'Activate Account & Set Password'}
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export default function ActivateAccountPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[#475569]">
          Loading account activation...
        </div>
      }
    >
      <ActivateAccountInner />
    </Suspense>
  );
}
