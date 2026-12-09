'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { extractRtkError } from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { cn, formatNpr } from '@/lib/utils';
import {
  useAddProductVariantMutation,
  useCreateProductMutation,
  useGetBrandsPublicQuery,
  useGetCategoriesPublicQuery,
  useGetSellerStoreQuery,
  useUpsertInventoryMutation,
} from '@/store/sellerApi';

const productSchema = z.object({
  name: z.string().min(3, 'Title must be at least 3 characters'),
  shortDescription: z.string().optional(),
  description: z.string().min(15, 'Description must be at least 15 characters'),
  categoryId: z.string().min(1, 'Select a category'),
  subcategoryId: z.string().optional(),
  brandId: z.string().optional(),
  brandLabel: z.string().optional(),
  color: z.string().optional(),
  size: z.string().optional(),
  material: z.string().optional(),
  modelNumber: z.string().optional(),
  tagsText: z.string().optional(),
  basePrice: z.coerce.number().min(1, 'MRP must be greater than 0'),
  sellingPrice: z.coerce.number().min(1, 'Selling price must be greater than 0'),
  taxClassification: z.enum(['STANDARD_VAT', 'EXEMPT', 'ZERO_RATED']),
  sku: z.string().min(3, 'SKU is required'),
  barcode: z.string().optional(),
  initialStock: z.coerce.number().int().min(0),
  lowStockThreshold: z.coerce.number().int().min(1),
  minPurchaseQty: z.coerce.number().int().min(1),
  maxPurchaseQty: z.coerce.number().int().min(1),
  weightGrams: z.coerce.number().min(1),
  lengthCm: z.coerce.number().min(1),
  widthCm: z.coerce.number().min(1),
  heightCm: z.coerce.number().min(1),
  returnEligible: z.boolean(),
  videoUrl: z.string().optional(),
});

type ProductFormValues = z.infer<typeof productSchema>;

const WIZARD_STEPS = [
  '1. Basic Info',
  '2. Media',
  '3. Attributes',
  '4. Pricing',
  '5. Inventory',
  '6. Shipping',
  '7. Variants',
  '8. Review & Submit',
];

interface DraftVariantRow {
  variantName: string;
  sku: string;
  color: string;
  size: string;
  sellingPrice: number;
  stockQty: number;
}

