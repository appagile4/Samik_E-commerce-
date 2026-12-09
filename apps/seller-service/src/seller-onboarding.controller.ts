import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import {
  AdminReviewSellerDocDto,
  AdminSellerActionDto,
  SellerAgreementDto,
  SellerBankDetailsDto,
  SellerBusinessAddressDto,
  SellerBusinessDetailsDto,
  SellerDocumentUploadDto,
  SellerPickupAddressDto,
  SellerProductInfoDto,
  SellerStoreProfileDto,
} from './dto/seller-onboarding.dto';
import { ForwardedAuthHeaders, SellerOnboardingService } from './seller-onboarding.service';

@ApiTags('Flipkart-Style 12-Step Seller Onboarding & Admin KYC')
@ApiBearerAuth()
@Controller()
export class SellerOnboardingController {
  constructor(private readonly onboardingService: SellerOnboardingService) {}

  @Roles(UserRole.VENDOR)
  @Get('seller/onboarding-status')
  @ApiOperation({ summary: 'Get 12-step seller onboarding completion %, status & saved sections' })
  getOnboardingStatus(@CurrentUser() user: RequestUserContext, @Req() req: Request) {
    return this.onboardingService.getOnboardingStatus(user, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Get('seller/profile')
  @ApiOperation({
    summary: 'Get complete sanitized seller profile (never exposes raw bank number)',
  })
  getSellerProfile(@CurrentUser() user: RequestUserContext, @Req() req: Request) {
    return this.onboardingService.getSellerProfile(user, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/documents/upload-signature')
  @ApiOperation({
    summary: 'Generate authenticated Cloudinary upload parameters for private KYC files',
  })
  createDocumentUploadSignature() {
    return this.onboardingService.createSignedDocumentUploadParams();
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/business-details')
  @ApiOperation({ summary: 'Step 4: Save seller business details (unique PAN & GSTIN/VAT)' })
  saveBusinessDetails(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerBusinessDetailsDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.saveBusinessDetails(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/documents')
  @ApiOperation({
    summary: 'Step 5: Register uploaded private KYC document or replace rejected doc',
  })
  uploadDocument(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerDocumentUploadDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.uploadDocument(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(
    UserRole.VENDOR,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.VENDOR_VERIFICATION_ADMIN,
  )
  @Get('seller/documents/:docId/signed-url')
  @ApiOperation({
    summary: 'Generate short-lived (300s) signed URL for owner or Admin doc preview',
  })
  getSignedDocumentUrl(@CurrentUser() user: RequestUserContext, @Param('docId') docId: string) {
    return this.onboardingService.getSignedDocumentDownloadUrl(user, docId);
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/business-address')
  @ApiOperation({ summary: 'Step 6: Save registered business address' })
  saveBusinessAddress(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerBusinessAddressDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.saveBusinessAddress(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/pickup-address')
  @ApiOperation({
    summary: 'Step 7: Save pickup/warehouse address (supports sameAsBusinessAddress)',
  })
  savePickupAddress(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerPickupAddressDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.savePickupAddress(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/bank-details')
  @ApiOperation({ summary: 'Step 8: Encrypt AES-256-GCM bank details, mask & verify account' })
  saveBankDetails(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerBankDetailsDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.saveBankDetails(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/store-profile')
  @ApiOperation({ summary: 'Step 9: Save storefront branding, return address & policy' })
  saveStoreProfile(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerStoreProfileDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.saveStoreProfile(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/product-info')
  @ApiOperation({
    summary: 'Step 10: Save primary product category, brand ownership & catalog info',
  })
  saveProductInfo(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerProductInfoDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.saveProductInfo(user, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/agreement')
  @ApiOperation({ summary: 'Step 11: Accept all 7 seller policies with version & IP timestamp' })
  acceptAgreement(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SellerAgreementDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.acceptAgreement(
      user,
      dto,
      req.ip || '',
      this.extractAuthHeaders(req),
    );
  }

  @Roles(UserRole.VENDOR)
  @Post('seller/submit')
  @ApiOperation({
    summary: 'Step 12: Validate completeness & submit application for Admin approval',
  })
  submitOnboarding(@CurrentUser() user: RequestUserContext, @Req() req: Request) {
    return this.onboardingService.submitOnboarding(user, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_READ)
  @Get('admin/sellers')
  @ApiOperation({ summary: 'Admin: List sellers with KYC & verification summary' })
  adminListSellers(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.onboardingService.adminListSellers({ status, search, page, limit });
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_READ)
  @Get('admin/sellers/:id')
  @ApiOperation({
    summary: 'Admin: Full seller onboarding inspection with signed doc URLs & audit logs',
  })
  adminGetSellerDetail(@Param('id') id: string) {
    return this.onboardingService.adminGetSellerDetail(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_APPROVE)
  @Patch('admin/sellers/:id/documents/:docId/review')
  @ApiOperation({ summary: 'Admin: Mark uploaded seller document VERIFIED or REJECTED' })
  adminReviewDocument(
    @CurrentUser() admin: RequestUserContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Body() dto: AdminReviewSellerDocDto,
  ) {
    return this.onboardingService.adminReviewDocument(admin, id, docId, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_APPROVE)
  @Post('admin/sellers/:id/approve')
  @ApiOperation({
    summary: 'Admin: Approve seller, activate live Vendor/Store & link Identity role',
  })
  adminApproveSeller(
    @CurrentUser() admin: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: AdminSellerActionDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.adminApproveSeller(admin, id, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_APPROVE)
  @Post('admin/sellers/:id/reject')
  @ApiOperation({ summary: 'Admin: Reject seller application with mandatory reason' })
  adminRejectSeller(
    @CurrentUser() admin: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: AdminSellerActionDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.adminRejectSeller(admin, id, dto, this.extractAuthHeaders(req));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_APPROVE)
  @Post('admin/sellers/:id/request-documents')
  @ApiOperation({ summary: 'Admin: Request document re-upload and notify seller' })
  adminRequestDocuments(
    @CurrentUser() admin: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: AdminSellerActionDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.adminRequestDocuments(
      admin,
      id,
      dto,
      this.extractAuthHeaders(req),
    );
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN, UserRole.VENDOR_VERIFICATION_ADMIN)
  @Permissions(Permission.VENDORS_SUSPEND)
  @Post('admin/sellers/:id/suspend')
  @ApiOperation({ summary: 'Admin: Suspend seller account & deactivate live storefront' })
  adminSuspendSeller(
    @CurrentUser() admin: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: AdminSellerActionDto,
    @Req() req: Request,
  ) {
    return this.onboardingService.adminSuspendSeller(admin, id, dto, this.extractAuthHeaders(req));
  }

  private extractAuthHeaders(req: Request): ForwardedAuthHeaders {
    return {
      ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      ...(req.headers['x-internal-user-context']
        ? { 'x-internal-user-context': String(req.headers['x-internal-user-context']) }
        : {}),
      ...(req.headers['x-internal-signature']
        ? { 'x-internal-signature': String(req.headers['x-internal-signature']) }
        : {}),
    };
  }
}
