'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ShoppingBag, Store, Trash2 } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import type { CartResponse } from '@/lib/types';
import { formatNpr } from '@/lib/utils';

function CartPageContent() {
  const { user } = useAppContext();
  const queryClient = useQueryClient();

  const cartQuery = useQuery({
    queryKey: ['cart', user?.id],
    queryFn: () => apiRequest<CartResponse>('/cart'),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          icon={ShoppingBag}
          title="Sign in to view your cart"
          description="Your multi-vendor cart syncs securely across devices once signed in."
          actionLabel="Go to Sign In"
          actionHref="/auth"
        />
      </div>
    );
  }

  const groups = cartQuery.data?.vendorGroups ?? [];
  const subtotal = groups.reduce(
    (sum, g) => sum + g.items.reduce((s, i) => s + i.unitSellingPrice * i.quantity, 0),
    0,
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h1 className="text-2xl font-bold">Shopping Cart</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Items are automatically grouped by independent vendor & fulfilment store
          </p>
        </div>
        {groups.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await apiRequest('/cart', { method: 'DELETE' });
              await queryClient.invalidateQueries({ queryKey: ['cart'] });
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cart
          </Button>
        )}
      </div>

      {cartQuery.isLoading ? (
        <Skeleton className="h-56 w-full" />
      ) : cartQuery.isError ? (
        <ErrorState
          title="Could not load cart"
          message={(cartQuery.error as Error).message}
          onRetry={() => void cartQuery.refetch()}
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your shopping cart is empty"
          description="Add products from one or multiple verified Nepali stores and check out together."
          actionLabel="Browse Marketplace"
          actionHref="/products"
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            {groups.map((group) => (
              <Card key={`${group.vendorId}:${group.storeId}`}>
                <CardHeader
                  title={`Fulfilment Store: ${group.storeId}`}
                  subtitle={`Vendor ID: ${group.vendorId}`}
                  action={
                    <Badge tone="neutral">
                      <Store className="h-3 w-3" />
                      {group.items.length} item(s)
                    </Badge>
                  }
                />
                <CardBody className="divide-y divide-[var(--border-hairline)] p-0">
                  {group.items.map((item) => (
                    <div
                      key={`${item.variantId}-${item.sku}`}
                      className="flex items-center justify-between gap-4 px-5 py-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink-primary)]">
                          {item.productTitle}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {item.variantLabel} · SKU {item.sku} · Qty {item.quantity}
                        </p>
                      </div>
                      <span className="text-sm font-bold tabular-nums">
                        {formatNpr(item.unitSellingPrice * item.quantity)}
                      </span>
                    </div>
                  ))}
                </CardBody>
              </Card>
            ))}
          </div>

          <Card className="h-fit">
            <CardHeader title="Cart Summary" subtitle="Final fees & COD evaluated at checkout" />
            <CardBody className="space-y-4">
              <div className="flex justify-between text-sm">
                <span className="text-[var(--ink-secondary)]">Estimated Product Subtotal</span>
                <span className="font-bold tabular-nums">{formatNpr(subtotal)}</span>
              </div>
              <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                <span>Fulfilment Shipments</span>
                <span>{groups.length} vendor suborder(s)</span>
              </div>
              <Link href="/checkout" className="block pt-2">
                <Button variant="accent" fullWidth size="lg">
                  Proceed to Checkout
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function CartPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <CartPageContent />
    </RoleRouteGuard>
  );
}
