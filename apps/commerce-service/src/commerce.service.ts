import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import Decimal from 'decimal.js';
import type { Model } from 'mongoose';
import { buildServiceHeaders } from '@app/authentication';
import { assertVendorTenantIsolation } from '@app/authorization';
import {
  allocateOrderPayable,
  NEPAL_DEFAULTS,
  isWithinDeliveryRange,
  PaymentMethod,
  RequestUserContext,
  roundMoney,
} from '@app/common';
import { CartPricingService, type PricedCartItem } from './cart-pricing.service';
import {
  CodEligibilityService,
  CodRulesConfig,
  type ShipmentCodInput,
} from './cod-eligibility.service';
import {
  AddCartItemDto,
  CheckoutQuoteDto,
  CreateCouponDto,
  CreateSellerCouponDto,
  UpdateCartItemDto,
  UpdateCodSettingsDto,
} from './dto/commerce.dto';
import {
  Cart,
  CartDocument,
  Coupon,
  CouponDocument,
  PlatformSettings,
  PlatformSettingsDocument,
  Wishlist,
  WishlistDocument,
} from './schemas/commerce.schemas';

const NEPAL_DEFAULT_VAT_PERCENT = 13;

/** A seller's coupon only covers that seller's items, a category coupon only that category. */
function couponCoversItem(
  coupon: Pick<Coupon, 'vendorId' | 'categoryId'>,
  item: PricedCartItem,
): boolean {
  if (coupon.vendorId && coupon.vendorId !== item.vendorId) return false;
  return (
    !coupon.categoryId ||
    coupon.categoryId === item.categoryId ||
    coupon.categoryId === item.subcategoryId
  );
}

@Injectable()
export class CommerceService {
  private readonly logger = new Logger(CommerceService.name);

  constructor(
    @InjectModel(Cart.name) private readonly cartModel: Model<CartDocument>,
    @InjectModel(Wishlist.name) private readonly wishlistModel: Model<WishlistDocument>,
    @InjectModel(Coupon.name) private readonly couponModel: Model<CouponDocument>,
    @InjectModel(PlatformSettings.name)
    private readonly settingsModel: Model<PlatformSettingsDocument>,
    private readonly codService: CodEligibilityService,
    private readonly cartPricing: CartPricingService,
    private readonly configService: ConfigService,
  ) {}

  async getSettings(): Promise<PlatformSettingsDocument> {
    let doc = await this.settingsModel.findOne({ key: 'GLOBAL_SETTINGS' });
    if (!doc) {
      doc = await this.settingsModel.create({
        key: 'GLOBAL_SETTINGS',
        cod: {
          globalEnabled: this.configService.get<boolean>('DEFAULT_COD_ENABLED', true),
          temporarySuspended: false,
          maxDistanceKm: this.configService.get<number>(
            'DEFAULT_COD_MAX_DISTANCE_KM',
            NEPAL_DEFAULTS.DEFAULT_COD_MAX_DISTANCE_KM,
          ),
          maxOrderAmount: this.configService.get<number>(
            'DEFAULT_COD_MAX_ORDER_AMOUNT',
            NEPAL_DEFAULTS.DEFAULT_COD_MAX_ORDER_AMOUNT,
          ),
          maxItemPrice: this.configService.get<number>(
            'DEFAULT_COD_MAX_ITEM_AMOUNT',
            NEPAL_DEFAULTS.DEFAULT_COD_MAX_ITEM_AMOUNT,
          ),
          restrictedVendorIds: [],
          restrictedCategoryIds: [],
          restrictedCustomerIds: [],
          allowedZones: [],
        },
      });
    }
    return doc;
  }

  async updateCodSettings(dto: UpdateCodSettingsDto, adminId: string) {
    const current = await this.getSettings();
    const updatedCod: CodRulesConfig = { ...current.cod, ...dto };
    return this.settingsModel.findOneAndUpdate(
      { key: 'GLOBAL_SETTINGS' },
      { $set: { cod: updatedCod, updatedBy: adminId } },
      { new: true },
    );
  }

