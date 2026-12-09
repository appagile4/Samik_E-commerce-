'use client';

import React from 'react';
import { Award, FolderTree, ShieldAlert } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { Badge } from '@/components/ui/Badge';
import {
  useGetBrandsPublicQuery,
  useGetCategoriesPublicQuery,
  useGetSellerDashboardQuery,
} from '@/store/sellerApi';

export default function SellerCategoriesPage() {
  const categoriesQuery = useGetCategoriesPublicQuery();
  const brandsQuery = useGetBrandsPublicQuery();
  const dashboardQuery = useGetSellerDashboardQuery();

  const approvedCats = dashboardQuery.data?.vendor?.approvedCategories ?? [];
  const categories = categoriesQuery.data ?? [];
  const brands = brandsQuery.data ?? [];
  const categoryMap = new Map(categories.map((c) => [c._id, c]));
  const rootCategories = categories.filter((c) => !c.parentCategoryId);
  const childrenByParent = new Map<string, typeof categories>();
  for (const c of categories) {
    if (c.parentCategoryId) {
      const list = childrenByParent.get(c.parentCategoryId) ?? [];
      list.push(c);
      childrenByParent.set(c.parentCategoryId, list);
    }
  }

  return (
    <SellerPortalShell
      title="Marketplace Categories & Brands"
      subtitle="Approved selling categories on your seller account plus platform category tax/COD rules"
    >
      <div className="space-y-6">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="text-sm font-extrabold text-[#0F172A]">Your Approved Categories</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {approvedCats.length === 0 ? (
              <p className="text-xs text-[#64748B]">General marketplace selling enabled.</p>
            ) : (
              approvedCats.map((cat) => (
                <Badge key={cat} tone="blue">
                  {cat}
                </Badge>
              ))
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
              <FolderTree className="h-4.5 w-4.5 text-[#0049C9]" /> Active Catalog Categories (
              {categories.length})
            </h2>
            <div className="space-y-2.5">
              {rootCategories.map((cat) => {
                const subcats = childrenByParent.get(cat._id) ?? [];
                return (
                  <div key={cat._id} className="space-y-1.5">
                    <div className="flex items-center justify-between rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
                      <div>
                        <p className="font-bold text-[#0F172A]">{cat.name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">/{cat.slug}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {cat.restrictedLicenseRequired && (
                          <Badge tone="amber">
                            <ShieldAlert className="h-3 w-3" /> License Req
                          </Badge>
                        )}
                        <Badge tone={cat.codAllowed ? 'emerald' : 'neutral'}>
                          {cat.codAllowed ? 'COD Allowed' : 'Prepaid Only'}
                        </Badge>
                      </div>
                    </div>
                    {subcats.length > 0 && (
                      <div className="ml-4 space-y-1">
                        {subcats.map((sub) => (
                          <div
                            key={sub._id}
                            className="flex items-center justify-between rounded-lg border border-[#F1F5F9] bg-white px-3 py-1.5 text-[11px]"
                          >
                            <span className="font-semibold text-[#334155]">↳ {sub.name}</span>
                            <span className="font-mono text-[10px] text-[#94A3B8]">/{sub.slug}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
              <Award className="h-4.5 w-4.5 text-[#0049C9]" /> Registered Marketplace Brands (
              {brands.length})
            </h2>
            {brands.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No restricted platform brand catalog configured — you may enter custom brand specifications inside Product Attributes.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {brands.map((b) => {
                  const assignedNames = (b.categoryIds ?? [])
                    .map((cid) => {
                      const cat = categoryMap.get(cid);
                      if (!cat) return null;
                      const parent = cat.parentCategoryId ? categoryMap.get(cat.parentCategoryId) : null;
                      return parent ? `${parent.name} › ${cat.name}` : cat.name;
                    })
                    .filter((v): v is string => Boolean(v));
                  return (
                    <div
                      key={b._id}
                      className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] px-3.5 py-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center gap-2.5">
                        {b.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={b.logoUrl}
                            alt={b.name}
                            className="h-7 w-7 rounded-md border border-[#E2E8F0] bg-white object-contain p-0.5"
                          />
                        ) : null}
                        <div>
                          <p className="font-bold text-[#0F172A]">{b.name}</p>
                          <p className="font-mono text-[11px] text-[#64748B]">/{b.slug}</p>
                        </div>
                      </div>
                      {assignedNames.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {assignedNames.map((catName) => (
                            <Badge key={catName} tone="blue">
                              {catName}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </SellerPortalShell>
  );
}
