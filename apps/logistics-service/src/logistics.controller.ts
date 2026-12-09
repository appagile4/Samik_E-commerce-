import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { DeliveryStatus, Permission, RequestUserContext, UserRole } from '@app/common';
import {
  CompleteDeliveryOtpDto,
  CreateReversePickupDto,
  MarkDeliveryPickupDto,
  ReportFailedDeliveryDto,
  RequestDispatchDto,
  ReviewPartnerDto,
  SavePartnerApplicationStepDto,
  SubmitPartnerOnboardingDto,
  UpdatePartnerLocationDto,
} from './dto/logistics.dto';
import { LogisticsService } from './logistics.service';
import { PartnerPortalService } from './partner-portal.service';

@ApiTags('Delivery Partners, 7-Step Onboarding, Dispatch, Reverse Pickups & OTP Verification')
@ApiBearerAuth()
@Controller()
export class LogisticsController {
  constructor(
    private readonly logisticsService: LogisticsService,
    private readonly partnerPortal: PartnerPortalService,
  ) {}

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/onboarding')
  submitOnboarding(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SubmitPartnerOnboardingDto,
  ) {
    return this.logisticsService.submitOnboarding(user.userId, dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/application/step')
  @ApiOperation({
    summary: 'Save or submit 7-step Delivery Partner KYC onboarding application',
  })
  saveApplicationStep(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SavePartnerApplicationStepDto,
  ) {
    return this.partnerPortal.saveApplicationStep(user, dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery-partners/me')
  @ApiOperation({
    summary: 'Get authenticated delivery partner application, masked KYC profile & stats',
  })
  getMyApplicationAndProfile(@CurrentUser() user: RequestUserContext) {
    return this.partnerPortal.getMyApplicationAndProfile(user);
  }

  @Permissions(Permission.DELIVERY_MANAGE)
  @Get('admin/delivery-partner-applications')
  @ApiOperation({ summary: 'Admin: List 7-step delivery partner onboarding applications' })
  adminListApplications(
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.partnerPortal.adminListApplications({ status, page, limit });
  }

  @Permissions(Permission.DELIVERY_MANAGE)
  @Patch('delivery-partners/admin/:partnerId/review')
  reviewPartner(
    @CurrentUser() admin: RequestUserContext,
    @Param('partnerId') partnerId: string,
    @Body() dto: ReviewPartnerDto,
  ) {
    return this.partnerPortal.adminReviewPartnerOrApplication(admin, partnerId, dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/availability')
  setAvailability(@CurrentUser() user: RequestUserContext, @Body() body: { isOnline: boolean }) {
    return this.logisticsService.setOnlineStatus(user.userId, body.isOnline);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/location')
  updateLocation(@CurrentUser() user: RequestUserContext, @Body() dto: UpdatePartnerLocationDto) {
    return this.logisticsService.updateLocation(user.userId, dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery-partners/tasks')
  @ApiOperation({
    summary: 'Delivery Boy Portal: List assigned, offered, return & completed tasks',
  })
  getMyTasks(
    @CurrentUser() user: RequestUserContext,
    @Query('jobType') jobType?: string,
    @Query('bucket') bucket?: string,
  ) {
    return this.partnerPortal.getPartnerTasks(user, { jobType, bucket });
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery-partners/tasks/:deliveryId')
  getMyTaskDetail(
    @CurrentUser() user: RequestUserContext,
    @Param('deliveryId') deliveryId: string,
  ) {
    return this.partnerPortal.getPartnerTaskDetail(user, deliveryId);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/tasks/:deliveryId/pickup')
  markPickedUpWithProof(
    @CurrentUser() user: RequestUserContext,
    @Param('deliveryId') deliveryId: string,
    @Body() dto: MarkDeliveryPickupDto,
  ) {
    return this.partnerPortal.recordPickupWithProof(user, deliveryId, dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery-partners/tasks/:deliveryId/failed')
  reportFailedDelivery(
    @CurrentUser() user: RequestUserContext,
    @Param('deliveryId') deliveryId: string,
    @Body() dto: ReportFailedDeliveryDto,
  ) {
    return this.partnerPortal.reportFailedDelivery(user, deliveryId, dto);
  }

  @InternalOnly()
  @Post('logistics/reverse-pickup')
  @ApiOperation({ summary: 'Dispatch reverse pickup rider for an approved return request' })
  createReversePickup(@Body() dto: CreateReversePickupDto) {
    return this.partnerPortal.createReversePickupJob(dto);
  }

  @Roles(
    UserRole.VENDOR,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.DELIVERY_OPS_ADMIN,
    UserRole.DELIVERY_OPS_MANAGER,
    UserRole.OPERATIONS_ADMIN,
  )
  @Post('dispatch/request')
  @ApiOperation({ summary: 'Trigger Blinkit-style nearest partner dispatch for ready suborder' })
  requestDispatch(@Body() dto: RequestDispatchDto) {
    return this.logisticsService.createAndDispatchDelivery(dto);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('dispatch/:deliveryId/accept')
  accept(@CurrentUser() user: RequestUserContext, @Param('deliveryId') deliveryId: string) {
    return this.logisticsService.acceptAssignment(user.userId, deliveryId);
  }

  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('dispatch/:deliveryId/reject')
  reject(@CurrentUser() user: RequestUserContext, @Param('deliveryId') deliveryId: string) {
    return this.logisticsService.rejectAssignment(user.userId, deliveryId);
  }

  @Roles(
    UserRole.DELIVERY_PARTNER,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.DELIVERY_OPS_ADMIN,
    UserRole.DELIVERY_OPS_MANAGER,
    UserRole.OPERATIONS_ADMIN,
  )
  @Patch('deliveries/:deliveryId/status')
  updateStatus(
    @CurrentUser() user: RequestUserContext,
    @Param('deliveryId') deliveryId: string,
    @Body() body: { status: DeliveryStatus },
  ) {
    return this.logisticsService.transitionDeliveryStatus(user, deliveryId, body.status);
  }

  @Roles(
    UserRole.DELIVERY_PARTNER,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.DELIVERY_OPS_ADMIN,
    UserRole.DELIVERY_OPS_MANAGER,
    UserRole.OPERATIONS_ADMIN,
  )
  @Post('deliveries/:deliveryId/complete')
  @ApiOperation({ summary: 'Complete delivery using customer OTP or audited Ops override' })
  complete(
    @CurrentUser() user: RequestUserContext,
    @Param('deliveryId') deliveryId: string,
    @Body() dto: CompleteDeliveryOtpDto,
  ) {
    return this.logisticsService.completeWithOtp(user, deliveryId, dto);
  }

  @Roles(UserRole.VENDOR)
  @Get('deliveries/seller/my')
  @ApiOperation({ summary: 'List seller shipments without exposing internal OTP hashes' })
  listSellerDeliveries(
    @CurrentUser() user: RequestUserContext,
    @Query('status') status?: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.logisticsService.listSellerDeliveries(user, status);
  }

  @Roles(UserRole.VENDOR)
  @Get('logistics/warehouses/my')
  @ApiOperation({ summary: 'List authenticated seller pickup warehouses' })
  listMyWarehouses(@CurrentUser() user: RequestUserContext) {
    return this.logisticsService.listSellerWarehouses(user);
  }

  @Roles(UserRole.VENDOR)
  @Patch('logistics/warehouses/:warehouseId')
  @ApiOperation({ summary: 'Update seller-owned pickup warehouse location or contact details' })
  updateMyWarehouse(
    @CurrentUser() user: RequestUserContext,
    @Param('warehouseId') warehouseId: string,
    @Body()
    body: {
      warehouseName?: string;
      contactPerson?: string;
      mobileNumber?: string;
      address?: string;
      state?: string;
      city?: string;
      pinCode?: string;
      landmark?: string;
      warehouseType?: string;
    },
  ) {
    return this.logisticsService.updateSellerWarehouse(user, warehouseId, body);
  }

  @Roles(UserRole.VENDOR)
  @Post('logistics/warehouses')
  @ApiOperation({ summary: 'Register or update seller warehouse pickup location' })
  saveWarehouse(
    @CurrentUser() user: RequestUserContext,
    @Body()
    body: {
      sellerId: string;
      ownerUserId?: string;
      vendorId?: string;
      warehouseName: string;
      contactPerson: string;
      mobileNumber: string;
      address: string;
      country: string;
      state: string;
      city: string;
      pinCode: string;
      landmark?: string;
      warehouseType: string;
    },
  ) {
    return this.logisticsService.saveWarehouse(user, body);
  }

  @Permissions(Permission.DELIVERY_MANAGE)
  @Get('admin/deliveries')
  @ApiOperation({ summary: 'Admin: List delivery jobs across statuses' })
  adminListDeliveries(
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.logisticsService.adminListDeliveries({ status, page, limit });
  }

  @Permissions(Permission.DELIVERY_MANAGE)
  @Get('admin/delivery-partners')
  @ApiOperation({ summary: 'Admin: List delivery riders & online availability' })
  adminListDeliveryPartners(
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.logisticsService.adminListDeliveryPartners({ status, page, limit });
  }

  @Permissions(Permission.DELIVERY_MANAGE)
  @Get('admin/warehouses')
  @ApiOperation({ summary: 'Admin: List synced seller pickup warehouses' })
  adminListWarehouses(@Query('page') page?: number, @Query('limit') limit?: number) {
    return this.logisticsService.adminListWarehouses({ page, limit });
  }
}