export default function SellerAddProductPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [mainImageUrl, setMainImageUrl] = useState('');
  const [galleryImage1, setGalleryImage1] = useState('');
  const [galleryImage2, setGalleryImage2] = useState('');
  const [submitMode, setSubmitMode] = useState<'PUBLISH' | 'DRAFT'>('PUBLISH');
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [variants, setVariants] = useState<DraftVariantRow[]>([]);
  const [vDraft, setVDraft] = useState<DraftVariantRow>({
    variantName: '',
    sku: '',
    color: '',
    size: '',
    sellingPrice: 0,
    stockQty: 10,
  });

  const storeQuery = useGetSellerStoreQuery();
  const categoriesQuery = useGetCategoriesPublicQuery();

  const [createProduct] = useCreateProductMutation();
  const [addVariant] = useAddProductVariantMutation();
  const [upsertInventory] = useUpsertInventoryMutation();

  const primaryStore = storeQuery.data?.primaryStore;
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentCategoryId),
    [categories],
  );

  const form = useForm<ProductFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(productSchema) as any,
    defaultValues: {
      name: '',
      shortDescription: '',
      description: '',
      categoryId: '',
      subcategoryId: '',
      brandId: '',
      brandLabel: '',
      color: '',
      size: '',
      material: '',
      modelNumber: '',
      tagsText: '',
      basePrice: 1000,
      sellingPrice: 899,
      taxClassification: 'STANDARD_VAT',
      sku: '',
      barcode: '',
      initialStock: 25,
      lowStockThreshold: 5,
      minPurchaseQty: 1,
      maxPurchaseQty: 20,
      weightGrams: 400,
      lengthCm: 20,
      widthCm: 15,
      heightCm: 8,
      returnEligible: true,
      videoUrl: '',
    },
  });

  const vals = form.watch();
  const selectedCategoryId = vals.categoryId;
  const selectedSubcategoryId = vals.subcategoryId || '';
  const subcategories = useMemo(
    () =>
      selectedCategoryId
        ? categories.filter((c) => c.parentCategoryId === selectedCategoryId)
        : [],
    [categories, selectedCategoryId],
  );
  const brandScopeCategoryId = selectedSubcategoryId || selectedCategoryId || undefined;
  const brandsQuery = useGetBrandsPublicQuery(brandScopeCategoryId, {
    skip: !selectedCategoryId,
  });
  const brands = useMemo(() => brandsQuery.data ?? [], [brandsQuery.data]);

  useEffect(() => {
    if (!selectedCategoryId) {
      if (form.getValues('subcategoryId')) form.setValue('subcategoryId', '');
      if (form.getValues('brandId')) form.setValue('brandId', '');
      return;
    }
    const currentSub = form.getValues('subcategoryId');
    if (currentSub && !subcategories.some((s) => s._id === currentSub)) {
      form.setValue('subcategoryId', '');
    }
  }, [selectedCategoryId, subcategories, form]);

  useEffect(() => {
    if (!selectedCategoryId) {
      if (form.getValues('brandId')) form.setValue('brandId', '');
      return;
    }
    const currentBrandId = form.getValues('brandId');
    if (
      currentBrandId &&
      !brandsQuery.isFetching &&
      brands.length > 0 &&
      !brands.some((b) => b._id === currentBrandId)
    ) {
      form.setValue('brandId', '');
    } else if (currentBrandId && !brandsQuery.isFetching && brands.length === 0) {
      form.setValue('brandId', '');
    }
  }, [selectedCategoryId, selectedSubcategoryId, brands, brandsQuery.isFetching, form]);

  useEffect(() => {
    if (!form.getValues('sku')) {
      form.setValue('sku', `SMK-${Math.floor(10000 + Math.random() * 90000)}`);
    }
  }, [form]);

  const discountPct =
    vals.basePrice > 0 && vals.sellingPrice < vals.basePrice
      ? Math.round(((vals.basePrice - vals.sellingPrice) / vals.basePrice) * 100)
      : 0;

  const handleAddVariantRow = () => {
    if (!vDraft.variantName.trim() || !vDraft.sku.trim()) return;
    setVariants((prev) => [
      ...prev,
      {
        ...vDraft,
        sellingPrice: vDraft.sellingPrice > 0 ? vDraft.sellingPrice : Number(vals.sellingPrice),
      },
    ]);
    setVDraft({
      variantName: '',
      sku: `${vals.sku}-V${variants.length + 2}`,
      color: '',
      size: '',
      sellingPrice: Number(vals.sellingPrice),
      stockQty: 10,
    });
  };

  const onSubmit = async (data: ProductFormValues) => {
    setSubmitErr(null);
    if (!primaryStore) {
      setSubmitErr('Primary store record not loaded yet. Wait a second or configure your store first.');
      return;
    }
    if (!mainImageUrl) {
      setSubmitErr('Main product photo upload is required on Step 2.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const specs: Record<string, string> = {};
      if (data.brandLabel) specs.brand = data.brandLabel;
      if (data.color) specs.color = data.color;
      if (data.size) specs.size = data.size;
      if (data.material) specs.material = data.material;
      if (data.modelNumber) specs.model = data.modelNumber;
      specs.weightGrams = String(data.weightGrams);
      specs.dimensionsCm = `${data.lengthCm}x${data.widthCm}x${data.heightCm}`;
      specs.returnEligible = data.returnEligible ? 'YES' : 'NO';

      const created = await createProduct({
        storeId: primaryStore._id,
        name: data.name.trim(),
        sku: data.sku.trim().toUpperCase(),
        barcode: data.barcode?.trim() || undefined,
        description: data.description.trim(),
        shortDescription: data.shortDescription?.trim() || undefined,
        categoryId: data.categoryId,
        subcategoryId: data.subcategoryId || undefined,
        brandId: data.brandId || undefined,
        specifications: specs,
        tags: (data.tagsText || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        mainImageUrl,
        galleryImageUrls: [galleryImage1, galleryImage2].filter(Boolean),
        videoUrl: data.videoUrl?.trim() || undefined,
        basePrice: Number(data.basePrice),
        discountPrice:
          Number(data.sellingPrice) < Number(data.basePrice) ? Number(data.sellingPrice) : undefined,
        taxClassification: data.taxClassification,
        minPurchaseQty: Number(data.minPurchaseQty),
        maxPurchaseQty: Number(data.maxPurchaseQty),
        isPublished: submitMode === 'PUBLISH',
        vendorActive: submitMode === 'PUBLISH',
      }).unwrap();

      const variantPayloads: DraftVariantRow[] =
        variants.length > 0
          ? variants
          : [
              {
                variantName:
                  data.size || data.color
                    ? [data.color, data.size].filter(Boolean).join(' / ')
                    : 'Standard Edition',
                sku: `${data.sku.trim().toUpperCase()}-STD`,
                color: data.color || 'Default',
                size: data.size || 'Standard',
                sellingPrice: Number(data.sellingPrice),
                stockQty: Number(data.initialStock),
              },
            ];

      for (const v of variantPayloads) {
        const createdVariant = await addVariant({
          productId: created._id,
          data: {
            sku: v.sku.trim().toUpperCase(),
            variantName: v.variantName,
            attributes: {
              ...(v.color ? { color: v.color } : {}),
              ...(v.size ? { size: v.size } : {}),
            },
            originalPrice: Number(data.basePrice),
            sellingPrice: Number(v.sellingPrice),
            discountPrice:
              Number(v.sellingPrice) < Number(data.basePrice) ? Number(v.sellingPrice) : undefined,
            images: [mainImageUrl],
            weightGrams: Number(data.weightGrams),
          },
        }).unwrap();

        await upsertInventory({
          storeId: primaryStore._id,
          productId: created._id,
          variantId: createdVariant._id,
          sku: createdVariant.sku,
          stockQty: Number(v.stockQty),
          lowStockThreshold: Number(data.lowStockThreshold),
        }).unwrap();
      }

      router.push('/seller/products');
    } catch (err) {
      setSubmitErr(extractRtkError(err, 'Unable to publish product listing'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SellerPortalShell
      title="Add New Marketplace Product"
      subtitle="8-step Seller Catalog creator with Cloudinary media upload, variants & atomic inventory sync"
    >
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Stepper Header */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {WIZARD_STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={cn(
                'rounded-lg px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer text-center',
                step === idx
                  ? 'bg-[#0049C9] text-white'
                  : idx < step
                    ? 'bg-[#EFFAF8] text-[#0F766E]'
                    : 'bg-[#F8FAFC] text-[#64748B]',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {submitErr && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {submitErr}
          </div>
        )}

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-5"
        >
          {step === 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 1: Basic Information</h2>
              <Input
                label="Product Title"
                required
                {...form.register('name')}
                error={form.formState.errors.name?.message}
                placeholder="e.g. Organic Ilam Orthodox Black Tea 500g"
              />
              <Input
                label="Short Highlight Summary"
                {...form.register('shortDescription')}
                placeholder="1-line selling highlight for search cards"
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Full Description *
                </label>
                <textarea
                  rows={4}
                  {...form.register('description')}
                  className="w-full rounded-lg border border-[#E2E8F0] p-3 text-xs focus:border-[#0049C9] focus:outline-none"
                  placeholder="Detailed specifications, usage instructions, warranty & box contents..."
                />
                {form.formState.errors.description && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {form.formState.errors.description.message}
                  </p>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                    Category *
                  </label>
                  <select
                    {...form.register('categoryId')}
                    onChange={(e) => {
                      form.setValue('categoryId', e.target.value);
                      form.setValue('subcategoryId', '');
                      form.setValue('brandId', '');
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                  >
                    <option value="">Select Category...</option>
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
                    {...form.register('subcategoryId')}
                    disabled={!selectedCategoryId || subcategories.length === 0}
                    onChange={(e) => {
                      form.setValue('subcategoryId', e.target.value);
                      form.setValue('brandId', '');
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                  >
                    <option value="">
                      {!selectedCategoryId
                        ? 'Select Category first...'
                        : subcategories.length === 0
                          ? 'No subcategories configured'
                          : 'All / Optional Subcategory...'}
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
                  Brand{' '}
                  {selectedCategoryId
                    ? `(${brands.length} available${selectedSubcategoryId ? ' in subcategory' : ''})`
                    : '(Select category/subcategory first)'}
                </label>
                <select
                  {...form.register('brandId')}
                  disabled={!selectedCategoryId || brandsQuery.isFetching}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    form.setValue('brandId', nextId);
                    const picked = brands.find((b) => b._id === nextId);
                    if (picked && !form.getValues('brandLabel')) {
                      form.setValue('brandLabel', picked.name);
                    }
                  }}
                  className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                >
                  <option value="">
                    {!selectedCategoryId
                      ? 'Select Category first...'
                      : brandsQuery.isFetching
                        ? 'Loading brands...'
                        : brands.length === 0
                          ? 'Unbranded (no brands created for this category)'
                          : 'Select Brand (Optional)...'}
                  </option>
                  {brands.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {selectedCategoryId && brands.length > 0 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {brands.map((b) => {
                      const selected = vals.brandId === b._id;
                      return (
                        <button
                          key={b._id}
                          type="button"
                          onClick={() => {
                            form.setValue('brandId', selected ? '' : b._id);
                            if (!selected) {
                              form.setValue('brandLabel', b.name);
                            }
                          }}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            selected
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
              <Input
                label="Search Tags (comma separated)"
                {...form.register('tagsText')}
                placeholder="tea, organic, nepal, grocery"
              />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 2: Product Media</h2>
              <p className="text-xs text-[#64748B]">
                Direct signed Cloudinary upload — API secrets stay protected inside Backend.
              </p>
              <div className="grid gap-4 md:grid-cols-3">
                <ImageUploadField
                  label="Main Display Image *"
                  value={mainImageUrl}
                  onChange={setMainImageUrl}
                  subFolder="seller-products"
                />
                <ImageUploadField
                  label="Gallery Angle 2 (Optional)"
                  value={galleryImage1}
                  onChange={setGalleryImage1}
                  subFolder="seller-products"
                />
                <ImageUploadField
                  label="Gallery Angle 3 (Optional)"
                  value={galleryImage2}
                  onChange={setGalleryImage2}
                  subFolder="seller-products"
                />
              </div>
              <Input
                label="Product Video URL (Optional)"
                {...form.register('videoUrl')}
                placeholder="https://res.cloudinary.com/..."
              />
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 3: Product Attributes</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Brand Label" {...form.register('brandLabel')} placeholder="e.g. Ilam Gold" />
                <Input label="Model / Edition" {...form.register('modelNumber')} placeholder="e.g. 2026-PRO" />
                <Input label="Primary Color" {...form.register('color')} placeholder="e.g. Emerald / Black" />
                <Input label="Size / Volume" {...form.register('size')} placeholder="e.g. Medium / 500g" />
                <Input label="Material / Fabric" {...form.register('material')} placeholder="e.g. 100% Cotton" />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 4: Pricing & Nepal Tax (NPR)</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Maximum Retail Price (MRP) *"
                  type="number"
                  min={1}
                  {...form.register('basePrice')}
                />
                <Input
                  label="Selling Price (NPR) *"
                  type="number"
                  min={1}
                  {...form.register('sellingPrice')}
                />
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                    VAT / Tax Classification
                  </label>
                  <select
                    {...form.register('taxClassification')}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] px-3 text-xs"
                  >
                    <option value="STANDARD_VAT">Standard VAT (13%)</option>
                    <option value="EXEMPT">Tax Exempt (Essential Agro/Edu)</option>
                    <option value="ZERO_RATED">Zero Rated (0%)</option>
                  </select>
                </div>
              </div>
              <div className="rounded-xl bg-[#F8FAFC] p-3.5 text-xs flex items-center justify-between">
                <span className="text-[#475569]">Customer Discount Preview:</span>
                <span className="font-extrabold text-[#0F766E]">
                  {discountPct > 0
                    ? `${discountPct}% OFF · Final Price ${formatNpr(vals.sellingPrice)}`
                    : `Full MRP · ${formatNpr(vals.sellingPrice)}`}
                </span>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 5: Inventory & SKU</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Parent SKU *" required {...form.register('sku')} />
                <Input label="EAN / UPC Barcode (Optional)" {...form.register('barcode')} />
                <Input
                  label="Initial Warehouse Stock Qty *"
                  type="number"
                  min={0}
                  {...form.register('initialStock')}
                />
                <Input
                  label="Low-Stock Alert Threshold"
                  type="number"
                  min={1}
                  {...form.register('lowStockThreshold')}
                />
                <Input
                  label="Min Purchase Qty"
                  type="number"
                  min={1}
                  {...form.register('minPurchaseQty')}
                />
                <Input
                  label="Max Purchase Qty / Order"
                  type="number"
                  min={1}
                  {...form.register('maxPurchaseQty')}
                />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 6: Shipping & Dimensions</h2>
              <div className="grid gap-4 sm:grid-cols-4">
                <Input label="Weight (grams)" type="number" min={1} {...form.register('weightGrams')} />
                <Input label="Length (cm)" type="number" min={1} {...form.register('lengthCm')} />
                <Input label="Width (cm)" type="number" min={1} {...form.register('widthCm')} />
                <Input label="Height (cm)" type="number" min={1} {...form.register('heightCm')} />
              </div>
              <label className="flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  {...form.register('returnEligible')}
                  className="h-4 w-4 accent-[#0049C9]"
                />
                <span>Eligible for 7-day Samik Buyer Protection returns</span>
              </label>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <h2 className="text-sm font-extrabold text-[#0F172A]">Step 7: Size & Color Variants</h2>
              <p className="text-xs text-[#64748B]">
                Add specific SKU variants with independent prices & stock, or skip to auto-create a Standard variant.
              </p>
              <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-3">
                <Input
                  label="Variant Label"
                  value={vDraft.variantName}
                  onChange={(e) => setVDraft((d) => ({ ...d, variantName: e.target.value }))}
                  placeholder="Red / Large"
                />
                <Input
                  label="Variant SKU"
                  value={vDraft.sku}
                  onChange={(e) => setVDraft((d) => ({ ...d, sku: e.target.value }))}
                  placeholder={`${vals.sku}-RED-L`}
                />
                <Input
                  label="Stock Qty"
                  type="number"
                  min={0}
                  value={vDraft.stockQty}
                  onChange={(e) => setVDraft((d) => ({ ...d, stockQty: Number(e.target.value) }))}
                />
                <Input
                  label="Color"
                  value={vDraft.color}
                  onChange={(e) => setVDraft((d) => ({ ...d, color: e.target.value }))}
                />
                <Input
                  label="Size"
                  value={vDraft.size}
                  onChange={(e) => setVDraft((d) => ({ ...d, size: e.target.value }))}
                />
                <Input
                  label="Variant Price (NPR)"
                  type="number"
                  min={1}
                  value={vDraft.sellingPrice || vals.sellingPrice}
                  onChange={(e) =>
                    setVDraft((d) => ({ ...d, sellingPrice: Number(e.target.value) }))
                  }
                />
                <div className="sm:col-span-3">
                  <Button type="button" size="sm" variant="outline" onClick={handleAddVariantRow}>
                    <Plus className="h-3.5 w-3.5" /> Add Variant Row
                  </Button>
                </div>
              </div>

              {variants.length > 0 && (
                <div className="space-y-2">
                  {variants.map((v, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0F172A]">{v.variantName}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">
                          {v.sku} · {formatNpr(v.sellingPrice)} · {v.stockQty} units
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVariants((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#0F172A]">Step 8: Review & Submit</h2>
                <Badge tone="amber">Admin Moderation Required Before Live Listing</Badge>
              </div>
              <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-[#64748B]">Title & SKU</p>
                  <p className="font-bold text-[#0F172A]">
                    {vals.name || '—'} ({vals.sku})
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Pricing & Tax</p>
                  <p className="font-bold text-[#0F172A]">
                    {formatNpr(vals.sellingPrice)} (MRP {formatNpr(vals.basePrice)}) ·{' '}
                    {vals.taxClassification}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Primary Store Warehouse</p>
                  <p className="font-bold text-[#0F172A]">{primaryStore?.shopName || 'Loading...'}</p>
                </div>
                <div>
                  <p className="text-[#64748B]">Variants & Opening Stock</p>
                  <p className="font-bold text-[#0F172A]">
                    {variants.length > 0
                      ? `${variants.length} configured variants`
                      : `1 standard variant (${vals.initialStock} units)`}
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="radio"
                    checked={submitMode === 'PUBLISH'}
                    onChange={() => setSubmitMode('PUBLISH')}
                  />
                  Submit for Admin Approval & Publish
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="radio"
                    checked={submitMode === 'DRAFT'}
                    onChange={() => setSubmitMode('DRAFT')}
                  />
                  Save as Unpublished Draft
                </label>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ArrowLeft className="h-4 w-4" /> Previous Step
            </Button>

            {step < WIZARD_STEPS.length - 1 ? (
              <Button type="button" onClick={() => setStep((s) => Math.min(7, s + 1))}>
                Next Step <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="submit" variant="accent" loading={submitting}>
                <CheckCircle2 className="h-4 w-4" />
                {submitMode === 'PUBLISH' ? 'Submit Product Listing' : 'Save Product Draft'}
              </Button>
            )}
          </div>
        </form>
      </div>
    </SellerPortalShell>
  );
}
