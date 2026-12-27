'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  ImageIcon,
  Layers,
  Package,
  Pencil,
  Plus,
  Sliders,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useForm, useWatch, type FieldErrors } from 'react-hook-form';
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
  useDeleteProductMutation,
  useGetBrandsPublicQuery,
  useGetCategoriesPublicQuery,
  useGetSellerStoreQuery,
  useUpsertInventoryMutation,
} from '@/store/sellerApi';

const SKU_REGEX = /^[A-Za-z0-9][A-Za-z0-9-_]{2,63}$/;

const productSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Product title must be at least 3 characters.')
      .max(160, 'Product title cannot exceed 160 characters.'),
    shortDescription: z
      .string()
      .trim()
      .max(240, 'Short highlight cannot exceed 240 characters.')
      .optional(),
    description: z
      .string()
      .trim()
      .min(15, 'Full description must be at least 15 characters long.')
      .max(4000, 'Full description cannot exceed 4000 characters.'),
    categoryId: z.string().min(1, 'Please select a product category.'),
    subcategoryId: z.string().optional(),
    brandId: z.string().optional(),
    brandLabel: z.string().max(80, 'Brand label cannot exceed 80 characters.').optional(),
    color: z.string().max(60, 'Primary color cannot exceed 60 characters.').optional(),
    size: z.string().max(60, 'Size / volume cannot exceed 60 characters.').optional(),
    material: z.string().max(80, 'Material cannot exceed 80 characters.').optional(),
    modelNumber: z.string().max(80, 'Model / edition cannot exceed 80 characters.').optional(),
    tagsText: z.string().max(240, 'Search tags list is too long.').optional(),
    basePrice: z.coerce
      .number({ message: 'Please enter a valid Maximum Retail Price (MRP).' })
      .finite('Please enter a valid Maximum Retail Price (MRP).')
      .min(1, 'Maximum Retail Price (MRP) must be at least NPR 1.'),
    sellingPrice: z.coerce
      .number({ message: 'Please enter a valid Selling Price.' })
      .finite('Please enter a valid Selling Price.')
      .min(1, 'Selling price must be at least NPR 1.'),
    taxClassification: z.enum(['STANDARD_VAT', 'EXEMPT', 'ZERO_RATED']),
    sku: z
      .string()
      .trim()
      .min(3, 'SKU must be at least 3 characters.')
      .max(64, 'SKU cannot exceed 64 characters.')
      .regex(
        SKU_REGEX,
        'SKU must start with a letter or number and only use letters, numbers, hyphens, or underscores.',
      ),
    barcode: z.string().max(64, 'Barcode cannot exceed 64 characters.').optional(),
    initialStock: z.coerce
      .number({ message: 'Enter a valid opening stock quantity.' })
      .int('Opening stock must be a whole number.')
      .min(0, 'Opening stock cannot be negative.'),
    lowStockThreshold: z.coerce
      .number({ message: 'Enter a valid alert threshold.' })
      .int('Alert threshold must be a whole number.')
      .min(1, 'Low-stock alert threshold must be at least 1 unit.'),
    minPurchaseQty: z.coerce
      .number({ message: 'Enter a valid minimum order quantity.' })
      .int('Minimum order quantity must be a whole number.')
      .min(1, 'Minimum purchase quantity must be at least 1.'),
    maxPurchaseQty: z.coerce
      .number({ message: 'Enter a valid maximum order quantity.' })
      .int('Maximum order quantity must be a whole number.')
      .min(1, 'Maximum purchase quantity must be at least 1.'),
    weightGrams: z.coerce
      .number({ message: 'Enter a valid package weight in grams.' })
      .finite('Enter a valid package weight in grams.')
      .min(1, 'Weight must be at least 1 gram.'),
    lengthCm: z.coerce
      .number({ message: 'Enter a valid length in cm.' })
      .finite('Enter a valid length in cm.')
      .min(1, 'Length must be at least 1 cm.'),
    widthCm: z.coerce
      .number({ message: 'Enter a valid width in cm.' })
      .finite('Enter a valid width in cm.')
      .min(1, 'Width must be at least 1 cm.'),
    heightCm: z.coerce
      .number({ message: 'Enter a valid height in cm.' })
      .finite('Enter a valid height in cm.')
      .min(1, 'Height must be at least 1 cm.'),
    returnEligible: z.boolean(),
    videoUrl: z
      .string()
      .trim()
      .refine(
        (val) => !val || /^https?:\/\/.+/i.test(val),
        'Video URL must start with http:// or https://.',
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      Number.isFinite(data.sellingPrice) &&
      Number.isFinite(data.basePrice) &&
      data.sellingPrice > data.basePrice
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['sellingPrice'],
        message: 'Selling price cannot exceed the Maximum Retail Price (MRP).',
      });
    }
    if (
      Number.isFinite(data.maxPurchaseQty) &&
      Number.isFinite(data.minPurchaseQty) &&
      data.maxPurchaseQty < data.minPurchaseQty
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxPurchaseQty'],
        message: 'Max purchase quantity cannot be less than minimum purchase quantity.',
      });
    }
  });

