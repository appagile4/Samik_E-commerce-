import { apiRequest } from './api-client';
import type { ProductItem, ProductVariantItem } from './types';

export async function addProductDefaultVariantToCart({
  product,
  quantity = 1,
  storeLat,
  storeLng,
}: {
  product: ProductItem;
  quantity?: number;
  storeLat: number;
  storeLng: number;
}): Promise<void> {
  let defaultVariant: ProductVariantItem | undefined;
  try {
    const detail = await apiRequest<{
      product: ProductItem;
      variants: ProductVariantItem[];
    }>(`/products/public/${product._id}`, { skipAuth: true });
    defaultVariant = detail.variants.find((v) => v.isAvailable) ?? detail.variants[0];
  } catch {
    defaultVariant = undefined;
  }

  const unitMrp = defaultVariant?.originalPrice ?? product.basePrice;
  const unitSellingPrice =
    defaultVariant?.discountPrice ??
    defaultVariant?.sellingPrice ??
    product.discountPrice ??
    product.basePrice;

  await apiRequest('/cart/items', {
    method: 'POST',
    body: JSON.stringify({
      productId: product._id,
      variantId: defaultVariant?._id || product._id,
      vendorId: product.vendorId,
      storeId: product.storeId,
      categoryId: product.categoryId,
      productTitle: product.name,
      variantLabel: defaultVariant?.variantName || 'Standard',
      sku: defaultVariant?.sku || product.sku,
      quantity,
      unitMrp,
      unitSellingPrice,
      storeLat,
      storeLng,
    }),
  });
}
