'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Save } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, extractRtkError } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatNpr } from '@/lib/utils';
import {
  useAddProductVariantMutation,
  useGetBrandsPublicQuery,
  useGetCategoriesPublicQuery,
  useGetSellerProductDetailQuery,
  useUpdateProductMutation,
  useUpsertInventoryMutation,
} from '@/store/sellerApi';

function SellerEditProductContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const productId = params?.id;

  const detailQuery = useGetSellerProductDetailQuery(productId, { skip: !productId });
  const categoriesQuery = useGetCategoriesPublicQuery();
  const [updateProduct, { isLoading: saving }] = useUpdateProductMutation();
  const [addVariant, { isLoading: addingVariant }] = useAddProductVariantMutation();
  const [upsertInventory] = useUpsertInventoryMutation();

  const product = detailQuery.data?.product;
  const variants = detailQuery.data?.variants ?? [];

  const [name, setName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [basePrice, setBasePrice] = useState(0);
  const [discountPrice, setDiscountPrice] = useState('');
  const [mainImageUrl, setMainImageUrl] = useState('');
  const [vendorActive, setVendorActive] = useState(true);
  const [isPublished, setIsPublished] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [variantErr, setVariantErr] = useState<string | null>(null);

  const allCategories = categoriesQuery.data ?? [];
  const rootCategories = allCategories.filter((c) => !c.parentCategoryId);
  const subcategories = categoryId
    ? allCategories.filter((c) => c.parentCategoryId === categoryId)
    : [];
  const brandScopeId = subcategoryId || categoryId || undefined;
  const brandsQuery = useGetBrandsPublicQuery(brandScopeId, { skip: !categoryId });
  const categoryBrands = brandsQuery.data ?? [];

  const [newVariant, setNewVariant] = useState({
    variantName: '',
    sku: '',
    sellingPrice: 0,
    stockQty: 10,
  });

  useEffect(() => {
    if (!product) return;
    const t = setTimeout(() => {
      setName(product.name);
      setShortDescription(product.shortDescription || '');
      setDescription(product.description);
      setCategoryId(product.categoryId);
      setSubcategoryId(product.subcategoryId || '');
      setBrandId(product.brandId || '');
      setBasePrice(product.basePrice);
      setDiscountPrice(product.discountPrice ? String(product.discountPrice) : '');
      setMainImageUrl(product.mainImageUrl);
      setVendorActive(product.vendorActive);
      setIsPublished(product.isPublished);
    }, 0);
    return () => clearTimeout(t);
  }, [product]);

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrMsg(null);
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 3) {
      nextErrors.name = 'Product name must be at least 3 characters long.';
    } else if (name.trim().length > 160) {
      nextErrors.name = 'Product name cannot exceed 160 characters.';
    }
    if (description.trim().length < 15) {
      nextErrors.description = 'Full description must be at least 15 characters long.';
    }
    if (!categoryId) {
      nextErrors.categoryId = 'Please choose a product category.';
    }
    const mrp = Number(basePrice);
    if (!Number.isFinite(mrp) || mrp < 1) {
      nextErrors.basePrice = 'Base MRP must be at least NPR 1.';
    }
    if (discountPrice.trim()) {
      const disc = Number(discountPrice);
      if (!Number.isFinite(disc) || disc < 1) {
        nextErrors.discountPrice = 'Discount price must be at least NPR 1.';
      } else if (Number.isFinite(mrp) && disc > mrp) {
        nextErrors.discountPrice = 'Discount price cannot exceed the Base MRP.';
      }
    }
    if (!mainImageUrl.trim()) {
      nextErrors.mainImageUrl = 'Main product photo is required.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      setErrMsg('Please correct the highlighted fields below before saving.');
      return;
    }
    setFormErrors({});
    try {
      await updateProduct({
        productId,
        data: {
          name: name.trim(),
          shortDescription: shortDescription.trim(),
          description: description.trim(),
          categoryId,
          subcategoryId: subcategoryId || null,
          brandId: brandId || null,
          basePrice: mrp,
          discountPrice: discountPrice.trim() ? Number(discountPrice) : null,
          mainImageUrl,
          vendorActive,
          isPublished,
        },
      }).unwrap();
      setFeedback('Product listing updated cleanly.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setErrMsg(null);
    setVariantErr(null);
    const vName = newVariant.variantName.trim();
    const vSku = newVariant.sku.trim().toUpperCase();
    const vPrice = Number(newVariant.sellingPrice || basePrice);
    const vStock = Number(newVariant.stockQty);
    if (vName.length < 1) {
      setVariantErr('Please enter a variant label (for example, Blue / XL).');
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9-_]{2,63}$/.test(vSku)) {
      setVariantErr('Variant SKU must be 3–64 characters using letters, numbers, hyphens, or underscores.');
      return;
    }
    if (!Number.isFinite(vPrice) || vPrice < 1) {
      setVariantErr('Variant selling price must be at least NPR 1.');
      return;
    }
    if (!Number.isInteger(vStock) || vStock < 0) {
      setVariantErr('Opening stock must be a whole number (0 or higher).');
      return;
    }
    try {
      const createdV = await addVariant({
        productId: product._id,
        data: {
          sku: vSku,
          variantName: vName,
          attributes: { variant: vName },
          originalPrice: Number(basePrice),
          sellingPrice: vPrice,
          images: [mainImageUrl],
        },
      }).unwrap();
      await upsertInventory({
        storeId: product.storeId,
        productId: product._id,
        variantId: createdV._id,
        sku: createdV.sku,
        stockQty: vStock,
        lowStockThreshold: 5,
      }).unwrap();
      setNewVariant({ variantName: '', sku: '', sellingPrice: 0, stockQty: 10 });
      setFeedback('New variant & stock balance added.');
    } catch (err) {
      setVariantErr(extractRtkError(err));
    }
  };

  return (
    <SellerPortalShell
      title="Edit Product Listing"
      subtitle="Update title, pricing, gallery images, availability toggles, and add SKU variants"
      actions={
        <Link href="/seller/products">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" /> All Products
          </Button>
        </Link>
      }
    >
      {detailQuery.isLoading || !product ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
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
          {(product.approvalStatus === 'REJECTED' || product.approvalStatus === 'SUSPENDED') &&
            product.moderationReason && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]"
              >
                <p className="font-extrabold">
                  {product.approvalStatus === 'SUSPENDED'
                    ? 'Product Listing Suspended by Admin'
                    : 'Product Listing Rejected by Admin'}
                </p>
                <p className="mt-1 font-semibold">Reason: {product.moderationReason}</p>
              </div>
            )}

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <form
              noValidate
              onSubmit={handleSaveProduct}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div>
                  <h2 className="text-sm font-extrabold text-[#0F172A]">{product.sku}</h2>
                  <p className="text-xs text-[#64748B]">
                    Moderation Status handled strictly by Samik Admin
                  </p>
                </div>
                <SellerStatusBadge status={product.approvalStatus} />
              </div>

              <Input
                label="Product Name *"
                value={name}
                error={formErrors.name}
                onChange={(e) => {
                  setName(e.target.value);
                  setFormErrors((prev) => ({ ...prev, name: '' }));
                }}
              />
              <Input
                label="Short Highlight"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Full Description *
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setFormErrors((prev) => ({ ...prev, description: '' }));
                  }}
                  className={`w-full rounded-lg border p-3 text-xs focus:outline-none ${
                    formErrors.description
                      ? 'border-[#B91C1C]'
                      : 'border-[#E2E8F0] focus:border-[#0049C9]'
                  }`}
                />
                {formErrors.description && (
                  <p className="mt-1 text-xs font-medium text-[#B91C1C]">{formErrors.description}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => {
                      setCategoryId(e.target.value);
                      setSubcategoryId('');
                      setBrandId('');
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                  >
                    {rootCategories.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                    Subcategory ({subcategories.length} available)
                  </label>
                  <select
                    value={subcategoryId}
                    disabled={!categoryId || subcategories.length === 0}
                    onChange={(e) => {
                      setSubcategoryId(e.target.value);
                      setBrandId('');
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                  >
                    <option value="">
                      {subcategories.length === 0 ? 'No subcategories' : 'All / Optional Subcategory...'}
                    </option>
                    {subcategories.map((sub) => (
                      <option key={sub._id} value={sub._id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Brand ({categoryBrands.length} available
                  {subcategoryId ? ' in subcategory' : ' in category'})
                </label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                >
                  <option value="">Unbranded / Select Brand...</option>
                  {categoryBrands.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {categoryBrands.length > 0 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {categoryBrands.map((b) => {
                      const active = brandId === b._id;
                      return (
                        <button
                          key={b._id}
                          type="button"
                          onClick={() => setBrandId(active ? '' : b._id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#0049C9] bg-[#0049C9] text-white'
                              : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155] hover:border-[#0049C9]'
                          }`}
                        >
                          {b.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={b.logoUrl}
                              alt={b.name}
                              className="h-4 w-4 rounded-full bg-white object-contain p-0.5"
                            />
                          ) : null}
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Base MRP (NPR) *"
                  type="number"
                  value={basePrice}
                  error={formErrors.basePrice}
                  onChange={(e) => {
                    setBasePrice(Number(e.target.value));
                    setFormErrors((prev) => ({ ...prev, basePrice: '' }));
                  }}
                />
                <Input
                  label="Discount Price (Optional)"
                  type="number"
                  value={discountPrice}
                  error={formErrors.discountPrice}
                  onChange={(e) => {
                    setDiscountPrice(e.target.value);
                    setFormErrors((prev) => ({ ...prev, discountPrice: '' }));
                  }}
                />
              </div>

              <div>
                <ImageUploadField
                  label="Main Product Photo *"
                  value={mainImageUrl}
                  onChange={(url) => {
                    setMainImageUrl(url);
                    setFormErrors((prev) => ({ ...prev, mainImageUrl: '' }));
                  }}
                  subFolder="seller-products"
                />
                {formErrors.mainImageUrl && (
                  <p className="mt-1 text-xs font-medium text-[#B91C1C]">
                    {formErrors.mainImageUrl}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                  <span>Active on Storefront</span>
                  <input
                    type="checkbox"
                    checked={vendorActive}
                    onChange={(e) => setVendorActive(e.target.checked)}
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                  <span>Published (Not Draft)</span>
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                </label>
              </div>

              <div className="flex gap-2">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" /> Save Changes
                </Button>
                <Button type="button" variant="outline" onClick={() => router.push('/seller/products')}>
                  Back
                </Button>
              </div>
            </form>

            {/* Variants List & Quick Add */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#0F172A]">
                  Configured Variants ({variants.length})
                </h3>
                {variants.map((v) => (
                  <div
                    key={v._id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-[#0F172A]">{v.variantName}</p>
                      <SellerStatusBadge status={v.status} />
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                      {v.sku} · {formatNpr(v.sellingPrice)}
                    </p>
                  </div>
                ))}
              </div>

              <form
                noValidate
                onSubmit={handleAddVariant}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3"
              >
                <h3 className="text-sm font-extrabold text-[#0F172A]">Add Variant SKU</h3>
                {variantErr && (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
                    {variantErr}
                  </div>
                )}
                <Input
                  label="Variant Name *"
                  value={newVariant.variantName}
                  onChange={(e) => {
                    setNewVariant((p) => ({ ...p, variantName: e.target.value }));
                    if (variantErr) setVariantErr(null);
                  }}
                  placeholder="Blue / XL"
                />
                <Input
                  label="Variant SKU *"
                  value={newVariant.sku}
                  onChange={(e) => {
                    setNewVariant((p) => ({ ...p, sku: e.target.value }));
                    if (variantErr) setVariantErr(null);
                  }}
                  placeholder={`${product.sku}-BLU-XL`}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Selling Price *"
                    type="number"
                    value={newVariant.sellingPrice || basePrice}
                    onChange={(e) =>
                      setNewVariant((p) => ({ ...p, sellingPrice: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Opening Stock *"
                    type="number"
                    min={0}
                    value={newVariant.stockQty}
                    onChange={(e) =>
                      setNewVariant((p) => ({ ...p, stockQty: Number(e.target.value) }))
                    }
                  />
                </div>
                <Button type="submit" fullWidth size="sm" loading={addingVariant}>
                  <Plus className="h-3.5 w-3.5" /> Add Variant & Sync Stock
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}
    </SellerPortalShell>
  );
}

export default function SellerEditProductPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8">
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      }
    >
      <SellerEditProductContent />
    </Suspense>
  );
}
