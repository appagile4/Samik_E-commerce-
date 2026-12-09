'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, LayoutDashboard, Menu, ShieldCheck, Store, X } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';

export function SellerMarketingHeader() {
  const { user } = useAppContext();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isSeller = user?.role === 'VENDOR';
  const isApproved =
    isSeller && (user?.sellerOnboardingStatus === 'APPROVED' || Boolean(user?.vendorId));

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Seller Hub Brand Only */}
        <Link href="/become-a-seller" className="flex items-center gap-2.5 shrink-0">
          <Image
            src="/samik-icon.png"
            alt="Samik Seller Hub"
            width={38}
            height={38}
            className="h-9 w-9 object-contain"
          />
          <div>
            <span className="text-lg font-extrabold tracking-tight text-[#0F172A]">
              Samik <span className="text-[#0049C9]">Seller Hub</span>
            </span>
            <span className="ml-2 rounded-full bg-[#FFEA05] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#00266B]">
              Sell Online
            </span>
          </div>
        </Link>

        {/* Seller Information Links Only */}
        <nav className="hidden items-center gap-5 text-xs font-semibold text-[#334155] lg:flex">
          <Link href="/become-a-seller#benefits" className="hover:text-[#0049C9] transition-colors">
            Why Samik
          </Link>
          <Link href="/become-a-seller#requirements" className="hover:text-[#0049C9] transition-colors">
            What&apos;s Required
          </Link>
          <Link href="/become-a-seller#payments-wallet" className="hover:text-[#0049C9] transition-colors">
            Payments &amp; Wallet
          </Link>
          <Link href="/become-a-seller#commissions" className="hover:text-[#0049C9] transition-colors">
            Fees &amp; Commission
          </Link>
          <Link href="/become-a-seller/terms" className="hover:text-[#0049C9] transition-colors">
            Terms &amp; Policies
          </Link>
        </nav>

        {/* Top-Right Registration & Seller Login Buttons */}
        <div className="hidden items-center gap-2.5 lg:flex">
          {isSeller ? (
            <>
              <Link href={isApproved ? '/seller/dashboard' : '/seller/onboarding'}>
                <Button size="sm" variant="outline">
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  {isApproved ? 'Seller Dashboard' : 'Continue Onboarding'}
                </Button>
              </Link>
              <Link href="/seller/onboarding">
                <Button size="sm" variant="accent">
                  Registration Process <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Link href="/seller/login">
                <Button size="sm" variant="outline">
                  <Store className="h-3.5 w-3.5" /> Seller Login
                </Button>
              </Link>
              <Link href="/seller/onboarding">
                <Button size="sm" variant="accent">
                  Registration <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-md border border-[#E2E8F0] p-2 text-[#0F172A] lg:hidden"
          aria-label="Toggle seller menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-4 space-y-3 lg:hidden text-xs font-semibold">
          <div className="grid grid-cols-2 gap-2">
            <Link href="/become-a-seller#benefits" onClick={() => setMobileOpen(false)} className="rounded bg-[#F8FAFC] p-2.5">
              Why Samik
            </Link>
            <Link href="/become-a-seller#requirements" onClick={() => setMobileOpen(false)} className="rounded bg-[#F8FAFC] p-2.5">
              Required Docs
            </Link>
            <Link href="/become-a-seller#payments-wallet" onClick={() => setMobileOpen(false)} className="rounded bg-[#F8FAFC] p-2.5">
              Payments &amp; Wallet
            </Link>
            <Link href="/become-a-seller/terms" onClick={() => setMobileOpen(false)} className="rounded bg-[#F8FAFC] p-2.5">
              Terms &amp; Policies
            </Link>
          </div>
          <div className="flex gap-2 pt-1">
            <Link href={isSeller ? (isApproved ? '/seller/dashboard' : '/seller/onboarding') : '/seller/login'} className="flex-1">
              <Button fullWidth size="sm" variant="outline">
                {isSeller ? 'Seller Dashboard' : 'Seller Login'}
              </Button>
            </Link>
            <Link href="/seller/onboarding" className="flex-1">
              <Button fullWidth size="sm" variant="accent">
                Registration
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function SellerMarketingFooter() {
  return (
    <footer className="mt-16 bg-[#00266B] text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.35fr_0.9fr_0.9fr_0.95fr]">
        {/* Seller Brand & Direct CTA Column */}
        <div className="space-y-4">
          <Link href="/become-a-seller" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1">
              <Image
                src="/samik-icon.png"
                alt="Samik Seller Hub"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </span>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white">
                Samik <span className="text-[#FFEA05]">Seller Hub</span>
              </span>
              <p className="text-[11px] text-white/70">Nepal Marketplace Seller Center</p>
            </div>
          </Link>

          <p className="text-xs leading-relaxed text-white/80 max-w-sm">
            Sell across all 7 provinces of Nepal with verified KYC onboarding, multi-gateway checkout (eSewa, Khalti, Fonepay, Razorpay, COD), transparent Seller Wallet ledger, and fast payouts.
          </p>

          <div className="pt-1">
            <Link href="/seller/onboarding">
              <Button size="sm" variant="accent">
                Start Seller Registration <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Onboarding & Management */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Seller Onboarding
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link href="/seller/onboarding" className="hover:text-[#FFEA05] transition-colors">
                Start Registration Process
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller#requirements" className="hover:text-[#FFEA05] transition-colors">
                Documents &amp; PAN/VAT Required
              </Link>
            </li>
            <li>
              <Link href="/seller/login" className="hover:text-[#FFEA05] transition-colors">
                Existing Seller Login
              </Link>
            </li>
            <li>
              <Link href="/seller/dashboard" className="hover:text-[#FFEA05] transition-colors">
                Seller Central Dashboard
              </Link>
            </li>
          </ul>
        </div>

        {/* Payments, Wallet & Growth */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Payments &amp; Growth
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link href="/become-a-seller#payments-wallet" className="hover:text-[#FFEA05] transition-colors">
                Payment Systems &amp; COD
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller#payments-wallet" className="hover:text-[#FFEA05] transition-colors">
                Seller Wallet &amp; Bank Payouts
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller#commissions" className="hover:text-[#FFEA05] transition-colors">
                Commission &amp; Fee Structure
              </Link>
            </li>
            <li>
              <Link href="/seller/advertisements" className="hover:text-[#FFEA05] transition-colors">
                Sponsored Product Ads
              </Link>
            </li>
          </ul>
        </div>

        {/* Legal & Policies */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Terms &amp; Policies
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link href="/become-a-seller/terms" className="hover:text-[#FFEA05] transition-colors">
                Seller Marketplace Agreement
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller/terms#returns-policy" className="hover:text-[#FFEA05] transition-colors">
                Returns &amp; QC Dispute Policy
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller/terms#prohibited-items" className="hover:text-[#FFEA05] transition-colors">
                Prohibited Products Policy
              </Link>
            </li>
            <li>
              <Link href="/become-a-seller/privacy" className="hover:text-[#FFEA05] transition-colors">
                Seller Privacy &amp; Tax Policy
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-[11px] text-white/75 sm:px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#FFEA05]" />
            <span>Samik Shopping Seller Hub · Transparent Commission, Wallet &amp; Payouts</span>
          </div>
          <span>All amounts settled in NPR to Verified Seller Bank Accounts</span>
        </div>
      </div>
    </footer>
  );
}
