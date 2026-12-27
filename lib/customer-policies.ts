export type CustomerPolicyType =
  | 'CUSTOMER_TERMS'
  | 'RETURNS_REFUNDS_POLICY'
  | 'CANCELLATION_POLICY'
  | 'PRIVACY_POLICY';

export interface CustomerPolicySection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface CustomerPolicyDocument {
  policyType: CustomerPolicyType;
  slug: '/terms' | '/return-policy' | '/cancellation-policy' | '/privacy';
  navLabel: string;
  title: string;
  subtitle: string;
  summary: string;
  version: string;
  lastUpdated: string;
  highlights: { label: string; value: string }[];
  sections: CustomerPolicySection[];
}

export interface LivePublishedPolicyDto {
  id: string;
  policyType: string;
  version: string;
  title: string;
  summary?: string | null;
  contentMarkdown: string;
  effectiveDate?: string;
  publishedAt?: string | null;
}

export interface LiveReturnPolicyDto {
  id?: string;
  returnWindowDays?: number;
  isReturnable?: boolean;
  replacementAllowed?: boolean;
  exchangeAllowed?: boolean;
  evidenceRequired?: boolean;
  restockingFeePct?: number | string;
  allowedReasons?: string[];
  exclusionsNote?: string | null;
}

export const CUSTOMER_POLICY_LINKS: Array<{
  policyType: CustomerPolicyType;
  href: '/terms' | '/return-policy' | '/cancellation-policy' | '/privacy';
  label: string;
}> = [
  { policyType: 'CUSTOMER_TERMS', href: '/terms', label: 'Terms & Conditions' },
  { policyType: 'RETURNS_REFUNDS_POLICY', href: '/return-policy', label: 'Return & Refund Policy' },
  { policyType: 'CANCELLATION_POLICY', href: '/cancellation-policy', label: 'Cancellation & Shipping' },
  { policyType: 'PRIVACY_POLICY', href: '/privacy', label: 'Privacy Policy' },
];

