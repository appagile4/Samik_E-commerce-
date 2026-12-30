import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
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
  SignedMediaRequestDto,
  SubscribeNewsletterDto,
  TicketReplyDto,
  UnregisterDevicePushTokenDto,
} from './dto/engagement.dto';
import { EngagementService } from './engagement.service';
import { SupportTicketService } from './support/support-ticket.service';

@ApiTags('Support, Reviews, Media & Analytics')
@Controller()
export class EngagementController {
  constructor(
    private readonly engagementService: EngagementService,
    private readonly supportTickets: SupportTicketService,
  ) {}

  @ApiBearerAuth()
  @Post('support/tickets')
  async createTicket(@CurrentUser() user: RequestUserContext, @Body() dto: CreateSupportTicketDto) {
    const orderRef = dto.orderId?.trim();
    if (orderRef) await this.supportTickets.assertOrderNumberExists(user, orderRef);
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

  @Public()
  @Post('newsletter/subscribe')
  @ApiOperation({ summary: 'Subscribe an email address to storefront newsletter & flash deals' })
  subscribeNewsletter(@Body() dto: SubscribeNewsletterDto, @Req() req: Request) {
    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0]?.trim() ||
      req.ip ||
      null;
    return this.engagementService.subscribeNewsletter(dto, clientIp);
  }
}
