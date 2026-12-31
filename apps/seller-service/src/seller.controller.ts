import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import {
  PaginationQueryDto,
  Permission,
  RequestUserContext,
  UserRole,
  VendorApplicationStatus,
} from '@app/common';
import {
  CreateStoreBranchDto,
  ReviewVendorApplicationDto,
  UpdateSellerStoreDto,
  WizardStep1OwnerDto,
  WizardStep2BusinessDto,
  WizardStep3ShopLocationDto,
  WizardStep4CategoriesDto,
  WizardStep5BankingDto,
  WizardStep6DocumentDto,
} from './dto/seller.dto';
import { SellerService } from './seller.service';

@ApiTags('Vendors & Stores')
@Controller()
export class SellerController {
  constructor(private readonly sellerService: SellerService) {}

  @Public()
  @Get('stores/public')
  @ApiOperation({ summary: 'Browse active, Superadmin-approved vendor stores across Nepal' })
  listPublicStores(@Query() query: PaginationQueryDto & { province?: string; search?: string }) {
    return this.sellerService.listPublicStores(query);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('vendors/onboarding/application')
  @ApiOperation({
    summary: 'Get or resume 7-step vendor registration draft (allowed pre-approval)',
  })
  getMyApplication(@CurrentUser() user: RequestUserContext) {
    return this.sellerService.getOrStartApplication(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-1')
  saveStep1(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep1OwnerDto) {
    return this.sellerService.saveStep1Owner(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-2')
  saveStep2(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep2BusinessDto) {
    return this.sellerService.saveStep2Business(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-3')
  saveStep3(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep3ShopLocationDto) {
    return this.sellerService.saveStep3ShopLocation(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-4')
  saveStep4(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep4CategoriesDto) {
    return this.sellerService.saveStep4Categories(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-5')
  saveStep5(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep5BankingDto) {
    return this.sellerService.saveStep5Banking(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-6/documents')
  addStep6Document(@CurrentUser() user: RequestUserContext, @Body() dto: WizardStep6DocumentDto) {
    return this.sellerService.addStep6Document(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('vendors/onboarding/step-7/submit')
  submitApplication(@CurrentUser() user: RequestUserContext) {
    return this.sellerService.submitStep7Application(user.userId);
  }

  @ApiBearerAuth()
  @Roles(
    UserRole.VENDOR,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.VENDOR_VERIFICATION_ADMIN,
  )
  @Get('vendors/documents/signed-url')
  @ApiOperation({ summary: 'Generate short-lived signed URL for confidential KYC document' })
  getSignedDocUrl(@CurrentUser() user: RequestUserContext, @Query('publicId') publicId: string) {
    const isAdmin =
      user.role === UserRole.SUPER_ADMIN ||
      user.role === UserRole.STAFF_ADMIN ||
      user.role === UserRole.VENDOR_VERIFICATION_ADMIN;
    return this.sellerService.getSignedDocumentAccessUrl(user.userId, publicId, isAdmin);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('vendors/dashboard')
  @ApiOperation({ summary: 'Operational seller dashboard (blocked until Superadmin approval)' })
  dashboard(@CurrentUser() user: RequestUserContext) {
    return this.sellerService.getMyVendorDashboardOverview(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('seller/dashboard')
  @ApiOperation({ summary: 'Operational seller overview and store details' })
  sellerDashboard(@CurrentUser() user: RequestUserContext) {
    return this.sellerService.getMyVendorDashboardOverview(user.userId);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('stores/internal/locations')
  @ApiOperation({ summary: 'Internal: position of every open store' })
  listStoreLocationsInternal() {
    return this.sellerService.listStoreLocationsInternal();
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('stores/internal/lookup')
  @ApiOperation({ summary: 'Internal: owner, location and status of stores' })
  lookupStoresInternal(@Query('ids') ids = '') {
    return this.sellerService.lookupStoresInternal(ids.split(','));
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('seller/store')
  @ApiOperation({ summary: 'Get authenticated seller storefront configuration and branches' })
  getMyStore(@CurrentUser() user: RequestUserContext) {
    return this.sellerService.getMyStore(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Patch('seller/store')
  @ApiOperation({ summary: 'Update authenticated seller storefront hours, images, COD or status' })
  updateMyStore(@CurrentUser() user: RequestUserContext, @Body() dto: UpdateSellerStoreDto) {
    return this.sellerService.updateMyStore(user.userId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('stores/branches')
  @ApiOperation({ summary: 'Create additional vendor store branch (approved vendors only)' })
  createBranch(@CurrentUser() user: RequestUserContext, @Body() dto: CreateStoreBranchDto) {
    return this.sellerService.createBranch(user.userId, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.VENDORS_READ)
  @Get('vendors/admin/applications')
  listApplications(@Query('status') status?: VendorApplicationStatus) {
    return this.sellerService.listApplicationsAdmin(status);
  }

  @ApiBearerAuth()
  @Permissions(Permission.VENDORS_APPROVE)
  @Patch('vendors/admin/applications/:applicationId/review')
  reviewApplication(
    @Param('applicationId') applicationId: string,
    @Body() dto: ReviewVendorApplicationDto,
    @CurrentUser() admin: RequestUserContext,
  ) {
    return this.sellerService.reviewApplication(applicationId, dto, admin.userId);
  }

  @ApiBearerAuth()
  @Permissions(Permission.VENDORS_SUSPEND)
  @Patch('vendors/admin/:vendorId/suspend')
  suspendVendor(
    @Param('vendorId') vendorId: string,
    @Body() body: { suspended: boolean; reason?: string },
  ) {
    return this.sellerService.suspendOrReactivateVendor(vendorId, body.suspended, body.reason);
  }
}
