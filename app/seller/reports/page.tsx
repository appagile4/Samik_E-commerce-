'use client';

import React from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { downloadCsv, formatShortDate } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import {
  useGetSellerFinanceSummaryQuery,
  useGetSellerInventoryQuery,
  useGetSellerOrdersQuery,
  useGetSellerProductsQuery,
} from '@/store/sellerApi';

export default function SellerReportsPage() {
  const ordersQuery = useGetSellerOrdersQuery();
  const productsQuery = useGetSellerProductsQuery();
  const inventoryQuery = useGetSellerInventoryQuery();
  const financeQuery = useGetSellerFinanceSummaryQuery();

  const orders = ordersQuery.data ?? [];
  const products = productsQuery.data?.items ?? [];
  const inventory = inventoryQuery.data ?? [];
  const settlements = financeQuery.data?.wallet.settlements ?? [];
  const ledger = financeQuery.data?.wallet.ledgerEntries ?? [];

  const exportSalesCsv = () => {
    downloadCsv(
      `samik-seller-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Suborder Number',
        'Order Number',
        'Status',
        'Payment Method',
        'Payment Status',
        'Subtotal NPR',
        'Commission NPR',
        'Net Payable NPR',
        'Created At',
      ],
      orders.map((o) => [
        o.suborderNumber,
        o.order?.orderNumber || '',
        o.status,
        o.order?.paymentMethod || '',
        o.order?.paymentStatus || '',
        o.subtotalAmount,
        o.commissionAmount,
        o.vendorNetPayable,
        formatShortDate(o.createdAt),
      ]),
    );
  };

  const exportProductsCsv = () => {
    downloadCsv(
      `samik-seller-catalog-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Product ID', 'Name', 'SKU', 'Base Price NPR', 'Discount Price NPR', 'Approval', 'Active'],
      products.map((p) => [
        p._id,
        p.name,
        p.sku,
        p.basePrice,
        p.discountPrice ?? '',
        p.approvalStatus,
        p.isPublished && p.vendorActive ? 'ACTIVE' : 'INACTIVE',
      ]),
    );
  };

  const exportInventoryCsv = () => {
    downloadCsv(
      `samik-seller-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ['SKU', 'Product ID', 'Total Stock', 'Reserved', 'Available', 'Low Stock Threshold'],
      inventory.map((i) => [
        i.sku,
        i.productId,
        i.stockQty,
        i.reservedQty,
        i.availableQty,
        i.lowStockThreshold,
      ]),
    );
  };

  const exportSettlementCsv = () => {
    downloadCsv(
      `samik-seller-settlements-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Suborder',
        'Gross NPR',
        'Commission NPR',
        'Gateway Fee NPR',
        'Refund Adj NPR',
        'Net NPR',
        'Status',
        'Released Date',
      ],
      settlements.map((s) => [
        s.suborder?.suborderNumber || s.suborderId,
        s.grossAmount,
        s.commissionAmount,
        s.gatewayFeeAmount,
        s.refundAdjAmount,
        s.netAmount,
        s.status,
        formatShortDate(s.releasedAt),
      ]),
    );
  };

  const reportCards = [
    {
      title: 'Sales & Suborders Report',
      description: 'Order-level revenue, commission deductions, payment statuses, and net seller payables.',
      count: `${orders.length} records ready`,
      onExport: exportSalesCsv,
    },
    {
      title: 'Product Catalog & Pricing Report',
      description: 'Complete SKU list, MRP, discount prices, moderation state, and storefront publish visibility.',
      count: `${products.length} products ready`,
      onExport: exportProductsCsv,
    },
    {
      title: 'Inventory Stock Snapshot Report',
      description: 'Available vs reserved stock per SKU along with reorder alert thresholds.',
      count: `${inventory.length} SKU balances ready`,
      onExport: exportInventoryCsv,
    },
    {
      title: 'Tax, Commission & Settlements Report',
      description: `Reconciled payouts (${settlements.length} settlements · ${ledger.length} ledger postings) for accounting.`,
      count: `${settlements.length} settlements ready`,
      onExport: exportSettlementCsv,
    },
  ];

  return (
    <SellerPortalShell
      title="Downloadable Business & Tax Reports"
      subtitle="Export real PostgreSQL and catalog reports directly to CSV spreadsheets"
    >
      <div className="grid gap-4 md:grid-cols-2">
        {reportCards.map((card) => (
          <div
            key={card.title}
            className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#0049C9]">
                  <FileSpreadsheet className="h-5 w-5" />
                </span>
                <span className="text-xs font-bold text-[#0F766E]">{card.count}</span>
              </div>
              <h2 className="mt-3 text-sm font-extrabold text-[#0F172A]">{card.title}</h2>
              <p className="mt-1 text-xs text-[#64748B] leading-relaxed">{card.description}</p>
            </div>
            <div className="mt-5">
              <Button fullWidth variant="outline" onClick={card.onExport}>
                <Download className="h-4 w-4" /> Download CSV Report
              </Button>
            </div>
          </div>
        ))}
      </div>
    </SellerPortalShell>
  );
}
