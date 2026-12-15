"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, FileCheck2, LogOut, Menu, ShieldCheck, X } from "lucide-react";
import { UniversalNotificationBell } from "@/components/notifications/UniversalNotificationBell";
import { useAppContext } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/Button";
import { StoreDownloadButtons } from "@/components/delivery/StoreDownloadButtons";

export function DeliveryPartnerHeader() {
  const router = useRouter();
  const { user, logout } = useAppContext();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isDeliveryUser = user?.role === "DELIVERY_PARTNER";

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/delivery-partner" className="flex items-center gap-2.5">
            <Image
              src="/samik-icon.png"
              alt="Samik Delivery Partner"
              width={38}
              height={38}
              className="h-9 w-9 object-contain"
            />
            <div>
              <span className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                Samik <span className="text-[#0049C9]">Delivery</span>
              </span>
              <span className="ml-2 rounded-full bg-[#FFEA05] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#00266B]">
                Partner
              </span>
            </div>
          </Link>
        </div>

        <nav className="hidden items-center gap-6 text-xs font-semibold text-[#334155] lg:flex">
          <Link
            href="/delivery-partner"
            className="hover:text-[#0049C9] transition-colors"
          >
            Program Overview
          </Link>
          <Link
            href="/delivery-partner#earnings"
            className="hover:text-[#0049C9] transition-colors"
          >
            Salary &amp; Incentives
          </Link>
          <Link
            href="/delivery-partner#app-download"
            className="hover:text-[#0049C9] transition-colors"
          >
            Rider App Download
          </Link>
          <Link
            href="/delivery-partner/application-status"
            className="hover:text-[#0049C9] transition-colors"
          >
            Application Status
          </Link>
          <Link
            href="/delivery-partner/terms"
            className="hover:text-[#0049C9] transition-colors"
          >
            Partner Policies
          </Link>
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <Link href="/delivery-partner#app-download">
            <Button size="sm" variant="outline">
              <Bike className="h-3.5 w-3.5" /> Download Rider App
            </Button>
          </Link>
          {isDeliveryUser ? (
            <div className="flex items-center gap-2">
              <UniversalNotificationBell centerHref="/delivery-partner/notifications" label="Alerts" />
              <Link href="/delivery/onboarding">
                <Button size="sm" variant="accent">
                  <FileCheck2 className="h-3.5 w-3.5" /> 7-Step KYC Onboarding
                </Button>
              </Link>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await logout();
                  router.push('/delivery/login');
                }}
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/delivery/login">
                <Button size="sm" variant="secondary">
                  Delivery Login
                </Button>
              </Link>
              <Link href="/delivery-partner/register">
                <Button size="sm" variant="accent">
                  Register Rider
                </Button>
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-md border border-[#E2E8F0] p-2 text-[#0F172A] lg:hidden"
          aria-label="Toggle delivery navigation"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-4 space-y-3 lg:hidden text-xs font-semibold">
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/delivery-partner"
              onClick={() => setMobileOpen(false)}
              className="rounded bg-[#F8FAFC] p-2.5"
            >
              Program Overview
            </Link>
            <Link
              href="/delivery-partner#earnings"
              onClick={() => setMobileOpen(false)}
              className="rounded bg-[#F8FAFC] p-2.5"
            >
              Salary &amp; Bonuses
            </Link>
            <Link
              href="/delivery-partner#app-download"
              onClick={() => setMobileOpen(false)}
              className="rounded bg-[#F8FAFC] p-2.5"
            >
              Rider App Download
            </Link>
            <Link
              href={
                isDeliveryUser
                  ? "/delivery-partner/notifications"
                  : "/delivery-partner/application-status"
              }
              onClick={() => setMobileOpen(false)}
              className="rounded bg-[#F8FAFC] p-2.5"
            >
              {isDeliveryUser ? "Notifications & Alerts" : "Application Status"}
            </Link>
          </div>
          <div className="flex gap-2 pt-1">
            {isDeliveryUser ? (
              <Button
                fullWidth
                size="sm"
                variant="outline"
                onClick={async () => {
                  setMobileOpen(false);
                  await logout();
                  router.push('/delivery/login');
                }}
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </Button>
            ) : (
              <Link
                href="/delivery/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1"
              >
                <Button fullWidth size="sm" variant="secondary">
                  Delivery Login
                </Button>
              </Link>
            )}
            <Link
              href={
                isDeliveryUser
                  ? "/delivery/onboarding"
                  : "/delivery-partner/register"
              }
              onClick={() => setMobileOpen(false)}
              className="flex-1"
            >
              <Button fullWidth size="sm" variant="accent">
                {isDeliveryUser ? "7-Step KYC" : "Register Now"}
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function DeliveryPartnerFooter() {
  return (
    <footer className="mt-16 bg-[#00266B] text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_0.85fr_0.85fr_0.9fr]">
        {/* Brand & Mobile App Download Column */}
        <div className="space-y-4">
          <Link
            href="/delivery-partner"
            className="inline-flex items-center gap-2.5"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1">
              <Image
                src="/samik-icon.png"
                alt="Samik Delivery Network"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </span>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white">
                Samik <span className="text-[#FFEA05]">Delivery Network</span>
              </span>
              <p className="text-[11px] text-white/70">
                Dedicated Rider Fleet Portal
              </p>
            </div>
          </Link>

          <p className="text-xs leading-relaxed text-white/80 max-w-sm">
            Download the Samik Delivery Boy Mobile App after completing
            registration &amp; KYC verification to start accepting hyperlocal
            orders, scanning pickups, and earning payouts.
          </p>

          <div className="pt-1">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#FFEA05]">
              Download Samik Rider App
            </p>
            <StoreDownloadButtons dark />
          </div>
        </div>

        {/* Onboarding & Earning Program */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Onboarding &amp; Pay
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link
                href="/delivery-partner/register"
                className="hover:text-[#FFEA05] transition-colors"
              >
                New Delivery Partner Signup
              </Link>
            </li>
            <li>
              <Link
                href="/delivery/onboarding"
                className="hover:text-[#FFEA05] transition-colors"
              >
                7-Step KYC Wizard
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner/application-status"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Track KYC Approval Status
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner#earnings"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Compensation Plans (A-G)
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner#app-download"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Mobile App Setup Guide
              </Link>
            </li>
          </ul>
        </div>

        {/* Rider App & Partner Program */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Rider Mobile App
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link
                href="/delivery-partner#app-download"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Download Rider App (iOS &amp; Android)
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Delivery Partner Overview
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner#earnings"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Payouts &amp; Incentive Milestones
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner/application-status"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Check Approval Status
              </Link>
            </li>
            <li>
              <Link
                href="/support"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Partner Help &amp; Grievance Desk
              </Link>
            </li>
          </ul>
        </div>

        {/* Legal & Policies */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#FFEA05]">
            Partner Policies
          </h4>
          <ul className="space-y-2 text-xs text-white/80">
            <li>
              <Link
                href="/delivery-partner/terms"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Delivery Partner Agreement
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner/terms#earnings-policy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Earnings &amp; Salary Policy
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner/terms#cod-policy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                COD Cash Handling Terms
              </Link>
            </li>
            <li>
              <Link
                href="/delivery-partner/privacy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Rider Privacy &amp; GPS Notice
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-[11px] text-white/70 sm:px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#FFEA05]" />
            <span>
              Samik Shopping Logistics &amp; Last-Mile Partner Portal · All 7
              Provinces of Nepal
            </span>
          </div>
          <span>
            Need assistance? Visit Rider Support or call Hub Operations
          </span>
        </div>
      </div>
    </footer>
  );
}
