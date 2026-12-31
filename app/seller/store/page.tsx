'use client';

import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Plus, Store, Warehouse } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, extractRtkError } from '@/components/seller/SellerUiHelpers';
import {
  ShopLocationPicker,
  parseShopLocation,
  type ShopLocation,
} from '@/components/seller/ShopLocationPicker';
import { Button } from '@/components/ui/Button';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { NEPAL_PROVINCES } from '@/lib/utils';
import {
  useCreateStoreBranchMutation,
  useGetSellerPackingSettingsQuery,
  useGetSellerStoreQuery,
  useGetSellerWarehousesQuery,
  useSaveSellerWarehouseMutation,
  useUpdateSellerPackingSettingsMutation,
} from '@/store/sellerApi';
import { useUpdateSellerStoreMutation } from '@/store/sellerApi';

export default function SellerStorePage() {
  const { user } = useAppContext();
  const storeQuery = useGetSellerStoreQuery();
  const warehousesQuery = useGetSellerWarehousesQuery();
  const packingQuery = useGetSellerPackingSettingsQuery();
  const [updateStore, { isLoading: savingStore }] = useUpdateSellerStoreMutation();
  const [updatePackingSettings, { isLoading: savingPacking }] =
    useUpdateSellerPackingSettingsMutation();
  const [createBranch, { isLoading: creatingBranch }] = useCreateStoreBranchMutation();
  const [saveWarehouse, { isLoading: savingWarehouse }] = useSaveSellerWarehouseMutation();

  const [defaultPackingMinutesDraft, setDefaultPackingMinutes] = useState<number | null>(null);
  const [busyDayModeDraft, setBusyDayMode] = useState<boolean | null>(null);
  const [busyDayExtraMinutesDraft, setBusyDayExtraMinutes] = useState<number | null>(null);

  const defaultPackingMinutes =
    defaultPackingMinutesDraft ?? packingQuery.data?.defaultPackingMinutes ?? 15;
  const busyDayMode = busyDayModeDraft ?? Boolean(packingQuery.data?.busyDayMode);
  const busyDayExtraMinutes =
    busyDayExtraMinutesDraft ?? packingQuery.data?.busyDayExtraMinutes ?? 10;

  const primaryStore = storeQuery.data?.primaryStore;
  const vendor = storeQuery.data?.vendor;
  const warehouses = warehousesQuery.data ?? [];

  const [shopName, setShopName] = useState('');
  const [openingTime, setOpeningTime] = useState('08:00');
  const [closingTime, setClosingTime] = useState('21:00');
  const [street, setStreet] = useState('');
  const [landmark, setLandmark] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [location, setLocation] = useState<ShopLocation>({ latitude: '', longitude: '' });
  const [branchLocation, setBranchLocation] = useState<ShopLocation>({
    latitude: '',
    longitude: '',
  });
  const [isActive, setIsActive] = useState(true);
  const [codAllowed, setCodAllowed] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({
    shopName: '',
    province: 'Bagmati',
    district: 'Kathmandu',
    municipality: 'Kathmandu',
    wardNumber: 1,
    street: '',
    landmark: '',
  });

  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whForm, setWhForm] = useState({
    warehouseName: '',
    contactPerson: '',
    mobileNumber: '',
    address: '',
    country: 'Nepal',
    state: 'Bagmati',
    city: 'Kathmandu',
    pinCode: '44600',
    landmark: '',
    warehouseType: 'MAIN_WAREHOUSE',
  });

  useEffect(() => {
    if (!primaryStore) return;
    const t = setTimeout(() => {
      setShopName(primaryStore.shopName || '');
      setOpeningTime(primaryStore.openingTime || '08:00');
      setClosingTime(primaryStore.closingTime || '21:00');
      setStreet(primaryStore.street || '');
      setLandmark(primaryStore.landmark || '');
      setBannerUrl(primaryStore.storeImages?.[0] || '');
      setLocation({
        latitude: String(primaryStore.latitude ?? ''),
        longitude: String(primaryStore.longitude ?? ''),
      });
      setIsActive(primaryStore.isActive ?? true);
      setCodAllowed(vendor?.codAllowed ?? true);
    }, 0);
    return () => clearTimeout(t);
  }, [primaryStore, vendor?.codAllowed]);

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrMsg(null);
    const position = parseShopLocation(location);
    if (typeof position === 'string') {
      setErrMsg(position);
      return;
    }
    // Sent only when changed, so saving other settings never moves the shop
    const moved =
      position &&
      (position.latitude !== primaryStore?.latitude ||
        position.longitude !== primaryStore?.longitude);
    try {
      await updateStore({
        storeId: primaryStore?._id,
        shopName: shopName.trim(),
        openingTime,
        closingTime,
        street: street.trim(),
        landmark: landmark.trim(),
        ...(moved ? position : {}),
        storeImages: bannerUrl ? [bannerUrl] : primaryStore?.storeImages,
        isActive,
        codAllowed,
      }).unwrap();
      setFeedback('Storefront profile and operating schedule updated.');
    } catch (err) {
      setErrMsg(extractRtkError(err, 'Failed to update store settings'));
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    const position = parseShopLocation(branchLocation);
    if (typeof position === 'string') {
      setErrMsg(position);
      return;
    }
    try {
      await createBranch({
        ...branchForm,
        wardNumber: Number(branchForm.wardNumber),
        ...(position ?? {}),
        openingTime: '08:00',
        closingTime: '21:00',
        weeklyClosingDays: [],
        isPrimaryBranch: false,
      }).unwrap();
      setBranchModalOpen(false);
      setBranchLocation({ latitude: '', longitude: '' });
      setFeedback('New store branch created successfully.');
    } catch (err) {
      setErrMsg(extractRtkError(err, 'Failed to add branch'));
    }
  };

  const handleSaveWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      await saveWarehouse({
        sellerId: user?.vendorId || user?.id || 'primary',
        vendorId: user?.vendorId,
        ...whForm,
      }).unwrap();
      setWhModalOpen(false);
      setFeedback('Pickup warehouse location saved & synced with Logistics.');
    } catch (err) {
      setErrMsg(extractRtkError(err, 'Unable to save warehouse'));
    }
  };

  return (
    <SellerPortalShell
      title="Storefront & Pickup Warehouses"
      subtitle="Manage storefront visibility, hours, COD eligibility, branch locations, and logistics pickup hubs"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setWhModalOpen(true)}>
            <Warehouse className="h-3.5 w-3.5" /> Update Warehouse
          </Button>
          <Button size="sm" onClick={() => setBranchModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Branch
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {feedback}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errMsg}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          {/* Primary Store Configuration */}
          <form
            onSubmit={handleSaveStore}
            className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                <Store className="h-5 w-5 text-[#0049C9]" />
                <h2 className="text-sm font-extrabold text-[#0F172A]">Primary Store Configuration</h2>
              </div>
              <SellerStatusBadge status={isActive ? 'ACTIVE' : 'INACTIVE'} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Display Shop Name"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
              />
              <Input
                label="Store Street Address"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              />
              <Input
                label="Opening Time"
                type="time"
                value={openingTime}
                onChange={(e) => setOpeningTime(e.target.value)}
              />
              <Input
                label="Closing Time"
                type="time"
                value={closingTime}
                onChange={(e) => setClosingTime(e.target.value)}
              />
            </div>

            <Input
              label="Nearby Landmark"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. Opposite Durbar Marg gate"
            />

            <ShopLocationPicker
              value={location}
              onChange={setLocation}
              hint="Delivery fees, distance limits and rider pickup use this position. Stand at your shop and press the button."
            />

            <ImageUploadField
              label="Storefront Cover Banner"
              value={bannerUrl}
              onChange={setBannerUrl}
              subFolder="seller-store-banners"
              previewShape="banner"
            />

            <div className="grid gap-3 sm:grid-cols-2 pt-2">
              <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Store Accepting Orders</span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Cash on Delivery (COD)</span>
                <input
                  type="checkbox"
                  checked={codAllowed}
                  onChange={(e) => setCodAllowed(e.target.checked)}
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
            </div>

            <Button type="submit" loading={savingStore}>
              Save Storefront Settings
            </Button>
          </form>

          {/* Store Branches, Warehouses & Packing Configuration */}
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <Clock className="h-4 w-4 text-[#0049C9]" /> Smart Predictive Packing Settings
              </h3>
              <p className="text-xs text-[#64748B]">
                Samik Logistics dispatches riders timed cleanly to finish travel right when your parcel is ready for pickup.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Default Packing (min)"
                  type="number"
                  min={2}
                  max={180}
                  value={String(defaultPackingMinutes)}
                  onChange={(e) => setDefaultPackingMinutes(Number(e.target.value) || 15)}
                />
                <Input
                  label="Busy-Day Buffer (min)"
                  type="number"
                  min={0}
                  max={90}
                  value={String(busyDayExtraMinutes)}
                  onChange={(e) => setBusyDayExtraMinutes(Number(e.target.value) || 0)}
                />
              </div>
              <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Busy-Day Mode (adds buffer to dispatch ready ETA)</span>
                <input
                  type="checkbox"
                  checked={busyDayMode}
                  onChange={(e) => setBusyDayMode(e.target.checked)}
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
              <Button
                type="button"
                size="sm"
                loading={savingPacking}
                onClick={async () => {
                  setFeedback(null);
                  setErrMsg(null);
                  try {
                    await updatePackingSettings({
                      defaultPackingMinutes: Math.max(2, defaultPackingMinutes),
                      busyDayMode,
                      busyDayExtraMinutes: Math.max(0, busyDayExtraMinutes),
                    }).unwrap();
                    setFeedback('Predictive packing time configuration saved.');
                  } catch (err) {
                    setErrMsg(extractRtkError(err, 'Unable to update packing settings'));
                  }
                }}
              >
                Save Packing Settings
              </Button>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <MapPin className="h-4 w-4 text-[#0049C9]" /> Active Store Locations (
                {storeQuery.data?.stores?.length ?? 0})
              </h3>
              {(storeQuery.data?.stores ?? []).map((st) => (
                <div
                  key={st._id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-[#0F172A]">{st.shopName}</p>
                    <SellerStatusBadge status={st.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  <p className="text-[#475569]">
                    {st.street}, {st.municipality}-{st.wardNumber}, {st.district} ({st.province})
                  </p>
                  <p className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                    <Clock className="h-3 w-3" /> {st.openingTime} – {st.closingTime}
                    {st.isPrimaryBranch && ' · Primary Branch'}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <Warehouse className="h-4 w-4 text-[#0049C9]" /> Dispatch Pickup Warehouses (
                {warehouses.length})
              </h3>
              {warehouses.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No pickup warehouses registered yet. Add one so riders know where to collect ready packages.
                </p>
              ) : (
                warehouses.map((wh) => (
                  <div
                    key={wh._id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1"
                  >
                    <p className="font-bold text-[#0F172A]">{wh.warehouseName}</p>
                    <p className="text-[#475569]">
                      {wh.address}, {wh.city}, {wh.state} ({wh.pinCode})
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Contact: {wh.contactPerson} · {wh.mobileNumber}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Branch Modal */}
      <Modal
        open={branchModalOpen}
        onClose={() => setBranchModalOpen(false)}
        title="Add New Seller Store Branch"
      >
        <form onSubmit={handleCreateBranch} className="space-y-3">
          <Input
            label="Branch Shop Name"
            required
            value={branchForm.shopName}
            onChange={(e) => setBranchForm((p) => ({ ...p, shopName: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Province</label>
              <select
                value={branchForm.province}
                onChange={(e) => setBranchForm((p) => ({ ...p, province: e.target.value }))}
                className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
              >
                {NEPAL_PROVINCES.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="District"
              required
              value={branchForm.district}
              onChange={(e) => setBranchForm((p) => ({ ...p, district: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Municipality"
              required
              value={branchForm.municipality}
              onChange={(e) => setBranchForm((p) => ({ ...p, municipality: e.target.value }))}
            />
            <Input
              label="Ward Number"
              type="number"
              required
              min={1}
              max={35}
              value={branchForm.wardNumber}
              onChange={(e) => setBranchForm((p) => ({ ...p, wardNumber: Number(e.target.value) }))}
            />
          </div>
          <Input
            label="Street Address"
            required
            value={branchForm.street}
            onChange={(e) => setBranchForm((p) => ({ ...p, street: e.target.value }))}
          />
          <ShopLocationPicker
            value={branchLocation}
            onChange={setBranchLocation}
            hint="Left empty, the centre of the district is used."
          />
          {errMsg && (
            <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
              {errMsg}
            </p>
          )}
          <Button type="submit" fullWidth loading={creatingBranch}>
            Create Store Branch
          </Button>
        </form>
      </Modal>

      {/* Update Pickup Warehouse Modal */}
      <Modal
        open={whModalOpen}
        onClose={() => setWhModalOpen(false)}
        title="Configure Pickup Warehouse"
      >
        <form onSubmit={handleSaveWarehouse} className="space-y-3">
          <Input
            label="Warehouse Name"
            required
            value={whForm.warehouseName}
            onChange={(e) => setWhForm((p) => ({ ...p, warehouseName: e.target.value }))}
            placeholder="Kathmandu Central Hub"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Contact Person"
              required
              value={whForm.contactPerson}
              onChange={(e) => setWhForm((p) => ({ ...p, contactPerson: e.target.value }))}
            />
            <Input
              label="Mobile Number"
              required
              value={whForm.mobileNumber}
              onChange={(e) => setWhForm((p) => ({ ...p, mobileNumber: e.target.value }))}
              placeholder="+97798XXXXXXXX"
            />
          </div>
          <Input
            label="Full Pickup Address"
            required
            value={whForm.address}
            onChange={(e) => setWhForm((p) => ({ ...p, address: e.target.value }))}
          />
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Province / State"
              required
              value={whForm.state}
              onChange={(e) => setWhForm((p) => ({ ...p, state: e.target.value }))}
            />
            <Input
              label="City"
              required
              value={whForm.city}
              onChange={(e) => setWhForm((p) => ({ ...p, city: e.target.value }))}
            />
            <Input
              label="Postal / PIN"
              required
              value={whForm.pinCode}
              onChange={(e) => setWhForm((p) => ({ ...p, pinCode: e.target.value }))}
            />
          </div>
          <Button type="submit" fullWidth loading={savingWarehouse}>
            Save Pickup Warehouse
          </Button>
        </form>
      </Modal>
    </SellerPortalShell>
  );
}
