'use client';

import React, { useMemo, useState } from 'react';
import { Boxes, Edit3, History, Layers, Save, Search } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import {
  KpiMetricCard,
  SellerStatusBadge,
  buildSellerProductLookup,
  extractRtkError,
  formatDateTime,
} from '@/components/seller/SellerUiHelpers';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import {
  useAdjustInventoryMutation,
  useBulkAdjustInventoryMutation,
  useGetSellerInventoryHistoryQuery,
  useGetSellerInventoryQuery,
  useGetSellerProductsQuery,
  type SellerInventoryItem,
} from '@/store/sellerApi';

export default function SellerInventoryPage() {
  const [tab, setTab] = useState<'STOCK' | 'HISTORY'>('STOCK');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OOS'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingItem, setEditingItem] = useState<SellerInventoryItem | null>(null);
  const [newStockQty, setNewStockQty] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState('Warehouse cycle count replenishment');

  const [bulkMode, setBulkMode] = useState(false);
  const [bulkEdits, setBulkEdits] = useState<Record<string, number>>({});
  const [bulkReason, setBulkReason] = useState('Bulk stock adjustment');

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const inventoryQuery = useGetSellerInventoryQuery();
  const productsQuery = useGetSellerProductsQuery();
  const historyQuery = useGetSellerInventoryHistoryQuery(undefined, { skip: tab !== 'HISTORY' });
  const [adjustInventory, { isLoading: adjusting }] = useAdjustInventoryMutation();
  const [bulkAdjust, { isLoading: bulkSaving }] = useBulkAdjustInventoryMutation();

  const items = useMemo(() => inventoryQuery.data ?? [], [inventoryQuery.data]);
  const resolveProduct = useMemo(
    () => buildSellerProductLookup(productsQuery.data?.items ?? []),
    [productsQuery.data?.items],
  );

  const summary = useMemo(() => {
    let total = 0;
    let reserved = 0;
    let available = 0;
    let lowCount = 0;
    let oosCount = 0;
    for (const i of items) {
      total += i.stockQty;
      reserved += i.reservedQty;
      available += i.availableQty;
      if (i.availableQty <= 0) oosCount += 1;
      else if (i.availableQty <= i.lowStockThreshold) lowCount += 1;
    }
    return { total, reserved, available, lowCount, oosCount };
  }, [items]);

  const filteredItems = items.filter((i) => {
    if (stockFilter === 'OOS' && i.availableQty > 0) return false;
    if (stockFilter === 'LOW' && (i.availableQty <= 0 || i.availableQty > i.lowStockThreshold)) {
      return false;
    }
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const meta = resolveProduct({
        productId: i.productId,
        variantId: i.variantId,
        sku: i.sku,
      });
      const haystack = `${meta.productName} ${meta.variantLabel ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const handleSaveSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await adjustInventory({
        storeId: editingItem.storeId,
        variantId: editingItem.variantId,
        newStockQty: Number(newStockQty),
        reason: adjustReason.trim(),
      }).unwrap();
      const updatedMeta = resolveProduct({
        productId: editingItem.productId,
        variantId: editingItem.variantId,
        sku: editingItem.sku,
      });
      setEditingItem(null);
      setMsg(`${updatedMeta.productName} stock updated cleanly with audit log.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const handleSaveBulk = async () => {
    const updates = Object.entries(bulkEdits).map(([id, qty]) => {
      const inv = items.find((i) => i.id === id);
      return {
        storeId: inv!.storeId,
        variantId: inv!.variantId,
        newStockQty: Number(qty),
        reason: bulkReason.trim() || 'Bulk update',
      };
    });
    if (updates.length === 0) return;
    setErrMsg(null);
    try {
      const res = await bulkAdjust({ items: updates }).unwrap();
      setBulkMode(false);
      setBulkEdits({});
      setMsg(`Bulk adjusted ${res.updatedCount} inventory items atomically.`);
    } catch (err) {
      setErrMsg(extractRtkError(err));
    }
  };

  const editingMeta = editingItem
    ? resolveProduct({
        productId: editingItem.productId,
        variantId: editingItem.variantId,
        sku: editingItem.sku,
      })
    : null;

  return (
    <SellerPortalShell
      title="Inventory & Stock Audit Ledger"
      subtitle="PostgreSQL atomic stock quantities, reserved checkout holds, low-stock alerts, and audit movements"
      actions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={bulkMode ? 'accent' : 'outline'}
            onClick={() => setBulkMode((b) => !b)}
          >
            <Layers className="h-3.5 w-3.5" /> {bulkMode ? 'Cancel Bulk Edit' : 'Bulk Update Stock'}
          </Button>
          {bulkMode && (
            <Button size="sm" loading={bulkSaving} onClick={handleSaveBulk}>
              <Save className="h-3.5 w-3.5" /> Commit ({Object.keys(bulkEdits).length})
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {msg && (
          <div className="rounded-xl border border-[#BCE5DF] bg-[#EFFAF8] px-4 py-3 text-xs font-semibold text-[#0F766E]">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
            {errMsg}
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <KpiMetricCard label="Total Listed Items" value={items.length} tone="blue" />
          <KpiMetricCard label="Available Units" value={summary.available} tone="emerald" />
          <KpiMetricCard
            label="Reserved (Locked)"
            value={summary.reserved}
            subtext="Protected active orders"
            tone="blue"
          />
          <KpiMetricCard label="Low-Stock Alerts" value={summary.lowCount} tone="amber" />
          <KpiMetricCard label="Out of Stock" value={summary.oosCount} tone="danger" />
        </div>

        {/* View Tabs & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('STOCK')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer',
                tab === 'STOCK' ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              <Boxes className="h-3.5 w-3.5" /> Live Product Stock ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('HISTORY')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer',
                tab === 'HISTORY' ? 'bg-[#0049C9] text-white' : 'bg-[#F1F5F9] text-[#475569]',
              )}
            >
              <History className="h-3.5 w-3.5" /> Movement Audit History
            </button>
          </div>

          {tab === 'STOCK' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search product name..."
                  className="h-8 w-52 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-2.5 text-xs focus:border-[#0049C9] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex gap-1.5">
                {(['ALL', 'LOW', 'OOS'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStockFilter(f)}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer',
                      stockFilter === f
                        ? 'bg-[#00266B] text-[#FFEA05]'
                        : 'bg-[#F1F5F9] text-[#475569]',
                    )}
                  >
                    {f === 'ALL' ? 'All Products' : f === 'LOW' ? 'Low Stock' : 'Out of Stock'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {bulkMode && (
          <div className="rounded-xl border border-[#BED4FA] bg-[#E8F0FE]/60 p-4 flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-[#00266B]">Audit Reason for Bulk Update:</span>
            <input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              className="h-9 flex-1 min-w-[220px] rounded-lg border border-[#BED4FA] bg-white px-3 text-xs"
            />
          </div>
        )}

        {tab === 'STOCK' ? (
          filteredItems.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No inventory balances found"
              description="Inventory rows initialize automatically when you add products & variants."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Total Stock</th>
                      <th className="px-4 py-3">Reserved (Protected)</th>
                      <th className="px-4 py-3">Available</th>
                      <th className="px-4 py-3">Alert Threshold</th>
                      <th className="px-4 py-3">Health</th>
                      <th className="px-4 py-3">Updated</th>
                      <th className="px-4 py-3 text-right">Adjust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredItems.map((inv) => {
                      const productMeta = resolveProduct({
                        productId: inv.productId,
                        variantId: inv.variantId,
                        sku: inv.sku,
                      });
                      const status =
                        inv.availableQty <= 0
                          ? 'OUT OF STOCK'
                          : inv.availableQty <= inv.lowStockThreshold
                            ? 'LOW STOCK'
                            : 'HEALTHY';
                      return (
                        <tr key={inv.id} className="hover:bg-[#F8FAFC]/80">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {productMeta.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={productMeta.imageUrl}
                                  alt={productMeta.productName}
                                  className="h-10 w-10 shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]">
                                  <Boxes className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p
                                  title={productMeta.productName}
                                  className="max-w-[260px] truncate font-bold text-[#0F172A]"
                                >
                                  {productMeta.productName}
                                </p>
                                {productMeta.variantLabel && (
                                  <p className="text-[11px] text-[#64748B]">
                                    {productMeta.variantLabel}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-bold tabular-nums">
                            {bulkMode ? (
                              <input
                                type="number"
                                min={inv.reservedQty}
                                value={bulkEdits[inv.id] ?? inv.stockQty}
                                onChange={(e) =>
                                  setBulkEdits((prev) => ({
                                    ...prev,
                                    [inv.id]: Number(e.target.value),
                                  }))
                                }
                                className="h-8 w-24 rounded border border-[#0049C9] px-2 text-xs font-bold"
                              />
                            ) : (
                              inv.stockQty
                            )}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#0049C9] tabular-nums">
                            {inv.reservedQty}
                          </td>
                          <td className="px-4 py-3 font-extrabold text-[#0F766E] tabular-nums">
                            {inv.availableQty}
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">{inv.lowStockThreshold}</td>
                          <td className="px-4 py-3">
                            <Badge
                              tone={
                                status === 'HEALTHY'
                                  ? 'emerald'
                                  : status === 'LOW STOCK'
                                    ? 'amber'
                                    : 'danger'
                              }
                            >
                              {status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">
                            {formatDateTime(inv.updatedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingItem(inv);
                                setNewStockQty(inv.stockQty);
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Adjust
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Movement Type</th>
                    <th className="px-4 py-3">Delta</th>
                    <th className="px-4 py-3">Balance After</th>
                    <th className="px-4 py-3">Reserved After</th>
                    <th className="px-4 py-3">Note / Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(historyQuery.data?.movements ?? []).map((m) => {
                    const histMeta = m.inventory
                      ? resolveProduct({
                          productId: m.inventory.productId,
                          variantId: m.inventory.variantId,
                          sku: m.inventory.sku,
                        })
                      : null;
                    return (
                      <tr key={m.id} className="hover:bg-[#F8FAFC]/80">
                        <td className="px-4 py-2.5 text-[#64748B]">{formatDateTime(m.createdAt)}</td>
                        <td className="px-4 py-2.5">
                          {histMeta ? (
                            <div className="flex items-center gap-2.5">
                              {histMeta.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={histMeta.imageUrl}
                                  alt={histMeta.productName}
                                  className="h-8 w-8 shrink-0 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] object-cover"
                                />
                              ) : (
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]">
                                  <Boxes className="h-3.5 w-3.5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p
                                  title={histMeta.productName}
                                  className="max-w-[220px] truncate font-semibold text-[#0F172A]"
                                >
                                  {histMeta.productName}
                                </p>
                                {histMeta.variantLabel && (
                                  <p className="text-[11px] text-[#64748B]">
                                    {histMeta.variantLabel}
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#64748B]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <SellerStatusBadge status={m.movementType} />
                        </td>
                        <td
                          className={cn(
                            'px-4 py-2.5 font-extrabold tabular-nums',
                            m.delta >= 0 ? 'text-[#0F766E]' : 'text-[#B91C1C]',
                          )}
                        >
                          {m.delta >= 0 ? `+${m.delta}` : m.delta}
                        </td>
                        <td className="px-4 py-2.5 font-bold tabular-nums">{m.balanceAfter}</td>
                        <td className="px-4 py-2.5 text-[#475569] tabular-nums">
                          {m.reservedAfter}
                        </td>
                        <td className="px-4 py-2.5 text-[#475569]">{m.note || m.referenceId || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={`Adjust Stock · ${editingMeta?.productName || ''}`}
      >
        {editingItem && (
          <form onSubmit={handleSaveSingle} className="space-y-4">
            <div className="rounded-xl bg-[#F8FAFC] p-3 text-xs space-y-2">
              {editingMeta && (
                <div className="flex items-center gap-3 pb-2 border-b border-[#E2E8F0]">
                  {editingMeta.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={editingMeta.imageUrl}
                      alt={editingMeta.productName}
                      className="h-10 w-10 shrink-0 rounded-lg border border-[#E2E8F0] bg-white object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#94A3B8]">
                      <Boxes className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#0F172A]">{editingMeta.productName}</p>
                    {editingMeta.variantLabel && (
                      <p className="text-[11px] text-[#64748B]">{editingMeta.variantLabel}</p>
                    )}
                  </div>
                </div>
              )}
              <p>
                Current Total: <strong>{editingItem.stockQty}</strong> · Reserved (Locked):{' '}
                <strong className="text-[#0049C9]">{editingItem.reservedQty}</strong>
              </p>
              <p className="text-[11px] text-[#64748B]">
                Total stock cannot be set below {editingItem.reservedQty} active customer reservations.
              </p>
            </div>
            <Input
              label="New Total Stock Qty"
              type="number"
              min={editingItem.reservedQty}
              required
              value={newStockQty}
              onChange={(e) => setNewStockQty(Number(e.target.value))}
            />
            <Input
              label="Audit Reason *"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
            />
            <Button type="submit" fullWidth loading={adjusting}>
              Save Stock Adjustment
            </Button>
          </form>
        )}
      </Modal>
    </SellerPortalShell>
  );
}
