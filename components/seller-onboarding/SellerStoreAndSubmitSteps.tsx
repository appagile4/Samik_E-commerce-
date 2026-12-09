'use client';

import React, { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Landmark, PackageCheck, ShieldCheck, Store } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import type { SellerBundleResponse } from '@/lib/seller-onboarding-types';

export function Step8BankDetails({
  bundle,
  onSave,
  onPrev,
  busy,
}: {
  bundle: SellerBundleResponse;
  onSave: (endpoint: string, body: unknown, nextStep: number) => Promise<void>;
  onPrev: () => void;
  busy: boolean;
}) {
  const bank = bundle.bankDetails;
  const [accountHolderName, setAccountHolderName] = useState(
    bank?.accountHolderName || bundle.businessDetails?.legalBusinessName || '',
  );
  const [bankName, setBankName] = useState(bank?.bankName || '');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState(bank?.ifscCode || '');
  const [branchName, setBranchName] = useState(bank?.branchName || '');
  const [accountType, setAccountType] = useState<'SAVINGS' | 'CURRENT'>(
    bank?.accountType || 'CURRENT',
  );
  const chequeDoc = bundle.documents.find((d) => d.docType === 'CANCELLED_CHEQUE');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (accountNumber.replace(/\s+/g, '') !== confirmAccountNumber.replace(/\s+/g, '')) {
      setLocalError('Account number and confirm account number do not match.');
      return;
    }
    void onSave(
      '/seller/bank-details',
      {
        accountHolderName,
        bankName,
        accountNumber,
        confirmAccountNumber,
        ifscCode,
        branchName,
        accountType,
        cancelledChequeDocId: chequeDoc?._id || bank?.cancelledChequeDocId || undefined,
      },
      9,
    );
  };

  return (
    <Card>
      <CardHeader
        title="Step 8: Bank Account Information"
        subtitle="Encrypted via AES-256-GCM at rest and masked cleanly. Verified for seller settlements."
        action={<Landmark className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody className="space-y-4">
        {bank && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <span>
              Currently verified bank on file: <strong>{bank.bankName}</strong> ·{' '}
              <span className="font-mono font-bold">{bank.maskedAccountNumber}</span> ({bank.ifscCode})
            </span>
            <Badge tone={bank.verificationStatus === 'VERIFIED' ? 'emerald' : 'amber'}>
              {bank.verificationStatus}
            </Badge>
          </div>
        )}

        {localError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Account Holder Name"
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            required
          />
          <Input label="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} required />
          <Input
            label="Bank Account Number"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder={bank ? `Re-enter to update (saved: ${bank.maskedAccountNumber})` : 'Enter account number'}
            required
          />
          <Input
            label="Confirm Account Number"
            value={confirmAccountNumber}
            onChange={(e) => setConfirmAccountNumber(e.target.value)}
            placeholder="Re-type account number"
            required
          />
          <Input
            label="IFSC / Bank Swift Code"
            value={ifscCode}
            onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
            placeholder="HDFC0001234 or NABIL000011"
            required
          />
          <Input label="Branch Name" value={branchName} onChange={(e) => setBranchName(e.target.value)} required />
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Account Type
            </label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as 'SAVINGS' | 'CURRENT')}
              className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
            >
              <option value="CURRENT">Current Account</option>
              <option value="SAVINGS">Savings Account</option>
            </select>
          </div>

          <div className="flex items-end">
            <p className="text-xs text-[var(--ink-muted)]">
              {chequeDoc
                ? `Linked Cancelled Cheque: ${chequeDoc.originalFileName}`
                : 'Tip: Cancelled Cheque already uploaded in Step 5 will link automatically.'}
            </p>
          </div>

          <div className="sm:col-span-2 flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button type="submit" loading={busy}>
              Verify & Save Bank Details
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function Step9StoreProfile({
  bundle,
  onSave,
  onPrev,
  busy,
}: {
  bundle: SellerBundleResponse;
  onSave: (endpoint: string, body: unknown, nextStep: number) => Promise<void>;
  onPrev: () => void;
  busy: boolean;
}) {
  const sp = bundle.storeProfile;
  const [storeName, setStoreName] = useState(
    sp?.storeName || bundle.businessDetails?.displayName || '',
  );
  const [storeLogoUrl, setStoreLogoUrl] = useState(sp?.storeLogoUrl || '');
  const [storeBannerUrl, setStoreBannerUrl] = useState(sp?.storeBannerUrl || '');
  const [storeDescription, setStoreDescription] = useState(sp?.storeDescription || '');
  const [contactEmail, setContactEmail] = useState(
    sp?.contactEmail || bundle.businessDetails?.businessEmail || bundle.account.email || '',
  );
  const [contactPhone, setContactPhone] = useState(
    sp?.contactPhone || bundle.businessDetails?.businessPhone || bundle.account.mobile || '',
  );
  const [customerSupportNumber, setCustomerSupportNumber] = useState(
    sp?.customerSupportNumber || bundle.account.mobile || '',
  );
  const [returnAddress, setReturnAddress] = useState(
    sp?.returnAddress ||
      (bundle.businessAddress
        ? `${bundle.businessAddress.addressLine1}, ${bundle.businessAddress.city}, ${bundle.businessAddress.state} ${bundle.businessAddress.pinCode}`
        : ''),
  );
  const [returnPolicy, setReturnPolicy] = useState(
    sp?.returnPolicy || '7-day easy replacement or refund for damaged/unopened orders.',
  );

  return (
    <Card>
      <CardHeader
        title="Step 9: Public Storefront Profile"
        subtitle="Customize how customers discover your Samik Shopping seller store"
        action={<Store className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(
              '/seller/store-profile',
              {
                storeName,
                storeLogoUrl: storeLogoUrl.trim() || undefined,
                storeBannerUrl: storeBannerUrl.trim() || undefined,
                storeDescription,
                contactEmail,
                contactPhone,
                customerSupportNumber,
                returnAddress,
                returnPolicy,
              },
              10,
            );
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Input label="Public Store Name" value={storeName} onChange={(e) => setStoreName(e.target.value)} required />
          <Input label="Store Support Email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} required />
          <Input label="Contact Phone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} required />
          <Input label="Customer Support Helpline" value={customerSupportNumber} onChange={(e) => setCustomerSupportNumber(e.target.value)} required />
          <ImageUploadField
            label="Store Logo (Optional)"
            value={storeLogoUrl}
            onChange={setStoreLogoUrl}
            subFolder="stores"
            previewShape="square"
            hint="Square logo recommended (JPG, PNG, WebP · max 10 MB)"
          />
          <ImageUploadField
            label="Store Banner (Optional)"
            value={storeBannerUrl}
            onChange={setStoreBannerUrl}
            subFolder="stores"
            previewShape="banner"
            hint="Wide storefront cover image (JPG, PNG, WebP · max 10 MB)"
          />
          <div className="sm:col-span-2">
            <Input label="Store Description" value={storeDescription} onChange={(e) => setStoreDescription(e.target.value)} required />
          </div>
          <div className="sm:col-span-2">
            <Input label="Customer Return Address" value={returnAddress} onChange={(e) => setReturnAddress(e.target.value)} required />
          </div>
          <div className="sm:col-span-2">
            <Input label="Return & Replacement Policy" value={returnPolicy} onChange={(e) => setReturnPolicy(e.target.value)} required />
          </div>
          <div className="sm:col-span-2 flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button type="submit" loading={busy}>
              Save & Continue to Product Selling Info
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function Step10ProductInfo({
  bundle,
  onSave,
  onPrev,
  busy,
}: {
  bundle: SellerBundleResponse;
  onSave: (endpoint: string, body: unknown, nextStep: number) => Promise<void>;
  onPrev: () => void;
  busy: boolean;
}) {
  const pi = bundle.productInfo;
  const [primaryCategory, setPrimaryCategory] = useState(pi?.primaryCategory || 'Electronics');
  const [subcategory, setSubcategory] = useState(pi?.subcategory || '');
  const [brandName, setBrandName] = useState(pi?.brandName || '');
  const [manufacturer, setManufacturer] = useState(pi?.manufacturer || '');
  const [brandOwnership, setBrandOwnership] = useState<
    'OWN_BRAND' | 'AUTHORIZED_RESELLER' | 'DISTRIBUTOR' | 'UNBRANDED'
  >(pi?.brandOwnership || 'AUTHORIZED_RESELLER');
  const [expectedProductCount, setExpectedProductCount] = useState(
    pi?.expectedProductCount || 25,
  );
  const [productOrigin, setProductOrigin] = useState(pi?.productOrigin || 'Nepal');
  const [licencesText, setLicencesText] = useState(
    (pi?.requiredCategoryLicences || []).join(', '),
  );

  return (
    <Card>
      <CardHeader
        title="Step 10: Product Selling Information"
        subtitle="Declare your catalog categories, brand ownership, origin, and compliance licences"
        action={<PackageCheck className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(
              '/seller/product-info',
              {
                primaryCategory,
                subcategory: subcategory.trim() || undefined,
                brandName,
                manufacturer,
                brandOwnership,
                expectedProductCount: Number(expectedProductCount),
                productOrigin,
                requiredCategoryLicences: licencesText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              },
              11,
            );
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Input label="Primary Product Category" value={primaryCategory} onChange={(e) => setPrimaryCategory(e.target.value)} required />
          <Input label="Subcategory (Optional)" value={subcategory} onChange={(e) => setSubcategory(e.target.value)} />
          <Input label="Brand Name" value={brandName} onChange={(e) => setBrandName(e.target.value)} required />
          <Input label="Manufacturer" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} required />
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Brand Ownership Type
            </label>
            <select
              value={brandOwnership}
              onChange={(e) =>
                setBrandOwnership(
                  e.target.value as 'OWN_BRAND' | 'AUTHORIZED_RESELLER' | 'DISTRIBUTOR' | 'UNBRANDED',
                )
              }
              className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
            >
              <option value="OWN_BRAND">Own Brand / Manufacturer</option>
              <option value="AUTHORIZED_RESELLER">Authorized Reseller</option>
              <option value="DISTRIBUTOR">Wholesale Distributor</option>
              <option value="UNBRANDED">Unbranded / Generic Craft</option>
            </select>
          </div>
          <Input
            label="Expected Initial Product Count"
            type="number"
            min={1}
            value={expectedProductCount}
            onChange={(e) => setExpectedProductCount(Number(e.target.value))}
            required
          />
          <Input label="Country of Product Origin" value={productOrigin} onChange={(e) => setProductOrigin(e.target.value)} required />
          <Input
            label="Category-Specific Licences (comma separated)"
            value={licencesText}
            onChange={(e) => setLicencesText(e.target.value)}
            placeholder="e.g. BIS, FSSAI, DFTQC"
          />

          <div className="sm:col-span-2 flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button type="submit" loading={busy}>
              Save & Continue to Agreements
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function Step11Agreements({
  bundle,
  onSave,
  onPrev,
  busy,
}: {
  bundle: SellerBundleResponse;
  onSave: (endpoint: string, body: unknown, nextStep: number) => Promise<void>;
  onPrev: () => void;
  busy: boolean;
}) {
  const ag = bundle.agreement;
  const [sellerTermsAndConditions, setSellerTermsAndConditions] = useState(
    ag?.sellerTermsAndConditions ?? false,
  );
  const [privacyPolicy, setPrivacyPolicy] = useState(ag?.privacyPolicy ?? false);
  const [commissionAndMarketplaceFees, setCommissionAndMarketplaceFees] = useState(
    ag?.commissionAndMarketplaceFees ?? false,
  );
  const [returnAndRefundPolicy, setReturnAndRefundPolicy] = useState(
    ag?.returnAndRefundPolicy ?? false,
  );
  const [productAuthenticityDeclaration, setProductAuthenticityDeclaration] = useState(
    ag?.productAuthenticityDeclaration ?? false,
  );
  const [taxComplianceDeclaration, setTaxComplianceDeclaration] = useState(
    ag?.taxComplianceDeclaration ?? false,
  );
  const [prohibitedProductsPolicy, setProhibitedProductsPolicy] = useState(
    ag?.prohibitedProductsPolicy ?? false,
  );

  const allChecked =
    sellerTermsAndConditions &&
    privacyPolicy &&
    commissionAndMarketplaceFees &&
    returnAndRefundPolicy &&
    productAuthenticityDeclaration &&
    taxComplianceDeclaration &&
    prohibitedProductsPolicy;

  const toggleAll = (checked: boolean) => {
    setSellerTermsAndConditions(checked);
    setPrivacyPolicy(checked);
    setCommissionAndMarketplaceFees(checked);
    setReturnAndRefundPolicy(checked);
    setProductAuthenticityDeclaration(checked);
    setTaxComplianceDeclaration(checked);
    setProhibitedProductsPolicy(checked);
  };

  return (
    <Card>
      <CardHeader
        title="Step 11: Seller Marketplace Agreements (v2026.1)"
        subtitle="Accept all 7 legal declarations and commission schedules (stored with timestamp & seller ID)"
        action={<ShieldCheck className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody className="space-y-4">
        <label className="flex items-center gap-2 rounded-md border border-[#BED4FA] bg-[#E8F0FE]/60 px-3 py-2.5 text-xs font-bold text-[#0049C9]">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => toggleAll(e.target.checked)}
          />
          Accept All 7 Marketplace Agreements & Compliance Policies
        </label>

        <div className="space-y-2.5 text-xs">
          {[
            { label: 'Seller Terms and Conditions', val: sellerTermsAndConditions, set: setSellerTermsAndConditions },
            { label: 'Samik Shopping Privacy & Data Protection Policy', val: privacyPolicy, set: setPrivacyPolicy },
            { label: 'Commission and Marketplace Fee Schedule', val: commissionAndMarketplaceFees, set: setCommissionAndMarketplaceFees },
            { label: 'Return, Replacement and Refund Policy', val: returnAndRefundPolicy, set: setReturnAndRefundPolicy },
            { label: '100% Authentic & Non-Counterfeit Product Declaration', val: productAuthenticityDeclaration, set: setProductAuthenticityDeclaration },
            { label: 'PAN / GST / VAT Tax Compliance Declaration', val: taxComplianceDeclaration, set: setTaxComplianceDeclaration },
            { label: 'Prohibited & Restricted Products Policy', val: prohibitedProductsPolicy, set: setProhibitedProductsPolicy },
          ].map((policy) => (
            <label
              key={policy.label}
              className="flex items-center gap-2.5 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2.5"
            >
              <input
                type="checkbox"
                checked={policy.val}
                onChange={(e) => policy.set(e.target.checked)}
              />
              <span className="font-medium text-[var(--ink-primary)]">{policy.label}</span>
            </label>
          ))}
        </div>

        <div className="flex justify-between pt-2">
          <Button type="button" variant="outline" onClick={onPrev}>
            Previous
          </Button>
          <Button
            type="button"
            disabled={!allChecked}
            loading={busy}
            onClick={() =>
              void onSave(
                '/seller/agreement',
                {
                  sellerTermsAndConditions,
                  privacyPolicy,
                  commissionAndMarketplaceFees,
                  returnAndRefundPolicy,
                  productAuthenticityDeclaration,
                  taxComplianceDeclaration,
                  prohibitedProductsPolicy,
                },
                12,
              )
            }
          >
            Record Acceptance & Review Application
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function Step12ReviewAndSubmit({
  bundle,
  onSubmitApplication,
  onJumpStep,
  onPrev,
  busy,
}: {
  bundle: SellerBundleResponse;
  onSubmitApplication: () => Promise<void>;
  onJumpStep: (step: number) => void;
  onPrev: () => void;
  busy: boolean;
}) {
  const alreadySubmitted =
    bundle.account.status === 'PENDING_ADMIN_APPROVAL' ||
    bundle.account.status === 'APPROVED';

  return (
    <Card>
      <CardHeader
        title="Step 12: Final Review & Submit for Approval"
        subtitle="Verify all sections before locking your Seller Hub onboarding dossier for Admin review"
        action={<ClipboardCheck className="h-5 w-5 text-[#0049C9]" />}
      />
      <CardBody className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className="rounded-md border border-[var(--border-hairline)] bg-white p-3 space-y-1">
            <div className="flex justify-between font-bold">
              <span>Account & OTP Verification</span>
              <Badge tone={bundle.verification.emailVerified && bundle.verification.mobileVerified ? 'emerald' : 'danger'}>
                {bundle.verification.emailVerified && bundle.verification.mobileVerified ? 'READY' : 'INCOMPLETE'}
              </Badge>
            </div>
            <p>{bundle.account.fullName} · {bundle.account.email}</p>
            <p>{bundle.account.mobile}</p>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-white p-3 space-y-1">
            <div className="flex justify-between font-bold">
              <span>Business Entity & PAN/GST</span>
              <button type="button" className="text-[#0049C9] hover:underline" onClick={() => onJumpStep(4)}>
                Edit
              </button>
            </div>
            <p>{bundle.businessDetails?.legalBusinessName || 'Missing'}</p>
            <p className="font-mono">PAN: {bundle.businessDetails?.panNumber || '—'} · GST/VAT: {bundle.businessDetails?.gstin || '—'}</p>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-white p-3 space-y-1">
            <div className="flex justify-between font-bold">
              <span>Bank Account (Masked)</span>
              <button type="button" className="text-[#0049C9] hover:underline" onClick={() => onJumpStep(8)}>
                Edit
              </button>
            </div>
            <p>{bundle.bankDetails?.bankName || 'Missing'}</p>
            <p className="font-mono">{bundle.bankDetails?.maskedAccountNumber || '—'} ({bundle.bankDetails?.ifscCode || '—'})</p>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-white p-3 space-y-1">
            <div className="flex justify-between font-bold">
              <span>Storefront & Warehouse</span>
              <button type="button" className="text-[#0049C9] hover:underline" onClick={() => onJumpStep(9)}>
                Edit
              </button>
            </div>
            <p>{bundle.storeProfile?.storeName || 'Missing'} ({bundle.productInfo?.primaryCategory || '—'})</p>
            <p>Warehouse: {bundle.warehouses[0]?.warehouseName || 'Missing'}</p>
          </div>
        </div>

        <div className="rounded-md border border-[var(--border-hairline)] bg-[#F8FAFC] p-3 text-xs">
          <div className="flex justify-between font-bold mb-1">
            <span>KYC Files Uploaded ({bundle.documents.length})</span>
            <button type="button" className="text-[#0049C9] hover:underline" onClick={() => onJumpStep(5)}>
              Manage Docs
            </button>
          </div>
          <p className="text-[var(--ink-secondary)]">
            {bundle.documents.map((d) => `${d.docType} (${d.status})`).join(', ') || 'None uploaded'}
          </p>
        </div>

        {alreadySubmitted ? (
          <div className="flex items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
            <span>
              Application submitted ({bundle.account.status}). No products or orders are permitted
              until Admin signs off.
            </span>
          </div>
        ) : (
          <div className="flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button variant="accent" loading={busy} onClick={() => void onSubmitApplication()}>
              Submit Application for Admin Approval
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
