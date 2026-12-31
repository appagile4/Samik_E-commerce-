'use client';

import React, { Suspense, use, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ImageUploadField } from '@/components/ui/ImageUploadField';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { ProductItem, ProductVariantItem } from '@/lib/types';
import { isCustomerRole } from '@/lib/rbac';
import { formatNpr, nearbyQuery } from '@/lib/utils';

function ProductDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, deliveryZone } = useAppContext();

  const near = nearbyQuery(deliveryZone);

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Review composer & delete state
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['product-detail', id, near],
    queryFn: () =>
      apiRequest<{
        product: ProductItem;
        variants: ProductVariantItem[];
        deliverable?: boolean;
      }>(
        `/products/public/${id}?${near}`,
        { skipAuth: true },
      ),
  });

  const reviewsQuery = useQuery({
    queryKey: ['product-reviews', id],
    queryFn: () =>
      apiRequest<
        Array<{
          _id: string;
          productId: string;
          customerId: string;
          customerName?: string | null;
          rating: number;
          comment: string;
          imageUrls?: string[];
          verifiedPurchase?: boolean;
          vendorReply?: string | null;
          createdAt: string;
        }>
      >(`/reviews/public/product/${id}`, { skipAuth: true }),
  });

  const isAdminRole = Boolean(
    user &&
      [
        'SUPER_ADMIN',
        'OPERATIONS_ADMIN',
        'PRODUCT_MODERATION_ADMIN',
        'SUPPORT_MANAGER',
        'SUPPORT_AGENT',
        'MARKETING_ADMIN',
      ].includes(user.role),
  );

  const myExistingReview = useMemo(
    () => (user ? (reviewsQuery.data ?? []).find((r) => r.customerId === user.id) : undefined),
    [reviewsQuery.data, user],
  );

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    if (!user) {
      router.push('/auth');
      return;
    }
    if (reviewComment.trim().length < 3) {
      setReviewFeedback({ type: 'err', text: 'Please write at least 3 characters for your review.' });
      return;
    }
    setSubmittingReview(true);
    setReviewFeedback(null);
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          productId: product._id,
          vendorId: product.vendorId,
          rating: reviewRating,
          comment: reviewComment.trim(),
          imageUrls: reviewImages,
        }),
      });
      setReviewRating(5);
      setReviewComment('');
      setReviewImages([]);
      setReviewFormOpen(false);
      setReviewFeedback({ type: 'ok', text: 'Thank you! Your review has been published.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['product-reviews', id] }),
        queryClient.invalidateQueries({ queryKey: ['product-detail', id] }),
      ]);
    } catch (err) {
      setReviewFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to submit review right now.',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Delete this review permanently? This cannot be undone.')
    ) {
      return;
    }
    setDeletingReviewId(reviewId);
    setReviewFeedback(null);
    try {
      await apiRequest(`/reviews/${reviewId}`, { method: 'DELETE' });
      setReviewFeedback({ type: 'ok', text: 'Review deleted.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['product-reviews', id] }),
        queryClient.invalidateQueries({ queryKey: ['product-detail', id] }),
      ]);
    } catch (err) {
      setReviewFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to delete review.',
      });
    } finally {
      setDeletingReviewId(null);
    }
  };

  const product = detailQuery.data?.product;
  const variants = useMemo(() => detailQuery.data?.variants ?? [], [detailQuery.data]);
  const selectedVariant = useMemo(() => {
    if (variants.length === 0) return null;
    return variants.find((v) => v._id === selectedVariantId) ?? variants[0];
  }, [variants, selectedVariantId]);

  const galleryImages = useMemo(() => {
    if (selectedVariant?.images && selectedVariant.images.length > 0) {
      return selectedVariant.images;
    }
    if (!product) return [];
    return [product.mainImageUrl, ...(product.galleryImageUrls ?? [])].filter(Boolean);
  }, [product, selectedVariant]);

  const activePrice =
    selectedVariant?.discountPrice ??
    selectedVariant?.sellingPrice ??
    product?.discountPrice ??
    product?.basePrice ??
    0;

  const originalPrice = selectedVariant?.originalPrice ?? product?.basePrice ?? 0;

  const tooFar = detailQuery.data?.deliverable === false;

  const handleAddToCart = async () => {
    if (!product) return;
    if (!user) {
      router.push('/auth');
      return;
    }
    if (!isCustomerRole(user.role)) {
      setFeedback({ type: 'err', text: 'Please sign in with a customer account to shop.' });
      return;
    }
    setAdding(true);
    setFeedback(null);
    try {
      await apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({
          productId: product._id,
          variantId: selectedVariant?._id || product._id,
          vendorId: product.vendorId,
          storeId: product.storeId,
          categoryId: product.categoryId,
          productTitle: product.name,
          variantLabel: selectedVariant?.variantName || 'Standard',
          sku: selectedVariant?.sku || product.sku,
          quantity: qty,
          unitMrp: originalPrice,
          unitSellingPrice: activePrice,
          storeLat: deliveryZone.lat,
          storeLng: deliveryZone.lng,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['cart'] });
      setFeedback({ type: 'ok', text: 'Added to your multi-vendor cart.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to add to cart',
      });
    } finally {
      setAdding(false);
    }
  };

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full" />
        <div className="space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (detailQuery.isError || !product) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ErrorState
          title="Product unavailable"
          message={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : 'This product could not be found.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-10">
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Image Gallery */}
        <div className="space-y-3">
          <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-white aspect-square">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={galleryImages[activeImageIndex] || product.mainImageUrl}
              alt={product.name}
              className="h-full w-full object-cover"
            />
          </div>
          {galleryImages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {galleryImages.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-md border-2 ${
                    activeImageIndex === idx
                      ? 'border-[var(--brand-crimson)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt="Thumbnail" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info + Dynamic Variant Picker */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone="emerald">Approved Listing</Badge>
              <span className="font-mono text-xs text-[var(--ink-muted)]">
                SKU: {selectedVariant?.sku || product.sku}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-[var(--ink-primary)] sm:text-3xl">
              {product.name}
            </h1>
            <div className="mt-2 flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Star className="h-4 w-4 fill-[#d97706] text-[#d97706]" />
                {(product.ratingAvg ?? 0).toFixed(1)} Rating
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-white p-4">
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-extrabold tabular-nums text-[var(--ink-primary)]">
                {formatNpr(activePrice)}
              </span>
              {originalPrice > activePrice && (
                <span className="text-sm line-through tabular-nums text-[var(--ink-muted)]">
                  {formatNpr(originalPrice)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Selected delivery zone: <strong>{deliveryZone.name}</strong> · Final COD eligibility
              checked at checkout
            </p>
            {tooFar && (
              <p role="alert" className="mt-2 text-sm font-semibold text-[#b91c1c]">
                This shop does not deliver to {deliveryZone.name}. Change your area at the top of the
                page if you live near the shop.
              </p>
            )}
          </div>

          {/* Dynamic Configurable Variants */}
          {variants.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Select Variant
              </p>
              <div className="flex flex-wrap gap-2">
                {variants.map((variant) => {
                  const isSelected = selectedVariant?._id === variant._id;
                  const attrs = Object.entries(variant.attributes || {})
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ');
                  return (
                    <button
                      key={variant._id}
                      type="button"
                      disabled={!variant.isAvailable}
                      onClick={() => {
                        setSelectedVariantId(variant._id);
                        setActiveImageIndex(0);
                      }}
                      className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'border-[var(--brand-crimson)] bg-[var(--brand-crimson-soft)] text-[var(--brand-crimson)]'
                          : 'border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:bg-[var(--surface-muted)]'
                      } disabled:opacity-40`}
                    >
                      <span className="block font-semibold">{variant.variantName}</span>
                      {attrs && <span className="block text-[11px] opacity-80">{attrs}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity + CTA */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-md border border-[var(--border-hairline)] bg-white">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="px-3 py-2 text-sm font-bold"
              >
                -
              </button>
              <span className="px-3 py-2 text-sm font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => q + 1)}
                className="px-3 py-2 text-sm font-bold"
              >
                +
              </button>
            </div>

            <Button
              variant="accent"
              size="lg"
              loading={adding}
              disabled={tooFar}
              onClick={() => void handleAddToCart()}
            >
              <ShoppingBag className="h-4 w-4" />
              Add to Cart
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={async () => {
                if (!user) return router.push('/auth');
                if (!isCustomerRole(user.role)) {
                  setFeedback({
                    type: 'err',
                    text: 'Please sign in with a customer account to save items.',
                  });
                  return;
                }
                try {
                  await apiRequest('/wishlist/items', {
                    method: 'POST',
                    body: JSON.stringify({
                      productId: product._id,
                      variantId: selectedVariant?._id,
                    }),
                  });
                  await queryClient.invalidateQueries({ queryKey: ['customer-wishlist'] });
                  setFeedback({ type: 'ok', text: 'Saved to Wishlist.' });
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof ApiClientError ? err.message : 'Unable to save this item',
                  });
                }
              }}
            >
              <Heart className="h-4 w-4" />
              Save
            </Button>
          </div>

          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'border-[#bce5df] bg-[var(--trust-emerald-soft)] text-[var(--trust-emerald)]'
                  : 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="grid gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-white p-4 text-xs text-[var(--ink-secondary)]">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[var(--brand-crimson)]" />
              <span>COD available up to NPR 5,000 within 10 km road distance; prepaid always open.</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--trust-emerald)]" />
              <span>Payments protected via eSewa, Khalti, Fonepay & verified vendor settlements.</span>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[var(--ink-primary)]">Description</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {product.description}
            </p>
          </div>
        </div>
      </div>

      {/* Specifications & Reviews */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardBody>
            <h3 className="mb-3 text-base font-bold">Specifications</h3>
            {product.specifications && Object.keys(product.specifications).length > 0 ? (
              <dl className="divide-y divide-[var(--border-hairline)] text-sm">
                {Object.entries(product.specifications).map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2">
                    <dt className="font-medium text-[var(--ink-secondary)]">{k}</dt>
                    <dd className="font-semibold text-[var(--ink-primary)]">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">No technical specifications listed.</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">
                Customer Reviews ({(reviewsQuery.data ?? []).length})
              </h3>
              {!myExistingReview && (
                <Button
                  size="sm"
                  variant={reviewFormOpen ? 'outline' : 'primary'}
                  onClick={() => {
                    if (!user) {
                      router.push('/auth');
                      return;
                    }
                    setReviewFeedback(null);
                    setReviewFormOpen((v) => !v);
                  }}
                >
                  {reviewFormOpen ? 'Close Form' : 'Write a Review'}
                </Button>
              )}
            </div>

            {reviewFeedback && (
              <div
                className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                  reviewFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {reviewFeedback.text}
              </div>
            )}

            {reviewFormOpen && user && !myExistingReview && (
              <form
                onSubmit={handleSubmitReview}
                className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
                    Your Rating *
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        className="p-0.5 cursor-pointer"
                        aria-label={`Rate ${star} stars`}
                      >
                        <Star
                          className={`h-6 w-6 transition-colors ${
                            star <= reviewRating
                              ? 'fill-[#F59E0B] text-[#F59E0B]'
                              : 'text-[#CBD5E1]'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-bold text-[#0F172A]">
                      {reviewRating} / 5
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
                    Review Details *
                  </label>
                  <textarea
                    required
                    minLength={3}
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share quality, fit, battery life, packaging, or delivery feedback..."
                    className="w-full rounded-md border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A]"
                  />
                </div>

                {reviewImages.length < 6 && (
                  <ImageUploadField
                    label={`Add Review Photos (${reviewImages.length}/6)`}
                    value=""
                    onChange={(url) => {
                      if (url) {
                        setReviewImages((prev) =>
                          prev.includes(url) || prev.length >= 6 ? prev : [...prev, url],
                        );
                      }
                    }}
                    subFolder="product-reviews"
                    hint="Upload up to 6 JPG, PNG, or WebP photos of the product"
                  />
                )}

                {reviewImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {reviewImages.map((imgUrl, idx) => (
                      <div key={`${imgUrl}-${idx}`} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imgUrl}
                          alt={`Selected review photo ${idx + 1}`}
                          className="h-16 w-16 rounded-md border border-[#E2E8F0] object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setReviewImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove uploaded photo"
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setReviewFormOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" loading={submittingReview}>
                    Post Review
                  </Button>
                </div>
              </form>
            )}

            {!reviewsQuery.data || reviewsQuery.data.length === 0 ? (
              <EmptyState
                title="No reviews yet"
                description="Be the first customer to rate this product and attach photos."
              />
            ) : (
              <div className="space-y-3">
                {reviewsQuery.data.map((rev) => {
                  const canDelete = Boolean(user && (rev.customerId === user.id || isAdminRole));
                  return (
                    <div
                      key={rev._id}
                      className="rounded-md border border-[var(--border-hairline)] p-3.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded bg-[#FEF3C7] px-2 py-0.5 font-extrabold text-[#B45309]">
                            {rev.rating} ★
                          </span>
                          <span className="font-bold text-[#0F172A]">
                            {rev.customerName || 'Shopixo Customer'}
                          </span>
                          {rev.verifiedPurchase && <Badge tone="emerald">Verified Purchase</Badge>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#64748B]">
                            {new Date(rev.createdAt).toLocaleDateString()}
                          </span>
                          {canDelete && (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={deletingReviewId === rev._id}
                              onClick={() => void handleDeleteReview(rev._id)}
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </Button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-[var(--ink-primary)]">
                        {rev.comment}
                      </p>

                      {Array.isArray(rev.imageUrls) && rev.imageUrls.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {rev.imageUrls.map((imgUrl, idx) => (
                            <button
                              key={`${rev._id}-img-${idx}`}
                              type="button"
                              onClick={() => setLightboxUrl(imgUrl)}
                              className="overflow-hidden rounded-md border border-[#E2E8F0] hover:opacity-90 cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={imgUrl}
                                alt="Customer review attachment"
                                className="h-16 w-16 object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}

                      {rev.vendorReply && (
                        <div className="rounded-md border border-[#BED4FA] bg-[#EFF6FF] p-2.5 text-[11px]">
                          <p className="font-bold text-[#0049C9]">Seller Reply</p>
                          <p className="mt-0.5 text-[#334155]">{rev.vendorReply}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-5 top-5 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
            aria-label="Close photo preview"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Full size customer review photo"
            className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2">
          <Skeleton className="aspect-square w-full" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      }
    >
      <ProductDetailContent params={params} />
    </Suspense>
  );
}
