'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, KeyRound, ShieldCheck, Store } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { buildPortalUnauthorizedMessage, isSellerRole } from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

function SellerLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, setSession, clearSession } = useAppContext();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );

  useEffect(() => {
    if (authLoading || !user || user.role !== 'VENDOR') return;
    const isApproved =
      user.sellerOnboardingStatus === 'APPROVED' || Boolean(user.vendorId);
    router.replace(isApproved ? '/seller/dashboard' : '/seller/onboarding');
  }, [authLoading, router, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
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
          deviceInfo: 'samik-seller-portal',
        }),
      });

      if (!isSellerRole(res.user.role)) {
        clearSession();
        setErrorMsg(buildPortalUnauthorizedMessage(res.user.role, 'SELLER'));
        return;
      }

      setSession(res.accessToken, res.refreshToken, res.user);
      const isApproved =
        res.user.sellerOnboardingStatus === 'APPROVED' || Boolean(res.user.vendorId);
      router.push(isApproved ? '/seller/dashboard' : '/seller/onboarding');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to sign in. Check credentials.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex flex-col justify-center py-10 px-4">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm grid lg:grid-cols-[1.05fr_1fr]">
        {/* Brand Side Panel */}
        <div className="bg-gradient-to-br from-[#0049C9] via-[#00389E] to-[#00266B] p-8 text-white flex flex-col justify-between">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="rounded-lg bg-white p-1.5">
                <Image
                  src="/samik-icon.png"
                  alt="Samik Shopping"
                  width={30}
                  height={30}
                  className="h-7 w-7 object-contain"
                />
              </div>
              <span className="text-lg font-extrabold tracking-tight">
                Samik <span className="text-[#FFEA05]">Seller Hub</span>
              </span>
            </Link>

            <h1 className="mt-8 text-2xl font-extrabold leading-tight">
              Manage your Nepal storefront at marketplace scale.
            </h1>
            <p className="mt-3 text-sm text-white/80 leading-relaxed">
              Track live suborders, atomic warehouse inventory, NPR settlements, payouts, and product catalogs across all 7 provinces.
            </p>
          </div>

          <div className="mt-8 space-y-3 border-t border-white/15 pt-6 text-xs text-white/90">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#FFEA05] shrink-0" />
              <span>Tenant-isolated Seller APIs with verified KYC & bank security</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Store className="h-4 w-4 text-[#FFEA05] shrink-0" />
              <span>Approved sellers route straight to your live Operations Dashboard</span>
            </div>
          </div>
        </div>

        {/* Form Side Panel */}
        <div className="p-8 flex flex-col justify-center">
          <div className="mb-6">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0049C9]">
              Seller Central Access
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-[#0F172A]">
              Sign in to Seller Account
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Enter your registered Samik Seller credentials.
            </p>
          </div>

          {user && !isSellerRole(user.role) && (
            <div className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
              {buildPortalUnauthorizedMessage(user.role, 'SELLER')}
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Seller Email Address"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seller@yourstore.com.np"
            />
            <Input
              label="Password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />

            <div className="flex items-center justify-between text-xs">
              <Link
                href="/seller/verify-otp"
                className="font-semibold text-[#475569] hover:text-[#0049C9]"
              >
                Verify Email / Mobile OTP
              </Link>
              <Link
                href="/seller/forgot-password"
                className="inline-flex items-center gap-1 font-semibold text-[#0049C9] hover:underline"
              >
                <KeyRound className="h-3.5 w-3.5" /> Forgot password?
              </Link>
            </div>

            <Button type="submit" fullWidth loading={submitting}>
              Sign In to Seller Hub <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 border-t border-[#E2E8F0] pt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#64748B]">New to Samik Shopping?</span>
            <Link href="/seller/onboarding" className="font-bold text-[#0049C9] hover:underline">
              Register New Seller Account →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SellerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-sm font-medium text-[#475569]">
          Loading Seller Central Login...
        </div>
      }
    >
      <SellerLoginContent />
    </Suspense>
  );
}
