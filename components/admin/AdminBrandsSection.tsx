'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Check,
  Edit3,
  FolderTree,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Input } from '@/components/ui/Input';
import { PaginationBar, paginateSlice } from '@/components/ui/PaginationBar';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { BrandItem, CategoryItem } from '@/lib/types';

function slugifyCatalog(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

interface BrandDraftState {
  name: string;
  slug: string;
  slugTouched: boolean;
  categoryIds: string[];
  logoUrl: string;
  isActive: boolean;
}

interface CategoryDraftState {
  name: string;
  slug: string;
  slugTouched: boolean;
  parentCategoryId: string;
  imageUrl: string;
  codAllowed: boolean;
  restrictedLicenseRequired: boolean;
  isActive: boolean;
}

const EMPTY_BRAND_DRAFT: BrandDraftState = {
  name: '',
  slug: '',
  slugTouched: false,
  categoryIds: [],
  logoUrl: '',
  isActive: true,
};

const EMPTY_CATEGORY_DRAFT: CategoryDraftState = {
  name: '',
  slug: '',
  slugTouched: false,
  parentCategoryId: '',
  imageUrl: '',
  codAllowed: true,
  restrictedLicenseRequired: false,
  isActive: true,
};

function BrandCategorySelector({
  rootCategories,
  childrenByParent,
  selectedCategoryIds,
  onToggleCategory,
  onClearSelection,
}: {
  rootCategories: CategoryItem[];
  childrenByParent: Map<string, CategoryItem[]>;
  selectedCategoryIds: string[];
  onToggleCategory: (categoryId: string) => void;
  onClearSelection: () => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
          <FolderTree className="h-3.5 w-3.5 text-[#0049C9]" />
          Assign to Categories &amp; Subcategories * ({selectedCategoryIds.length} selected)
        </label>
        {selectedCategoryIds.length > 0 && (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            Clear selection
          </button>
        )}
      </div>
      <div className="grid gap-2.5 md:grid-cols-2">
        {rootCategories.map((root) => {
          const subcats = childrenByParent.get(root._id) ?? [];
          const rootActive = selectedCategoryIds.includes(root._id);
          return (
            <div
              key={root._id}
              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 space-y-2"
            >
              <button
                type="button"
                onClick={() => onToggleCategory(root._id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                  rootActive
                    ? 'border-[#0049C9] bg-[#0049C9] text-white'
                    : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#0049C9]'
                }`}
              >
                {rootActive && <Check className="h-3 w-3" />}
                {root.name} (All)
              </button>
              {subcats.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pl-1">
                  {subcats.map((sub) => {
                    const active = selectedCategoryIds.includes(sub._id);
                    return (
                      <button
                        key={sub._id}
                        type="button"
                        onClick={() => onToggleCategory(sub._id)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0049C9] bg-[#0049C9] text-white'
                            : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0049C9]'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {sub.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminBrandsSection() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<'BRANDS' | 'CATEGORIES'>('BRANDS');

  // Create Brand form state
  const [createBrandDraft, setCreateBrandDraft] = useState<BrandDraftState>(EMPTY_BRAND_DRAFT);
  const [creatingBrand, setCreatingBrand] = useState(false);

  // Edit Brand bottom-sheet state
  const [editingBrand, setEditingBrand] = useState<BrandItem | null>(null);
  const [editBrandDraft, setEditBrandDraft] = useState<BrandDraftState>(EMPTY_BRAND_DRAFT);
  const [savingBrandEdit, setSavingBrandEdit] = useState(false);
  const [editBrandErr, setEditBrandErr] = useState<string | null>(null);

  // Create Category form state
  const [createCategoryDraft, setCreateCategoryDraft] =
    useState<CategoryDraftState>(EMPTY_CATEGORY_DRAFT);
  const [creatingCategory, setCreatingCategory] = useState(false);

  // Edit Category bottom-sheet state
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [editCategoryDraft, setEditCategoryDraft] =
    useState<CategoryDraftState>(EMPTY_CATEGORY_DRAFT);
  const [savingCategoryEdit, setSavingCategoryEdit] = useState(false);
  const [editCategoryErr, setEditCategoryErr] = useState<string | null>(null);

  // List filters & pagination
  const PAGE_SIZE = 15;
  const [filterCategoryId, setFilterCategoryId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [brandsPage, setBrandsPage] = useState(1);

  const [categoryFilterParent, setCategoryFilterParent] = useState<'ALL' | 'ROOT' | 'SUB'>('ALL');
  const [categorySearch, setCategorySearch] = useState('');
  const [categoriesPage, setCategoriesPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories-list'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/admin'),
  });

  const brandsQuery = useQuery({
    queryKey: ['admin-brands-list', filterCategoryId, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (filterCategoryId !== 'ALL') qs.set('categoryId', filterCategoryId);
      if (search.trim()) qs.set('search', search.trim());
      const qsStr = qs.toString();
      return apiRequest<BrandItem[]>(`/brands/admin${qsStr ? `?${qsStr}` : ''}`);
    },
  });

  const allBrandsQuery = useQuery({
    queryKey: ['admin-brands-counts'],
    queryFn: () => apiRequest<BrandItem[]>('/brands/admin'),
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentCategoryId),
    [categories],
  );
  const childrenByParent = useMemo(() => {
    const map = new Map<string, CategoryItem[]>();
    for (const c of categories) {
      if (c.parentCategoryId) {
        const list = map.get(c.parentCategoryId) ?? [];
        list.push(c);
        map.set(c.parentCategoryId, list);
      }
    }
    return map;
  }, [categories]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c._id, c])),
    [categories],
  );

  const categoryNameMap = useMemo(() => {
    const labelMap = new Map<string, string>();
    for (const c of categories) {
      if (c.parentCategoryId && categoryMap.has(c.parentCategoryId)) {
        labelMap.set(c._id, `${categoryMap.get(c.parentCategoryId)!.name} › ${c.name}`);
      } else {
        labelMap.set(c._id, c.name);
      }
    }
    return labelMap;
  }, [categories, categoryMap]);

  const countsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    const allBrands = allBrandsQuery.data ?? [];
    for (const cat of categories) {
      const targetIds = new Set<string>([cat._id]);
      if (!cat.parentCategoryId) {
        for (const child of childrenByParent.get(cat._id) ?? []) {
          targetIds.add(child._id);
        }
      }
      const count = allBrands.filter((b) =>
        (b.categoryIds ?? []).some((cid) => targetIds.has(cid)),
      ).length;
      map.set(cat._id, count);
    }
    return map;
  }, [allBrandsQuery.data, categories, childrenByParent]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    return categories.filter((cat) => {
      if (categoryFilterParent === 'ROOT' && cat.parentCategoryId) return false;
      if (categoryFilterParent === 'SUB' && !cat.parentCategoryId) return false;
      if (!q) return true;
      const parentName = cat.parentCategoryId
        ? categoryMap.get(cat.parentCategoryId)?.name.toLowerCase() ?? ''
        : '';
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q) ||
        parentName.includes(q)
      );
    });
  }, [categories, categoryFilterParent, categorySearch, categoryMap]);

  const invalidateCatalogQueries = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-brands-list'] }),
      qc.invalidateQueries({ queryKey: ['admin-brands-counts'] }),
      qc.invalidateQueries({ queryKey: ['admin-categories-list'] }),
      qc.invalidateQueries({ queryKey: ['public-categories'] }),
      qc.invalidateQueries({ queryKey: ['public-brands'] }),
    ]);
  };

  // --- Brand Create & Edit Handlers ---
  const handleCreateBrandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrMsg(null);

    if (!createBrandDraft.name.trim()) {
      setErrMsg('Please enter a brand name.');
      return;
    }
    if (createBrandDraft.categoryIds.length === 0) {
      setErrMsg('Select at least one category for this brand.');
      return;
    }

    setCreatingBrand(true);
    try {
      const payload = {
        name: createBrandDraft.name.trim(),
        slug: createBrandDraft.slug.trim() || slugifyCatalog(createBrandDraft.name),
        categoryIds: createBrandDraft.categoryIds,
        logoUrl: createBrandDraft.logoUrl.trim() || undefined,
        isActive: createBrandDraft.isActive,
      };
      await apiRequest('/brands', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await invalidateCatalogQueries();
      setFeedback(`Brand "${payload.name}" created for selected categories.`);
      setCreateBrandDraft({
        ...EMPTY_BRAND_DRAFT,
        categoryIds: filterCategoryId !== 'ALL' ? [filterCategoryId] : [],
      });
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not create brand.');
    } finally {
      setCreatingBrand(false);
    }
  };

  const openBrandEditSheet = (brand: BrandItem) => {
    setEditBrandErr(null);
    setEditingBrand(brand);
    setEditBrandDraft({
      name: brand.name,
      slug: brand.slug,
      slugTouched: true,
      categoryIds: brand.categoryIds ?? [],
      logoUrl: brand.logoUrl || '',
      isActive: brand.isActive !== false,
    });
  };

  const discardBrandEditSheet = () => {
    setEditingBrand(null);
    setEditBrandDraft(EMPTY_BRAND_DRAFT);
    setEditBrandErr(null);
  };

  const handleSaveBrandEdit = async () => {
    if (!editingBrand) return;
    setEditBrandErr(null);
    setFeedback(null);

    if (!editBrandDraft.name.trim()) {
      setEditBrandErr('Please enter a brand name.');
      return;
    }
    if (editBrandDraft.categoryIds.length === 0) {
      setEditBrandErr('Select at least one category for this brand.');
      return;
    }

    setSavingBrandEdit(true);
    try {
      const payload = {
        name: editBrandDraft.name.trim(),
        slug: editBrandDraft.slug.trim() || slugifyCatalog(editBrandDraft.name),
        categoryIds: editBrandDraft.categoryIds,
        logoUrl: editBrandDraft.logoUrl.trim(),
        isActive: editBrandDraft.isActive,
      };
      await apiRequest(`/brands/${editingBrand._id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await invalidateCatalogQueries();
      setFeedback(`Brand "${payload.name}" saved.`);
      discardBrandEditSheet();
    } catch (err) {
      setEditBrandErr(err instanceof ApiClientError ? err.message : 'Could not update brand.');
    } finally {
      setSavingBrandEdit(false);
    }
  };

  const handleToggleBrandActive = async (brand: BrandItem) => {
    setBusyId(brand._id);
    setErrMsg(null);
    setFeedback(null);
    try {
      const nextActive = brand.isActive === false;
      await apiRequest(`/brands/${brand._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      await invalidateCatalogQueries();
      setFeedback(`Brand "${brand.name}" ${nextActive ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to update brand status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteBrand = async (brand: BrandItem) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete brand "${brand.name}"? Products using it will become unbranded.`)
    ) {
      return;
    }
    setBusyId(brand._id);
    setErrMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/brands/${brand._id}`, { method: 'DELETE' });
      if (editingBrand?._id === brand._id) {
        discardBrandEditSheet();
      }
      await invalidateCatalogQueries();
      setFeedback(`Brand "${brand.name}" deleted.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to delete brand.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Category Create & Edit Handlers ---
  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrMsg(null);

    if (!createCategoryDraft.name.trim()) {
      setErrMsg('Please enter a category name.');
      return;
    }

    setCreatingCategory(true);
    try {
      const payload = {
        name: createCategoryDraft.name.trim(),
        slug: createCategoryDraft.slug.trim() || slugifyCatalog(createCategoryDraft.name),
        parentCategoryId: createCategoryDraft.parentCategoryId || undefined,
        imageUrl: createCategoryDraft.imageUrl.trim() || undefined,
        codAllowed: createCategoryDraft.codAllowed,
        restrictedLicenseRequired: createCategoryDraft.restrictedLicenseRequired,
        isActive: createCategoryDraft.isActive,
      };
      await apiRequest('/categories', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await invalidateCatalogQueries();
      setFeedback(`Category "${payload.name}" created.`);
      setCreateCategoryDraft(EMPTY_CATEGORY_DRAFT);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Could not create category.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const openCategoryEditSheet = (cat: CategoryItem) => {
    setEditCategoryErr(null);
    setEditingCategory(cat);
    setEditCategoryDraft({
      name: cat.name,
      slug: cat.slug,
      slugTouched: true,
      parentCategoryId: cat.parentCategoryId || '',
      imageUrl: cat.imageUrl || '',
      codAllowed: cat.codAllowed !== false,
      restrictedLicenseRequired: Boolean(cat.restrictedLicenseRequired),
      isActive: cat.isActive !== false,
    });
  };

  const discardCategoryEditSheet = () => {
    setEditingCategory(null);
    setEditCategoryDraft(EMPTY_CATEGORY_DRAFT);
    setEditCategoryErr(null);
  };

  const handleSaveCategoryEdit = async () => {
    if (!editingCategory) return;
    setEditCategoryErr(null);
    setFeedback(null);

    if (!editCategoryDraft.name.trim()) {
      setEditCategoryErr('Please enter a category name.');
      return;
    }

    setSavingCategoryEdit(true);
    try {
      const payload = {
        name: editCategoryDraft.name.trim(),
        slug: editCategoryDraft.slug.trim() || slugifyCatalog(editCategoryDraft.name),
        parentCategoryId: editCategoryDraft.parentCategoryId || '',
        imageUrl: editCategoryDraft.imageUrl.trim(),
        codAllowed: editCategoryDraft.codAllowed,
        restrictedLicenseRequired: editCategoryDraft.restrictedLicenseRequired,
        isActive: editCategoryDraft.isActive,
      };
      await apiRequest(`/categories/${editingCategory._id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await invalidateCatalogQueries();
      setFeedback(`Category "${payload.name}" saved.`);
      discardCategoryEditSheet();
    } catch (err) {
      setEditCategoryErr(err instanceof ApiClientError ? err.message : 'Could not update category.');
    } finally {
      setSavingCategoryEdit(false);
    }
  };

  const handleToggleCategoryActive = async (cat: CategoryItem) => {
    setBusyId(cat._id);
    setErrMsg(null);
    setFeedback(null);
    try {
      const nextActive = cat.isActive === false;
      await apiRequest(`/categories/${cat._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      await invalidateCatalogQueries();
      setFeedback(`Category "${cat.name}" ${nextActive ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Failed to update category status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation between Brands & Categories */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('BRANDS')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              subTab === 'BRANDS'
                ? 'bg-[#0049C9] text-white shadow-sm'
                : 'text-[#475569] hover:bg-[#F8FAFC]'
            }`}
          >
            <Award className="h-4 w-4" />
            Brands Catalog ({allBrandsQuery.data?.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('CATEGORIES')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              subTab === 'CATEGORIES'
                ? 'bg-[#0049C9] text-white shadow-sm'
                : 'text-[#475569] hover:bg-[#F8FAFC]'
            }`}
          >
            <Layers className="h-4 w-4" />
            Categories &amp; Subcategories ({categories.length})
          </button>
        </div>
        <Button size="sm" variant="outline" onClick={() => void invalidateCatalogQueries()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Data
        </Button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
          {feedback}
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {errMsg}
        </div>
      )}

      {subTab === 'BRANDS' ? (
        <>
          <Card>
            <CardHeader
              title="Create Category Brand"
              subtitle="Assign separate official brands per category — click Edit on any brand row below to open the locked bottom sheet editor"
            />
            <CardBody>
              <form onSubmit={handleCreateBrandSubmit} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    label="Brand Name *"
                    required
                    value={createBrandDraft.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateBrandDraft((prev) => ({
                        ...prev,
                        name: val,
                        slug: prev.slugTouched ? prev.slug : slugifyCatalog(val),
                      }));
                    }}
                    placeholder="e.g. Sony, Samsung, Khaadi, Puma"
                  />
                  <Input
                    label="Brand Slug *"
                    required
                    value={createBrandDraft.slug}
                    onChange={(e) => {
                      const val = slugifyCatalog(e.target.value);
                      setCreateBrandDraft((prev) => ({ ...prev, slug: val, slugTouched: true }));
                    }}
                    placeholder="e.g. sony-electronics"
                  />
                </div>

                <BrandCategorySelector
                  rootCategories={rootCategories}
                  childrenByParent={childrenByParent}
                  selectedCategoryIds={createBrandDraft.categoryIds}
                  onToggleCategory={(categoryId) =>
                    setCreateBrandDraft((prev) => ({
                      ...prev,
                      categoryIds: prev.categoryIds.includes(categoryId)
                        ? prev.categoryIds.filter((id) => id !== categoryId)
                        : [...prev.categoryIds, categoryId],
                    }))
                  }
                  onClearSelection={() =>
                    setCreateBrandDraft((prev) => ({ ...prev, categoryIds: [] }))
                  }
                />

                <div className="grid gap-4 md:grid-cols-[1fr_1fr] items-end">
                  <ImageUploadField
                    label="Brand Logo Image"
                    value={createBrandDraft.logoUrl}
                    onChange={(logoUrl) => setCreateBrandDraft((prev) => ({ ...prev, logoUrl }))}
                    subFolder="brands"
                    hint="Upload square PNG, JPG, or WebP logo file directly"
                  />
                  <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs font-semibold cursor-pointer">
                    <span>Brand Active &amp; Visible to Sellers</span>
                    <input
                      type="checkbox"
                      checked={createBrandDraft.isActive}
                      onChange={(e) =>
                        setCreateBrandDraft((prev) => ({ ...prev, isActive: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#0049C9]"
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button type="submit" loading={creatingBrand}>
                    <Plus className="h-3.5 w-3.5" /> Create Brand
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Category-Wise Brands Catalog"
              subtitle="Filter by category or click Edit to open the bottom sheet editor"
            />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterCategoryId('ALL');
                      setBrandsPage(1);
                    }}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      filterCategoryId === 'ALL'
                        ? 'border-[#0049C9] bg-[#0049C9] text-white'
                        : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-slate-50'
                    }`}
                  >
                    All Categories ({allBrandsQuery.data?.length ?? 0})
                  </button>
                  {rootCategories.map((root) => {
                    const subcats = childrenByParent.get(root._id) ?? [];
                    const active = filterCategoryId === root._id;
                    const count = countsByCategory.get(root._id) ?? 0;
                    return (
                      <React.Fragment key={root._id}>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterCategoryId(root._id);
                            setBrandsPage(1);
                            setCreateBrandDraft((prev) =>
                              prev.categoryIds.length === 0
                                ? { ...prev, categoryIds: [root._id] }
                                : prev,
                            );
                          }}
                          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                            active
                              ? 'border-[#0049C9] bg-[#0049C9] text-white'
                              : 'border-[#CBD5E1] bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                          }`}
                        >
                          {root.name} ({count})
                        </button>
                        {subcats.map((sub) => {
                          const subActive = filterCategoryId === sub._id;
                          const subCount = countsByCategory.get(sub._id) ?? 0;
                          return (
                            <button
                              key={sub._id}
                              type="button"
                              onClick={() => {
                                setFilterCategoryId(sub._id);
                                setBrandsPage(1);
                                setCreateBrandDraft((prev) =>
                                  prev.categoryIds.length === 0
                                    ? { ...prev, categoryIds: [sub._id] }
                                    : prev,
                                );
                              }}
                              className={`shrink-0 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                                subActive
                                  ? 'border-[#0049C9] bg-[#0049C9] text-white'
                                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                              }`}
                            >
                              ↳ {sub.name} ({subCount})
                            </button>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </div>

                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setBrandsPage(1);
                  }}
                  placeholder="Search brand name or slug..."
                  className="h-9 w-64 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs"
                />
              </div>

              {(() => {
                const pagedBrands = paginateSlice(brandsQuery.data ?? [], brandsPage, PAGE_SIZE);
                return (
                  <>
                    <DataTable
                      data={pagedBrands.pageItems}
                      loading={brandsQuery.isLoading}
                      keyExtractor={(b) => b._id}
                      emptyTitle="No brands found for this category"
                      emptyDescription="Create a brand above and assign it to one or more categories."
                      columns={[
                        {
                          key: 'brand',
                          header: 'Brand',
                          render: (b) => (
                            <div className="flex items-center gap-2.5">
                              {b.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={b.logoUrl}
                                  alt={b.name}
                                  className="h-8 w-8 rounded-md border border-[#E2E8F0] bg-white object-contain p-0.5"
                                />
                              ) : (
                                <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0049C9]">
                                  <Award className="h-4 w-4" />
                                </div>
                              )}
                              <div>
                                <p className="text-xs font-bold text-[#0F172A]">{b.name}</p>
                                <p className="font-mono text-[11px] text-[#64748B]">/{b.slug}</p>
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'categories',
                          header: 'Assigned Categories',
                          render: (b) => (
                            <div className="flex flex-wrap gap-1">
                              {(b.categoryIds ?? []).length === 0 ? (
                                <Badge tone="amber">Unassigned (Global)</Badge>
                              ) : (
                                (b.categoryIds ?? []).map((cid) => (
                                  <Badge key={cid} tone="blue">
                                    {categoryNameMap.get(cid) || cid.slice(-6)}
                                  </Badge>
                                ))
                              )}
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          header: 'Status',
                          render: (b) => (
                            <Badge tone={b.isActive !== false ? 'emerald' : 'neutral'}>
                              {b.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
                            </Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: 'Actions',
                          render: (b) => (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openBrandEditSheet(b)}
                              >
                                <Edit3 className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyId === b._id}
                                onClick={() => void handleToggleBrandActive(b)}
                              >
                                {b.isActive !== false ? 'Disable' : 'Enable'}
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                loading={busyId === b._id}
                                onClick={() => void handleDeleteBrand(b)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ),
                        },
                      ]}
                    />
                    <PaginationBar
                      page={pagedBrands.safePage}
                      totalPages={pagedBrands.totalPages}
                      total={pagedBrands.total}
                      limit={PAGE_SIZE}
                      loading={brandsQuery.isFetching}
                      onPageChange={setBrandsPage}
                      itemLabel="brands"
                    />
                  </>
                );
              })()}
            </CardBody>
          </Card>
        </>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Create Category or Subcategory"
              subtitle="Add root storefront categories or nest subcategories, and click Edit on any row to modify in the bottom sheet"
            />
            <CardBody>
              <form onSubmit={handleCreateCategorySubmit} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-3">
                  <Input
                    label="Category Name *"
                    required
                    value={createCategoryDraft.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateCategoryDraft((prev) => ({
                        ...prev,
                        name: val,
                        slug: prev.slugTouched ? prev.slug : slugifyCatalog(val),
                      }));
                    }}
                    placeholder="e.g. Smartphones, Audio, Sportswear"
                  />
                  <Input
                    label="Category Slug *"
                    required
                    value={createCategoryDraft.slug}
                    onChange={(e) => {
                      const val = slugifyCatalog(e.target.value);
                      setCreateCategoryDraft((prev) => ({
                        ...prev,
                        slug: val,
                        slugTouched: true,
                      }));
                    }}
                    placeholder="e.g. smartphones"
                  />
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                      Parent Category (Optional)
                    </label>
                    <select
                      value={createCategoryDraft.parentCategoryId}
                      onChange={(e) =>
                        setCreateCategoryDraft((prev) => ({
                          ...prev,
                          parentCategoryId: e.target.value,
                        }))
                      }
                      className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm text-[#0F172A]"
                    >
                      <option value="">Top-Level Root Category</option>
                      {rootCategories.map((root) => (
                        <option key={root._id} value={root._id}>
                          Subcategory under {root.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 items-end">
                  <ImageUploadField
                    label="Category Image / Icon"
                    value={createCategoryDraft.imageUrl}
                    onChange={(imageUrl) =>
                      setCreateCategoryDraft((prev) => ({ ...prev, imageUrl }))
                    }
                    subFolder="categories"
                    hint="Upload category image (PNG, JPG, WebP)"
                  />
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold cursor-pointer">
                      <span>Active</span>
                      <input
                        type="checkbox"
                        checked={createCategoryDraft.isActive}
                        onChange={(e) =>
                          setCreateCategoryDraft((prev) => ({
                            ...prev,
                            isActive: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#0049C9]"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold cursor-pointer">
                      <span>COD Allowed</span>
                      <input
                        type="checkbox"
                        checked={createCategoryDraft.codAllowed}
                        onChange={(e) =>
                          setCreateCategoryDraft((prev) => ({
                            ...prev,
                            codAllowed: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#0049C9]"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold cursor-pointer">
                      <span>License Req.</span>
                      <input
                        type="checkbox"
                        checked={createCategoryDraft.restrictedLicenseRequired}
                        onChange={(e) =>
                          setCreateCategoryDraft((prev) => ({
                            ...prev,
                            restrictedLicenseRequired: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#0049C9]"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button type="submit" loading={creatingCategory}>
                    <Plus className="h-3.5 w-3.5" /> Create Category
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="All Categories & Subcategories"
              subtitle="Click Edit on any category or subcategory to modify it in the locked bottom sheet modal"
            />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {(
                    [
                      { key: 'ALL', label: `All (${categories.length})` },
                      { key: 'ROOT', label: `Root Categories (${rootCategories.length})` },
                      {
                        key: 'SUB',
                        label: `Subcategories (${categories.length - rootCategories.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setCategoryFilterParent(tab.key);
                        setCategoriesPage(1);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        categoryFilterParent === tab.key
                          ? 'border-[#0049C9] bg-[#0049C9] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <input
                  value={categorySearch}
                  onChange={(e) => {
                    setCategorySearch(e.target.value);
                    setCategoriesPage(1);
                  }}
                  placeholder="Search category name or slug..."
                  className="h-9 w-64 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs"
                />
              </div>

              {(() => {
                const pagedCats = paginateSlice(filteredCategories, categoriesPage, PAGE_SIZE);
                return (
                  <>
                    <DataTable
                      data={pagedCats.pageItems}
                      loading={categoriesQuery.isLoading}
                      keyExtractor={(c) => c._id}
                      emptyTitle="No categories match this filter"
                      emptyDescription="Try clearing the search query or create a new category above."
                      columns={[
                        {
                          key: 'category',
                          header: 'Category',
                          render: (c) => (
                            <div className="flex items-center gap-2.5">
                              {c.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={c.imageUrl}
                                  alt={c.name}
                                  className="h-9 w-9 rounded-md border border-[#E2E8F0] bg-white object-cover"
                                />
                              ) : (
                                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0049C9]">
                                  <FolderTree className="h-4 w-4" />
                                </div>
                              )}
                              <div>
                                <p className="text-xs font-bold text-[#0F172A]">{c.name}</p>
                                <p className="font-mono text-[11px] text-[#64748B]">/{c.slug}</p>
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'hierarchy',
                          header: 'Hierarchy & Brands',
                          render: (c) => (
                            <div className="space-y-1">
                              {c.parentCategoryId ? (
                                <Badge tone="blue">
                                  Child of {categoryMap.get(c.parentCategoryId)?.name || 'Parent'}
                                </Badge>
                              ) : (
                                <Badge tone="neutral">Root Category</Badge>
                              )}
                              <p className="text-[11px] text-[#64748B]">
                                {countsByCategory.get(c._id) ?? 0} assigned brand(s)
                              </p>
                            </div>
                          ),
                        },
                        {
                          key: 'rules',
                          header: 'Order Rules',
                          render: (c) => (
                            <div className="flex flex-wrap gap-1">
                              <Badge tone={c.codAllowed !== false ? 'emerald' : 'amber'}>
                                {c.codAllowed !== false ? 'COD Eligible' : 'Prepaid Only'}
                              </Badge>
                              {c.restrictedLicenseRequired && (
                                <Badge tone="danger">License Req.</Badge>
                              )}
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          header: 'Status',
                          render: (c) => (
                            <Badge tone={c.isActive !== false ? 'emerald' : 'neutral'}>
                              {c.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
                            </Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: 'Actions',
                          render: (c) => (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openCategoryEditSheet(c)}
                              >
                                <Edit3 className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyId === c._id}
                                onClick={() => void handleToggleCategoryActive(c)}
                              >
                                {c.isActive !== false ? 'Disable' : 'Enable'}
                              </Button>
                            </div>
                          ),
                        },
                      ]}
                    />
                    <PaginationBar
                      page={pagedCats.safePage}
                      totalPages={pagedCats.totalPages}
                      total={pagedCats.total}
                      limit={PAGE_SIZE}
                      loading={categoriesQuery.isFetching}
                      onPageChange={setCategoriesPage}
                      itemLabel="categories"
                    />
                  </>
                );
              })()}
            </CardBody>
          </Card>
        </>
      )}

      {/* Locked Bottom Sheet Modal: Edit Brand */}
      <BottomSheetModal
        open={Boolean(editingBrand)}
        title={editingBrand ? `Edit Brand: ${editingBrand.name}` : 'Edit Brand'}
        subtitle="Update brand identity, category mappings, and logo. Click Save Changes or Discard to exit."
        saving={savingBrandEdit}
        onSave={handleSaveBrandEdit}
        onDiscard={discardBrandEditSheet}
      >
        <div className="space-y-4">
          {editBrandErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {editBrandErr}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Brand Name *"
              required
              value={editBrandDraft.name}
              onChange={(e) => {
                const val = e.target.value;
                setEditBrandDraft((prev) => ({
                  ...prev,
                  name: val,
                  slug: prev.slugTouched ? prev.slug : slugifyCatalog(val),
                }));
              }}
              placeholder="e.g. Sony, Samsung, Khaadi"
            />
            <Input
              label="Brand Slug *"
              required
              value={editBrandDraft.slug}
              onChange={(e) => {
                const val = slugifyCatalog(e.target.value);
                setEditBrandDraft((prev) => ({ ...prev, slug: val, slugTouched: true }));
              }}
              placeholder="e.g. sony-electronics"
            />
          </div>

          <BrandCategorySelector
            rootCategories={rootCategories}
            childrenByParent={childrenByParent}
            selectedCategoryIds={editBrandDraft.categoryIds}
            onToggleCategory={(categoryId) =>
              setEditBrandDraft((prev) => ({
                ...prev,
                categoryIds: prev.categoryIds.includes(categoryId)
                  ? prev.categoryIds.filter((id) => id !== categoryId)
                  : [...prev.categoryIds, categoryId],
              }))
            }
            onClearSelection={() =>
              setEditBrandDraft((prev) => ({ ...prev, categoryIds: [] }))
            }
          />

          <div className="grid gap-4 md:grid-cols-[1fr_1fr] items-end">
            <ImageUploadField
              label="Brand Logo Image"
              value={editBrandDraft.logoUrl}
              onChange={(logoUrl) => setEditBrandDraft((prev) => ({ ...prev, logoUrl }))}
              subFolder="brands"
              hint="Upload square PNG, JPG, or WebP logo file directly"
            />
            <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs font-semibold cursor-pointer">
              <span>Brand Active &amp; Visible to Sellers</span>
              <input
                type="checkbox"
                checked={editBrandDraft.isActive}
                onChange={(e) =>
                  setEditBrandDraft((prev) => ({ ...prev, isActive: e.target.checked }))
                }
                className="h-4 w-4 accent-[#0049C9]"
              />
            </label>
          </div>
        </div>
      </BottomSheetModal>

      {/* Locked Bottom Sheet Modal: Edit Category */}
      <BottomSheetModal
        open={Boolean(editingCategory)}
        title={editingCategory ? `Edit Category: ${editingCategory.name}` : 'Edit Category'}
        subtitle="Update category details, parent nesting, image, and COD/license settings. Click Save Changes or Discard to exit."
        saving={savingCategoryEdit}
        onSave={handleSaveCategoryEdit}
        onDiscard={discardCategoryEditSheet}
      >
        <div className="space-y-4">
          {editCategoryErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {editCategoryErr}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <Input
              label="Category Name *"
              required
              value={editCategoryDraft.name}
              onChange={(e) => {
                const val = e.target.value;
                setEditCategoryDraft((prev) => ({
                  ...prev,
                  name: val,
                  slug: prev.slugTouched ? prev.slug : slugifyCatalog(val),
                }));
              }}
              placeholder="e.g. Smartphones"
            />
            <Input
              label="Category Slug *"
              required
              value={editCategoryDraft.slug}
              onChange={(e) => {
                const val = slugifyCatalog(e.target.value);
                setEditCategoryDraft((prev) => ({ ...prev, slug: val, slugTouched: true }));
              }}
              placeholder="e.g. smartphones"
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Parent Category
              </label>
              <select
                value={editCategoryDraft.parentCategoryId}
                onChange={(e) =>
                  setEditCategoryDraft((prev) => ({
                    ...prev,
                    parentCategoryId: e.target.value,
                  }))
                }
                className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm text-[#0F172A]"
              >
                <option value="">Top-Level Root Category</option>
                {rootCategories
                  .filter((r) => r._id !== editingCategory?._id)
                  .map((root) => (
                    <option key={root._id} value={root._id}>
                      Subcategory under {root.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 items-end">
            <ImageUploadField
              label="Category Thumbnail / Image"
              value={editCategoryDraft.imageUrl}
              onChange={(imageUrl) => setEditCategoryDraft((prev) => ({ ...prev, imageUrl }))}
              subFolder="categories"
              hint="Upload PNG, JPG, or WebP category icon"
            />
            <div className="space-y-2">
              <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Category Active &amp; Visible on Storefront</span>
                <input
                  type="checkbox"
                  checked={editCategoryDraft.isActive}
                  onChange={(e) =>
                    setEditCategoryDraft((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Cash on Delivery (COD) Allowed</span>
                <input
                  type="checkbox"
                  checked={editCategoryDraft.codAllowed}
                  onChange={(e) =>
                    setEditCategoryDraft((prev) => ({ ...prev, codAllowed: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                <span>Restricted License Required</span>
                <input
                  type="checkbox"
                  checked={editCategoryDraft.restrictedLicenseRequired}
                  onChange={(e) =>
                    setEditCategoryDraft((prev) => ({
                      ...prev,
                      restrictedLicenseRequired: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#0049C9]"
                />
              </label>
            </div>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
}
