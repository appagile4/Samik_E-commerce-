'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  PackageCheck,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  SellerStatusBadge,
  downloadCsv,
  extractRtkError,
  formatShortDate,
} from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn, formatNpr } from '@/lib/utils';
import {
  useDeleteProductMutation,
  useDuplicateProductMutation,
  useGetCategoriesPublicQuery,
  useGetSellerInventoryQuery,
  useGetSellerProductsQuery,
  useUpdateProductMutation,
} from '@/store/sellerApi';

const STATUS_TABS = ['ALL', 'APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED'] as const;

export default function SellerProductsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const productsQuery = useGetSellerProductsQuery({
    approvalStatus: statusFilter,
    search: searchTerm.trim() || undefined,
  });
  const categoriesQuery = useGetCategoriesPublicQuery();
  const inventoryQuery = useGetSellerInventoryQuery();

  const [updateProduct] = useUpdateProductMutation();
  const [duplicateProduct] = useDuplicateProductMutation();
  const [deleteProduct] = useDeleteProductMutation();

  const categoryMap = useMemo(
    () => new Map((categoriesQuery.data ?? []).map((c) => [c._id, c.name])),
    [categoriesQuery.data],
  );

  const stockByProductId = useMemo(() => {
    const map = new Map<string, { available: number; reserved: number; total: number }>();
    for (const inv of inventoryQuery.data ?? []) {
      const prev = map.get(inv.productId) ?? { available: 0, reserved: 0, total: 0 };
      prev.available += inv.availableQty;
      prev.reserved += inv.reservedQty;
      prev.total += inv.stockQty;
      map.set(inv.productId, prev);
    }
    return map;
  }, [inventoryQuery.data]);

  const items = productsQuery.data?.items ?? [];
  const counts = productsQuery.data?.countsByStatus ?? {};

  const handleToggleActive = async (productId: string, nextActive: boolean) => {
    setErrMsg(null);
    setBannerMsg(null);
    try {
      await updateProduct({
        productId,
        data: { vendorActive: nextActive, isPublished: nextActive },
      }).unwrap();
      setBannerMsg(`Product ${nextActive ? 'activated' : 'paused'} successfully.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleDuplicate = async (productId: string) => {
    setErrMsg(null);
    setBannerMsg(null);
    try {
      await duplicateProduct(productId).unwrap();
      setBannerMsg('Product duplicated as unpublished copy for review.');
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleDelete = async (productId: string, name: string) => {
    if (!window.confirm(`Delete or archive "${name}"?`)) return;
    setErrMsg(null);
    setBannerMsg(null);
    try {
      const res = await deleteProduct(productId).unwrap();
      setBannerMsg(
        res.archived
          ? 'Approved product archived (unpublished from storefront).'
          : 'Product draft deleted cleanly.',
      );
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleBulkToggle = async (nextActive: boolean) => {
    if (selectedIds.length === 0) return;
    setErrMsg(null);
    try {
      await Promise.all(
        selectedIds.map((id) =>
          updateProduct({ productId: id, data: { vendorActive: nextActive } }).unwrap(),
        ),
      );
      setBannerMsg(`${selectedIds.length} products ${nextActive ? 'activated' : 'paused'}.`);
      setSelectedIds([]);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `samik-seller-products-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Product ID',
        'Name',
        'SKU',
        'Category',
        'MRP (NPR)',
        'Selling Price (NPR)',
        'Available Stock',
        'Reserved Stock',
        'Approval Status',
        'Storefront Visibility',
        'Created Date',
      ],
      items.map((p) => {
        const stock = stockByProductId.get(p._id) ?? { available: 0, reserved: 0, total: 0 };
        return [
          p._id,
          p.name,
          p.sku,
          categoryMap.get(p.categoryId) || p.categoryId,
          p.basePrice,
          p.discountPrice ?? p.basePrice,
          stock.available,
          stock.reserved,
          p.approvalStatus,
          p.vendorActive && p.isPublished ? 'ACTIVE' : 'INACTIVE',
          formatShortDate(p.createdAt),
        ];
      }),
    );
  };

  const allSelected = items.length > 0 && selectedIds.length === items.length;

  return (
    <SellerPortalShell
      title="Product Catalog Management"
      subtitle="Create listings, manage multi-variant pricing, monitor admin moderation, and export catalog data"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Link href="/seller/products/add">
            <Button size="sm">
              <Plus className="h-3.5 w-3.5" /> New Product
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        {bannerMsg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {bannerMsg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errMsg}
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((tab) => {
              const count =
                tab === 'ALL'
                  ? Object.values(counts).reduce((a, b) => a + b, 0)
                  : (counts[tab] ?? 0);
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                    statusFilter === tab
                      ? 'bg-[#0049C9] text-white'
                      : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E8F0FE]',
                  )}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => handleBulkToggle(true)}>
                  Activate ({selectedIds.length})
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleBulkToggle(false)}>
                  Pause ({selectedIds.length})
                </Button>
              </div>
            )}
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3">
              <Search className="h-3.5 w-3.5 text-[#64748B]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title or SKU..."
                className="h-9 w-48 bg-transparent px-2 text-xs focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        {productsQuery.isLoading ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No seller products match your filter"
            description="Create a product using the 8-step catalog wizard and submit it for platform moderation."
            actionLabel="Create First Product"
            actionHref="/seller/products/add"
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? items.map((i) => i._id) : [])
                        }
                        aria-label="Select all products"
                      />
                    </th>
                    <th className="px-4 py-3">Product & SKU</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Selling / MRP</th>
                    <th className="px-4 py-3">Available / Reserved</th>
                    <th className="px-4 py-3">Moderation & Active</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {items.map((p) => {
                    const stock = stockByProductId.get(p._id) ?? {
                      available: 0,
                      reserved: 0,
                      total: 0,
                    };
                    const selling = p.discountPrice ?? p.basePrice;
                    const checked = selectedIds.includes(p._id);
                    return (
                      <tr key={p._id} className="hover:bg-[#F8FAFC]/80">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, p._id]
                                  : prev.filter((id) => id !== p._id),
                              )
                            }
                            aria-label={`Select ${p.name}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.mainImageUrl}
                              alt={p.name}
                              className="h-10 w-10 rounded-lg border border-[#E2E8F0] object-cover bg-[#F8FAFC]"
                            />
                            <div className="min-w-0">
                              <p className="max-w-[220px] truncate font-bold text-[#0F172A]">
                                {p.name}
                              </p>
                              <p className="font-mono text-[11px] text-[#64748B]">
                                {p.sku} · {(p.variants ?? []).length} variants
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#475569]">
                          {categoryMap.get(p.categoryId) || p.categoryId}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <p className="font-bold text-[#0F172A]">{formatNpr(selling)}</p>
                          {p.discountPrice && (
                            <p className="text-[11px] text-[#94A3B8] line-through">
                              {formatNpr(p.basePrice)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <p
                            className={cn(
                              'font-bold',
                              stock.available <= 0 ? 'text-[#B91C1C]' : 'text-[#0F766E]',
                            )}
                          >
                            {stock.available} avail
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {stock.reserved} reserved
                          </p>
                        </td>
                        <td className="px-4 py-3 space-y-1">
                          <div>
                            <SellerStatusBadge status={p.approvalStatus} />
                          </div>
                          <div>
                            <SellerStatusBadge
                              status={p.vendorActive && p.isPublished ? 'ACTIVE' : 'INACTIVE'}
                            />
                          </div>
                          {p.moderationReason && (
                            <p className="max-w-[160px] text-[10px] text-[#B91C1C]">
                              {p.moderationReason}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {formatShortDate(p.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/seller/products/edit/${p._id}`}
                              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0049C9] hover:bg-[#E8F0FE]"
                              title="Edit Product"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(p._id, !p.vendorActive)}
                              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                              title={p.vendorActive ? 'Deactivate' : 'Activate'}
                            >
                              {p.vendorActive ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(p._id)}
                              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                              title="Duplicate"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <Link
                              href="/seller/inventory"
                              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#0F766E] hover:bg-[#EFFAF8]"
                              title="Update Stock"
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                            </Link>
                            {p.approvalStatus === 'APPROVED' && (
                              <Link
                                href={`/seller/banners?productId=${p._id}`}
                                className="rounded-lg border border-[#FDE047] bg-[#FEFCE8] p-1.5 text-[#92400E] hover:bg-[#FEF08A]"
                                title="Feature in Top / Deals Banner"
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDelete(p._id, p.name)}
                              className="rounded-lg border border-[#FECACA] p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                              title="Delete Draft / Archive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SellerPortalShell>
  );
}