  async getCartGroupedByVendor(customerId: string) {
    const cartDoc = await this.cartModel.findOne({ customerId }).lean();
    const storedItems: Cart['items'] = cartDoc?.items ?? [];
    // Showing the cart must still work while prices cannot be checked; checkout insists on them
    const cartItems = await this.priceItems(storedItems).catch(() => storedItems);
    return this.groupByVendor(customerId, cartItems, cartDoc?.appliedCouponCode ?? null);
  }

  private async priceItems(items: Cart['items']): Promise<PricedCartItem[]> {
    if (items.length === 0) return [];
    const settings = await this.getSettings();
    return this.cartPricing.price(
      items,
      Number(settings.checkout?.defaultVatPercent ?? NEPAL_DEFAULT_VAT_PERCENT),
    );
  }

  private groupByVendor(
    customerId: string,
    cartItems: PricedCartItem[],
    appliedCouponCode: string | null,
  ) {

    const vendorGroupsMap = new Map<
      string,
      {
        vendorId: string;
        storeId: string;
        storeLat: number;
        storeLng: number;
        items: PricedCartItem[];
      }
    >();

    for (const item of cartItems) {
      const key = `${item.vendorId}:${item.storeId}`;
      const existing = vendorGroupsMap.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        vendorGroupsMap.set(key, {
          vendorId: item.vendorId,
          storeId: item.storeId,
          storeLat: item.storeLat,
          storeLng: item.storeLng,
          items: [item],
        });
      }
    }

