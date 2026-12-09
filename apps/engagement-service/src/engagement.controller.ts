import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import {
  AnswerQuestionDto,
  CreateQuestionDto,
  CreateReviewDto,
  CreateSupportTicketDto,
  RegisterDevicePushTokenDto,
  ReplyReviewDto,
  SendTestNotificationDto,
  SignedMediaRequestDto,
  TicketReplyDto,
  UnregisterDevicePushTokenDto,
} from './dto/engagement.dto';
import { EngagementService } from './engagement.service';

@ApiTags('Notifications, Support, Reviews, Media & Analytics')
@Controller()
export class EngagementController {
  constructor(private readonly engagementService: EngagementService) {}

  @ApiBearerAuth()
  @Get('notifications/me')
  listMyNotifications(@CurrentUser() user: RequestUserContext) {
    return this.engagementService.listMyNotifications(user.userId);
  }

  @Public()
  @Get('notifications/push/capabilities')
  @ApiOperation({ summary: 'Get active mobile & web push capabilities + VAPID public key' })
  pushCapabilities() {
    return this.engagementService.getPushCapabilities();
  }

  @ApiBearerAuth()
  @Post('notifications/devices/register')
  @ApiOperation({ summary: 'Register Android FCM, iOS APNs, Expo Push, or Web Push subscription' })
  registerPushDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RegisterDevicePushTokenDto,
  ) {
    return this.engagementService.registerDevicePushToken(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('notifications/devices/unregister')
  @ApiOperation({ summary: 'Unregister push token on logout or account switch' })
  unregisterPushDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UnregisterDevicePushTokenDto,
  ) {
    return this.engagementService.unregisterDevicePushToken(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('notifications/test')
  @ApiOperation({ summary: 'Send a live test notification via In-App, Socket.IO, and Push' })
  sendTestNotification(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SendTestNotificationDto,
  ) {
    return this.engagementService.sendTestNotification(user, dto);
  }

  @ApiBearerAuth()
  @Patch('notifications/:notificationId/read')
  markNotificationRead(
    @CurrentUser() user: RequestUserContext,
    @Param('notificationId') notificationId: string,
  ) {
    return this.engagementService.markNotificationRead(user.userId, notificationId);
  }

  @ApiBearerAuth()
  @Post('notifications/read-all')
  markAllNotificationsRead(@CurrentUser() user: RequestUserContext) {
    return this.engagementService.markAllNotificationsRead(user.userId);
  }

  @ApiBearerAuth()
  @Post('support/tickets')
  createTicket(@CurrentUser() user: RequestUserContext, @Body() dto: CreateSupportTicketDto) {
    return this.engagementService.createTicket(user, dto);
  }

  @ApiBearerAuth()
  @Get('support/tickets/my')
  listMyTickets(@CurrentUser() user: RequestUserContext) {
    return this.engagementService.listMyTickets(user.userId);
  }

  @ApiBearerAuth()
  @Get('support/tickets/:ticketId')
  getTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
  ): Promise<Record<string, unknown>> {
    return this.engagementService.getTicketForUser(user, ticketId);
  }

  @ApiBearerAuth()
  @Post('support/tickets/:ticketId/reply')
  replyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: TicketReplyDto,
  ) {
    return this.engagementService.replyToTicket(user, ticketId, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SUPPORT_MANAGE)
  @Post('support/tickets/:ticketId/internal-notes')
  addInternalNote(
    @CurrentUser() agent: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() body: { note: string },
  ) {
    return this.engagementService.addInternalNote(agent, ticketId, body.note);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SUPPORT_ASSIGN)
  @Patch('support/tickets/:ticketId/assign')
  assignTicket(@Param('ticketId') ticketId: string, @Body() body: { agentId: string }) {
    return this.engagementService.assignTicket(ticketId, body.agentId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('reviews')
  createReview(@CurrentUser() user: RequestUserContext, @Body() dto: CreateReviewDto) {
    return this.engagementService.createVerifiedReview(user, dto);
  }

  @Public()
  @Get('reviews/public/product/:productId')
  listProductReviews(@Param('productId') productId: string) {
    return this.engagementService.listProductReviews(productId);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Get('reviews/admin')
  @ApiOperation({ summary: 'Admin list all customer reviews with photos and product info' })
  listReviewsAdmin(
    @Query('rating') rating?: string,
    @Query('productId') productId?: string,
    @Query('search') search?: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.engagementService.listReviewsAdmin({
      rating: rating ? Number(rating) : undefined,
      productId,
      search,
    });
  }

  @ApiBearerAuth()
  @Roles(
    UserRole.CUSTOMER,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF_ADMIN,
    UserRole.OPERATIONS_ADMIN,
    UserRole.SUPPORT_MANAGER,
  )
  @Delete('reviews/:reviewId')
  @ApiOperation({ summary: 'Delete a product review (restricted to review author or admin)' })
  deleteReview(
    @CurrentUser() user: RequestUserContext,
    @Param('reviewId') reviewId: string,
  ) {
    return this.engagementService.deleteReview(user, reviewId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('reviews/seller/my')
  listSellerReviews(@CurrentUser() user: RequestUserContext, @Query('rating') rating?: number) {
    return this.engagementService.listVendorReviews(user, rating ? Number(rating) : undefined);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('reviews/seller/:reviewId/reply')
  replySellerReview(
    @CurrentUser() user: RequestUserContext,
    @Param('reviewId') reviewId: string,
    @Body() dto: ReplyReviewDto,
  ) {
    return this.engagementService.replyToVendorReview(user, reviewId, dto);
  }

  @Public()
  @Get('questions/public/product/:productId')
  listProductQuestions(@Param('productId') productId: string) {
    return this.engagementService.listPublicProductQuestions(productId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('questions')
  askProductQuestion(@CurrentUser() user: RequestUserContext, @Body() dto: CreateQuestionDto) {
    return this.engagementService.createProductQuestion(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('questions/seller/my')
  listSellerQuestions(@CurrentUser() user: RequestUserContext, @Query('status') status?: string) {
    return this.engagementService.listVendorQuestions(user, status);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('questions/seller/:questionId/reply')
  answerSellerQuestion(
    @CurrentUser() user: RequestUserContext,
    @Param('questionId') questionId: string,
    @Body() dto: AnswerQuestionDto,
  ) {
    return this.engagementService.answerVendorQuestion(user, questionId, dto);
  }

  @ApiBearerAuth()
  @Post('media/signed-upload')
  @ApiOperation({
    summary: 'Generate backend-signed Cloudinary upload parameters (public or KYC private)',
  })
  signedUpload(@Body() dto: SignedMediaRequestDto) {
    return this.engagementService.createSignedMediaUpload(dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.ANALYTICS_READ)
  @Get('analytics/superadmin/overview')
  @ApiOperation({ summary: 'Real database Superadmin metrics (GMV, orders, commissions, tickets)' })
  analytics(@Query('from') from?: string, @Query('to') to?: string) {
    return this.engagementService.getSuperadminAnalytics(from, to);
  }

  @ApiBearerAuth()
  @Permissions(Permission.AUDIT_READ)
  @Get('audit-logs')
  auditLogs() {
    return this.engagementService.listAuditLogs();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SUPPORT_MANAGE)
  @Get('admin/support/tickets')
  @ApiOperation({ summary: 'Admin list all customer, seller & rider support tickets' })
  adminTickets(@Query('status') status?: string) {
    return this.engagementService.listTicketsAdmin(status);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Get('admin/notification-templates')
  @ApiOperation({ summary: 'Admin list customizable multi-channel notification templates' })
  listNotificationTemplates() {
    return this.engagementService.listNotificationTemplates();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('admin/notification-templates')
  @ApiOperation({ summary: 'Admin create or update notification template by eventKey' })
  upsertNotificationTemplate(
    @Body()
    body: {
      eventKey: string;
      titleTemplate: string;
      bodyTemplate: string;
      channels?: string[];
      isActive?: boolean;
    },
  ) {
    return this.engagementService.upsertNotificationTemplate(body);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('notifications/internal/dispatch')
  @ApiOperation({ summary: 'Internal fallback notification dispatch when RabbitMQ is offline' })
  async internalDispatch(
    @Body() body: { eventName: DomainEventName; payload: Record<string, unknown> },
  ) {
    await this.engagementService.processNotificationEvent(
      `internal-${Date.now()}`,
      body.eventName,
      body.payload,
      true,
    );
    return { dispatched: true };
  }
}
