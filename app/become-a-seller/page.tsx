'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  Megaphone,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { formatNpr } from '@/lib/utils';
import {
  useGetActiveAdPricingQuery,
  useGetActiveGatewaysQuery,
  useGetPublishedPoliciesQuery,
  useGetReturnPoliciesQuery,
} from '@/store/platformApi';

export default function BecomeASellerPage() {
  const gatewaysQuery = useGetActiveGatewaysQuery();
  const adPricingQuery = useGetActiveAdPricingQuery();
  const policiesQuery = useGetPublishedPoliciesQuery();
  const returnPoliciesQuery = useGetReturnPoliciesQuery();

  const adPricing = adPricingQuery.data;
  const activeGateways = (gatewaysQuery.data ?? []).filter((g) => g.isEnabled);
  const sellerPolicies = (policiesQuery.data ?? []).filter((p) =>
    ['SELLER_AGREEMENT', 'PAYMENT_POLICY', 'RETURNS_REFUNDS_POLICY', 'ADVERTISEMENT_TERMS', 'PROHIBITED_PRODUCTS_POLICY'].includes(
      p.policyType,
    ),
  );
  const returnWin =
    ((returnPoliciesQuery.data ?? [])[0] as { returnWindowDays?: number } | undefined)
      ?.returnWindowDays ?? 7;

  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Banner */}
      <section className="bg-gradient-to-br from-[#0049C9] via-[#00389E] to-[#00266B] py-14 px-4 text-white sm:px-6">
        <div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#FFEA05] px-3.5 py-1 text-xs font-extrabold text-[#00266B]">
              <Store className="h-4 w-4" /> Sell on Samik Shopping Nepal
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Launch Your Online Store &amp; Reach Shoppers Across All 7 Provinces of Nepal
            </h1>
            <p className="max-w-2xl text-sm text-blue-100 sm:text-base leading-relaxed">
              Learn everything required to become a verified Seller, understand our PostgreSQL-backed Seller Wallet, multi-gateway payments, payout schedules, commission rules, return protection, and transparent marketplace terms before you start registration.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/seller/onboarding">
                <Button variant="accent" size="lg">
                  Start Seller Registration <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/seller/login">
                <Button variant="secondary" size="lg">
                  Seller Login
                </Button>
              </Link>
            </div>
          </div>

          <Card className="border-0 bg-white text-[#0F172A] shadow-xl">
            <CardHeader
              title="5-Stage Seller Launch Path"
              subtitle="Verified KYC approval protects genuine stores"
            />
            <CardBody className="space-y-3 text-xs">
              {[
                '1. Register Seller Account & Verify Mobile + Email OTP',
                '2. Submit Business Type, PAN / VAT & Legal Details',
                '3. Configure Store Name, Categories & Pickup Warehouse',
                '4. Add Verified Bank Account & Upload KYC Documents',
                '5. Accept Seller Agreement -> Admin Sign-Off -> Start Selling',
              ].map((stepText) => (
                <div key={stepText} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0049C9]" />
                  <span>{stepText}</span>
                </div>
              ))}
              <div className="pt-2">
                <Link href="/seller/onboarding" className="block">
                  <Button fullWidth size="sm">
                    Open Seller Registration Wizard
                  </Button>
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-12">
        {/* Section 1: Platform Features */}
        <section id="benefits" className="scroll-mt-24 space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
              Platform Capabilities
            </p>
            <h2 className="text-2xl font-extrabold text-[#0F172A]">
              Built for Modern Nepal Sellers
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: BarChart3,
                title: 'Real-Time Seller BI Dashboard',
                desc: 'Track gross sales, net revenue, commissions, top SKUs, order statuses, and CSV settlement exports from one workspace.',
              },
              {
                icon: Boxes,
                title: 'Atomic Inventory & Multi-Variant SKUs',
                desc: 'Prevent overselling with real-time checkout stock reservations, size/color variants, bulk stock adjustments, and low-stock alerts.',
              },
              {
                icon: Truck,
                title: 'Integrated Hyperlocal Dispatch & Pickup',
                desc: 'Mark orders Ready for Pickup to dispatch verified Delivery Partners with barcode scanning and OTP customer verification.',
              },
              {
                icon: RotateCcw,
                title: 'Seller Return Protection & QC',
                desc: `${returnWin}-day configurable return policy with warehouse QC inspection reports and dispute escalation for damaged customer returns.`,
              },
              {
                icon: Megaphone,
                title: 'Sponsored Ads & Promotions',
                desc: 'Boost product visibility via CPC/CPM/Fixed-Slot ad campaigns with fraud-filtered click billing and custom store coupons.',
              },
              {
                icon: ShieldCheck,
                title: 'Verified Customer Q&A & Reviews',
                desc: 'Respond directly to customer product questions and verified-purchase reviews to build high store trust.',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <Card key={feat.title}>
                  <CardBody className="space-y-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E8F0FE] text-[#0049C9]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-sm font-bold text-[#0F172A]">{feat.title}</h3>
                    <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {feat.desc}
                    </p>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Section 2: Required Documents & Eligibility */}
        <section id="requirements" className="scroll-mt-24 space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
              Onboarding Checklist
            </p>
            <h2 className="text-2xl font-extrabold text-[#0F172A]">
              What You Need to Become a Seller
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader
                title="Required Business &amp; KYC Details"
                action={<Building2 className="h-5 w-5 text-[#0049C9]" />}
              />
              <CardBody className="space-y-2.5 text-xs">
                {[
                  { label: 'Owner Identity & Contact', note: 'Full Name, Valid Email, and Active Mobile Number (+977) with OTP verification.' },
                  { label: 'PAN / VAT Certificate', note: 'Nepal Permanent Account Number (PAN) and VAT registration document (if VAT-registered).' },
                  { label: 'Business Type & Registration', note: 'Sole Proprietorship, Private Limited, or Partnership registration certificate.' },
                  { label: 'Identity & Address Proof', note: 'Authorized signatory Citizenship / National ID / Passport + Business premises proof.' },
                  { label: 'Pickup Store / Warehouse Location', note: 'Province, District, Municipality, Ward, Street address & GPS coordinates for rider pickup.' },
                ].map((req) => (
                  <div key={req.label} className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3">
                    <p className="font-bold text-[#0F172A]">{req.label}</p>
                    <p className="mt-0.5 text-[var(--ink-secondary)]">{req.note}</p>
                  </div>
                ))}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Bank &amp; Catalog Requirements"
                action={<FileCheck2 className="h-5 w-5 text-[#0049C9]" />}
              />
              <CardBody className="space-y-2.5 text-xs">
                {[
                  { label: 'Active Business / Seller Bank Account', note: 'Account Holder Name, Bank Name, Account Number, Branch / SWIFT / IFSC code.' },
                  { label: 'Cancelled Cheque or Bank Statement', note: 'Upload clear image/PDF for Bank Verification by Finance Admin before payouts.' },
                  { label: 'Brand Authorization / Category License', note: 'Required only if selling trademarked brands or regulated product categories.' },
                  { label: 'Store Branding Assets (Optional)', note: 'Upload Store Logo and Storefront Banner directly inside onboarding.' },
                  { label: 'Authentic & Non-Prohibited Catalog', note: 'All listings go through fast moderation review to ensure genuine quality for shoppers.' },
                ].map((req) => (
                  <div key={req.label} className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3">
                    <p className="font-bold text-[#0F172A]">{req.label}</p>
                    <p className="mt-0.5 text-[var(--ink-secondary)]">{req.note}</p>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </section>

        {/* Section 3: Payment Systems & Seller Wallet Lifecycle */}
        <section id="payments-wallet" className="scroll-mt-24 space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
              Money Flow &amp; Transparency
            </p>
            <h2 className="text-2xl font-extrabold text-[#0F172A]">
              Payment Systems, Seller Wallet &amp; Settlements
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card>
              <CardHeader
                title="Customer Payment Methods"
                subtitle="Collected on your behalf at checkout"
                action={<CreditCard className="h-5 w-5 text-[#0049C9]" />}
              />
              <CardBody className="space-y-3 text-xs">
                <p className="text-[var(--ink-secondary)]">
                  Shoppers can pay through verified digital gateways as well as zone-eligible Cash on Delivery (COD):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(activeGateways.length > 0
                    ? activeGateways.map((g) => g.provider)
                    : ['ESEWA', 'KHALTI', 'FONEPAY', 'RAZORPAY', 'UPI', 'CARDS', 'COD']
                  ).map((gw) => (
                    <Badge key={gw} tone="neutral">
                      {gw}
                    </Badge>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  All online payments undergo server-side signature verification and idempotent capture.
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Seller Wallet &amp; Double-Entry GL"
                subtitle="PostgreSQL transactional accuracy"
                action={<Wallet className="h-5 w-5 text-[#0049C9]" />}
              />
              <CardBody className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold">1. Pending / Escrow Balance</p>
                    <p className="text-[var(--ink-secondary)]">Credited after confirmed delivery while within the safety hold window.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold">2. Available Withdrawable Balance</p>
                    <p className="text-[var(--ink-secondary)]">Automatically unlocked after order delivery hold expires without open return disputes.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Banknote className="mt-0.5 h-4 w-4 shrink-0 text-[#0049C9]" />
                  <div>
                    <p className="font-bold">3. Bank Payouts &amp; Statements</p>
                    <p className="text-[var(--ink-secondary)]">Request withdrawals anytime or receive scheduled weekly batch bank settlements in NPR.</p>
                  </div>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Settlement Hold &amp; Tax Invoices"
                subtitle="Full financial auditability"
                action={<Award className="h-5 w-5 text-[#0049C9]" />}
              />
              <CardBody className="space-y-2 text-xs text-[var(--ink-secondary)]">
                <p>• Standard Settlement Hold Window: <strong>3 days after delivery</strong> (protects against reverse pickups &amp; payment disputes).</p>
                <p>• Suborder-level ledger statement shows Gross Value, Commission Deducted, Platform Charges, and Net Payable.</p>
                <p>• Zero hidden deductions: every credit and debit entry carries an immutable reference ID in your Seller Transactions log.</p>
              </CardBody>
            </Card>
          </div>
        </section>

        {/* Section 4: Commissions, Fees & Ad Rate Card */}
        <section id="commissions" className="scroll-mt-24 space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
              Pricing &amp; Fee Structure
            </p>
            <h2 className="text-2xl font-extrabold text-[#0F172A]">
              Commissions, Marketplace Fees &amp; Optional Ad Rates
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader title="Commission Hierarchy" subtitle="Snapshot accurately on every order item" />
              <CardBody className="space-y-2 text-xs text-[var(--ink-secondary)]">
                <p>• Marketplace commission rates are resolved transparently in priority order: <strong>Product -&gt; Seller Custom Tier -&gt; Category -&gt; Order Value Slab -&gt; Global Default</strong> (typically 10% standard rate unless customized).</p>
                <p>• You pay commission only on successfully delivered, non-returned orders.</p>
                <p>• Optional fixed order handling or payment collection fees, when configured by Admin, appear itemized before payout release.</p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Optional Sponsored Ad Rate Card" subtitle="Grow faster with transparent prepaid/postpaid ads" />
              <CardBody className="grid grid-cols-2 gap-2 text-xs">
                <div>Campaign Setup Fee: <strong>{formatNpr(adPricing?.campaignCreateFee ?? 0)}</strong></div>
                <div>Creative Review: <strong>{formatNpr(adPricing?.creativeReviewFee ?? 0)}</strong></div>
                <div>Homepage Slot/Day: <strong>{formatNpr(adPricing?.homepageSlotDailyFee ?? 500)}</strong></div>
                <div>Category Slot/Day: <strong>{formatNpr(adPricing?.categorySlotDailyFee ?? 250)}</strong></div>
                <div>Min CPC Bid: <strong>{formatNpr(adPricing?.minCpcBid ?? 2)}</strong></div>
                <div>Applicable VAT: <strong>{adPricing?.taxRatePct ?? 13}%</strong></div>
              </CardBody>
            </Card>
          </div>
        </section>

        {/* Section 5: Terms & Published Seller Policies */}
        <section id="policies" className="scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
                Platform Rules &amp; Compliance
              </p>
              <h2 className="text-2xl font-extrabold text-[#0F172A]">
                Seller Terms, Agreements &amp; Published Policies
              </h2>
            </div>
            <Link href="/become-a-seller/terms">
              <Button size="sm" variant="outline">
                Read Full Seller Terms &amp; Policies
              </Button>
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {sellerPolicies.length > 0 ? (
              sellerPolicies.map((pol) => (
                <Card key={pol.id}>
                  <CardHeader
                    title={pol.title}
                    action={<Badge tone="neutral">v{pol.version}</Badge>}
                  />
                  <CardBody className="text-xs text-[var(--ink-secondary)]">
                    {pol.summary || pol.contentMarkdown.slice(0, 180)}
                  </CardBody>
                </Card>
              ))
            ) : (
              <Card className="md:col-span-2">
                <CardBody className="grid gap-4 sm:grid-cols-2 text-xs text-[var(--ink-secondary)]">
                  <div>
                    <p className="font-bold text-[#0F172A]">Seller Marketplace Agreement &amp; Tax Compliance</p>
                    <p className="mt-1">Sellers declare product authenticity, honor VAT/PAN tax compliance under Nepal law, and dispatch confirmed orders within pickup SLAs.</p>
                  </div>
                  <div>
                    <p className="font-bold text-[#0F172A]">Returns, Refunds &amp; Prohibited Products Policy</p>
                    <p className="mt-1">Genuine returns within the configured window undergo QC inspection. Counterfeit, expired, or prohibited goods are strictly barred.</p>
                  </div>
                </CardBody>
              </Card>
            )}
          </div>
        </section>

        {/* Final Call To Action */}
        <Card className="border-[#BFDBFE] bg-gradient-to-r from-[#0049C9] to-[#00266B] text-white">
          <CardBody className="flex flex-wrap items-center justify-between gap-6 p-6 sm:p-8">
            <div className="space-y-1.5">
              <h3 className="text-xl font-extrabold">Ready to start your Samik Shopping store?</h3>
              <p className="text-xs sm:text-sm text-blue-100">
                Complete your seller registration &amp; KYC onboarding in minutes and start selling across Nepal.
              </p>
            </div>
            <Link href="/seller/onboarding">
              <Button variant="accent" size="lg">
                Start Registration Process <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
