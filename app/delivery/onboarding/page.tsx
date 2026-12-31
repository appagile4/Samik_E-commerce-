'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, Smartphone, Upload } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import {
  DeliveryPartnerFooter,
  DeliveryPartnerHeader,
} from '@/components/delivery/DeliveryPartnerChrome';
import { StoreDownloadButtons } from '@/components/delivery/StoreDownloadButtons';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { extractRtkError } from '@/components/seller/SellerUiHelpers';
import { apiRequest } from '@/lib/api-client';
import { NEPAL_PROVINCES } from '@/lib/utils';
import {
  useGetMyDeliveryProfileQuery,
  useGetPublishedPoliciesQuery,
  useSaveDeliveryApplicationStepMutation,
} from '@/store/platformApi';

const STEPS = [
  { step: 1, title: 'Personal Details' },
  { step: 2, title: 'Address & Zone' },
  { step: 3, title: 'Vehicle Details' },
  { step: 4, title: 'Identity & KYC Docs' },
  { step: 5, title: 'Bank Payout Account' },
  { step: 6, title: 'Work Preferences' },
  { step: 7, title: 'Policies & Final Submit' },
];

interface KycDocument {
  docType: string;
  cloudinaryPublicId: string;
  originalFileName: string;
}

function DeliveryOnboardingWizardContent() {
  const { user } = useAppContext();
  const profileQuery = useGetMyDeliveryProfileQuery(undefined, { skip: !user });
  const policiesQuery = useGetPublishedPoliciesQuery();
  const [saveStep, { isLoading: saving }] = useSaveDeliveryApplicationStepMutation();

  const [userStep, setUserStep] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [reviewingForm, setReviewingForm] = useState(false);

  const savedApp = (profileQuery.data?.application || {}) as Record<string, unknown>;
  const savedP = (savedApp.personalInfo || {}) as Record<string, string>;
  const savedL = (savedApp.locationInfo || {}) as Record<string, string>;
  const savedV = (savedApp.vehicleInfo || {}) as Record<string, string>;
  const savedId = (savedApp.identityInfoEncrypted || {}) as Record<string, string | null>;
  const savedBank = (savedApp.bankInfoEncrypted || {}) as Record<string, string | null>;
  const savedWork = (savedApp.workPreferences || {}) as {
    workType?: 'FULL_TIME' | 'PART_TIME';
    preferredZones?: string[];
    maxDistanceKm?: number;
  };

  const step =
    userStep ??
    (typeof savedApp.currentStep === 'number' &&
    savedApp.currentStep > 1 &&
    savedApp.currentStep <= 7
      ? savedApp.currentStep
      : 1);
  const setStep = (next: number | ((prev: number) => number)) => {
    setUserStep((prev) => (typeof next === 'function' ? next(prev ?? step) : next));
  };

  // Step 1
  const [fullNameState, setFullName] = useState<string | null>(null);
  const [mobileState, setMobile] = useState<string | null>(null);
  const [dobState, setDateOfBirth] = useState<string | null>(null);
  const [emNameState, setEmergencyName] = useState<string | null>(null);
  const [emPhoneState, setEmergencyPhone] = useState<string | null>(null);
  const [emRelationState, setEmergencyRelation] = useState<string | null>(null);

  const fullName = fullNameState ?? savedP.fullName ?? '';
  const mobile = mobileState ?? savedP.mobile ?? '+97798';
  const dateOfBirth = dobState ?? savedP.dateOfBirth ?? '';
  const emergencyName = emNameState ?? savedP.emergencyName ?? '';
  const emergencyRelation = emRelationState ?? savedP.emergencyRelation ?? 'Family';
  const emergencyPhone = emPhoneState ?? savedP.emergencyPhone ?? '+97798';

  // Step 2
  const [provState, setProvince] = useState<string | null>(null);
  const [distState, setDistrict] = useState<string | null>(null);
  const [muniState, setMunicipality] = useState<string | null>(null);
  const [curAddrState, setCurrentAddress] = useState<string | null>(null);
  const [permAddrState, setPermanentAddress] = useState<string | null>(null);

  const province = provState ?? savedL.province ?? 'Bagmati';
  const district = distState ?? savedL.district ?? 'Kathmandu';
  const municipality = muniState ?? savedL.municipality ?? 'Kathmandu';
  const currentAddress = curAddrState ?? savedL.currentAddress ?? '';
  const permanentAddress = permAddrState ?? savedL.permanentAddress ?? '';

  // Step 3
  const [vehState, setVehicleType] = useState<'MOTORCYCLE' | 'SCOOTER' | 'BICYCLE' | 'VAN' | null>(null);
  const [regState, setRegistrationNumber] = useState<string | null>(null);
  const vehicleType = vehState ?? (savedV.vehicleType as 'MOTORCYCLE') ?? 'MOTORCYCLE';
  const registrationNumber = regState ?? savedV.registrationNumber ?? '';

  // Step 4
  const [idTypeState, setIdType] = useState<string | null>(null);
  const [idNumber, setIdNumber] = useState('');
  const [licenseState, setDrivingLicenseNumber] = useState<string | null>(null);
  const [newDocuments, setNewDocuments] = useState<KycDocument[]>([]);
  const idType = idTypeState ?? savedId.idType ?? 'CITIZENSHIP';
  const drivingLicenseNumber = licenseState ?? savedId.drivingLicenseNumber ?? '';
  const documents = [
    ...((savedApp.documents || []) as KycDocument[]).filter(
      (d) => !newDocuments.some((n) => n.docType === d.docType),
    ),
    ...newDocuments,
  ];

  // Step 5
  const [holderState, setAccountHolderName] = useState<string | null>(null);
  const [bankState, setBankName] = useState<string | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscState, setIfscCode] = useState<string | null>(null);
  const [upiState, setUpiId] = useState<string | null>(null);
  const accountHolderName = holderState ?? savedBank.accountHolderName ?? '';
  const bankName = bankState ?? savedBank.bankName ?? '';
  const ifscCode = ifscState ?? savedBank.ifscCode ?? '';
  const upiId = upiState ?? savedBank.upiId ?? '';

  // Step 6
  const [workTypeState, setWorkType] = useState<'FULL_TIME' | 'PART_TIME' | null>(null);
  const [zonesState, setPreferredZonesText] = useState<string | null>(null);
  const [distanceState, setMaxDistanceKm] = useState<number | null>(null);
  const workType = workTypeState ?? savedWork.workType ?? 'FULL_TIME';
  const preferredZonesText =
    zonesState ?? savedWork.preferredZones?.join(', ') ?? 'Kathmandu, Lalitpur';
  const maxDistanceKm = distanceState ?? savedWork.maxDistanceKm ?? 15;

  // Step 7
  const [agreedTerms, setAgreedTerms] = useState(false);

  const handleUploadKycFile = async (docType: string, file: File) => {
    setUploadingDoc(true);
    try {
      const signed = await apiRequest<{
        cloudName: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
      }>('/media/signed-upload', {
        method: 'POST',
        body: JSON.stringify({ purpose: 'KYC_DOCUMENT', isPrivate: true }),
      });

      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signed.apiKey);
      fd.append('timestamp', String(signed.timestamp));
      fd.append('signature', signed.signature);
      fd.append('folder', signed.folder);

      const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/auto/upload`, {
        method: 'POST',
        body: fd,
      });
      if (!uploadRes.ok) {
        throw new Error('Unable to upload your document right now. Please check the file and try again.');
      }
      const data = (await uploadRes.json()) as { public_id?: string; secure_url?: string };
      const refId = data.public_id || data.secure_url;
      if (!refId) {
        throw new Error('Unable to process the uploaded document. Please try again.');
      }
      setNewDocuments((prev) => [
        ...prev.filter((d) => d.docType !== docType),
        { docType, cloudinaryPublicId: refId, originalFileName: file.name },
      ]);
      setFeedback({ type: 'success', message: `Uploaded ${file.name} for ${docType}.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractRtkError(err, 'Unable to upload your document right now. Please try again.'),
      });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSaveCurrentStep = async (submitFinal = false) => {
    setFeedback(null);
    // Each step saves only its own fields; the final submit sends everything
    const sends = (n: number) => submitFinal || step === n;
    try {
      await saveStep({
        step,
        personalInfo: !sends(1) ? undefined : {
          fullName: fullName || user?.fullName,
          mobile: mobile || user?.phone,
          dateOfBirth,
          emergencyName,
          emergencyPhone,
          emergencyRelation,
        },
        locationInfo: !sends(2) ? undefined : { province, district, municipality, currentAddress, permanentAddress },
        vehicleInfo: !sends(3) ? undefined : { vehicleType, registrationNumber },
        identityInfo: !sends(4) ? undefined : { idType, idNumber, drivingLicenseNumber },
        bankInfo: !sends(5) ? undefined : { accountHolderName, bankName, accountNumber, ifscCode, upiId },
        workPreferences: !sends(6) ? undefined : {
          workType,
          preferredZones: preferredZonesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          maxDistanceKm,
        },
        documents: sends(4) ? newDocuments : [],
        acceptedPolicies: agreedTerms
          ? [
              { policyType: 'DELIVERY_PARTNER_AGREEMENT', version: '2026.1' },
              { policyType: 'DELIVERY_COD_POLICY', version: '2026.1' },
            ]
          : [],
        submit: submitFinal,
      }).unwrap();

      if (submitFinal) {
        setJustSubmitted(true);
        setReviewingForm(false);
        setFeedback({
          type: 'success',
          message: 'Registration completed! Your application has been submitted for KYC verification.',
        });
      } else {
        setStep((prev) => Math.min(7, prev + 1));
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractRtkError(err, 'Unable to save your onboarding details. Please check and try again.'),
      });
    }
  };

  const showCompletionPanel =
    !reviewingForm &&
    (justSubmitted ||
      savedApp.status === 'SUBMITTED' ||
      savedApp.status === 'UNDER_REVIEW' ||
      savedApp.status === 'APPROVED' ||
      savedApp.status === 'ACTIVE');

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
        <DeliveryPartnerHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <EmptyState
            icon={FileText}
            title="Register or sign in to complete Delivery Partner KYC"
            description="Your onboarding application is saved securely at each step."
            actionLabel="Register Delivery Account"
            actionHref="/delivery-partner/register"
          />
        </main>
        <DeliveryPartnerFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <DeliveryPartnerHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      {showCompletionPanel ? (
        <div className="mx-auto max-w-3xl space-y-6">
          <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-blue-50">
            <CardBody className="space-y-6 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-extrabold text-[#0F172A]">
                      Delivery Partner Registration Complete
                    </h1>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Application ID:{' '}
                      <span className="font-mono font-bold text-[#0F172A]">
                        {String(savedApp.applicationId || 'SUBMITTED')}
                      </span>{' '}
                      · Status:{' '}
                      <Badge tone={savedApp.status === 'APPROVED' || savedApp.status === 'ACTIVE' ? 'emerald' : 'amber'}>
                        {String(savedApp.status || 'SUBMITTED')}
                      </Badge>
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#BFDBFE] bg-white p-5 space-y-4">
                <div className="flex items-center gap-2 text-[#0049C9]">
                  <Smartphone className="h-5 w-5" />
                  <h2 className="text-base font-bold">
                    Download the Samik Delivery Boy App to Start Your Service
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Our Delivery Operations team is reviewing your KYC documents and vehicle records. Once approved, simply download the official <strong>Samik Delivery Partner Mobile Application</strong> from the <strong>Apple App Store</strong> or <strong>Google Play Store</strong> and sign in with your registered email and password to go Online, accept nearby deliveries, verify OTP drops, and receive payouts.
                </p>
                <StoreDownloadButtons dark />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link href="/delivery-partner/application-status">
                  <Button size="lg">
                    Check Verification Status
                  </Button>
                </Link>
                <Link href="/delivery-partner/support">
                  <Button variant="outline" size="lg">
                    Delivery Help &amp; Support Center
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => setReviewingForm(true)}
                >
                  Review Submitted Application Details
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h1 className="text-2xl font-bold">Delivery Partner 7-Step KYC Onboarding</h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Application Status: {(profileQuery.data?.application?.status as string) || 'DRAFT'}
            </p>
          </div>
          <Badge tone="neutral">Step {step} of 7</Badge>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          {STEPS.map((s) => (
            <button
              key={s.step}
              type="button"
              onClick={() => setStep(s.step)}
              className={`rounded-md border px-2 py-2 text-left text-[11px] font-semibold transition-colors ${
                step === s.step
                  ? 'border-[#0049C9] bg-[#0049C9] text-white'
                  : 'border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              {s.step}. {s.title}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={
              feedback.type === 'error'
                ? 'rounded-md border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700'
                : 'rounded-md border border-[#bce5df] bg-[var(--trust-emerald-soft)] p-3 text-xs font-semibold text-[var(--trust-emerald)]'
            }
          >
            {feedback.message}
          </div>
        )}

        <Card>
          <CardHeader title={STEPS[step - 1]?.title} />
          <CardBody className="space-y-4">
            {step === 1 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                <Input label="Mobile (+977)" value={mobile} onChange={(e) => setMobile(e.target.value)} required />
                <Input label="Date of Birth" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
                <Input label="Emergency Contact Name" value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} />
                <Input label="Emergency Phone" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} />
                <Input label="Relation" value={emergencyRelation} onChange={(e) => setEmergencyRelation(e.target.value)} />
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Province</label>
                  <select
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                  >
                    {NEPAL_PROVINCES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <Input label="District" value={district} onChange={(e) => setDistrict(e.target.value)} />
                <Input label="Municipality / City" value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
                <Input label="Current Address" value={currentAddress} onChange={(e) => setCurrentAddress(e.target.value)} />
                <Input label="Permanent Address" value={permanentAddress} onChange={(e) => setPermanentAddress(e.target.value)} />
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Vehicle Type</label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as 'MOTORCYCLE')}
                    className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                  >
                    <option value="MOTORCYCLE">Motorcycle</option>
                    <option value="SCOOTER">Scooter</option>
                    <option value="BICYCLE">Bicycle</option>
                    <option value="VAN">Van / Mini-Truck</option>
                  </select>
                </div>
                <Input
                  label="Vehicle Registration Plate"
                  placeholder="Ba 24 Pa 8821"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                />
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Gov ID Type</label>
                    <select
                      value={idType}
                      onChange={(e) => setIdType(e.target.value)}
                      className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                    >
                      <option value="CITIZENSHIP">Citizenship</option>
                      <option value="NATIONAL_ID">National ID / NID</option>
                      <option value="DRIVING_LICENSE">Driving License</option>
                      <option value="PASSPORT">Passport</option>
                    </select>
                  </div>
                  <Input label="Gov ID Number" placeholder={savedId.maskedIdNumber ? `Saved: ${savedId.maskedIdNumber}` : undefined} value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                  <Input label="Driving License Number" value={drivingLicenseNumber} onChange={(e) => setDrivingLicenseNumber(e.target.value)} />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {(['GOV_ID_FRONT', 'DRIVING_LICENSE', 'SELFIE_PHOTO', 'VEHICLE_RC'] as const).map((docType) => {
                    const existing = documents.find((d) => d.docType === docType);
                    return (
                      <div key={docType} className="rounded-md border border-dashed border-[var(--border-hairline)] p-3 text-xs space-y-2">
                        <div className="flex justify-between font-bold">
                          <span>{docType.replace(/_/g, ' ')}</span>
                          {existing && <Badge tone="emerald">Uploaded</Badge>}
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[var(--surface-muted)] px-3 py-1.5 font-semibold hover:bg-slate-200">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{uploadingDoc ? 'Uploading...' : 'Choose File'}</span>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleUploadKycFile(docType, file);
                            }}
                          />
                        </label>
                        {existing && <p className="text-[11px] text-[var(--ink-secondary)] truncate">{existing.originalFileName}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Account Holder Name" value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} />
                <Input label="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
                <Input label="Bank Account Number (Stored Masked)" placeholder={savedBank.maskedAccountNumber ? `Saved: ${savedBank.maskedAccountNumber}` : undefined} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
                <Input label="Branch / SWIFT / IFSC Code" value={ifscCode} onChange={(e) => setIfscCode(e.target.value)} />
                <Input label="UPI / Wallet Payout Handle (Optional)" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
              </div>
            )}

            {step === 6 && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase text-[var(--ink-secondary)]">Work Shift Type</label>
                  <select
                    value={workType}
                    onChange={(e) => setWorkType(e.target.value as 'FULL_TIME')}
                    className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                  >
                    <option value="FULL_TIME">Full-Time Partner</option>
                    <option value="PART_TIME">Part-Time Partner</option>
                  </select>
                </div>
                <Input
                  label="Preferred Delivery Zones (comma separated)"
                  value={preferredZonesText}
                  onChange={(e) => setPreferredZonesText(e.target.value)}
                />
                <Input
                  label="Max Travel Radius (km)"
                  type="number"
                  min={2}
                  max={60}
                  value={maxDistanceKm}
                  onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                />
              </div>
            )}

            {step === 7 && (
              <div className="space-y-4">
                <div className="rounded-md bg-[var(--surface-canvas)] p-4 text-xs space-y-1 border border-[var(--border-hairline)]">
                  <p className="font-bold">Delivery Partner Agreements &amp; Published Terms</p>
                  <p className="text-[var(--ink-secondary)]">
                    Active policies published: {(policiesQuery.data ?? []).filter((p) => p.policyType.startsWith('DELIVERY_')).length} document(s).
                    You agree to handle parcels safely, capture customer OTP / proof on delivery, and deposit collected COD cash within SLA.
                  </p>
                </div>

                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>
                    I confirm my KYC documents are genuine and accept the Delivery Partner Agreement, Earnings Policy &amp; COD Handling Terms.
                  </span>
                </label>

                <Button
                  fullWidth
                  size="lg"
                  disabled={!agreedTerms}
                  loading={saving}
                  onClick={() => void handleSaveCurrentStep(true)}
                >
                  <CheckCircle2 className="h-4 w-4" /> Submit 7-Step Application for Admin Approval
                </Button>
              </div>
            )}

            {step < 7 && (
              <div className="flex justify-between pt-4 border-t border-[var(--border-hairline)]">
                <Button variant="outline" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
                  Previous Step
                </Button>
                <Button loading={saving} onClick={() => void handleSaveCurrentStep(false)}>
                  Save &amp; Continue
                </Button>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
      )}
      </main>
      <DeliveryPartnerFooter />
    </div>
  );
}

export default function DeliveryOnboardingWizardPage() {
  return (
    <RoleRouteGuard
      portal="DELIVERY"
      portalLabel="Delivery Partner"
      loginHref="/delivery/login"
      registerHref="/delivery-partner/register"
      registerLabel="Register as Delivery Partner"
    >
      <DeliveryOnboardingWizardContent />
    </RoleRouteGuard>
  );
}