type ProductFormValues = z.infer<typeof productSchema>;

const WIZARD_STEPS = [
  { key: 'BASIC', title: 'Basic Info', subtitle: 'Title, story & category', icon: Package },
  { key: 'MEDIA', title: 'Media', subtitle: 'Display & gallery photos', icon: ImageIcon },
  { key: 'ATTRIBUTES', title: 'Attributes', subtitle: 'Color, size & specs', icon: Sliders },
  { key: 'PRICING', title: 'Pricing', subtitle: 'MRP, selling & VAT', icon: DollarSign },
  { key: 'INVENTORY', title: 'Inventory', subtitle: 'SKU, stock & order caps', icon: Boxes },
  { key: 'SHIPPING', title: 'Shipping', subtitle: 'Weight & box size', icon: Truck },
  { key: 'VARIANTS', title: 'Variants', subtitle: 'Optional size/color SKUs', icon: Layers },
  { key: 'REVIEW', title: 'Review', subtitle: 'Verify & submit', icon: ClipboardCheck },
] as const;

const STEP_FIELDS: Record<number, Array<keyof ProductFormValues>> = {
  0: ['name', 'shortDescription', 'description', 'categoryId', 'subcategoryId', 'brandId', 'tagsText'],
  1: ['videoUrl'],
  2: ['brandLabel', 'modelNumber', 'color', 'size', 'material'],
  3: ['basePrice', 'sellingPrice', 'taxClassification'],
  4: ['sku', 'barcode', 'initialStock', 'lowStockThreshold', 'minPurchaseQty', 'maxPurchaseQty'],
  5: ['weightGrams', 'lengthCm', 'widthCm', 'heightCm', 'returnEligible'],
  6: [],
  7: [],
};

