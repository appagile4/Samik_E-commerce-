import { Body, Controller, Get, Headers, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { AnyPermission, Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import {
  CancelOrderDto,
  CreateReplacementExchangeDto,
  CreateReturnRequestDto,
  PlaceOrderDto,
  RecordReturnInspectionDto,
  ReviewReplacementExchangeDto,
  ReviewReturnRequestDto,
  UpdateSuborderStatusDto,
  UpsertReturnPolicyDto,
} from './dto/order.dto';
import { OrderEventsConsumer } from './order.events';
import { OrderService } from './order.service';
import { ReturnsReplacementsService } from './returns-replacements.service';

@ApiTags('Orders, Seller Suborders, Returns, Inspections & Replacements')
@ApiBearerAuth()
@Controller()
export class OrderController {
  constructor(
    private readonly orderService: OrderService,
    private readonly returnsReplacements: ReturnsReplacementsService,
    private readonly orderEvents: OrderEventsConsumer,
  ) {}

  @Roles(UserRole.CUSTOMER)
  @Post('orders')
  @ApiOperation({
    summary: 'Place multi-vendor order (Parent Order + Vendor Suborders + Atomic Reserve)',
  })
  placeOrder(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: PlaceOrderDto,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.orderService.placeOrder(user, dto, idempotencyKey);
  }

  @Roles(UserRole.CUSTOMER)
  @Get('orders/my')
  @ApiOperation({ summary: 'List customer orders with seller suborders' })
  myOrders(@CurrentUser() user: RequestUserContext) {
    return this.orderService.getMyOrders(user.userId);
  }

  @Roles(
    UserRole.CUSTOMER,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.OPERATIONS_ADMIN,
    UserRole.SUPPORT_MANAGER,
    UserRole.SUPPORT_AGENT,
    UserRole.CUSTOMER_SUPPORT,
    UserRole.RETURN_MANAGER,
  )
  @Get('orders/:orderId')
  @ApiOperation({ summary: 'Get detailed order by ID (customer-owned or admin)' })
  getOrder(@CurrentUser() user: RequestUserContext, @Param('orderId') orderId: string) {
    return this.orderService.getOrderDetail(user, orderId);
  }

  @Roles(UserRole.CUSTOMER)
  @Post('orders/:orderId/cancel')
  @ApiOperation({ summary: 'Cancel eligible order or seller suborder' })
  cancelOrder(
    @CurrentUser() user: RequestUserContext,
    @Param('orderId') orderId: string,
    @Body() dto: CancelOrderDto,
  ) {
    return this.orderService.cancelOrder(user, orderId, dto);
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/vendor/suborders')
  @ApiOperation({ summary: 'List authenticated seller suborders (tenant-isolated)' })
  vendorSuborders(@CurrentUser() user: RequestUserContext, @Query('status') status?: string) {
    return this.orderService.getVendorSuborders(user, status);
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/seller/suborders')
  @ApiOperation({ summary: 'List authenticated seller suborders (tenant-isolated)' })
  sellerSuborders(@CurrentUser() user: RequestUserContext, @Query('status') status?: string) {
    return this.orderService.getVendorSuborders(user, status);
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/seller/analytics')
  @ApiOperation({ summary: 'Real PostgreSQL sales, orders & product performance analytics' })
  sellerAnalytics(
    @CurrentUser() user: RequestUserContext,
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.orderService.getVendorAnalytics(user, { range, from, to });
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/seller/returns')
  @ApiOperation({ summary: 'List return & replacement requests for seller suborders' })
  sellerReturns(@CurrentUser() user: RequestUserContext, @Query('status') status?: string) {
    return this.orderService.getVendorReturns(user, status);
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/seller/replacements')
  @ApiOperation({ summary: 'List replacement & exchange requests for the signed-in seller' })
  sellerReplacements(@CurrentUser() user: RequestUserContext) {
    return this.returnsReplacements.getVendorReplacements(user);
  }

  @Roles(UserRole.VENDOR)
  @Patch('orders/seller/replacements/:replacementId/review')
  @ApiOperation({ summary: 'Seller: approve, reject or complete a replacement request' })
  reviewSellerReplacement(
    @CurrentUser() user: RequestUserContext,
    @Param('replacementId') replacementId: string,
    @Body() dto: ReviewReplacementExchangeDto,
  ) {
    return this.returnsReplacements.reviewReplacementOrExchange(user, replacementId, dto);
  }

  @Roles(UserRole.VENDOR)
  @Patch('orders/seller/returns/:returnId/review')
  @ApiOperation({
    summary: 'Seller approve, dispute, reject, or schedule reverse pickup on customer return',
  })
  reviewSellerReturn(
    @CurrentUser() user: RequestUserContext,
    @Param('returnId') returnId: string,
    @Body() dto: ReviewReturnRequestDto,
  ) {
    return this.returnsReplacements.reviewReturnAdvanced(user, returnId, dto);
  }

  @Roles(UserRole.VENDOR)
  @Get('orders/seller/suborders/:suborderId')
  @ApiOperation({ summary: 'Get detailed seller suborder, items, history & shipping address' })
  sellerSuborderDetail(
    @CurrentUser() user: RequestUserContext,
    @Param('suborderId') suborderId: string,
  ) {
    return this.orderService.getVendorSuborderDetail(user, suborderId);
  }

  @Roles(UserRole.VENDOR)
  @Patch('orders/vendor/suborders/:suborderId/status')
  @ApiOperation({
    summary: 'Advance seller suborder state (triggers Dispatch when READY_FOR_PICKUP)',
  })
  updateSuborderStatus(
    @CurrentUser() user: RequestUserContext,
    @Param('suborderId') suborderId: string,
    @Body() dto: UpdateSuborderStatusDto,
  ) {
    return this.orderService.transitionSuborderStatus(user, suborderId, dto, false);
  }

  @Roles(UserRole.VENDOR)
  @Patch('orders/seller/suborders/:suborderId/status')
  @ApiOperation({
    summary: 'Advance seller suborder state (triggers Dispatch when READY_FOR_PICKUP)',
  })
  updateSellerSuborderStatus(
    @CurrentUser() user: RequestUserContext,
    @Param('suborderId') suborderId: string,
    @Body() dto: UpdateSuborderStatusDto,
  ) {
    return this.orderService.transitionSuborderStatus(user, suborderId, dto, false);
  }

  // ============================================================================
  // RETURNS, POLICIES, WAREHOUSE INSPECTIONS & REPLACEMENTS/EXCHANGES
  // ============================================================================

  @Public()
  @Get('return-policies')
  @ApiOperation({ summary: 'List active configurable return/replacement/exchange policies' })
  listReturnPolicies() {
    return this.returnsReplacements.listReturnPolicies();
  }

  @AnyPermission(Permission.SETTINGS_UPDATE, Permission.RETURNS_MANAGE)
  @Put('admin/return-policies')
  @ApiOperation({ summary: 'Admin: Configure global/category/seller/product return policy' })
  upsertReturnPolicy(@CurrentUser() admin: RequestUserContext, @Body() dto: UpsertReturnPolicyDto) {
    return this.returnsReplacements.upsertReturnPolicy(admin, dto);
  }

  @Roles(UserRole.CUSTOMER)
  @Post('returns')
  @ApiOperation({
    summary: 'Customer: Submit policy-validated Return, Replacement, or Variant Exchange request',
  })
  createReturn(@CurrentUser() user: RequestUserContext, @Body() dto: CreateReturnRequestDto) {
    return this.returnsReplacements.submitReturnOrReplacement(user, dto);
  }

  @Roles(UserRole.CUSTOMER)
  @Get('returns/my')
  @ApiOperation({ summary: 'Customer: List my returns, inspections & replacements' })
  getMyReturns(@CurrentUser() user: RequestUserContext) {
    return this.returnsReplacements.getMyReturnsAndReplacements(user.userId);
  }

  @Roles(UserRole.CUSTOMER)
  @Post('replacements')
  @ApiOperation({ summary: 'Customer: Create standalone Replacement or Variant Exchange request' })
  createReplacement(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateReplacementExchangeDto,
  ) {
    return this.returnsReplacements.createReplacementOrExchange(user, dto);
  }

  @Permissions(Permission.RETURNS_MANAGE)
  @Patch('admin/returns/:returnId/review')
  @ApiOperation({ summary: 'Return Manager / Admin: Approve, reject or schedule reverse pickup' })
  adminReviewReturn(
    @CurrentUser() admin: RequestUserContext,
    @Param('returnId') returnId: string,
    @Body() dto: ReviewReturnRequestDto,
  ) {
    return this.returnsReplacements.reviewReturnAdvanced(admin, returnId, dto);
  }

  @Permissions(Permission.INSPECTIONS_MANAGE)
  @Post('admin/returns/:returnId/inspect')
  @ApiOperation({ summary: 'Warehouse QC: Record detailed return inspection report & outcome' })
  inspectReturn(
    @CurrentUser() inspector: RequestUserContext,
    @Param('returnId') returnId: string,
    @Body() dto: RecordReturnInspectionDto,
  ) {
    return this.returnsReplacements.recordWarehouseInspection(inspector, returnId, dto);
  }

  @Permissions(Permission.REFUNDS_APPROVE)
  @Post('admin/returns/:returnId/refund')
  @ApiOperation({ summary: 'Execute gateway refund for inspected/approved return request' })
  executeReturnRefund(
    @CurrentUser() admin: RequestUserContext,
    @Param('returnId') returnId: string,
    @Body() body: { reason?: string },
  ) {
    return this.returnsReplacements.executeRefundForReturn(admin, returnId, body?.reason);
  }

  @Permissions(Permission.RETURNS_MANAGE)
  @Patch('admin/replacements/:replacementId/review')
  reviewReplacement(
    @CurrentUser() actor: RequestUserContext,
    @Param('replacementId') replacementId: string,
    @Body() dto: ReviewReplacementExchangeDto,
  ) {
    return this.returnsReplacements.reviewReplacementOrExchange(actor, replacementId, dto);
  }

  @Permissions(Permission.ORDERS_MANAGE)
  @Patch('orders/admin/suborders/:suborderId/status')
  @ApiOperation({ summary: 'Admin/Operations suborder status override' })
  adminUpdateSuborder(
    @CurrentUser() user: RequestUserContext,
    @Param('suborderId') suborderId: string,
    @Body() dto: UpdateSuborderStatusDto,
  ) {
    return this.orderService.transitionSuborderStatus(user, suborderId, dto);
  }

  @Permissions(Permission.ORDERS_MANAGE)
  @Get('admin/orders')
  @ApiOperation({ summary: 'Admin: List all orders with seller suborders & payment status' })
  adminListOrders(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('customerIds') customerIds?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.orderService.adminListOrders({ status, search, customerIds, page, limit });
  }

  @Permissions(Permission.ORDERS_MANAGE)
  @Get('admin/returns')
  @ApiOperation({ summary: 'Admin: List return requests, inspections, replacements & policies' })
  adminListReturns() {
    return this.returnsReplacements.adminReturnsAndInspectionsQueue();
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('orders/internal/delivery-sync')
  @ApiOperation({ summary: 'Internal: synchronize delivery status updates when RabbitMQ is offline' })
  async syncDeliveryEvent(
    @Body() body: { eventName: DomainEventName; payload: Record<string, unknown> },
  ) {
    await this.orderEvents.handleEvent(body.eventName, body.payload || {});
    return { synced: true };
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('orders/internal/no-partner-cancel')
  @ApiOperation({ summary: 'Internal: cancel suborder when no delivery partner accepts within 15 minutes' })
  cancelForNoDeliveryPartner(
    @Body() body: { orderId: string; suborderId?: string; reason?: string },
  ) {
    return this.orderService.cancelForNoDeliveryPartner(body);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('orders/internal/:orderId/owner')
  @ApiOperation({ summary: 'Internal: resolve order customer owner ID & summary' })
  getOrderOwnerInternal(@Param('orderId') orderId: string) {
    return this.orderService.getOrderOwnerInternal(orderId);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('orders/internal/customer/:customerId/order-count')
  @ApiOperation({ summary: 'Internal: number of non-cancelled orders of a customer' })
  countCustomerOrdersInternal(@Param('customerId') customerId: string) {
    return this.orderService.countCustomerOrdersInternal(customerId);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('orders/internal/coupon-usage/:code')
  @ApiOperation({ summary: 'Internal: non-cancelled orders that used a coupon' })
  countCouponUsageInternal(
    @Param('code') code: string,
    @Query('customerId') customerId: string,
  ) {
    return this.orderService.countCouponUsageInternal(code, customerId);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('orders/internal/by-number/:orderNumber')
  @ApiOperation({ summary: 'Internal: resolve an order or suborder number' })
  findOrderByNumberInternal(@Param('orderNumber') orderNumber: string) {
    return this.orderService.findOrderByNumberInternal(orderNumber);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('orders/internal/customer/:customerId/deletion-eligibility')
  @ApiOperation({ summary: 'Internal: check whether customer has active orders or open returns' })
  getCustomerDeletionEligibilityInternal(@Param('customerId') customerId: string) {
    return this.orderService.getCustomerDeletionEligibilityInternal(customerId);
  }
}
