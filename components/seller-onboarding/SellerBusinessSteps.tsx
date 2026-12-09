'use client';

import React, { useState } from 'react';
import { FileCheck2, FileWarning, RotateCcw, UploadCloud } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type {
  SellerBundleResponse,
  SellerBusinessType,
  SellerDocumentType,
} from '@/lib/seller-onboarding-types';

const DOC_LABELS: Array<{ value: SellerDocumentType; label: string; required?: boolean }> = [
  { value: 'PAN_CARD', label: 'PAN Card', required: true },
  { value: 'ADDRESS_PROOF', label: 'Business / Utility Address Proof', required: true },
  { value: 'CANCELLED_CHEQUE', label: 'Cancelled Cheque', required: true },
  { value: 'BANK_STATEMENT', label: 'Bank Statement (Alternate Bank Proof)' },
  { value: 'GST_CERTIFICATE', label: 'GST / VAT Registration Certificate' },
  { value: 'BUSINESS_REGISTRATION_CERTIFICATE', label: 'Business Registration / Incorporation Certificate' },
  { value: 'BRAND_AUTHORIZATION_CERTIFICATE', label: 'Brand Authorization Letter' },
  { value: 'CATEGORY_LICENCE', label: 'Category-Specific Licence' },
];

export function Step4BusinessDetails({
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
  const b = bundle.businessDetails;
  const [businessType, setBusinessType] = useState<SellerBusinessType>(
    b?.businessType || 'INDIVIDUAL_PROPRIETORSHIP',
  );
  const [legalBusinessName, setLegalBusinessName] = useState(b?.legalBusinessName || '');
  const [displayName, setDisplayName] = useState(b?.displayName || '');
  const [ownerFullName, setOwnerFullName] = useState(
    b?.ownerFullName || bundle.account.fullName || '',
  );
  const [panNumber, setPanNumber] = useState(b?.panNumber || '');
  const [gstin, setGstin] = useState(b?.gstin || '');
  const [businessRegistrationNumber, setBusinessRegistrationNumber] = useState(
    b?.businessRegistrationNumber || '',
  );
  const [businessEmail, setBusinessEmail] = useState(b?.businessEmail || bundle.account.email || '');
  const [businessPhone, setBusinessPhone] = useState(b?.businessPhone || bundle.account.mobile || '');
  const [establishmentDate, setEstablishmentDate] = useState(b?.establishmentDate || '');
  const [businessWebsite, setBusinessWebsite] = useState(b?.businessWebsite || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onSave(
      '/seller/business-details',
      {
        businessType,
        legalBusinessName,
        displayName,
        ownerFullName,
        panNumber,
        gstin: gstin.trim() || undefined,
        businessRegistrationNumber,
        businessEmail,
        businessPhone,
        establishmentDate,
        businessWebsite: businessWebsite.trim() || undefined,
      },
      5,
    );
  };

  return (
    <Card>
      <CardHeader
        title="Step 4: Business Details"
        subtitle="Enter legal business entity, PAN, GSTIN/VAT (based on eligibility), and contact info"
      />
      <CardBody>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Business Type
            </label>
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as SellerBusinessType)}
              className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
            >
              <option value="INDIVIDUAL_PROPRIETORSHIP">Individual / Proprietorship</option>
              <option value="PARTNERSHIP">Partnership</option>
              <option value="LLP">LLP</option>
              <option value="PRIVATE_LIMITED">Private Limited Company</option>
              <option value="PUBLIC_LIMITED">Public Limited Company</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <Input
            label="Owner Full Name"
            value={ownerFullName}
            onChange={(e) => setOwnerFullName(e.target.value)}
            required
          />
          <Input
            label="Legal Business Name"
            value={legalBusinessName}
            onChange={(e) => setLegalBusinessName(e.target.value)}
            required
          />
          <Input
            label="Store / Business Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
          <Input
            label="PAN Number (9-digit Nepal or 10-char ABCDE1234F)"
            value={panNumber}
            onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
            placeholder="ABCDE1234F or 601234567"
            required
          />
          <Input
            label="GSTIN / VAT Number (if eligible)"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            placeholder="27ABCDE1234F1Z5 or 9-digit VAT"
          />
          <Input
            label="Business Registration Number"
            value={businessRegistrationNumber}
            onChange={(e) => setBusinessRegistrationNumber(e.target.value)}
            required
          />
          <Input
            label="Business Establishment Date"
            type="date"
            value={establishmentDate}
            onChange={(e) => setEstablishmentDate(e.target.value)}
            required
          />
          <Input
            label="Official Business Email"
            type="email"
            value={businessEmail}
            onChange={(e) => setBusinessEmail(e.target.value)}
            required
          />
          <Input
            label="Official Business Phone"
            value={businessPhone}
            onChange={(e) => setBusinessPhone(e.target.value)}
            required
          />
          <div className="sm:col-span-2">
            <Input
              label="Business Website (Optional)"
              value={businessWebsite}
              onChange={(e) => setBusinessWebsite(e.target.value)}
              placeholder="https://yourstore.com"
            />
          </div>
          <div className="sm:col-span-2 flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button type="submit" loading={busy}>
              Save & Continue to Documents
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function Step5Documents({
  bundle,
  onUploaded,
  onPrev,
  onNext,
}: {
  bundle: SellerBundleResponse;
  onUploaded: () => Promise<void>;
  onPrev: () => void;
  onNext: () => void;
}) {
  const [docType, setDocType] = useState<SellerDocumentType>('PAN_CARD');
  const [replacingDocId, setReplacingDocId] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setOkMsg(null);

    const allowedMimes = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowedMimes.includes(file.type)) {
      setErrorMsg('Only PDF, JPG, or PNG files are allowed.');
      return;
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setErrorMsg('File size must be between 1 byte and 10 MB.');
      return;
    }

    setUploading(true);
    try {
      const signParams = await apiRequest<{
        configured: boolean;
        cloudName: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
        type: 'upload' | 'authenticated';
      }>('/seller/documents/upload-signature', { method: 'POST' });

      let cloudinaryPublicId = `shopixo/kyc-documents/${bundle.account.sellerCode}/${docType.toLowerCase()}-${Date.now()}`;

      if (signParams.configured && signParams.cloudName && signParams.signature) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('api_key', signParams.apiKey);
        formData.append('timestamp', String(signParams.timestamp));
        formData.append('signature', signParams.signature);
        formData.append('folder', signParams.folder);
        formData.append('type', signParams.type);

        const cloudRes = await fetch(
          `https://api.cloudinary.com/v1_1/${signParams.cloudName}/auto/upload`,
          { method: 'POST', body: formData },
        );
        if (!cloudRes.ok) {
          throw new Error('Private Cloudinary upload failed');
        }
        const cloudData = (await cloudRes.json()) as { public_id: string };
        cloudinaryPublicId = cloudData.public_id;
      }

      await apiRequest('/seller/documents', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          cloudinaryPublicId,
          originalFileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          replacingDocId,
        }),
      });

      setReplacingDocId(undefined);
      setOkMsg(`Uploaded ${file.name} securely for ${docType}.`);
      await onUploaded();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Step 5: Document Verification"
        subtitle="Upload private PDF, JPG, or PNG documents (max 10 MB each). Re-upload rejected docs directly below."
      />
      <CardBody className="space-y-4">
        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}
        {okMsg && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            {okMsg}
          </div>
        )}

        <div className="rounded-md border border-[var(--border-hairline)] bg-[#F8FAFC] p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Document Category {replacingDocId ? '(Replacing Rejected File)' : ''}
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as SellerDocumentType)}
                className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
              >
                {DOC_LABELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label} {item.required ? '(Mandatory)' : '(Optional / Category Dependent)'}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#0049C9] px-4 text-xs font-semibold text-white hover:bg-[#00389E]">
              <UploadCloud className="h-4 w-4" />
              {uploading ? 'Uploading Securely...' : 'Choose PDF / JPG / PNG File'}
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                className="hidden"
                disabled={uploading}
                onChange={(e) => void handleFileChange(e)}
              />
            </label>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Mandatory docs before final submit: PAN Card, Address Proof, and Cancelled Cheque or Bank Statement.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
            Uploaded KYC Files ({bundle.documents.length})
          </h4>
          {bundle.documents.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">No documents uploaded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-white">
              {bundle.documents.map((doc) => (
                <div
                  key={doc._id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-[#0049C9]" />
                      <span className="font-bold">{doc.docType}</span>
                      <Badge
                        tone={
                          doc.status === 'VERIFIED'
                            ? 'emerald'
                            : doc.status === 'REJECTED'
                              ? 'danger'
                              : 'amber'
                        }
                      >
                        {doc.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                      {doc.originalFileName} · {doc.mimeType} · {Math.round(doc.sizeBytes / 1024)} KB
                    </p>
                    {doc.rejectionReason && (
                      <p className="mt-1 flex items-center gap-1 font-semibold text-red-600">
                        <FileWarning className="h-3.5 w-3.5" /> Rejection: {doc.rejectionReason}
                      </p>
                    )}
                  </div>

                  {doc.status === 'REJECTED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDocType(doc.docType);
                        setReplacingDocId(doc._id);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Select & Re-upload
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-between pt-2">
          <Button type="button" variant="outline" onClick={onPrev}>
            Previous
          </Button>
          <Button type="button" onClick={onNext}>
            Continue to Business Address
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function Step6And7Addresses({
  step,
  bundle,
  onSave,
  onPrev,
  busy,
}: {
  step: 6 | 7;
  bundle: SellerBundleResponse;
  onSave: (endpoint: string, body: unknown, nextStep: number) => Promise<void>;
  onPrev: () => void;
  busy: boolean;
}) {
  const ba = bundle.businessAddress;
  const wh = bundle.warehouses[0];

  // Business Address state
  const [addressLine1, setAddressLine1] = useState(ba?.addressLine1 || '');
  const [addressLine2, setAddressLine2] = useState(ba?.addressLine2 || '');
  const [country, setCountry] = useState(ba?.country || 'Nepal');
  const [state, setState] = useState(ba?.state || 'Bagmati');
  const [district, setDistrict] = useState(ba?.district || 'Kathmandu');
  const [city, setCity] = useState(ba?.city || 'Kathmandu');
  const [pinCode, setPinCode] = useState(ba?.pinCode || '44600');
  const [landmark, setLandmark] = useState(ba?.landmark || '');

  // Pickup Warehouse state
  const [sameAsBusinessAddress, setSameAsBusinessAddress] = useState(
    wh?.sameAsBusinessAddress ?? false,
  );
  const [warehouseName, setWarehouseName] = useState(
    wh?.warehouseName || `${bundle.businessDetails?.displayName || 'Primary'} Hub`,
  );
  const [contactPerson, setContactPerson] = useState(
    wh?.contactPerson || bundle.account.fullName || '',
  );
  const [mobileNumber, setMobileNumber] = useState(
    wh?.mobileNumber || bundle.account.mobile || '',
  );
  const [wAddress, setWAddress] = useState(wh?.address || '');
  const [wCountry, setWCountry] = useState(wh?.country || 'Nepal');
  const [wState, setWState] = useState(wh?.state || 'Bagmati');
  const [wCity, setWCity] = useState(wh?.city || 'Kathmandu');
  const [wPinCode, setWPinCode] = useState(wh?.pinCode || '44600');
  const [wLandmark, setWLandmark] = useState(wh?.landmark || '');
  const [warehouseType, setWarehouseType] = useState<
    'OWNED' | 'RENTED' | 'THIRD_PARTY' | 'RETAIL_STORE'
  >(wh?.warehouseType || 'RETAIL_STORE');

  if (step === 6) {
    return (
      <Card>
        <CardHeader
          title="Step 6: Registered Business Address"
          subtitle="Provide your official registered company / proprietorship address"
        />
        <CardBody>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onSave(
                '/seller/business-address',
                {
                  addressLine1,
                  addressLine2: addressLine2 || undefined,
                  country,
                  state,
                  district,
                  city,
                  pinCode,
                  landmark: landmark || undefined,
                },
                7,
              );
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              <Input label="Address Line 1" value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} required />
            </div>
            <div className="sm:col-span-2">
              <Input label="Address Line 2 (Optional)" value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} />
            </div>
            <Input label="Country" value={country} onChange={(e) => setCountry(e.target.value)} required />
            <Input label="State / Province" value={state} onChange={(e) => setState(e.target.value)} required />
            <Input label="District" value={district} onChange={(e) => setDistrict(e.target.value)} required />
            <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} required />
            <Input label="PIN / Postal Code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} required />
            <Input label="Landmark (Optional)" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
            <div className="sm:col-span-2 flex justify-between pt-2">
              <Button type="button" variant="outline" onClick={onPrev}>
                Previous
              </Button>
              <Button type="submit" loading={busy}>
                Save & Continue to Pickup Warehouse
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Step 7: Pickup / Warehouse Address"
        subtitle="Riders will collect orders from this dispatch hub (synced directly to Logistics)"
      />
      <CardBody className="space-y-4">
        <label className="flex items-center gap-2 rounded-md border border-[#BED4FA] bg-[#E8F0FE]/60 px-3 py-2.5 text-xs font-semibold text-[#0049C9]">
          <input
            type="checkbox"
            checked={sameAsBusinessAddress}
            onChange={(e) => {
              const checked = e.target.checked;
              setSameAsBusinessAddress(checked);
              if (checked && bundle.businessAddress) {
                setWAddress(
                  [bundle.businessAddress.addressLine1, bundle.businessAddress.addressLine2]
                    .filter(Boolean)
                    .join(', '),
                );
                setWCountry(bundle.businessAddress.country);
                setWState(bundle.businessAddress.state);
                setWCity(bundle.businessAddress.city);
                setWPinCode(bundle.businessAddress.pinCode);
                setWLandmark(bundle.businessAddress.landmark || '');
              }
            }}
          />
          Same as registered business address
        </label>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(
              '/seller/pickup-address',
              {
                sameAsBusinessAddress,
                warehouseName,
                contactPerson,
                mobileNumber,
                address: sameAsBusinessAddress ? undefined : wAddress,
                country: sameAsBusinessAddress ? undefined : wCountry,
                state: sameAsBusinessAddress ? undefined : wState,
                city: sameAsBusinessAddress ? undefined : wCity,
                pinCode: sameAsBusinessAddress ? undefined : wPinCode,
                landmark: wLandmark || undefined,
                warehouseType,
              },
              8,
            );
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Input label="Warehouse / Dispatch Hub Name" value={warehouseName} onChange={(e) => setWarehouseName(e.target.value)} required />
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Warehouse Type
            </label>
            <select
              value={warehouseType}
              onChange={(e) =>
                setWarehouseType(e.target.value as 'OWNED' | 'RENTED' | 'THIRD_PARTY' | 'RETAIL_STORE')
              }
              className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
            >
              <option value="RETAIL_STORE">Retail Storefront</option>
              <option value="OWNED">Owned Warehouse</option>
              <option value="RENTED">Rented Fulfillment Center</option>
              <option value="THIRD_PARTY">3PL / Shared Hub</option>
            </select>
          </div>
          <Input label="Pickup Contact Person" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} required />
          <Input label="Pickup Mobile Number" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} required />

          {!sameAsBusinessAddress && (
            <>
              <div className="sm:col-span-2">
                <Input label="Warehouse Street Address" value={wAddress} onChange={(e) => setWAddress(e.target.value)} required />
              </div>
              <Input label="Country" value={wCountry} onChange={(e) => setWCountry(e.target.value)} required />
              <Input label="State / Province" value={wState} onChange={(e) => setWState(e.target.value)} required />
              <Input label="City" value={wCity} onChange={(e) => setWCity(e.target.value)} required />
              <Input label="PIN / Postal Code" value={wPinCode} onChange={(e) => setWPinCode(e.target.value)} required />
              <div className="sm:col-span-2">
                <Input label="Landmark" value={wLandmark} onChange={(e) => setWLandmark(e.target.value)} />
              </div>
            </>
          )}

          <div className="sm:col-span-2 flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onPrev}>
              Previous
            </Button>
            <Button type="submit" loading={busy}>
              Save & Continue to Bank Account
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