export const CUSTOMER_POLICY_DOCUMENTS: Record<CustomerPolicyType, CustomerPolicyDocument> = {
  CUSTOMER_TERMS: {
    policyType: 'CUSTOMER_TERMS',
    slug: '/terms',
    navLabel: 'Terms & Conditions',
    title: 'Samik Shopping Nepal — Customer Terms & Conditions',
    subtitle:
      'Complete marketplace terms governing customer accounts, NPR pricing, online & COD payments, smart delivery, product reviews, and account deletion across Nepal.',
    summary:
      'Applies to all customer purchases made through Samik Shopping Nepal (website & Samik Customer App) across all 7 provinces.',
    version: '2.0.0',
    lastUpdated: 'December 2026',
    highlights: [
      { label: 'Currency & Billing', value: 'Nepalese Rupees (NPR)' },
      { label: 'Payment Methods', value: 'eSewa, Khalti, Fonepay, Razorpay, Eligible COD' },
      { label: 'COD Eligibility', value: 'Up to 10 km & NPR 5,000' },
      { label: 'Coverage', value: 'All 7 Provinces of Nepal' },
    ],
    sections: [
      {
        id: 'platform-scope',
        heading: '1. Marketplace Scope & Eligibility',
        paragraphs: [
          'Samik Shopping Nepal ("Samik Shopping") operates a multi-vendor online marketplace connecting verified Nepali sellers, hyperlocal delivery partners, and customers via our website and the Samik Customer App.',
          'By registering a customer account or placing an order, you confirm that you are at least 18 years old (or shopping under parental/guardian consent) and will provide accurate delivery names, reachable +977 mobile numbers, and valid addresses.',
        ],
      },
      {
        id: 'role-separation',
        heading: '2. Dedicated Customer Accounts & Security',
        paragraphs: [
          'Customer accounts are strictly separated from Seller, Delivery Partner, Support Staff, Blogger, and Administrative portals. Credentials registered for shopping cannot be used to authenticate into operational portals.',
        ],
        bullets: [
          'Customers may sign in with password, Email OTP, or Google Sign-In.',
          'You are responsible for safeguarding your login credentials, OTP codes, and active devices.',
          'You can view active sessions, change or set a password, or sign out of all devices from Account Settings -> Security & Privacy.',
        ],
      },
      {
        id: 'orders-pricing',
        heading: '3. Pricing, Multi-Seller Fulfillment & Taxes',
        paragraphs: [
          'All catalog prices, seller discounts, coupon deductions, delivery charges, packaging fees, and applicable taxes are calculated transparently in Nepalese Rupees (NPR) on the checkout summary before you confirm your order.',
          'Orders containing items from multiple sellers automatically create independent seller suborders so each seller can pack and dispatch on schedule without holding up other items.',
        ],
      },
      {
        id: 'payments-cod',
        heading: '4. Verified Digital Payments & Cash on Delivery (COD)',
        bullets: [
          'Online Gateways: We support verified payments via eSewa, Khalti, Fonepay, and card/online gateways (Razorpay). Orders move to placed confirmation only after server-side payment verification succeeds.',
          'Cash on Delivery (COD): Available on eligible categories within supported hyperlocal distance limits (standard up to 10 km road radius and NPR 5,000 order cap, unless modified by active platform policy).',
          'Repeated refusal of verified COD deliveries or abusive return disputes may restrict COD eligibility on future orders.',
        ],
      },
      {
        id: 'delivery-handover',
        heading: '5. Smart Dispatch & Delivery Handover',
        paragraphs: [
          'When sellers confirm order packing readiness, Samik dispatches verified Samik Delivery riders timed to pickup readiness. Sellers hand over sealed packages using Pickup OTP verification.',
          'At delivery, please check package integrity and verify your order details promptly. Report transit damage, missing items, or wrong items with clear unboxing photo proof inside your Order Details page.',
        ],
      },
      {
        id: 'reviews-conduct',
        heading: '6. Customer Reviews & Fair Usage',
        bullets: [
          'Customers may submit honest star ratings, text feedback, and product photos for reviewed items.',
          'Only the reviewing customer or an authorized administrator may delete a submitted review; fake reviews, profanity, or misleading media may be removed.',
        ],
      },
      {
        id: 'deletion-disputes',
        heading: '7. Self-Service Account Deletion & Support Disputes',
        paragraphs: [
          'You have the right to permanently delete your Customer account at any time from Account Settings -> Security & Privacy (/account?tab=security on Web or Account -> Security / Account in Samik App), provided you have no active in-progress orders, open return requests, or unresolved exchange shipments.',
          'For assistance with any order, refund, or seller issue, open a ticket in Customer Support or email support@samikshopping.com.',
        ],
      },
    ],
  },
  RETURNS_REFUNDS_POLICY: {
    policyType: 'RETURNS_REFUNDS_POLICY',
    slug: '/return-policy',
    navLabel: 'Return & Refund Policy',
    title: 'Samik Shopping Nepal — Return, Replacement & Refund Policy',
    subtitle:
      'Transparent return windows, instant size/variant exchange rules, reverse pickup process, warehouse Quality Check (QC), and gateway/wallet refund timelines.',
    summary:
      'Every eligible delivered order is backed by structured return, replacement, or exchange workflows tracked inside your Orders dashboard.',
    version: '2.0.0',
    lastUpdated: 'December 2026',
    highlights: [
      { label: 'Standard Return Window', value: '7 Days from Delivery' },
      { label: 'Resolution Options', value: 'Refund, Replacement & Size/Variant Exchange' },
      { label: 'Reverse Pickup', value: 'Tracked Samik Delivery Pickup' },
      { label: 'Refund Processing', value: 'Immediate Wallet / 2–7 Business Days Gateway' },
    ],
    sections: [
      {
        id: 'return-eligibility',
        heading: '1. Eligible Items & Return Window',
        paragraphs: [
          'Unless marked as non-returnable on the product page or category policy, delivered items can be requested for return, replacement, or size/variant exchange within the active return window (default 7 calendar days from the delivery timestamp).',
        ],
        bullets: [
          'Eligible reasons typically include: Damaged or defective item on arrival, wrong product/size/color delivered, missing accessories/units, expired product, or materially not as described.',
          'Perishable groceries, intimate apparel, hygiene-sealed personal care once opened, customized orders, and digital vouchers are non-returnable unless delivered damaged, expired, or incorrect.',
        ],
      },
      {
        id: 'condition-evidence',
        heading: '2. Return Packaging & Photo Evidence',
        bullets: [
          'Returned products must be unused, unwashed, and accompanied by original brand tags, MRP stickers, manuals, warranty cards, free gifts, and outer packaging.',
          'When submitting a return request in the website or Samik Customer App, upload clear photos showing the item condition and delivery label so sellers and Quality Check inspectors can approve pickup quickly.',
        ],
      },
      {
        id: 'resolution-paths',
        heading: '3. Refund vs Replacement vs Variant Exchange',
        bullets: [
          'Original-Method / Wallet Refund: Approved refunds return to your original digital payment method (eSewa, Khalti, Fonepay, Razorpay) or Samik Wallet / verified bank transfer for COD orders.',
          'Direct Replacement: If a defective or incorrect SKU was delivered, choose Replacement to receive a fresh replacement unit with no extra shipping fee (subject to seller stock).',
          'Size / Variant Exchange: On supported products (e.g., Apparel & Footwear), choose a different size or color variant. Any price difference is transparently collected or refunded.',
        ],
      },
      {
        id: 'qc-timelines',
        heading: '4. Reverse Pickup & Quality Check (QC) Timelines',
        paragraphs: [
          'Once approved, a Samik Delivery rider collects the return package from your address. At the seller or inspection hub, returned goods undergo formal Quality Check (SKU match, serial/IMEI where applicable, accessories, and physical condition).',
          'Upon QC approval, wallet refunds credit immediately and gateway refunds (eSewa, Khalti, Fonepay, or card gateways) are initiated immediately, reflecting within 2–7 business days depending on your bank or wallet provider.',
        ],
      },
    ],
  },
  CANCELLATION_POLICY: {
    policyType: 'CANCELLATION_POLICY',
    slug: '/cancellation-policy',
    navLabel: 'Cancellation & Shipping Policy',
    title: 'Samik Shopping Nepal — Order Cancellation & Shipping Policy',
    subtitle:
      'Rules for cancelling orders before dispatch, automatic prepaid refund triggers, delivery milestones, and shipping charge transparency.',
    summary:
      'Cancel unshipped seller suborders anytime before rider handover with automatic stock release and full prepaid refund initiation.',
    version: '2.0.0',
    lastUpdated: 'December 2026',
    highlights: [
      { label: 'Free Cancellation', value: 'Anytime Before Dispatched Status' },
      { label: 'Prepaid Refund', value: 'Auto-Triggered Upon Cancellation' },
      { label: 'Real-Time Milestones', value: 'Placed -> Packing -> Out for Delivery -> Delivered' },
      { label: 'Unassigned Window', value: 'Auto-Cancel & Refund Guarantee' },
    ],
    sections: [
      {
        id: 'pre-dispatch-cancel',
        heading: '1. Cancelling Before Seller Dispatch',
        paragraphs: [
          'You may cancel an entire order or individual seller suborder directly from My Orders -> Order Details before the seller completes handover to a delivery rider (while status is Pending Payment, Placed, Accepted, Processing, or Ready for Pickup).',
          'Cancelled COD orders incur zero fees. Cancelled prepaid orders paid via eSewa, Khalti, Fonepay, or Razorpay immediately release reserved inventory and trigger an automatic refund to your original payment method.',
        ],
      },
      {
        id: 'after-dispatch',
        heading: '2. Orders Already Dispatched',
        paragraphs: [
          'Once a seller hands over the verified parcel to a Samik Delivery rider and status changes to Dispatched / Out for Delivery, self-service cancellation is locked because transit is actively underway.',
          'If you no longer require a dispatched item that qualifies under return rules, you can file a standard return request after delivery inside Order Details.',
        ],
      },
      {
        id: 'shipping-sla',
        heading: '3. Delivery Charges, Packing Time & Auto-Cancellation Safeguards',
        bullets: [
          'Shipping Fees: Displayed clearly at checkout based on seller-to-customer road distance, vehicle category, weight/handling rules, and active free-shipping thresholds.',
          'Order Status Tracking: Follow real-time stages from Placed -> Seller Accepted -> Packing -> Ready for Pickup -> Dispatched -> Out for Delivery -> Delivered.',
          'Timeout Protection: If no rider can be allocated within the platform dispatch assignment deadline or a seller cancels due to stock unavailability, the affected suborder is automatically cancelled and any prepaid payment is refunded in full.',
        ],
      },
    ],
  },
  PRIVACY_POLICY: {
    policyType: 'PRIVACY_POLICY',
    slug: '/privacy',
    navLabel: 'Privacy Policy',
    title: 'Samik Shopping Nepal — Privacy & Data Protection Policy',
    subtitle:
      'How Samik Shopping Nepal collects, encrypts, limits, and permanently removes your personal identity, Nepal delivery address, and notification tokens.',
    summary:
      'We protect customer identity, delivery GPS pins, and payment transaction references using strict role isolation and self-service deletion.',
    version: '2.0.0',
    lastUpdated: 'December 2026',
    highlights: [
      { label: 'Data Selling', value: 'Strictly Zero Third-Party Data Sale' },
      { label: 'Credentials', value: 'Hashed Passwords & Short-Lived JWTs' },
      { label: 'Notifications', value: 'Strictly Scoped by User ID & Role' },
      { label: 'Account Deletion', value: 'Instant Self-Service Anonymization' },
    ],
    sections: [
      {
        id: 'data-collected',
        heading: '1. Data We Collect',
        bullets: [
          'Account Profile: Full name, verified email address, +977 Nepal mobile number, avatar image, and sign-in provider metadata (Password, Email OTP, or Google OAuth).',
          'Saved Delivery Addresses: Recipient full name, mobile number, address, pincode/postal details, landmark, province/district/municipality metadata, and GPS coordinates strictly for delivery distance calculation and rider navigation.',
          'Transaction & Return Metadata: Order line items, gateway verification references (we never store raw card CVVs, card PINs, or mobile-wallet MPINs), review images, and return evidence.',
          'Device Push Tokens: Web Push (FCM) and mobile Expo Push tokens paired exclusively to your authenticated account.',
        ],
      },
      {
        id: 'how-we-use-share',
        heading: '2. How Your Data Is Used & Limited',
        paragraphs: [
          'We process your personal data exclusively to authenticate your customer sessions, place and fulfill orders across sellers, coordinate hyperlocal pickup/delivery with verified Samik Delivery partners, process refunds, and provide customer support.',
          'We never sell your email address, phone number, or shopping history to external data brokers. Private account notifications and order events are role-isolated on the server so another customer, seller, or delivery partner can never view your private alerts.',
        ],
      },
      {
        id: 'cookies-notifications',
        heading: '3. Notification Preferences & Unsubscribe Controls',
        bullets: [
          'Order, delivery, and security notifications are sent only to your verified account channels.',
          'You may toggle web/mobile push permissions anytime from your browser/device settings or Account -> Notification Settings, and opt out of marketing emails.',
        ],
      },
      {
        id: 'account-deletion-rights',
        heading: '4. Permanent Account Deletion & Data Anonymization',
        paragraphs: [
          'You can delete your Samik Shopping account permanently from Account Settings -> Security & Privacy on Web (/account?tab=security) or Account -> Security / Delete Account in the Samik Customer App (and Delivery Partners in Samik Delivery App Profile Settings).',
          'Upon confirmation (and verification that no active orders, pending returns, or rider financial settlements remain), Samik Shopping immediately anonymizes your profile name, email, phone, saved addresses, cart, wishlist, OAuth links, and push tokens, and revokes all active access and refresh tokens across all devices.',
          'Financial order/tax invoice ledgers required by Nepalese commercial regulations are preserved strictly in anonymized form without active login access.',
        ],
      },
    ],
  },
};

