'use client';

import React from 'react';
import { Heart, Trash2 } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useWishlist } from '@/lib/wishlist';

function WishlistPageContent() {
  const { user } = useAppContext();
  const { items, clearWishlist } = useWishlist(Boolean(user));

  return (
    <div className="bg-[#FFFFFF]">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0B235B]">Saved Wishlist</h1>
            <p className="text-xs text-[#64748B]">
              Keep track of your favorite Nepal marketplace finds ({items.length} saved)
            </p>
          </div>
          {items.length > 0 && (
            <Button variant="outline" size="sm" onClick={clearWishlist}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear Wishlist
            </Button>
          )}
        </div>

        {items.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="Your wishlist is empty"
            description="Tap the heart icon on any product card to save it here for quick shopping."
            actionLabel="Explore Marketplace"
            actionHref="/products"
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function WishlistPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <WishlistPageContent />
    </RoleRouteGuard>
  );
}
