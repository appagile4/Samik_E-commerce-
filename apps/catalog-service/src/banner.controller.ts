import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from '@app/authentication';
import { Roles } from '@app/authorization';
import { RequestUserContext, UserRole } from '@app/common';
import { BannerService } from './banner.service';
import { CatalogService } from './catalog.service';
import {
  BannerQueryDto,
  PublicBannerQueryDto,
  BannerRequestsAdminQueryDto,
  CreateBannerDto,
  CreateBannerListingRequestDto,
  PlatformQueryDto,
  ReviewBannerListingRequestDto,
  UpdateBannerDto,
  UpdateSuperAdminBankDto,
  UpsertBannerPaymentConfigDto,
  UpsertSuperAdminBankDto,
} from './dto/banner.dto';

@ApiTags('Marketplace Banners & Banner Payments')
@Controller('catalog')
export class BannerController {
  constructor(
    private readonly bannerService: BannerService,
    private readonly catalogService: CatalogService,
  ) {}

  @Public()
  @Get('public/banners')
  @ApiOperation({ summary: 'List active customer banners (Website/App Home & Deals) with featured products' })
  async listPublicBanners(@Query() query: PublicBannerQueryDto) {
    const nearby = await this.catalogService.findNearbyStoreIds(query);
    return this.bannerService.listPublicBanners(query, nearby);
  }

  @Public()
  @Get('public/banner-payment-config')
  @ApiOperation({ summary: 'Get active banner pricing & SuperAdmin receiving bank accounts by platform' })
  getPublicPaymentConfig(@Query() query: PlatformQueryDto) {
    return this.bannerService.getPublicPaymentConfig(query.platform ?? 'WEBSITE');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('banners/admin')
  @ApiOperation({ summary: 'SuperAdmin list all Website or App banners with resolved products' })
  listAdminBanners(@Query() query: BannerQueryDto) {
    return this.bannerService.listAdminBanners(query);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('banners')
  @ApiOperation({ summary: 'SuperAdmin create a new Website or App banner' })
  createBanner(@CurrentUser() admin: RequestUserContext, @Body() dto: CreateBannerDto) {
    return this.bannerService.createBanner(admin, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('banners/:bannerId')
  @ApiOperation({ summary: 'SuperAdmin update banner content or 3 listed products' })
  updateBanner(@Param('bannerId') bannerId: string, @Body() dto: UpdateBannerDto) {
    return this.bannerService.updateBanner(bannerId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Delete('banners/:bannerId')
  @ApiOperation({ summary: 'SuperAdmin delete a Website or App banner' })
  deleteBanner(@Param('bannerId') bannerId: string) {
    return this.bannerService.deleteBanner(bannerId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('banners/payment-config')
  @ApiOperation({ summary: 'SuperAdmin view bank accounts, pricing & revenue summary for platform banners' })
  getAdminPaymentConfig(@Query() query: PlatformQueryDto) {
    return this.bannerService.getAdminPaymentConfig(query.platform ?? 'WEBSITE');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('banners/payment-config')
  @ApiOperation({ summary: 'SuperAdmin configure banner extra fees & tax rate for Website or App' })
  upsertPaymentConfig(
    @CurrentUser() admin: RequestUserContext,
    @Body() dto: UpsertBannerPaymentConfigDto,
  ) {
    return this.bannerService.upsertPaymentConfig(admin, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('banners/payment-config/banks')
  @ApiOperation({ summary: 'SuperAdmin add receiving bank account for seller banner payments' })
  addBankAccount(@CurrentUser() admin: RequestUserContext, @Body() dto: UpsertSuperAdminBankDto) {
    return this.bannerService.addBankAccount(admin, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('banners/payment-config/banks/:bankId')
  @ApiOperation({ summary: 'SuperAdmin update receiving bank account' })
  updateBankAccount(
    @CurrentUser() admin: RequestUserContext,
    @Param('bankId') bankId: string,
    @Body() dto: UpdateSuperAdminBankDto,
  ) {
    return this.bannerService.updateBankAccount(admin, bankId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Delete('banners/payment-config/banks/:bankId')
  @ApiOperation({ summary: 'SuperAdmin remove receiving bank account' })
  deleteBankAccount(
    @CurrentUser() admin: RequestUserContext,
    @Param('bankId') bankId: string,
    @Query() query: PlatformQueryDto,
  ) {
    return this.bannerService.deleteBankAccount(admin, bankId, query.platform ?? 'WEBSITE');
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('banners/requests/my')
  @ApiOperation({ summary: 'Seller list own top/deals banner promotion requests & payments' })
  listMyRequests(@CurrentUser() user: RequestUserContext, @Query() query: PlatformQueryDto) {
    return this.bannerService.listSellerRequests(user, query.platform);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('banners/requests')
  @ApiOperation({ summary: 'Seller pay extra charge & request listing their product in a top/deals banner' })
  submitRequest(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateBannerListingRequestDto,
  ) {
    return this.bannerService.submitSellerRequest(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('banners/requests/admin')
  @ApiOperation({ summary: 'SuperAdmin inspect seller banner listing requests & payments' })
  listAdminRequests(@Query() query: BannerRequestsAdminQueryDto) {
    return this.bannerService.listAdminRequests(query);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('banners/requests/:requestId/review')
  @ApiOperation({ summary: 'SuperAdmin verify seller payment & list product into banner slots or reject' })
  reviewRequest(
    @CurrentUser() admin: RequestUserContext,
    @Param('requestId') requestId: string,
    @Body() dto: ReviewBannerListingRequestDto,
  ) {
    return this.bannerService.reviewSellerRequest(admin, requestId, dto);
  }
}
