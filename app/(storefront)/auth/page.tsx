'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { buildPortalUnauthorizedMessage, isCustomerRole } from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

interface GoogleAccountsWindow {
  google?: {
    accounts?: {
      id?: {
        initialize: (cfg: {
          client_id: string;
          callback: (resp: { credential?: string }) => void;
        }) => void;
        renderButton: (el: HTMLElement, opts: Record<string, string | number>) => void;
      };
    };
  };
}

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

function CustomerAuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setSession, clearSession } = useAppContext();

  const [authChannel, setAuthChannel] = useState<'ROOT' | 'EMAIL'>('ROOT');
  const [emailTab, setEmailTab] = useState<'PASSWORD' | 'OTP' | 'FORGOT'>('PASSWORD');

  // Password login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // OTP flow state
  const [otpStep, setOtpStep] = useState<'REQUEST' | 'VERIFY' | 'COMPLETE_REG'>('REQUEST');
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [registrationToken, setRegistrationToken] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+977');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Google Sign-In state
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => setResendSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  const routeAfterAuth = useCallback(
    (signedInUser: AuthUser): boolean => {
      if (!isCustomerRole(signedInUser.role)) {
        clearSession();
        setErrorMsg(buildPortalUnauthorizedMessage(signedInUser.role, 'CUSTOMER'));
        return false;
      }
      return true;
    },
    [clearSession],
  );

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<AuthTokensResponse>('/auth/customer/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email,
          password,
          deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 64) : 'web',
        }),
      });
      if (!routeAfterAuth(res.user)) return;
      setSession(res.accessToken, res.refreshToken, res.user);
      router.push('/');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async (purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET') => {
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await apiRequest<{ message?: string }>('/auth/email/otp/request', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email, purpose }),
      });
      setOtpStep('VERIFY');
      setResendSeconds(60);
      setInfoMsg(`A 6-digit verification code was sent to ${email}. Check your inbox or spam folder.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'OTP request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<
        | ({ status: 'AUTHENTICATED' } & AuthTokensResponse)
        | { status: 'REGISTRATION_REQUIRED'; registrationToken: string }
      >('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email, otp: otpCode, purpose: 'EMAIL_AUTH' }),
      });

      if (res.status === 'AUTHENTICATED') {
        if (!routeAfterAuth(res.user)) return;
        setSession(res.accessToken, res.refreshToken, res.user);
        router.push('/');
        return;
      }
      setRegistrationToken(res.registrationToken);
      setOtpStep('COMPLETE_REG');
      setInfoMsg('Email verified! Complete your profile and set a strong password.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<AuthTokensResponse>('/auth/customer/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          registrationToken,
          fullName,
          phone,
          password,
          confirmPassword,
        }),
      });
      if (!routeAfterAuth(res.user)) return;
      setSession(res.accessToken, res.refreshToken, res.user);
      router.push('/');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const submitGoogleCredential = useCallback(
    async (credential: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiRequest<AuthTokensResponse>('/auth/google/token', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ idToken: credential }),
        });
        if (!routeAfterAuth(res.user)) return;
        setSession(res.accessToken, res.refreshToken, res.user);
        router.push('/');
      } catch (err) {
        setErrorMsg(err instanceof ApiClientError ? err.message : 'Google authentication failed');
      } finally {
        setLoading(false);
      }
    },
    [routeAfterAuth, router, setSession],
  );

  useEffect(() => {
    if (authChannel !== 'ROOT' || !GOOGLE_CLIENT_ID || !googleButtonRef.current) {
      return;
    }
    const gWin = window as unknown as GoogleAccountsWindow;
    const idApi = gWin.google?.accounts?.id;
    const container = googleButtonRef.current;
    if (!idApi) return;

    idApi.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (resp) => {
        if (resp.credential) {
          void submitGoogleCredential(resp.credential);
        }
      },
    });

    const renderGoogleBtn = () => {
      if (!container) return;
      const measured = Math.floor(container.getBoundingClientRect().width || 400);
      const btnWidth = Math.min(400, Math.max(220, measured));
      container.innerHTML = '';
      idApi.renderButton(container, {
        theme: 'outline',
        size: 'large',
        width: btnWidth,
        text: 'continue_with',
      });
    };

    renderGoogleBtn();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => renderGoogleBtn());
      ro.observe(container);
      return () => ro.disconnect();
    }
    return undefined;
  }, [authChannel, gsiReady, submitGoogleCredential]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const googleCode = params.get('google_code');
    const googleError = params.get('google_error');
    if (!googleCode && !googleError) return;

    const timer = setTimeout(() => {
      if (googleError) {
        setErrorMsg(googleError);
        router.replace('/auth');
        return;
      }
      if (googleCode) {
        setLoading(true);
        setErrorMsg(null);
        void apiRequest<AuthTokensResponse>('/auth/google/exchange', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ code: googleCode }),
        })
          .then((res) => {
            if (!routeAfterAuth(res.user)) {
              router.replace('/customer/login');
              return;
            }
            setSession(res.accessToken, res.refreshToken, res.user);
            router.replace('/');
          })
          .catch((err) => {
            setErrorMsg(
              err instanceof ApiClientError ? err.message : 'Google Sign-In exchange failed',
            );
            router.replace('/customer/login');
          })
          .finally(() => setLoading(false));
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [routeAfterAuth, router, setSession]);

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={() => setGsiReady(true)}
      />
      <Card>
        <CardHeader
          title="Customer Sign In"
          subtitle="Restricted strictly to Customer accounts — Seller, Delivery &amp; Admin portals use dedicated logins"
        />
        <CardBody className="space-y-5">
          {user && !isCustomerRole(user.role) && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
              {buildPortalUnauthorizedMessage(user.role, 'CUSTOMER')}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-xs font-medium text-[#991b1b]">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-md border border-[#bce5df] bg-[var(--trust-emerald-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--trust-emerald)]">
              {infoMsg}
            </div>
          )}

          {/* Primary Two Options */}
          {authChannel === 'ROOT' && (
            <div className="mx-auto w-full max-w-[400px] space-y-3">
              {GOOGLE_CLIENT_ID && (
                <div
                  ref={googleButtonRef}
                  className="flex min-h-[40px] w-full items-center justify-center"
                />
              )}
              <Button
                variant="primary"
                fullWidth
                size="md"
                onClick={() => setAuthChannel('EMAIL')}
              >
                <Mail className="h-4 w-4" />
                Continue with Email
              </Button>
              <p className="pt-1 text-center text-xs text-[var(--ink-muted)]">
                New customers can verify email via OTP and set up their password in one guided
                flow.
              </p>
            </div>
          )}

          {/* Email Flow: Password vs OTP */}
          {authChannel === 'EMAIL' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex rounded-md border border-[var(--border-hairline)] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailTab('PASSWORD');
                      setErrorMsg(null);
                    }}
                    className={`rounded px-3 py-1.5 text-xs font-semibold ${
                      emailTab === 'PASSWORD'
                        ? 'bg-[var(--ink-primary)] text-white'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailTab('OTP');
                      setErrorMsg(null);
                    }}
                    className={`rounded px-3 py-1.5 text-xs font-semibold ${
                      emailTab === 'OTP'
                        ? 'bg-[var(--ink-primary)] text-white'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Email OTP
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthChannel('ROOT')}
                  className="text-xs font-semibold text-[var(--brand-crimson)] hover:underline"
                >
                  Back
                </button>
              </div>

              {emailTab === 'PASSWORD' && (
                <form onSubmit={handlePasswordLogin} className="space-y-3.5">
                  <Input
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com.np"
                    required
                  />
                  <Input
                    label="Password"
                    type="password"
                    enablePasswordToggle
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEmailTab('OTP');
                        setOtpStep('REQUEST');
                      }}
                      className="text-xs font-medium text-[var(--brand-crimson)] hover:underline"
                    >
                      Sign in with Email OTP instead
                    </button>
                  </div>
                  <Button type="submit" variant="accent" fullWidth loading={loading}>
                    <KeyRound className="h-4 w-4" />
                    Sign In with Password
                  </Button>
                </form>
              )}

              {emailTab === 'OTP' && otpStep === 'REQUEST' && (
                <div className="space-y-3.5">
                  <Input
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com.np"
                    required
                  />
                  <Button
                    type="button"
                    fullWidth
                    loading={loading}
                    onClick={() => void handleRequestOtp('EMAIL_AUTH')}
                  >
                    Send 6-Digit Verification OTP
                  </Button>
                </div>
              )}

              {emailTab === 'OTP' && otpStep === 'VERIFY' && (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <Input
                    label="6-Digit Email OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    maxLength={6}
                    placeholder="123456"
                    required
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--ink-muted)]">
                      {resendSeconds > 0
                        ? `Resend available in ${resendSeconds}s`
                        : 'Did not receive code?'}
                    </span>
                    <button
                      type="button"
                      disabled={resendSeconds > 0 || loading}
                      onClick={() => void handleRequestOtp('EMAIL_AUTH')}
                      className="font-semibold text-[var(--brand-crimson)] disabled:opacity-40"
                    >
                      Resend OTP
                    </button>
                  </div>
                  <Button type="submit" fullWidth loading={loading}>
                    Verify OTP
                  </Button>
                </form>
              )}

              {emailTab === 'OTP' && otpStep === 'COMPLETE_REG' && (
                <form onSubmit={handleCompleteRegistration} className="space-y-3">
                  <Input
                    label="Full Name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Shrestha"
                    required
                  />
                  <Input
                    label="Nepal Phone (+977)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+9779801234567"
                    required
                  />
                  <Input
                    label="Create Password"
                    type="password"
                    enablePasswordToggle
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    hint="8+ chars with uppercase, lowercase, number, and symbol"
                    required
                  />
                  <Input
                    label="Confirm Password"
                    type="password"
                    enablePasswordToggle
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" fullWidth loading={loading}>
                    Create Customer Account
                  </Button>
                </form>
              )}
              <div className="pt-2 flex items-center justify-between border-t border-[#E2E8F0] text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1 text-[#065F46] font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" /> Customer-only login
                </span>
                <Link href="/customer/register" className="font-bold text-[#0049C9] hover:underline">
                  Create Customer Account
                </Link>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function CustomerAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-lg px-4 py-12 text-center text-sm text-[#475569]">
          Loading Customer Sign In...
        </div>
      }
    >
      <CustomerAuthContent />
    </Suspense>
  );
}
