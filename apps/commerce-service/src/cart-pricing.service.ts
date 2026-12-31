import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { buildServiceHeaders, lookupStores } from '@app/authentication';
import type { Cart } from './schemas/commerce.schemas';

type CartItem = Cart['items'][number];

export type PricedCartItem = CartItem & { subcategoryId?: string | null; unavailable?: boolean };

interface PricingRow {
  productId: string;
  variantId: string;
  available: boolean;
  vendorId: string;
  storeId: string;
  categoryId: string;
  subcategoryId?: string | null;
  productTitle: string;
  variantLabel: string;
  sku: string;
  unitMrp: number;
  unitSellingPrice: number;
  taxClassification?: string;
}

/**
 * Fills cart items with the price, tax, seller and store location our own services know.
 * What the browser sent for those fields is never used.
 */
@Injectable()
export class CartPricingService {
  private readonly logger = new Logger(CartPricingService.name);

  constructor(private readonly configService: ConfigService) {}

  /** Items that can no longer be bought come back with `unavailable: true`. */
  async price(items: CartItem[], vatPercent: number): Promise<PricedCartItem[]> {
    if (items.length === 0) return [];
    const rows = await this.fetchPricing(items);
    const stores = await lookupStores(
      this.configService,
      rows.filter((r) => r.available).map((r) => r.storeId),
    );

    return items.map((item, idx) => {
      const row = rows[idx];
      const store = row.available ? stores.get(row.storeId) : undefined;
      if (!row.available || !store?.isActive || store.vendorId !== row.vendorId) {
        return { ...item, unavailable: true };
      }
      return {
        productId: row.productId,
        variantId: row.variantId,
        vendorId: row.vendorId,
        storeId: row.storeId,
        categoryId: row.categoryId,
        subcategoryId: row.subcategoryId ?? null,
        productTitle: row.productTitle,
        variantLabel: row.variantLabel,
        sku: row.sku,
        quantity: item.quantity,
        unitMrp: row.unitMrp,
        unitSellingPrice: row.unitSellingPrice,
        taxRatePct:
          row.taxClassification === 'EXEMPT' || row.taxClassification === 'ZERO_RATED'
            ? 0
            : vatPercent,
        storeLat: store.latitude,
        storeLng: store.longitude,
      };
    });
  }

  private async fetchPricing(items: CartItem[]): Promise<PricingRow[]> {
    const catalogUrl = this.configService.get<string>(
      'CATALOG_SERVICE_URL',
      'http://localhost:3004',
    );
    try {
      const res = await axios.post<{ data?: PricingRow[] }>(
        `${catalogUrl}/products/internal/pricing`,
        { items: items.map(({ productId, variantId }) => ({ productId, variantId })) },
        { headers: buildServiceHeaders(this.configService, 'commerce-service'), timeout: 6000 },
      );
      const rows = res.data?.data;
      if (!Array.isArray(rows) || rows.length !== items.length) {
        throw new Error('unexpected pricing response');
      }
      return rows;
    } catch (err) {
      this.logger.warn(`Price check failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        message: 'We could not check the latest prices right now. Please try again in a moment.',
        errorCode: 'PRICE_CHECK_UNAVAILABLE',
      });
    }
  }
}
