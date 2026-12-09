'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Headphones,
  Heart,
  HelpCircle,
  MapPin,
  Package,
  ShieldCheck,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { NEPAL_DELIVERY_HUBS, NEPAL_PROVINCES } from '@/lib/utils';

const SHOPPING_FAQS = [
  {
    q: 'Which payment methods can I use at checkout?',
    a: 'Samik Shopping supports Nepal digital wallets (eSewa, Khalti, Fonepay), bank/card checkout where enabled, and Cash on Delivery (COD) for eligible products and delivery distances calculated automatically at checkout.',
  },
  {
    q: 'How do I check delivery charges and Cash on Delivery availability?',
    a: 'Select your city hub above or enter your delivery address during checkout. Final delivery fees, estimated arrival windows, and COD eligibility are computed live from your selected delivery zone and item category rules.',
  },
  {
    q: 'How can I track my order after placing it?',
    a: 'Open My Orders from the top header or quick links below to follow every order milestone in real time—from confirmation and dispatch through delivery arrival.',
  },
  {
    q: 'How do returns, replacements, and refunds work?',
    a: 'Eligible delivered orders show Return or Replacement options directly in Order Details. Upload photos, choose pickup address, and track inspection and refund status transparently.',
  },
];

export function MarketplaceGuideAndFaqSection() {
  const { deliveryZone, setDeliveryZone } = useAppContext();
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-10 pb-4 sm:px-6">
      <div className="grid gap-5 lg:grid-cols-[1.05fr_1.15fr]">
        {/* Left: Delivery Coverage & Hub Selector */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#BED4FA] bg-gradient-to-br from-[#F0F6FF] via-[#FFFFFF] to-[#FEFCE8] p-6 shadow-xs">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0049C9] px-3 py-1 text-[11px] font-extrabold text-white">
              <MapPin className="h-3.5 w-3.5 text-[#FFEA05]" />
              <span>7-Province Delivery Coverage</span>
            </div>

            <div>
              <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
                Choose Your Delivery Hub Across Nepal
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                Currently checking delivery estimates for{' '}
                <strong className="text-[#00266B]">{deliveryZone.name}</strong> ({deliveryZone.district} District). Select a hub below to personalize delivery calculations across product pages and checkout.
              </p>
            </div>

            {/* Interactive Hub Selector Chips */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {NEPAL_DELIVERY_HUBS.map((hub) => {
                const selected = deliveryZone.name === hub.name;
                return (
                  <button
                    key={hub.name}
                    type="button"
                    onClick={() => setDeliveryZone(hub)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition-all cursor-pointer ${
                      selected
                        ? 'border-[#0049C9] bg-[#0049C9] text-white shadow-xs'
                        : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#0049C9]/60'
                    }`}
                  >
                    <span className="truncate">{hub.name}</span>
                    {selected ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FFEA05]" /> : null}
                  </button>
                );
              })}
            </div>

            {/* Covered Provinces Pills */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white/85 p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748B]">
                Supported Provinces
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NEPAL_PROVINCES.map((prov) => (
                  <span
                    key={prov}
                    className="rounded-md bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-semibold text-[#334155]"
                  >
                    {prov}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Account / Order Action Links */}
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[#E2E8F0] pt-4">
            <Link
              href="/orders"
              className="flex flex-col items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-center transition-colors hover:border-[#0049C9] hover:text-[#0049C9]"
            >
              <Package className="h-4 w-4 text-[#0049C9]" />
              <span className="text-[11px] font-bold text-[#0F172A]">Track Orders</span>
            </Link>
            <Link
              href="/wishlist"
              className="flex flex-col items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-center transition-colors hover:border-[#0049C9] hover:text-[#0049C9]"
            >
              <Heart className="h-4 w-4 text-[#0049C9]" />
              <span className="text-[11px] font-bold text-[#0F172A]">My Wishlist</span>
            </Link>
            <Link
              href="/support"
              className="flex flex-col items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-center transition-colors hover:border-[#0049C9] hover:text-[#0049C9]"
            >
              <Headphones className="h-4 w-4 text-[#0049C9]" />
              <span className="text-[11px] font-bold text-[#0F172A]">Get Help</span>
            </Link>
          </div>
        </div>

        {/* Right: Quick Shopping FAQs Accordion */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8F0FE] text-[#0049C9]">
                  <HelpCircle className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-[#00266B] sm:text-xl">
                    Shopping Guide &amp; Quick Answers
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Helpful details before you place your order
                  </p>
                </div>
              </div>
              <ShieldCheck className="hidden h-5 w-5 text-[#0F766E] sm:block" />
            </div>

            <div className="mt-4 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
              {SHOPPING_FAQS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q} className="bg-white first:rounded-t-xl last:rounded-b-xl">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-extrabold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] sm:text-sm cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#0049C9] transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen ? (
                      <div className="border-t border-[#F1F5F9] bg-[#F8FAFC] px-4 py-3 text-xs leading-relaxed text-[#475569]">
                        {item.a}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#00266B] px-4 py-3.5 text-white">
            <div>
              <p className="text-xs font-extrabold text-[#FFEA05]">Still have questions?</p>
              <p className="text-[11px] text-white/85">
                Open a support ticket or manage deliveries anytime in your account.
              </p>
            </div>
            <Link
              href="/support"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFEA05] px-4 py-2 text-xs font-extrabold text-[#00266B] transition-colors hover:bg-[#F0D400]"
            >
              <span>Visit Support</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