    return {
      customerId,
      appliedCouponCode,
      vendorGroups: Array.from(vendorGroupsMap.values()),
    };
  }

  async addItemToCart(customerId: string, dto: AddCartItemDto) {
    let cart = await this.cartModel.findOne({ customerId });
    if (!cart) {
      cart = await this.cartModel.create({ customerId, items: [] });
    }
    const idx = cart.items.findIndex((i) => i.variantId === dto.variantId);
    const quantity = dto.quantity + (idx >= 0 ? cart.items[idx].quantity : 0);
    const [priced] = await this.priceItems([
      { productId: dto.productId, variantId: dto.variantId, quantity } as Cart['items'][number],
    ]);
    if (priced.unavailable) {
      throw new ConflictException({
        message: 'This product is not available right now.',
        errorCode: 'ITEM_UNAVAILABLE',
      });
    }
    if (idx >= 0) {
      cart.items[idx] = priced;
    } else {
      cart.items.push(priced);
    }
    cart.markModified('items');
    await cart.save();
    return this.getCartGroupedByVendor(customerId);
  }

  async clearCart(customerId: string) {
    await this.cartModel.updateOne(
      { customerId },
      { $set: { items: [], appliedCouponCode: null } },
    );
    return { cleared: true };
  }

  async updateCartItemQuantity(customerId: string, variantId: string, dto: UpdateCartItemDto) {
    const cart = await this.cartModel.findOne({ customerId });
    if (!cart) {
      throw new NotFoundException('Cart not found');
    }

    const idx = cart.items.findIndex(
      (i) => i.variantId === variantId && (!dto.storeId || i.storeId === dto.storeId),
    );
    if (idx < 0) {
      throw new NotFoundException('Cart item not found');
    }

    if (dto.quantity <= 0) {
      cart.items.splice(idx, 1);
    } else {
      cart.items[idx].quantity = dto.quantity;
    }
    cart.markModified('items');
    await cart.save();
    return this.getCartGroupedByVendor(customerId);
  }

  async removeCartItem(customerId: string, variantId: string, storeId?: string) {
    const cart = await this.cartModel.findOne({ customerId });
    if (!cart) {
      return this.getCartGroupedByVendor(customerId);
    }
    cart.items = cart.items.filter(
      (i) => !(i.variantId === variantId && (!storeId || i.storeId === storeId)),
    );
    cart.markModified('items');
    await cart.save();
    return this.getCartGroupedByVendor(customerId);
  }

  async getWishlist(customerId: string) {
    const doc = await this.wishlistModel.findOne({ customerId }).lean();
    return {
      _id: doc?._id,
      customerId,
      items: doc?.items ?? [],
    };
  }

  async addToWishlist(customerId: string, productId: string, variantId?: string) {
    let doc = await this.wishlistModel.findOne({ customerId });
    if (!doc) {
      doc = await this.wishlistModel.create({
        customerId,
        items: [{ productId, variantId, addedAt: new Date().toISOString() }],
      });
      return doc;
    }
    const existingIdx = doc.items.findIndex((item) => item.productId === productId);
    if (existingIdx >= 0) {
      if (variantId !== undefined) {
        doc.items[existingIdx].variantId = variantId;
        doc.markModified('items');
        await doc.save();
      }
      return doc;
    }
    doc.items.push({ productId, variantId, addedAt: new Date().toISOString() });
    doc.markModified('items');
    await doc.save();
    return doc;
  }

  async toggleWishlist(customerId: string, productId: string, variantId?: string) {
    const doc = await this.wishlistModel.findOne({ customerId });
    if (!doc) {
      return this.addToWishlist(customerId, productId, variantId);
    }
    const existingIdx = doc.items.findIndex((item) => item.productId === productId);
    if (existingIdx >= 0) {
      doc.items.splice(existingIdx, 1);
      doc.markModified('items');
      await doc.save();
      return doc;
    }
    doc.items.push({ productId, variantId, addedAt: new Date().toISOString() });
    doc.markModified('items');
    await doc.save();
    return doc;
  }

  async removeWishlistItem(customerId: string, productId: string) {
    const doc = await this.wishlistModel.findOneAndUpdate(
      { customerId },
      { $pull: { items: { productId } } },
      { new: true },
    );
    return (
      doc ?? {
        customerId,
        items: [],
      }
    );
  }

  async clearWishlist(customerId: string) {
    await this.wishlistModel.updateOne({ customerId }, { $set: { items: [] } });
    return { cleared: true };
  }

  /**
   * Clears cart and wishlist items when a customer account is deleted.
   */
  async cleanupCustomerCommerceDataInternal(customerId: string) {
    const [cartRes, wishlistRes] = await Promise.all([
      this.cartModel.deleteMany({ customerId }),
      this.wishlistModel.deleteMany({ customerId }),
    ]);
    return {
      cleaned: true,
      cartsRemoved: cartRes.deletedCount ?? 0,
      wishlistsRemoved: wishlistRes.deletedCount ?? 0,
    };
  }

  async listPublicCoupons() {
    const now = new Date();
    return this.couponModel
      .find({
        isActive: true,
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      })
      .select(
        'code discountType value maxDiscountAmount minCartAmount fundingType firstOrderOnly expiresAt',
      )
      .sort({ value: -1 })
      .lean();
  }

  async createCoupon(dto: CreateCouponDto) {
    return this.couponModel.create({
      ...dto,
      code: dto.code.trim().toUpperCase(),
      startsAt: new Date(dto.startsAt),
      expiresAt: new Date(dto.expiresAt),
    });
  }

  async listSellerCoupons(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    return this.couponModel.find({ vendorId: user.vendorId }).sort({ createdAt: -1 }).lean();
  }

  async createSellerCoupon(user: RequestUserContext, dto: CreateSellerCouponDto) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const code = dto.code.trim().toUpperCase();
    const existing = await this.couponModel.findOne({ code }).lean();
    if (existing) {
      throw new ConflictException(`Coupon code ${code} already exists`);
    }
    const startsAt = new Date(dto.startsAt);
    const expiresAt = new Date(dto.expiresAt);
    if (expiresAt <= startsAt) {
      throw new BadRequestException('Expiry date must be after start date');
    }
    return this.couponModel.create({
      code,
      discountType: dto.discountType,
      value: dto.value,
      maxDiscountAmount: dto.maxDiscountAmount ?? null,
      minCartAmount: dto.minCartAmount ?? 0,
      fundingType: 'VENDOR',
      vendorId: user.vendorId,
      categoryId: dto.categoryId ?? null,
      firstOrderOnly: dto.firstOrderOnly ?? false,
      usageLimit: dto.usageLimit ?? null,
      perCustomerLimit: dto.perCustomerLimit ?? null,
      startsAt,
      expiresAt,
      isActive: true,
    });
  }

  async toggleSellerCoupon(user: RequestUserContext, couponId: string) {
    const coupon = await this.couponModel.findById(couponId);
    if (!coupon) throw new NotFoundException('Coupon not found');
    assertVendorTenantIsolation(user, coupon.vendorId || '', false);
    coupon.isActive = !coupon.isActive;
    await coupon.save();
    return coupon;
  }

  private async askOrderService<T>(path: string): Promise<T> {
    const orderUrl = this.configService.get<string>('ORDER_SERVICE_URL', 'http://localhost:3006');
    try {
      const res = await axios.get<{ data?: T }>(`${orderUrl}${path}`, {
        headers: buildServiceHeaders(this.configService, 'commerce-service'),
        timeout: 5000,
      });
      if (!res.data?.data) throw new Error('unexpected order-service response');
      return res.data.data;
    } catch (err) {
      this.logger.warn(`Coupon check failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        message: 'We could not check this coupon right now. Please try again in a moment.',
        errorCode: 'COUPON_CHECK_UNAVAILABLE',
      });
    }
  }

  private async hasPreviousOrder(customerId: string): Promise<boolean> {
    const { count } = await this.askOrderService<{ count: number }>(
      `/orders/internal/customer/${encodeURIComponent(customerId)}/order-count`,
    );
    return count > 0;
  }

  private async assertCouponUsesLeft(coupon: Coupon, customerId: string): Promise<void> {
    if (!coupon.usageLimit && !coupon.perCustomerLimit) return;
    const used = await this.askOrderService<{ total: number; byCustomer: number }>(
      `/orders/internal/coupon-usage/${encodeURIComponent(coupon.code)}?customerId=${encodeURIComponent(customerId)}`,
    );
    if (coupon.usageLimit && used.total >= coupon.usageLimit) {
      throw new BadRequestException({
        message: `Coupon "${coupon.code}" has been fully used`,
        errorCode: 'COUPON_USAGE_LIMIT_REACHED',
      });
    }
    if (coupon.perCustomerLimit && used.byCustomer >= coupon.perCustomerLimit) {
      throw new BadRequestException({
        message: `You have already used coupon "${coupon.code}"`,
        errorCode: 'COUPON_CUSTOMER_LIMIT_REACHED',
      });
    }
  }

  async calculateCheckoutQuote(customerId: string, dto: CheckoutQuoteDto) {
    const cartDoc = await this.cartModel.findOne({ customerId }).lean();
    if (!cartDoc?.items?.length) {
      throw new BadRequestException({
        message: 'Cart is empty',
        errorCode: 'EMPTY_CART',
      });
    }
    // Prices come from the catalog at this moment, never from the saved cart
    const pricedItems = await this.priceItems(cartDoc.items);
    const unavailable = pricedItems.filter((i) => i.unavailable);
    if (unavailable.length > 0) {
      throw new ConflictException({
        message: `No longer available: ${unavailable
          .map((i) => i.productTitle || 'an item')
          .join(', ')}. Please remove it from your cart to continue.`,
        errorCode: 'CART_ITEM_UNAVAILABLE',
      });
    }
    const grouped = this.groupByVendor(customerId, pricedItems, cartDoc.appliedCouponCode ?? null);

    const settings = await this.getSettings();
    const checkoutCfg = settings.checkout;

    let productSubtotal = new Decimal(0);
    let productDiscount = new Decimal(0);
    let taxAmount = new Decimal(0);
    let totalDeliveryFee = new Decimal(0);
    const totalPackagingFee = new Decimal(checkoutCfg.packagingFee ?? 10).mul(
      grouped.vendorGroups.length,
    );
    const platformServiceFee = new Decimal(checkoutCfg.platformServiceFee ?? 15);

    const suborderBreakdowns: Array<Record<string, unknown> & { items: PricedCartItem[] }> = [];
    const shipments: ShipmentCodInput[] = [];

    const maxDistanceKm = Number(
      this.configService.get('MAX_DELIVERY_DISTANCE_KM', NEPAL_DEFAULTS.DEFAULT_MAX_DELIVERY_DISTANCE_KM),
    );

    for (const group of grouped.vendorGroups) {
      const dist = await this.codService.calculateRoadDistanceKm(
        group.storeLat,
        group.storeLng,
        dto.customerLat,
        dto.customerLng,
      );

      shipments.push({ ...group, distance: dist });

      let groupSub = new Decimal(0);
      let groupTax = new Decimal(0);
      for (const item of group.items) {
        const lineSelling = new Decimal(item.unitSellingPrice).mul(item.quantity);
        const lineMrp = new Decimal(item.unitMrp).mul(item.quantity);
        const lineDisc = Decimal.max(0, lineMrp.minus(lineSelling));
        const lineTax = lineSelling.mul(new Decimal(item.taxRatePct ?? 13)).div(100);

        groupSub = groupSub.plus(lineSelling);
        productDiscount = productDiscount.plus(lineDisc);
        groupTax = groupTax.plus(lineTax);
      }

      const inRange = isWithinDeliveryRange(
        { latitude: group.storeLat, longitude: group.storeLng },
        { latitude: dto.customerLat, longitude: dto.customerLng },
        maxDistanceKm,
      );
      if (!inRange) {
        throw new BadRequestException({
          message: `Sorry, this shop is too far to deliver to your address: ${group.items
            .map((i) => i.productTitle || 'an item')
            .join(', ')}. Shops deliver up to ${maxDistanceKm} km.`,
          errorCode: 'DELIVERY_TOO_FAR',
        });
      }

      // Settings saved before this limit existed do not have it, so it falls back to NPR 200
      const groupDeliveryFee = Decimal.min(
        new Decimal(checkoutCfg.baseDeliveryFee ?? 60).plus(
          new Decimal(dist.distanceKm).mul(checkoutCfg.perKmDeliveryFee ?? 12),
        ),
        checkoutCfg.maxDeliveryFee ?? 200,
      );
      totalDeliveryFee = totalDeliveryFee.plus(groupDeliveryFee);
      productSubtotal = productSubtotal.plus(groupSub);
      taxAmount = taxAmount.plus(groupTax);

      suborderBreakdowns.push({
        vendorId: group.vendorId,
        storeId: group.storeId,
        distanceKm: dist.distanceKm,
        distanceSource: dist.source,
        subtotalAmount: roundMoney(groupSub),
        deliveryFee: roundMoney(groupDeliveryFee),
        packagingFee: roundMoney(checkoutCfg.packagingFee ?? 10),
        taxAmount: roundMoney(groupTax),
        items: group.items,
      });
    }

    let couponDiscount = new Decimal(0);
    let discountFundingType: string | null = null;
    let couponLimits: { usageLimit: number | null; perCustomerLimit: number | null } | null = null;
    const code = (dto.couponCode || grouped.appliedCouponCode || '').trim().toUpperCase();
    if (code) {
      const now = new Date();
      const coupon = await this.couponModel.findOne({
        code,
        isActive: true,
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      });
      if (!coupon) {
        throw new BadRequestException({
          message: `Coupon "${code}" is invalid or expired`,
          errorCode: 'INVALID_COUPON',
        });
      }
      const discountable = grouped.vendorGroups.map((group) =>
        group.items
          .filter((item) => couponCoversItem(coupon, item))
          .reduce(
            (sum, item) => sum.plus(new Decimal(item.unitSellingPrice).mul(item.quantity)),
            new Decimal(0),
          ),
      );
      const discountableTotal = discountable.reduce((a, b) => a.plus(b), new Decimal(0));
      if (discountableTotal.lte(0)) {
        throw new BadRequestException({
          message: `Coupon "${code}" does not apply to the items in your cart`,
          errorCode: 'COUPON_NOT_APPLICABLE',
        });
      }
      if (discountableTotal.lt(new Decimal(coupon.minCartAmount))) {
        throw new BadRequestException({
          message: `Minimum amount NPR ${coupon.minCartAmount} of eligible items required for coupon "${code}"`,
          errorCode: 'COUPON_MIN_CART_NOT_MET',
        });
      }
      if (coupon.firstOrderOnly && (await this.hasPreviousOrder(customerId))) {
        throw new BadRequestException({
          message: `Coupon "${code}" is only valid on your first order`,
          errorCode: 'COUPON_FIRST_ORDER_ONLY',
        });
      }
      await this.assertCouponUsesLeft(coupon, customerId);
      couponLimits = {
        usageLimit: coupon.usageLimit ?? null,
        perCustomerLimit: coupon.perCustomerLimit ?? null,
      };
      couponDiscount =
        coupon.discountType === 'PERCENTAGE'
          ? discountableTotal.mul(coupon.value).div(100)
          : new Decimal(coupon.value);
      if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined) {
        couponDiscount = Decimal.min(couponDiscount, new Decimal(coupon.maxDiscountAmount));
      }
      couponDiscount = Decimal.min(couponDiscount, discountableTotal).toDecimalPlaces(2);
      // Each seller only carries the discount on their own items
      const shares = allocateOrderPayable(couponDiscount, discountable);
      suborderBreakdowns.forEach((sub, idx) => {
        sub.couponDiscount = shares[idx];
      });
      discountFundingType = coupon.fundingType;
    }

    const totalWithoutCodFee = productSubtotal
      .minus(couponDiscount)
      .plus(totalDeliveryFee)
      .plus(totalPackagingFee)
      .plus(platformServiceFee)
      .plus(taxAmount);

    const codEvaluation = await this.codService.evaluateCartCodEligibility({
      customerId,
      customerLat: dto.customerLat,
      customerLng: dto.customerLng,
      deliveryZone: dto.deliveryZone,
      totalPayableWithoutCodFee: totalWithoutCodFee,
      shipments,
      rules: settings.cod,
    });

    if (dto.paymentMethod === 'COD' && !codEvaluation.codEligible) {
      throw new BadRequestException({
        message: codEvaluation.userMessage || 'COD unavailable for this order',
        errorCode: 'COD_NOT_ELIGIBLE',
        errors: codEvaluation.reasons,
      });
    }

    const codFee =
      dto.paymentMethod === 'COD' && codEvaluation.codEligible
        ? new Decimal(checkoutCfg.codFee ?? 20)
        : new Decimal(0);

    const finalPayableAmount = totalWithoutCodFee.plus(codFee);

    return {
      currency: NEPAL_DEFAULTS.CURRENCY,
      breakdown: {
        productSubtotal: roundMoney(productSubtotal),
        productDiscount: roundMoney(productDiscount),
        couponDiscount: roundMoney(couponDiscount),
        couponCode: code || null,
        discountFundingType,
        deliveryFee: roundMoney(totalDeliveryFee),
        packagingFee: roundMoney(totalPackagingFee),
        platformServiceFee: roundMoney(platformServiceFee),
        taxAmount: roundMoney(taxAmount),
        codFee: roundMoney(codFee),
        finalPayableAmount: roundMoney(finalPayableAmount),
      },
      codEligibility: codEvaluation,
      availablePaymentMethods: codEvaluation.codEligible
        ? [
            PaymentMethod.ESEWA,
            PaymentMethod.KHALTI,
            PaymentMethod.FONEPAY,
            PaymentMethod.COD,
          ]
        : [PaymentMethod.ESEWA, PaymentMethod.KHALTI, PaymentMethod.FONEPAY],
      couponLimits,
      suborders: suborderBreakdowns,
    };
  }
}
