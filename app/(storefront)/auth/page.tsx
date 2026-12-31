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
import {
  API_BASE_URL,
  apiRequest,
  ApiClientError,
  formatUserFriendlyErrorMessage,
} from '@/lib/api-client';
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

function sanitizeGoogleClientId(rawValue: string | undefined): string {
  const cleaned = (rawValue || '').trim();
  if (!cleaned || /^your-google/i.test(cleaned) || !cleaned.endsWith('.apps.googleusercontent.com')) {
    return '';
  }
  return cleaned;
}

function hasVisibleGoogleIframe(container: HTMLElement | null): boolean {
  if (!container || typeof window === 'undefined') return false;
  const frames = Array.from(container.querySelectorAll('iframe'));
  return frames.some((frame) => {
    const src = frame.getAttribute('src') || '';
    if (!src.includes('accounts.google.com')) return false;
    const style = window.getComputedStyle(frame);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = frame.getBoundingClientRect();
    return rect.width >= 120 && rect.height >= 24;
  });
}

const GOOGLE_CLIENT_ID = sanitizeGoogleClientId(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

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
  const [otpStep, setOtpStep] = useState<
    'REQUEST' | 'VERIFY' | 'COMPLETE_REG' | 'NEW_PASSWORD'
  >('REQUEST');
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [registrationToken, setRegistrationToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+977');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Google Sign-In state
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [gsiFallback, setGsiFallback] = useState(!GOOGLE_CLIENT_ID);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(
    searchParams.get('deleted') === '1'
      ? 'Your Samik Shopping customer account has been permanently deleted.'
      : null,
  );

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

  const openEmailTab = (tab: 'PASSWORD' | 'OTP' | 'FORGOT') => {
    if (tab !== emailTab && (tab === 'FORGOT' || emailTab === 'FORGOT')) {
      setOtpStep('REQUEST');
      setOtpCode('');
      setResendSeconds(0);
      setPassword('');
      setConfirmPassword('');
      setInfoMsg(null);
    }
    setEmailTab(tab);
    setErrorMsg(null);
  };

  const handleVerifyResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ resetToken?: string }>('/auth/email/otp/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          otp: otpCode.trim(),
          purpose: 'PASSWORD_RESET',
        }),
      });
      if (!res.resetToken) {
        setErrorMsg('Verification could not be completed. Please request a new code.');
        return;
      }
      setResetToken(res.resetToken);
      setOtpStep('NEW_PASSWORD');
      setInfoMsg('Code verified. Please choose a new password.');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'The verification code is incorrect or expired.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/.test(password)) {
      setErrorMsg(
        'Password must be 8–64 characters and include uppercase, lowercase, a number, and a special character.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and confirmation password do not match.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ resetToken, password, confirmPassword }),
      });
      openEmailTab('PASSWORD');
      setInfoMsg('Your password has been changed. Please sign in with the new password.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to reset your password.');
    } finally {
      setLoading(false);
    }
  };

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
      const path =
        purpose === 'PASSWORD_RESET' ? '/auth/password/forgot' : '/auth/email/otp/request';
      await apiRequest<{ message?: string }>(path, {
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

      if (res.status === 'AUTHENTICATED' && 'accessToken' in res && res.accessToken && res.refreshToken && res.user) {
        if (!routeAfterAuth(res.user)) return;
        setSession(res.accessToken, res.refreshToken, res.user);
        router.push('/');
        return;
      }
      if ('registrationToken' in res && res.registrationToken) {
        setRegistrationToken(res.registrationToken);
        setOtpStep('COMPLETE_REG');
        setInfoMsg('Email verified! Complete your profile and set a strong password.');
        return;
      }
      setErrorMsg('Unable to verify your code right now. Please request a new code.');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'The verification code is incorrect or expired.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setErrorMsg('Password and confirmation password do not match.');
      return;
    }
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
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to complete registration. Please check your details and try again.',
      );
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

  const startBackendGoogleOAuth = useCallback(() => {
    setLoading(true);
    setErrorMsg(null);
    const originRedirect =
      typeof window !== 'undefined' && window.location.origin
        ? `?redirect_uri=${encodeURIComponent(window.location.origin)}`
        : '';
    window.location.assign(`${API_BASE_URL}/auth/google${originRedirect}`);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || gsiReady) return;
    const gWin = window as unknown as GoogleAccountsWindow;
    if (!gWin.google?.accounts?.id) return;
    const timer = window.setTimeout(() => {
      setGsiReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [gsiReady]);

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

    // If Google Identity Services rejects the origin or fails to mount a visible interactive iframe,
    // fall back to the backend OAuth Authorization Code flow so "Continue with Google" remains usable.
    const verifyTimer = window.setTimeout(() => {
      if (!hasVisibleGoogleIframe(container)) {
        setGsiFallback(true);
      }
    }, 900);

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => renderGoogleBtn());
      ro.observe(container);
    }
    return () => {
      window.clearTimeout(verifyTimer);
      ro?.disconnect();
    };
  }, [authChannel, gsiReady, submitGoogleCredential]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const googleCode = params.get('google_code');
    const googleError = params.get('google_error');
    if (!googleCode && !googleError) return;

    const cleanPath = window.location.pathname || '/auth';
    const timer = setTimeout(() => {
      if (googleError) {
        setErrorMsg(
          formatUserFriendlyErrorMessage(
            googleError,
            undefined,
            'Unable to complete Google Sign-In. Please try again.',
          ),
        );
        window.history.replaceState({}, '', cleanPath);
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
              window.history.replaceState({}, '', cleanPath);
              return;
            }
            setSession(res.accessToken, res.refreshToken, res.user);
            router.replace('/');
          })
          .catch((err) => {
            setErrorMsg(
              err instanceof ApiClientError
                ? err.message
                : 'Unable to complete Google Sign-In. Please try again.',
            );
            window.history.replaceState({}, '', cleanPath);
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
        onError={() => setGsiFallback(true)}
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
              {GOOGLE_CLIENT_ID && !gsiFallback && (
                <div
                  ref={googleButtonRef}
                  onClickCapture={(e) => {
                    if (!hasVisibleGoogleIframe(e.currentTarget)) {
                      e.preventDefault();
                      e.stopPropagation();
                      startBackendGoogleOAuth();
                    }
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center"
                />
              )}
              {gsiFallback && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={startBackendGoogleOAuth}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded border border-[#dadce0] bg-white px-4 py-2 text-sm font-semibold text-[#3c4043] shadow-xs transition hover:bg-[#f8faff] disabled:opacity-60"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>{loading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
                </button>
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
                    onClick={() => openEmailTab('PASSWORD')}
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
                    onClick={() => openEmailTab('OTP')}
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
                  <div className="flex justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openEmailTab('FORGOT')}
                      className="text-xs font-medium text-[var(--brand-crimson)] hover:underline"
                    >
                      Forgot password?
                    </button>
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

              {emailTab === 'FORGOT' && otpStep === 'REQUEST' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRequestOtp('PASSWORD_RESET');
                  }}
                  className="space-y-3.5"
                >
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Enter your account email and we will send a code to set a new password.
                  </p>
                  <Input
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com.np"
                    required
                  />
                  <Button type="submit" fullWidth loading={loading}>
                    Send Reset Code
                  </Button>
                </form>
              )}

              {emailTab === 'FORGOT' && otpStep === 'VERIFY' && (
                <form onSubmit={handleVerifyResetCode} className="space-y-3.5">
                  <Input
                    label="6-Digit Reset Code"
                    inputMode="numeric"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    maxLength={6}
                    placeholder="123456"
                    required
                  />
                  <div className="flex justify-end text-xs">
                    <button
                      type="button"
                      disabled={resendSeconds > 0 || loading}
                      onClick={() => void handleRequestOtp('PASSWORD_RESET')}
                      className="font-semibold text-[var(--brand-crimson)] disabled:opacity-40"
                    >
                      {resendSeconds > 0 ? `Resend available in ${resendSeconds}s` : 'Resend code'}
                    </button>
                  </div>
                  <Button type="submit" fullWidth loading={loading}>
                    Verify Code
                  </Button>
                </form>
              )}

              {emailTab === 'FORGOT' && otpStep === 'NEW_PASSWORD' && (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  <Input
                    label="New Password"
                    type="password"
                    enablePasswordToggle
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    hint="8–64 characters with uppercase, lowercase, a number and a special character."
                    required
                  />
                  <Input
                    label="Confirm New Password"
                    type="password"
                    enablePasswordToggle
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" fullWidth loading={loading}>
                    Save New Password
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

          <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-center text-[11px] leading-relaxed text-[#64748B]">
            By continuing, you agree to Samik Shopping&apos;s{' '}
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