export function parsePolicyMarkdownToSections(markdown?: string | null): CustomerPolicySection[] {
  const raw = (markdown || '').trim();
  if (!raw) return [];

  const lines = raw.split(/\r?\n/);
  const sections: CustomerPolicySection[] = [];
  let current: CustomerPolicySection | null = null;
  let counter = 0;

  const ensureCurrent = () => {
    if (!current) {
      counter += 1;
      current = {
        id: `section-${counter}`,
        heading: 'Policy Overview',
        paragraphs: [],
        bullets: [],
      };
      sections.push(current);
    }
    return current;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^#{1,3}\s+/.test(trimmed)) {
      counter += 1;
      const heading = trimmed.replace(/^#{1,3}\s+/, '').trim();
      current = {
        id: `policy-sec-${counter}`,
        heading,
        paragraphs: [],
        bullets: [],
      };
      sections.push(current);
    } else if (/^[-*]\s+/.test(trimmed)) {
      const target = ensureCurrent();
      const bulletText = trimmed.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').trim();
      target.bullets = [...(target.bullets || []), bulletText];
    } else {
      const target = ensureCurrent();
      const cleanParagraph = trimmed.replace(/\*\*/g, '');
      target.paragraphs = [...(target.paragraphs || []), cleanParagraph];
    }
  }

  return sections;
}