const FIELD_TO_STEP: Record<string, number> = Object.entries(STEP_FIELDS).reduce(
  (acc, [idxStr, fields]) => {
    const idx = Number(idxStr);
    for (const f of fields) acc[f] = idx;
    return acc;
  },
  {} as Record<string, number>,
);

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
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [submitMode, setSubmitMode] = useState<'PUBLISH' | 'DRAFT'>('PUBLISH');
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [variants, setVariants] = useState<DraftVariantRow[]>([]);
  const [variantErr, setVariantErr] = useState<string | null>(null);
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
  const [deleteProduct] = useDeleteProductMutation();

  const primaryStore = storeQuery.data?.primaryStore;
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentCategoryId),
    [categories],
  );

  const form = useForm<ProductFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(productSchema) as any,
    mode: 'onBlur',
    reValidateMode: 'onChange',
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

  const { errors } = form.formState;
  const vals = useWatch({ control: form.control });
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

  const numericBase = Number(vals.basePrice) || 0;
  const numericSelling = Number(vals.sellingPrice) || 0;
  const discountPct =
    numericBase > 0 && numericSelling > 0 && numericSelling < numericBase
      ? Math.round(((numericBase - numericSelling) / numericBase) * 100)
      : 0;
  const parsedTags = useMemo(
    () =>
      (vals.tagsText || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8),
    [vals.tagsText],
  );
  const selectedCategoryName =
    rootCategories.find((c) => c._id === selectedCategoryId)?.name || 'Uncategorized';
  const selectedBrandName =
    brands.find((b) => b._id === vals.brandId)?.name || vals.brandLabel || '';

  const validateSingleStep = async (targetStep: number): Promise<boolean> => {
    setSubmitErr(null);
    if (targetStep === 1 && !mainImageUrl.trim()) {
      setMediaErr('Please upload a primary product display image before continuing.');
      setSubmitErr('A main product display image is required on Step 2.');
      return false;
    }

    const fields = STEP_FIELDS[targetStep] ?? [];
    let valid = fields.length > 0 ? await form.trigger(fields, { shouldFocus: true }) : true;

    // Cross-field checks scoped cleanly to Pricing (step 3) and Inventory (step 4)
    if (targetStep === 3) {
      const mrp = Number(form.getValues('basePrice'));
      const sell = Number(form.getValues('sellingPrice'));
      if (Number.isFinite(mrp) && Number.isFinite(sell) && sell > mrp) {
        form.setError('sellingPrice', {
          type: 'manual',
          message: 'Selling price cannot exceed the Maximum Retail Price (MRP).',
        });
        valid = false;
      }
    }
    if (targetStep === 4) {
      const minQ = Number(form.getValues('minPurchaseQty'));
      const maxQ = Number(form.getValues('maxPurchaseQty'));
      if (Number.isFinite(minQ) && Number.isFinite(maxQ) && maxQ < minQ) {
        form.setError('maxPurchaseQty', {
          type: 'manual',
          message: 'Max purchase quantity cannot be less than minimum purchase quantity.',
        });
        valid = false;
      }
    }

    if (targetStep === 6 && (vDraft.variantName.trim() || vDraft.sku.trim())) {
      setVariantErr(
        'You have an unsaved variant draft below. Click "Add Variant Row" or clear those fields before continuing.',
      );
      setSubmitErr('Finish adding or clear the variant draft before proceeding to Review.');
      return false;
    }

    if (!valid) {
      setSubmitErr('Please resolve the highlighted fields below before continuing.');
    }
    return valid;
  };

  const handleNextStep = async () => {
    const ok = await validateSingleStep(step);
    if (!ok) return;
    setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  const handleStepSelect = async (targetIdx: number) => {
    setSubmitErr(null);
    if (targetIdx <= step) {
      setStep(targetIdx);
      return;
    }
    for (let idx = step; idx < targetIdx; idx += 1) {
      const ok = await validateSingleStep(idx);
      if (!ok) {
        setStep(idx);
        return;
      }
    }
    setStep(targetIdx);
  };

  const handleAddVariantRow = () => {
    setVariantErr(null);
    const label = vDraft.variantName.trim();
    const rawSku = vDraft.sku.trim().toUpperCase();
    const price = Number(vDraft.sellingPrice > 0 ? vDraft.sellingPrice : vals.sellingPrice);
    const qty = Number(vDraft.stockQty);

    if (label.length < 2) {
      setVariantErr('Please enter a variant label (at least 2 characters, e.g. Red / Large).');
      return;
    }
    if (!SKU_REGEX.test(rawSku)) {
      setVariantErr(
        'Variant SKU must be 3–64 characters using letters, numbers, hyphens, or underscores.',
      );
      return;
    }
    const parentSku = (vals.sku ?? '').trim().toUpperCase();
    if (rawSku === parentSku) {
      setVariantErr('Variant SKU must be distinct from the Parent Product SKU.');
      return;
    }
    if (variants.some((v) => v.sku.toUpperCase() === rawSku)) {
      setVariantErr(`Variant SKU "${rawSku}" is already added to this product.`);
      return;
    }
    if (!Number.isFinite(price) || price < 1) {
      setVariantErr('Variant selling price must be at least NPR 1.');
      return;
    }
    if (Number.isFinite(numericBase) && numericBase > 0 && price > numericBase) {
      setVariantErr('Variant selling price cannot exceed the product Maximum Retail Price (MRP).');
      return;
    }
    if (!Number.isInteger(qty) || qty < 0) {
      setVariantErr('Variant stock quantity must be a whole number (0 or higher).');
      return;
    }

    setVariants((prev) => [
      ...prev,
      {
        variantName: label,
        sku: rawSku,
        color: vDraft.color.trim(),
        size: vDraft.size.trim(),
        sellingPrice: price,
        stockQty: qty,
      },
    ]);
    setVDraft({
      variantName: '',
      sku: `${parentSku || 'SMK'}-V${variants.length + 2}`,
      color: '',
      size: '',
      sellingPrice: Number(vals.sellingPrice) || 0,
      stockQty: 10,
    });
  };

  const onInvalid = (formErrors: FieldErrors<ProductFormValues>) => {
    const errorEntries = Object.entries(formErrors);
    if (!mainImageUrl.trim()) {
      setMediaErr('Please upload a primary product display image.');
    }
    if (errorEntries.length > 0) {
      const [firstField, firstErr] = errorEntries[0];
      const earliestStep = errorEntries.reduce((minIdx, [field]) => {
        const s = FIELD_TO_STEP[field] ?? 0;
        return s < minIdx ? s : minIdx;
      }, WIZARD_STEPS.length - 1);
      setStep(earliestStep);
      const friendlyMsg =
        typeof firstErr?.message === 'string' && firstErr.message.trim()
          ? firstErr.message
          : `Please review the ${firstField} field before submitting.`;
      setSubmitErr(friendlyMsg);
    } else if (!mainImageUrl.trim()) {
      setStep(1);
      setSubmitErr('Please upload a primary product display image on Step 2 before submitting.');
    }
  };

  const onSubmit = async (data: ProductFormValues) => {
    setSubmitErr(null);
    if (!primaryStore) {
      setSubmitErr(
        'Your primary store warehouse is still loading or not configured yet. Please check Store Settings and try again.',
      );
      return;
    }
    if (!mainImageUrl.trim()) {
      setMediaErr('Please upload a primary product display image.');
      setSubmitErr('Main product photo is required on Step 2.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    let createdProductId: string | null = null;
    try {
      const specs: Record<string, string> = {};
      if (data.brandLabel?.trim()) specs.brand = data.brandLabel.trim();
      if (data.color?.trim()) specs.color = data.color.trim();
      if (data.size?.trim()) specs.size = data.size.trim();
      if (data.material?.trim()) specs.material = data.material.trim();
      if (data.modelNumber?.trim()) specs.model = data.modelNumber.trim();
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

      createdProductId = created._id;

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
            originalPrice: Math.max(Number(data.basePrice), Number(v.sellingPrice)),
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
      if (createdProductId) {
        await deleteProduct(createdProductId)
          .unwrap()
          .catch(() => undefined);
      }
      setSubmitErr(extractRtkError(err, 'Unable to publish product listing. Please check your entries.'));
    } finally {
      setSubmitting(false);
    }
  };

  const readinessChecks = [
    {
      label: 'Title, Description & Category',
      done:
        (vals.name || '').trim().length >= 3 &&
        (vals.description || '').trim().length >= 15 &&
        Boolean(vals.categoryId),
      stepIdx: 0,
    },
    { label: 'Main Product Photo', done: Boolean(mainImageUrl.trim()), stepIdx: 1 },
    {
      label: 'Pricing & VAT Rules',
      done: numericBase >= 1 && numericSelling >= 1 && numericSelling <= numericBase,
      stepIdx: 3,
    },
    {
      label: 'Unique SKU & Opening Stock',
      done:
        SKU_REGEX.test((vals.sku || '').trim()) &&
        Number(vals.initialStock) >= 0 &&
        Number(vals.maxPurchaseQty) >= Number(vals.minPurchaseQty),
      stepIdx: 4,
    },
    {
      label: 'Package Weight & Dimensions',
      done:
        Number(vals.weightGrams) >= 1 &&
        Number(vals.lengthCm) >= 1 &&
        Number(vals.widthCm) >= 1 &&
        Number(vals.heightCm) >= 1,
      stepIdx: 5,
    },
  ];
  const readyCount = readinessChecks.filter((c) => c.done).length;
  const ActiveIcon = WIZARD_STEPS[step].icon;

  const hasStepError = (idx: number): boolean => {
    if (idx === 1 && mediaErr) return true;
    const fields = STEP_FIELDS[idx] ?? [];
    return fields.some((f) => Boolean(errors[f]));
  };

  return (
    <SellerPortalShell
      title="Add New Marketplace Product"
      subtitle="Create a verified marketplace listing with guided validation, Cloudinary media & atomic inventory"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Progress & Stepper Rail */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F172A]">
                Step {step + 1} of {WIZARD_STEPS.length}: {WIZARD_STEPS[step].title}
              </span>
              <span className="text-[#64748B]">· {WIZARD_STEPS[step].subtitle}</span>
            </div>
            <span className="font-semibold tabular-nums text-[#0049C9]">
              {readyCount}/{readinessChecks.length} Core Checks Ready
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div
              className="h-full rounded-full bg-[#0049C9] transition-all duration-300"
              style={{ width: `${Math.round(((step + 1) / WIZARD_STEPS.length) * 100)}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
            {WIZARD_STEPS.map((item, idx) => {
              const Icon = item.icon;
              const isCurrent = step === idx;
              const isErrored = hasStepError(idx);
              const isCompleted = idx < step && !isErrored;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => void handleStepSelect(idx)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold cursor-pointer',
                    isCurrent && isErrored
                      ? 'border-[#DC2626] bg-[#DC2626] text-white shadow-xs'
                      : isCurrent
                        ? 'border-[#0049C9] bg-[#0049C9] text-white shadow-xs'
                        : isErrored
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          : isCompleted
                            ? 'border-[#BCE5DF] bg-[#EFFAF8] text-[#0F766E]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A]',
                  )}
                >
                  {isCompleted ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{item.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px] lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px] items-start">
          {/* Main Wizard Form */}
          <form
            noValidate
            onSubmit={form.handleSubmit(onSubmit, onInvalid)}
            className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#0049C9]">
                  <ActiveIcon className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-[#0F172A]">
                    Step {step + 1}: {WIZARD_STEPS[step].title}
                  </h2>
                  <p className="text-xs text-[#64748B]">{WIZARD_STEPS[step].subtitle}</p>
                </div>
              </div>
              {primaryStore && (
                <span className="hidden sm:inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#475569]">
                  Store: {primaryStore.shopName}
                </span>
              )}
            </div>

            {submitErr && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitErr}</span>
              </div>
            )}

            {step === 0 && (
              <div className="space-y-4">
                <div>
                  <Input
                    label="Product Title *"
                    maxLength={160}
                    {...form.register('name')}
                    error={errors.name?.message}
                    placeholder="e.g. Organic Ilam Orthodox Black Tea 500g"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#64748B]">
                    <span>Clear, accurate product names improve search visibility &amp; approval speed.</span>
                    <span className="tabular-nums">{(vals.name || '').trim().length}/160</span>
                  </div>
                </div>

                <Input
                  label="Short Highlight Summary"
                  maxLength={240}
                  {...form.register('shortDescription')}
                  error={errors.shortDescription?.message}
                  placeholder="1-line selling highlight for catalog search cards"
                />

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="add-product-description"
                      className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
                    >
                      Full Description *
                    </label>
                    <span
                      className={cn(
                        'text-[11px] tabular-nums',
                        (vals.description || '').trim().length < 15
                          ? 'text-[#64748B]'
                          : 'font-semibold text-[#0F766E]',
                      )}
                    >
                      {(vals.description || '').trim().length}/4000 (min 15)
                    </span>
                  </div>
                  <textarea
                    id="add-product-description"
                    rows={4}
                    maxLength={4000}
                    {...form.register('description')}
                    className={cn(
                      'w-full rounded-lg border p-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2',
                      errors.description
                        ? 'border-[#b91c1c] focus:border-[#b91c1c] focus:ring-red-200'
                        : 'border-[#E2E8F0] focus:border-[#0049C9] focus:ring-[#0049C9]/20',
                    )}
                    placeholder="Detailed specifications, usage instructions, warranty & box contents..."
                  />
                  {errors.description && (
                    <p className="mt-1 text-xs font-medium text-[#b91c1c]">
                      {errors.description.message}
                    </p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="add-product-category"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
                    >
                      Category *
                    </label>
                    <select
                      id="add-product-category"
                      value={vals.categoryId}
                      onChange={(e) => {
                        form.setValue('categoryId', e.target.value, { shouldValidate: true });
                        form.setValue('subcategoryId', '');
                        form.setValue('brandId', '');
                      }}
                      className={cn(
                        'h-10 w-full rounded-md border bg-white px-3 text-xs focus:outline-none focus:ring-2',
                        errors.categoryId
                          ? 'border-[#b91c1c] focus:border-[#b91c1c] focus:ring-red-200'
                          : 'border-[#E2E8F0] focus:border-[#0049C9] focus:ring-[#0049C9]/20',
                      )}
                    >
                      <option value="">Select Category...</option>
                      {rootCategories.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {errors.categoryId && (
                      <p className="mt-1 text-xs font-medium text-[#b91c1c]">
                        {errors.categoryId.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="add-product-subcategory"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
                    >
                      Subcategory ({subcategories.length} available)
                    </label>
                    <select
                      id="add-product-subcategory"
                      value={vals.subcategoryId || ''}
                      disabled={!selectedCategoryId || subcategories.length === 0}
                      onChange={(e) => {
                        form.setValue('subcategoryId', e.target.value);
                        form.setValue('brandId', '');
                      }}
                      className="h-10 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-xs focus:border-[#0049C9] focus:outline-none disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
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
                  <label
                    htmlFor="add-product-brand"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
                  >
                    Brand{' '}
                    {selectedCategoryId
                      ? `(${brands.length} available${selectedSubcategoryId ? ' in subcategory' : ''})`
                      : '(Select category first)'}
                  </label>
                  <select
                    id="add-product-brand"
                    value={vals.brandId || ''}
                    disabled={!selectedCategoryId || brandsQuery.isFetching}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      form.setValue('brandId', nextId);
                      const picked = brands.find((b) => b._id === nextId);
                      if (picked && !form.getValues('brandLabel')) {
                        form.setValue('brandLabel', picked.name);
                      }
                    }}
                    className="h-10 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-xs focus:border-[#0049C9] focus:outline-none disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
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

                <div>
                  <Input
                    label="Search Tags (comma separated)"
                    {...form.register('tagsText')}
                    error={errors.tagsText?.message}
                    placeholder="tea, organic, nepal, grocery"
                  />
                  {parsedTags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parsedTags.map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569]"
                        >
                          <Tag className="h-3 w-3 text-[#0049C9]" />
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <p className="text-xs text-[#64748B]">
                  Upload sharp studio photos (JPG, PNG, or WebP up to 10 MB). A clear white/clean background image is required.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div
                    className={cn(
                      'sm:col-span-2 rounded-xl p-1.5',
                      mediaErr ? 'ring-2 ring-[#b91c1c] bg-red-50/40' : '',
                    )}
                  >
                    <ImageUploadField
                      label="Main Display Image *"
                      value={mainImageUrl}
                      onChange={(url) => {
                        setMainImageUrl(url);
                        if (url.trim()) {
                          setMediaErr(null);
                          setSubmitErr(null);
                        }
                      }}
                      subFolder="seller-products"
                    />
                  </div>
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
                {mediaErr && (
                  <p role="alert" className="text-xs font-semibold text-[#b91c1c]">
                    {mediaErr}
                  </p>
                )}
                <Input
                  label="Product Video URL (Optional)"
                  {...form.register('videoUrl')}
                  error={errors.videoUrl?.message}
                  placeholder="https://res.cloudinary.com/..."
                />
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <p className="text-xs text-[#64748B]">
                  Structured attributes help shoppers filter results and speed up marketplace review.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Brand Label"
                    {...form.register('brandLabel')}
                    error={errors.brandLabel?.message}
                    placeholder="e.g. Ilam Gold"
                  />
                  <Input
                    label="Model / Edition"
                    {...form.register('modelNumber')}
                    error={errors.modelNumber?.message}
                    placeholder="e.g. 2026-PRO"
                  />
                  <Input
                    label="Primary Color"
                    {...form.register('color')}
                    error={errors.color?.message}
                    placeholder="e.g. Emerald / Black"
                  />
                  <Input
                    label="Size / Volume"
                    {...form.register('size')}
                    error={errors.size?.message}
                    placeholder="e.g. Medium / 500g"
                  />
                  <Input
                    label="Material / Fabric"
                    {...form.register('material')}
                    error={errors.material?.message}
                    placeholder="e.g. 100% Cotton"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label="Maximum Retail Price (MRP) *"
                    type="number"
                    min={1}
                    {...form.register('basePrice')}
                    error={errors.basePrice?.message}
                  />
                  <Input
                    label="Selling Price (NPR) *"
                    type="number"
                    min={1}
                    {...form.register('sellingPrice')}
                    error={errors.sellingPrice?.message}
                  />
                  <div>
                    <label
                      htmlFor="add-product-tax"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]"
                    >
                      VAT / Tax Classification
                    </label>
                    <select
                      id="add-product-tax"
                      {...form.register('taxClassification')}
                      className="h-10 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-xs focus:border-[#0049C9] focus:outline-none"
                    >
                      <option value="STANDARD_VAT">Standard VAT (13%)</option>
                      <option value="EXEMPT">Tax Exempt (Essential Agro/Edu)</option>
                      <option value="ZERO_RATED">Zero Rated (0%)</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#475569]">Customer Discount Preview</p>
                    <p className="text-[11px] text-[#64748B]">
                      Selling price must remain less than or equal to MRP.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'font-extrabold tabular-nums',
                      numericSelling > numericBase ? 'text-[#B91C1C]' : 'text-[#0F766E]',
                    )}
                  >
                    {numericSelling > numericBase
                      ? 'Selling price exceeds MRP'
                      : discountPct > 0
                        ? `${discountPct}% OFF · Saves ${formatNpr(numericBase - numericSelling)} · Final ${formatNpr(numericSelling)}`
                        : `Full MRP · ${formatNpr(numericSelling)}`}
                  </span>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Parent SKU *"
                    {...form.register('sku')}
                    error={errors.sku?.message}
                    hint="3–64 characters: letters, numbers, hyphens, or underscores."
                  />
                  <Input
                    label="EAN / UPC Barcode (Optional)"
                    {...form.register('barcode')}
                    error={errors.barcode?.message}
                  />
                  <Input
                    label="Initial Warehouse Stock Qty *"
                    type="number"
                    min={0}
                    {...form.register('initialStock')}
                    error={errors.initialStock?.message}
                  />
                  <Input
                    label="Low-Stock Alert Threshold *"
                    type="number"
                    min={1}
                    {...form.register('lowStockThreshold')}
                    error={errors.lowStockThreshold?.message}
                  />
                  <Input
                    label="Min Purchase Qty *"
                    type="number"
                    min={1}
                    {...form.register('minPurchaseQty')}
                    error={errors.minPurchaseQty?.message}
                  />
                  <Input
                    label="Max Purchase Qty / Order *"
                    type="number"
                    min={1}
                    {...form.register('maxPurchaseQty')}
                    error={errors.maxPurchaseQty?.message}
                  />
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-4">
                  <Input
                    label="Weight (grams) *"
                    type="number"
                    min={1}
                    {...form.register('weightGrams')}
                    error={errors.weightGrams?.message}
                  />
                  <Input
                    label="Length (cm) *"
                    type="number"
                    min={1}
                    {...form.register('lengthCm')}
                    error={errors.lengthCm?.message}
                  />
                  <Input
                    label="Width (cm) *"
                    type="number"
                    min={1}
                    {...form.register('widthCm')}
                    error={errors.widthCm?.message}
                  />
                  <Input
                    label="Height (cm) *"
                    type="number"
                    min={1}
                    {...form.register('heightCm')}
                    error={errors.heightCm?.message}
                  />
                </div>
                <label className="flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs font-semibold cursor-pointer">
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
                <p className="text-xs text-[#64748B]">
                  Add specific SKU variants with independent prices &amp; stock, or leave empty to auto-create a Standard Edition variant.
                </p>

                {variantErr && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
                  >
                    {variantErr}
                  </div>
                )}

                <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-3">
                  <Input
                    label="Variant Label *"
                    value={vDraft.variantName}
                    onChange={(e) => {
                      setVDraft((d) => ({ ...d, variantName: e.target.value }));
                      if (variantErr) setVariantErr(null);
                    }}
                    placeholder="Red / Large"
                  />
                  <Input
                    label="Variant SKU *"
                    value={vDraft.sku}
                    onChange={(e) => {
                      setVDraft((d) => ({ ...d, sku: e.target.value }));
                      if (variantErr) setVariantErr(null);
                    }}
                    placeholder={`${vals.sku || 'SMK'}-RED-L`}
                  />
                  <Input
                    label="Stock Qty *"
                    type="number"
                    min={0}
                    value={vDraft.stockQty}
                    onChange={(e) => {
                      setVDraft((d) => ({ ...d, stockQty: Number(e.target.value) }));
                      if (variantErr) setVariantErr(null);
                    }}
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
                    label="Variant Price (NPR) *"
                    type="number"
                    min={1}
                    value={vDraft.sellingPrice || vals.sellingPrice}
                    onChange={(e) => {
                      setVDraft((d) => ({ ...d, sellingPrice: Number(e.target.value) }));
                      if (variantErr) setVariantErr(null);
                    }}
                  />
                  <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button type="button" size="sm" variant="outline" onClick={handleAddVariantRow}>
                      <Plus className="h-3.5 w-3.5" /> Add Variant Row
                    </Button>
                    {(vDraft.variantName || vDraft.sku) && (
                      <button
                        type="button"
                        onClick={() => {
                          setVDraft({
                            variantName: '',
                            sku: '',
                            color: '',
                            size: '',
                            sellingPrice: Number(vals.sellingPrice) || 0,
                            stockQty: 10,
                          });
                          setVariantErr(null);
                        }}
                        className="text-xs font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear draft
                      </button>
                    )}
                  </div>
                </div>

                {variants.length > 0 && (
                  <div className="space-y-2">
                    {variants.map((v, i) => (
                      <div
                        key={v.sku}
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
                          aria-label={`Remove ${v.variantName}`}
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#64748B]">
                    Review all listing parameters carefully before submitting for moderation.
                  </p>
                  <Badge tone="amber">Admin Moderation Required Before Live Listing</Badge>
                </div>

                <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-[#64748B]">Title &amp; Category</p>
                      <button
                        type="button"
                        onClick={() => setStep(0)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </div>
                    <p className="font-bold text-[#0F172A]">{vals.name || '—'}</p>
                    <p className="text-[#475569]">
                      {selectedCategoryName}
                      {selectedBrandName ? ` · ${selectedBrandName}` : ''}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-[#64748B]">Pricing &amp; Tax</p>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </div>
                    <p className="font-bold tabular-nums text-[#0F172A]">
                      {formatNpr(numericSelling)} (MRP {formatNpr(numericBase)})
                    </p>
                    <p className="text-[#475569]">{vals.taxClassification}</p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-[#64748B]">SKU &amp; Warehouse</p>
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </div>
                    <p className="font-mono font-bold text-[#0F172A]">{vals.sku || '—'}</p>
                    <p className="text-[#475569]">{primaryStore?.shopName || 'Loading...'}</p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-[#64748B]">Variants &amp; Opening Stock</p>
                      <button
                        type="button"
                        onClick={() => setStep(6)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </div>
                    <p className="font-bold text-[#0F172A]">
                      {variants.length > 0
                        ? `${variants.length} configured variants`
                        : `1 standard variant (${vals.initialStock} units)`}
                    </p>
                    <p className="text-[#475569]">
                      {vals.weightGrams}g · {vals.lengthCm}×{vals.widthCm}×{vals.heightCm} cm
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border p-3.5 text-xs cursor-pointer transition-colors',
                      submitMode === 'PUBLISH'
                        ? 'border-[#0049C9] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white',
                    )}
                  >
                    <input
                      type="radio"
                      checked={submitMode === 'PUBLISH'}
                      onChange={() => setSubmitMode('PUBLISH')}
                      className="mt-0.5 accent-[#0049C9]"
                    />
                    <div>
                      <p className="font-bold text-[#0F172A]">Submit for Admin Approval &amp; Publish</p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        Goes live automatically once moderation approves.
                      </p>
                    </div>
                  </label>
                  <label
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border p-3.5 text-xs cursor-pointer transition-colors',
                      submitMode === 'DRAFT'
                        ? 'border-[#0049C9] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white',
                    )}
                  >
                    <input
                      type="radio"
                      checked={submitMode === 'DRAFT'}
                      onChange={() => setSubmitMode('DRAFT')}
                      className="mt-0.5 accent-[#0049C9]"
                    />
                    <div>
                      <p className="font-bold text-[#0F172A]">Save as Unpublished Draft</p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        Keep hidden from shoppers until ready to launch.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* Footer Navigation */}
            <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={step === 0 || submitting}
                onClick={() => {
                  setSubmitErr(null);
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                <ArrowLeft className="h-4 w-4" /> Previous Step
              </Button>

              {step < WIZARD_STEPS.length - 1 ? (
                <Button type="button" onClick={() => void handleNextStep()}>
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

          {/* Right Live Preview & Listing Readiness Rail */}
          <aside className="space-y-4 md:sticky md:top-20">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Live Catalog Preview
                </p>
                <Badge tone="blue">{submitMode === 'PUBLISH' ? 'Public' : 'Draft'}</Badge>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                <div className="relative aspect-square w-full bg-white flex items-center justify-center">
                  {mainImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mainImageUrl}
                      alt={vals.name || 'Product preview'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-[#94A3B8]">
                      <ImageIcon className="h-8 w-8" />
                      <span className="text-[11px] font-medium">Upload photo on Step 2</span>
                    </div>
                  )}
                  {discountPct > 0 && (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-[#0F766E] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      {discountPct}% OFF
                    </span>
                  )}
                </div>

                <div className="p-3.5 space-y-1.5 bg-white border-t border-[#E2E8F0]">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#0049C9] truncate">
                    {selectedCategoryName}
                    {selectedBrandName ? ` · ${selectedBrandName}` : ''}
                  </p>
                  <p className="line-clamp-2 text-xs font-bold text-[#0F172A] min-h-[2rem]">
                    {vals.name?.trim() || 'Your Product Title Appears Here'}
                  </p>
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-extrabold tabular-nums text-[#0F172A]">
                      {formatNpr(numericSelling)}
                    </span>
                    {numericSelling < numericBase && (
                      <span className="text-[11px] line-through tabular-nums text-[#94A3B8]">
                        {formatNpr(numericBase)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Submission Readiness
              </p>
              <div className="space-y-1.5">
                {readinessChecks.map((chk) => (
                  <button
                    key={chk.label}
                    type="button"
                    onClick={() => setStep(chk.stepIdx)}
                    className="flex w-full items-center justify-between rounded-lg border border-[#F1F5F9] bg-[#F8FAFC]/80 px-2.5 py-2 text-left text-xs hover:border-[#CBD5E1] cursor-pointer transition-colors"
                  >
                    <span className={chk.done ? 'font-semibold text-[#0F172A]' : 'text-[#64748B]'}>
                      {chk.label}
                    </span>
                    {chk.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F766E]" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </SellerPortalShell>
  );
}
