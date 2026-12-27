"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, Globe, Mail, MessageCircle, Share2, Smartphone } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";

export function StorefrontFooter() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setSubscribed(false);
    setErrorMsg("");

    try {
      await apiRequest<{ subscribed: boolean; email: string; message?: string }>(
        "/newsletter/subscribe",
        {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ email: trimmed, source: "website_footer" }),
        },
      );
      setSubscribed(true);
      setEmail("");
    } catch (err) {
      const isDuplicate =
        err instanceof ApiClientError &&
        (err.statusCode === 409 || err.errorCode === "NEWSLETTER_ALREADY_SUBSCRIBED");
      const fallback = isDuplicate
        ? "This email is already subscribed. Please use another email address."
        : "Unable to subscribe right now. Please try again.";
      const message =
        err instanceof ApiClientError
          ? err.message || fallback
          : err instanceof Error && err.message
            ? err.message
            : fallback;
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="mt-16 bg-[#00266B] text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.2fr_0.9fr_0.9fr_0.95fr_1.35fr]">
        {/* Brand Column */}
        <div className="space-y-4">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1 shadow-xs">
              <Image
                src="/samik-icon.png"
                alt="Samik Shopping"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-white">
              Samik <span className="text-[#FFEA05]">Shopping</span>
            </span>
          </Link>

          <p className="text-xs leading-relaxed text-white/75">
            Your ultimate e-commerce destination across all 7 provinces of Nepal
            with curated quality products, NPR pricing &amp; fast ward delivery.
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            {[
              {
                label: "Share Samik Shopping",
                icon: Share2,
                href: "/products",
              },
              { label: "Support Chat", icon: MessageCircle, href: "/support" },
              {
                label: "Become a Seller",
                icon: Mail,
                href: "/become-a-seller",
              },
              { label: "Website", icon: Globe, href: "/" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-label={item.label}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/90 transition-colors hover:bg-[#FFEA05] hover:text-[#00266B]"
                >
                  <Icon className="h-3.5 w-3.5" />
                </Link>
              );
            })}
          </div>
        </div>

        {/* Company / Marketplace */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-white">
            Marketplace
          </h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li>
              <Link
                href="/products"
                className="hover:text-[#FFEA05] transition-colors"
              >
                All Products
              </Link>
            </li>
            <li>
              <Link
                href="/sales"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Curated Sales
              </Link>
            </li>
            <li>
              <Link
                href="/sales/budget-finds"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Budget Finds (Under रू 2,500)
              </Link>
            </li>
            <li>
              <Link
                href="/sales/new-arrivals"
                className="hover:text-[#FFEA05] transition-colors"
              >
                New Arrivals
              </Link>
            </li>
            <li>
              <Link
                href="/sales/top-rated"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Top Rated Picks
              </Link>
            </li>
            <li>
              <Link
                href="/sales/flash-deals"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Flash Deals
              </Link>
            </li>
            <li>
              <Link
                href="/wishlist"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Saved Wishlist
              </Link>
            </li>
            <li>
              <Link
                href="/blog"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Shopixo Blog &amp; Guides
              </Link>
            </li>
          </ul>
        </div>

        {/* Help & Seller Portal */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-white">
            Partner & Help
          </h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li>
              <Link
                href="/become-a-seller"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Become a Seller
              </Link>
            </li>

            <li>
              <Link
                href="/delivery-partner"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Become a Delivery Partner
              </Link>
            </li>
            <li>
              <Link
                href="/orders"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Shipping & Tracking
              </Link>
            </li>
            <li>
              <Link
                href="/support"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Help & Disputes
              </Link>
            </li>
            <li>
              <Link
                href="/policies"
                className="hover:text-[#FFEA05] transition-colors"
              >
                All Customer Policies
              </Link>
            </li>
          </ul>
        </div>

        {/* Consumer Policy */}
        <div>
          <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-white">
            Consumer Policy
          </h4>
          <ul className="space-y-2 text-xs text-white/75">
            <li>
              <Link
                href="/terms"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Terms &amp; Conditions
              </Link>
            </li>
            <li>
              <Link
                href="/return-policy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Return &amp; Refund Policy
              </Link>
            </li>
            <li>
              <Link
                href="/cancellation-policy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Cancellation &amp; Shipping Policy
              </Link>
            </li>
            <li>
              <Link
                href="/privacy"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link
                href="/account?tab=security"
                className="hover:text-[#FFEA05] transition-colors"
              >
                Security &amp; Delete Account
              </Link>
            </li>
          </ul>
        </div>

        {/* Newsletter & App Column */}
        <div className="space-y-4">
          <div>
            <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-white">
              Stay Updated
            </h4>
            <form
              onSubmit={handleSubscribe}
              className="flex overflow-hidden rounded-md bg-white"
            >
              <input
                type="email"
                required
                aria-label="Email address"
                disabled={submitting}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (subscribed) setSubscribed(false);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder="Enter your email"
                className="h-9 min-w-0 flex-1 px-3 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={submitting}
                className="bg-[#FFEA05] px-4 text-xs font-extrabold text-[#00266B] transition-colors hover:bg-[#F0D400] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting ? "Subscribing..." : "Subscribe"}
              </button>
            </form>
            {subscribed && (
              <p
                role="status"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#FFEA05]"
              >
                <Mail className="h-3 w-3 shrink-0" />
                Subscribed to Samik Shopping flash deals!
              </p>
            )}
            {errorMsg && (
              <p
                role="alert"
                className="mt-2 flex items-start gap-1.5 rounded-md border border-red-400/50 bg-red-950/60 px-2.5 py-1.5 text-[11px] font-medium text-red-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" />
                <span>{errorMsg}</span>
              </p>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-white/90">
              Shop Mobile-Ready Web
            </p>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold">
                <Smartphone className="h-3.5 w-3.5 text-[#FFEA05]" />
                <span>PWA Web Storefront</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold">
                <span>Asia/Kathmandu</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Copyright + Payment Strip */}
      <div className="border-t border-white/15 bg-[#001B4D]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-[11px] text-white/75 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p>© 2026 Samik Shopping Nepal. All Rights Reserved.</p>
            <div className="flex flex-wrap items-center gap-3 text-white/80">
              <Link href="/terms" className="hover:text-[#FFEA05] transition-colors">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-[#FFEA05] transition-colors">
                Privacy
              </Link>
              <Link href="/return-policy" className="hover:text-[#FFEA05] transition-colors">
                Returns
              </Link>
              <Link href="/cancellation-policy" className="hover:text-[#FFEA05] transition-colors">
                Cancellation
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              "eSewa",
              "Khalti",
              "Fonepay",
              "COD ≤10km",
              "VISA",
              "MasterCard",
            ].map((method) => (
              <span
                key={method}
                className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-[#00266B]"
              >
                {method}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
