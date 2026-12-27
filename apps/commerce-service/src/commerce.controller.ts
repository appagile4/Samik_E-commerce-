import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { CommerceService } from './commerce.service';
import {
  AddCartItemDto,
  CheckoutQuoteDto,
  CreateCouponDto,
  CreateSellerCouponDto,
  UpdateCartItemDto,
  UpdateCodSettingsDto,
  WishlistItemDto,
} from './dto/commerce.dto';

@ApiTags('Cart, Wishlist, Pricing & Nepal COD Rules')
@Controller()
export class CommerceController {
  constructor(private readonly commerceService: CommerceService) {}

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Get('cart')
  @ApiOperation({ summary: 'Get multi-vendor cart grouped by vendor and store' })
  getCart(@CurrentUser() user: RequestUserContext) {
    return this.commerceService.getCartGroupedByVendor(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('cart/items')
  @ApiOperation({ summary: 'Add product variant to multi-vendor cart' })
  addItem(@CurrentUser() user: RequestUserContext, @Body() dto: AddCartItemDto) {
    return this.commerceService.addItemToCart(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Delete('cart')
  clearCart(@CurrentUser() user: RequestUserContext) {
    return this.commerceService.clearCart(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Patch('cart/items/:variantId')
  @ApiOperation({ summary: 'Update single cart item quantity atomically' })
  updateCartItem(
    @CurrentUser() user: RequestUserContext,
    @Param('variantId') variantId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.commerceService.updateCartItemQuantity(user.userId, variantId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Delete('cart/items/:variantId')
  @ApiOperation({ summary: 'Remove single variant item from cart' })
  removeCartItem(
    @CurrentUser() user: RequestUserContext,
    @Param('variantId') variantId: string,
    @Query('storeId') storeId?: string,
  ) {
    return this.commerceService.removeCartItem(user.userId, variantId, storeId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Get('wishlist')
  @ApiOperation({ summary: 'Get customer persisted wishlist items' })
  getWishlist(@CurrentUser() user: RequestUserContext) {
    return this.commerceService.getWishlist(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('wishlist/items')
  @ApiOperation({ summary: 'Add product to customer wishlist' })
  addWishlist(@CurrentUser() user: RequestUserContext, @Body() body: WishlistItemDto) {
    return this.commerceService.addToWishlist(user.userId, body.productId, body.variantId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('wishlist/toggle')
  @ApiOperation({ summary: 'Toggle product presence in customer wishlist' })
  toggleWishlist(@CurrentUser() user: RequestUserContext, @Body() body: WishlistItemDto) {
    return this.commerceService.toggleWishlist(user.userId, body.productId, body.variantId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Delete('wishlist/items/:productId')
  @ApiOperation({ summary: 'Remove product from customer wishlist' })
  removeWishlistItem(
    @CurrentUser() user: RequestUserContext,
    @Param('productId') productId: string,
  ) {
    return this.commerceService.removeWishlistItem(user.userId, productId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Delete('wishlist')
  @ApiOperation({ summary: 'Clear all wishlist items for customer' })
  clearWishlist(@CurrentUser() user: RequestUserContext) {
    return this.commerceService.clearWishlist(user.userId);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('commerce/internal/users/:userId/cleanup')
  @ApiOperation({ summary: 'Internal: clear cart and wishlist on customer account deletion' })
  cleanupUserCommerceInternal(@Param('userId') userId: string) {
    return this.commerceService.cleanupCustomerCommerceDataInternal(userId);
  }

  @Public()
  @Get('promotions/public')
  @ApiOperation({ summary: 'List active promotional coupon codes for storefront checkout' })
  listPublicCoupons() {
    return this.commerceService.listPublicCoupons();
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('checkout/quote')
  @ApiOperation({
    summary:
      'Authoritative backend checkout calculation + Nepal COD distance (<=10km) and order amount (<=NPR 5000) validation',
  })
  quoteCheckout(@CurrentUser() user: RequestUserContext, @Body() dto: CheckoutQuoteDto) {
    return this.commerceService.calculateCheckoutQuote(user.userId, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.MARKETING_MANAGE)
  @Post('promotions/coupons')
  createCoupon(@Body() dto: CreateCouponDto) {
    return this.commerceService.createCoupon(dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('promotions/seller/coupons')
  @ApiOperation({ summary: 'List seller-funded coupons & promotions (tenant isolated)' })
  listSellerCoupons(@CurrentUser() user: RequestUserContext) {
    return this.commerceService.listSellerCoupons(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('promotions/seller/coupons')
  @ApiOperation({ summary: 'Create seller-funded coupon locked to seller store/vendorId' })
  createSellerCoupon(@CurrentUser() user: RequestUserContext, @Body() dto: CreateSellerCouponDto) {
    return this.commerceService.createSellerCoupon(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Patch('promotions/seller/coupons/:couponId/toggle')
  @ApiOperation({ summary: 'Enable or pause a seller-owned coupon' })
  toggleSellerCoupon(@CurrentUser() user: RequestUserContext, @Param('couponId') couponId: string) {
    return this.commerceService.toggleSellerCoupon(user, couponId);
  }

  @Public()
  @Get('settings/public')
  @ApiOperation({
    summary: 'Get public marketplace configuration (currency, timezone, COD defaults)',
  })
  async getPublicSettings() {
    const s = await this.commerceService.getSettings();
    return {
      general: s.general,
      cod: { maxDistanceKm: s.cod.maxDistanceKm, maxOrderAmount: s.cod.maxOrderAmount },
    };
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Patch('settings/cod')
  @ApiOperation({ summary: 'Superadmin configure Nepal COD distance, value limits & restrictions' })
  updateCodSettings(@Body() dto: UpdateCodSettingsDto, @CurrentUser() admin: RequestUserContext) {
    return this.commerceService.updateCodSettings(dto, admin.userId);
  }
}
