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
import { CryptoSecurityUtil } from '@app/authentication';
import { assertVendorTenantIsolation } from '@app/authorization';
import {
  NEPAL_DEFAULTS,
  PaymentMethod,
  RequestUserContext,
  roundMoney,
  UserRole,
} from '@app/common';
import { CodEligibilityService, CodRulesConfig } from './cod-eligibility.service';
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
    const cartItems: Cart['items'] = cartDoc?.items ?? [];
    const appliedCouponCode = cartDoc?.appliedCouponCode ?? null;

    const vendorGroupsMap = new Map<
      string,
      {
        vendorId: string;
        storeId: string;
        storeLat: number;
        storeLng: number;
        items: Cart['items'];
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
    const idx = cart.items.findIndex(
      (i) => i.variantId === dto.variantId && i.storeId === dto.storeId,
    );
    if (idx >= 0) {
      cart.items[idx].quantity += dto.quantity;
    } else {
      cart.items.push({ ...dto, taxRatePct: dto.taxRatePct ?? 13 });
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

  private async hasPreviousOrder(customerId: string): Promise<boolean> {
    const orderUrl = this.configService.get<string>('ORDER_SERVICE_URL', 'http://localhost:3006');
    const ctx: RequestUserContext = {
      userId: 'commerce-service',
      email: 'commerce@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: [],
    };
    const encoded = Buffer.from(JSON.stringify(ctx), 'utf8').toString('base64');
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    try {
      const res = await axios.get<{ data?: { count?: number } }>(
        `${orderUrl}/orders/internal/customer/${encodeURIComponent(customerId)}/order-count`,
        {
          headers: {
            'x-internal-user-context': encoded,
            'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
            'x-internal-service-caller': 'commerce-service',
          },
          timeout: 5000,
        },
      );
      const count = res.data?.data?.count;
      if (typeof count !== 'number') throw new Error('unexpected order count response');
      return count > 0;
    } catch (err) {
      this.logger.warn(`First-order check failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        message: 'We could not check this coupon right now. Please try again in a moment.',
        errorCode: 'COUPON_CHECK_UNAVAILABLE',
      });
    }
  }

  async calculateCheckoutQuote(customerId: string, dto: CheckoutQuoteDto) {
    const grouped = await this.getCartGroupedByVendor(customerId);
    if (grouped.vendorGroups.length === 0) {
      throw new BadRequestException({
        message: 'Cart is empty',
        errorCode: 'EMPTY_CART',
      });
    }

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

    const suborderBreakdowns: Array<Record<string, unknown>> = [];

    for (const group of grouped.vendorGroups) {
      const dist = await this.codService.calculateRoadDistanceKm(
        group.storeLat,
        group.storeLng,
        dto.customerLat,
        dto.customerLng,
      );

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

      const groupDeliveryFee = new Decimal(checkoutCfg.baseDeliveryFee ?? 60).plus(
        new Decimal(dist.distanceKm).mul(checkoutCfg.perKmDeliveryFee ?? 12),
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
      if (productSubtotal.lt(new Decimal(coupon.minCartAmount))) {
        throw new BadRequestException({
          message: `Minimum cart amount NPR ${coupon.minCartAmount} required for coupon "${code}"`,
          errorCode: 'COUPON_MIN_CART_NOT_MET',
        });
      }
      if (coupon.firstOrderOnly && (await this.hasPreviousOrder(customerId))) {
        throw new BadRequestException({
          message: `Coupon "${code}" is only valid on your first order`,
          errorCode: 'COUPON_FIRST_ORDER_ONLY',
        });
      }
      couponDiscount =
        coupon.discountType === 'PERCENTAGE'
          ? productSubtotal.mul(coupon.value).div(100)
          : new Decimal(coupon.value);
      if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined) {
        couponDiscount = Decimal.min(couponDiscount, new Decimal(coupon.maxDiscountAmount));
      }
      couponDiscount = Decimal.min(couponDiscount, productSubtotal);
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
      shipments: grouped.vendorGroups,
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
            PaymentMethod.RAZORPAY,
            PaymentMethod.COD,
          ]
        : [
            PaymentMethod.ESEWA,
            PaymentMethod.KHALTI,
            PaymentMethod.FONEPAY,
            PaymentMethod.RAZORPAY,
          ],
      suborders: suborderBreakdowns,
    };
  }
}
