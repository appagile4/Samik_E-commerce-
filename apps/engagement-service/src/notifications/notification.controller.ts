import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { AnyPermission, Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import {
  RefreshDevicePushTokenDto,
  RegisterDevicePushTokenDto,
  UnregisterDevicePushTokenDto,
} from '../dto/engagement.dto';
import { EngagementService } from '../engagement.service';
import {
  CreateBroadcastCampaignDto,
  PreviewAudienceDto,
  SendCampaignActionDto,
  UpdateBroadcastCampaignDto,
  UpdateNotificationPreferencesDto,
  UpdateNotificationSettingsDto,
  UpsertBroadcastTemplateDto,
  UpsertNotificationCategoryDto,
} from './notification.dto';
import { NotificationAudienceService } from './notification-audience.service';
import { NotificationBroadcastService } from './notification-broadcast.service';
import {
  NotificationDeliveryService,
  type UserNotificationPreferenceView,
} from './notification-delivery.service';

@ApiTags('Centralized Notifications & Broadcast Management')
@Controller()
export class NotificationController {
  constructor(
    private readonly engagementService: EngagementService,
    private readonly broadcastService: NotificationBroadcastService,
    private readonly audienceService: NotificationAudienceService,
    private readonly deliveryService: NotificationDeliveryService,
  ) {}

  // =========================================================================
  // SUPER ADMIN & AUTHORIZED STAFF NOTIFICATION MANAGEMENT CONSOLE
  // =========================================================================

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/broadcast')
  @ApiOperation({ summary: 'Create a draft, immediate, or scheduled multi-channel broadcast' })
  createBroadcast(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: CreateBroadcastCampaignDto,
  ) {
    return this.broadcastService.createCampaign(actor, dto);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/preview-audience')
  @ApiOperation({ summary: 'Resolve and preview masked eligible audience counts & exclusions' })
  previewAudience(@CurrentUser() actor: RequestUserContext, @Body() dto: PreviewAudienceDto) {
    return this.broadcastService.previewAudience(actor, dto);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
    Permission.NOTIFICATIONS_ANALYTICS_READ,
  )
  @Get('admin/notifications/recipients/search')
  @ApiOperation({ summary: 'Search eligible individual recipients for targeted broadcasts' })
  searchRecipients(
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('department') department?: string,
    @Query('limit') limit?: string,
  ) {
    return this.audienceService.searchSelectableRecipients({
      search,
      role,
      department,
      limit: limit ? Number(limit) : 25,
    });
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
    Permission.NOTIFICATIONS_ANALYTICS_READ,
  )
  @Get('admin/notifications/campaigns')
  @ApiOperation({ summary: 'List broadcast campaigns (Draft, Scheduled, Processing, Completed, Failed)' })
  listCampaigns(
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.broadcastService.listCampaigns({
      status,
      category,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 15,
    });
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
    Permission.NOTIFICATIONS_ANALYTICS_READ,
  )
  @Get('admin/notifications/campaigns/:id')
  getCampaignDetail(@Param('id') id: string) {
    return this.broadcastService.getCampaignDetail(id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Put('admin/notifications/campaigns/:id')
  updateCampaign(
    @CurrentUser() actor: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: UpdateBroadcastCampaignDto,
  ) {
    return this.broadcastService.updateCampaign(actor, id, dto);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/campaigns/:id/send')
  sendCampaign(
    @CurrentUser() actor: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: SendCampaignActionDto,
  ) {
    return this.broadcastService.sendOrScheduleCampaign(actor, id, {
      confirmHighImpact: dto?.confirmHighImpact,
    });
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/notifications/campaigns/:id/approve')
  approveCampaign(@CurrentUser() actor: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.approveCampaign(actor, id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/campaigns/:id/cancel')
  cancelCampaign(@CurrentUser() actor: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.cancelCampaign(actor, id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/campaigns/:id/duplicate')
  duplicateCampaign(@CurrentUser() actor: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.duplicateCampaign(actor, id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/campaigns/:id/retry-failed')
  retryCampaignFailed(@Param('id') id: string) {
    return this.deliveryService.retryFailedForCampaign(id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Post('admin/notifications/deliveries/:deliveryId/retry')
  async retrySingleDelivery(@Param('deliveryId') deliveryId: string) {
    const rec = await this.deliveryService.retryDeliveryRecord(deliveryId);
    if (!rec) throw new NotFoundException('Delivery record not found');
    return rec;
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
    Permission.NOTIFICATIONS_ANALYTICS_READ,
  )
  @Get('admin/notifications/campaigns/:id/deliveries')
  listCampaignDeliveries(
    @Param('id') id: string,
    @Query('role') role?: string,
    @Query('department') department?: string,
    @Query('channel') channel?: string,
    @Query('status') status?: string,
    @Query('userId') userId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.broadcastService.listCampaignDeliveries(id, {
      role,
      department,
      channel,
      status,
      userId,
      from,
      to,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
    Permission.NOTIFICATIONS_ANALYTICS_READ,
  )
  @Get('admin/notifications/campaigns/:id/deliveries/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportDeliveriesCsv(@Param('id') id: string) {
    return this.broadcastService.exportCampaignDeliveriesCsv(id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_ANALYTICS_READ,
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Get('admin/notifications/analytics')
  getAnalyticsOverview() {
    return this.broadcastService.getOverviewAndAnalytics();
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_TEMPLATES_MANAGE,
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Get('admin/notifications/templates')
  listTemplates(@Query('status') status?: string) {
    return this.broadcastService.listTemplates(status);
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_TEMPLATES_MANAGE)
  @Post('admin/notifications/templates')
  createTemplate(@CurrentUser() actor: RequestUserContext, @Body() dto: UpsertBroadcastTemplateDto) {
    return this.broadcastService.upsertTemplate(actor, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_TEMPLATES_MANAGE)
  @Put('admin/notifications/templates/:id')
  updateTemplate(
    @CurrentUser() actor: RequestUserContext,
    @Param('id') _id: string,
    @Body() dto: UpsertBroadcastTemplateDto,
  ) {
    return this.broadcastService.upsertTemplate(actor, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_TEMPLATES_MANAGE)
  @Delete('admin/notifications/templates/:id')
  deleteTemplate(@CurrentUser() actor: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.deleteOrArchiveTemplate(actor, id);
  }

  @ApiBearerAuth()
  @AnyPermission(
    Permission.NOTIFICATIONS_SETTINGS_MANAGE,
    Permission.NOTIFICATIONS_BROADCAST_GLOBAL,
    Permission.NOTIFICATIONS_BROADCAST_SCOPED,
  )
  @Get('admin/notifications/categories')
  listCategories() {
    return this.broadcastService.listCategories();
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_SETTINGS_MANAGE)
  @Post('admin/notifications/categories')
  upsertCategory(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertNotificationCategoryDto,
  ) {
    return this.broadcastService.upsertCategory(actor, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_SETTINGS_MANAGE)
  @Get('admin/notifications/settings')
  getSettings() {
    return this.broadcastService.getSettings();
  }

  @ApiBearerAuth()
  @Permissions(Permission.NOTIFICATIONS_SETTINGS_MANAGE)
  @Put('admin/notifications/settings')
  updateSettings(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpdateNotificationSettingsDto,
  ) {
    return this.broadcastService.updateSettings(actor, dto);
  }

  @ApiBearerAuth()
  @AnyPermission(Permission.NOTIFICATIONS_AUDIT_READ, Permission.AUDIT_READ)
  @Get('admin/notifications/audit-logs')
  listAuditLogs(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.broadcastService.listAuditLogs(
      page ? Number(page) : 1,
      limit ? Number(limit) : 30,
    );
  }

  // =========================================================================
  // UNIVERSAL USER NOTIFICATION CENTER & DEVICES (ALL ROLES)
  // =========================================================================

  @ApiBearerAuth()
  @Get('notifications/me')
  listMyNotificationsLegacy(@CurrentUser() user: RequestUserContext) {
    return this.engagementService.listMyNotifications(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Get('notifications')
  listNotifications(
    @CurrentUser() user: RequestUserContext,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('since') since?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.broadcastService.listUserNotifications(
      user.userId,
      {
        status,
        category,
        search,
        since,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 25,
      },
      user.role,
    );
  }

  @ApiBearerAuth()
  @Get('notifications/unread-count')
  getUnreadCount(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.getUnreadCount(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Get('notifications/preferences')
  getPreferences(
    @CurrentUser() user: RequestUserContext,
  ): Promise<UserNotificationPreferenceView> {
    return this.deliveryService.getOrCreateUserPreferences(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Put('notifications/preferences')
  updatePreferences(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<UserNotificationPreferenceView> {
    return this.deliveryService.updateUserPreferences(user.userId, user.role, dto);
  }

  @Public()
  @Get('notifications/push/capabilities')
  pushCapabilities() {
    return this.engagementService.getPushCapabilities();
  }

  @ApiBearerAuth()
  @Get('notifications/devices')
  listMyPushDevices(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.listUserDevices(user.userId);
  }

  @ApiBearerAuth()
  @Post('notifications/devices/register')
  registerPushDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RegisterDevicePushTokenDto,
  ) {
    return this.engagementService.registerDevicePushToken(user.userId, dto, user.role);
  }

  @ApiBearerAuth()
  @Post('notifications/devices/unregister')
  unregisterPushDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UnregisterDevicePushTokenDto,
  ) {
    return this.engagementService.unregisterDevicePushToken(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('notifications/devices/refresh-token')
  refreshPushDeviceToken(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RefreshDevicePushTokenDto,
  ) {
    return this.broadcastService.refreshDeviceToken(user.userId, dto);
  }

  @ApiBearerAuth()
  @Delete('notifications/devices/:deviceId')
  removeDevice(
    @CurrentUser() user: RequestUserContext,
    @Param('deviceId') deviceId: string,
  ) {
    return this.broadcastService.removeDeviceById(user.userId, deviceId);
  }

  @ApiBearerAuth()
  @Post('notifications/read-all')
  markAllNotificationsReadPost(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.markAllRead(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Patch('notifications/read-all')
  markAllNotificationsReadPatch(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.markAllRead(user.userId, user.role);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('notifications/internal/dispatch')
  async internalDispatch(
    @Body() body: { eventName: DomainEventName; payload: Record<string, unknown> },
  ) {
    await this.engagementService.processNotificationEvent(
      `internal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      body.eventName,
      body.payload,
      true,
    );
    return { dispatched: true };
  }

  // Dynamic :id notification routes placed AFTER all literal routes
  @ApiBearerAuth()
  @Get('notifications/:id')
  getNotificationDetail(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.getNotificationById(user.userId, id, user.role);
  }

  @ApiBearerAuth()
  @Patch('notifications/:id/read')
  markNotificationRead(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.markRead(user.userId, id, true, user.role);
  }

  @ApiBearerAuth()
  @Patch('notifications/:id/unread')
  markNotificationUnread(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.markRead(user.userId, id, false, user.role);
  }

  @ApiBearerAuth()
  @Patch('notifications/:id/archive')
  archiveNotification(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.archiveNotification(user.userId, id, user.role);
  }

  @ApiBearerAuth()
  @Post('notifications/:id/click')
  trackNotificationClick(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.trackClick(user.userId, id, user.role);
  }

  // Delivery Partner App /delivery/notifications & /delivery/devices endpoints
  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery/notifications')
  listDeliveryNotifications(
    @CurrentUser() user: RequestUserContext,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.broadcastService.listUserNotifications(
      user.userId,
      {
        status,
        category,
        search,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 25,
      },
      user.role,
    );
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery/notifications/unread-count')
  getDeliveryUnreadCount(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.getUnreadCount(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Patch('delivery/notifications/:id/read')
  markDeliveryNotificationRead(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.broadcastService.markRead(user.userId, id, true, user.role);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery/notifications/read-all')
  markAllDeliveryNotificationsRead(@CurrentUser() user: RequestUserContext) {
    return this.broadcastService.markAllRead(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('delivery/notifications/preferences')
  getDeliveryNotificationPrefs(
    @CurrentUser() user: RequestUserContext,
  ): Promise<UserNotificationPreferenceView> {
    return this.deliveryService.getOrCreateUserPreferences(user.userId, user.role);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Put('delivery/notifications/preferences')
  updateDeliveryNotificationPrefs(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<UserNotificationPreferenceView> {
    return this.deliveryService.updateUserPreferences(user.userId, user.role, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery/devices/register')
  registerDeliveryDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RegisterDevicePushTokenDto,
  ) {
    return this.engagementService.registerDevicePushToken(user.userId, {
      ...dto,
      appName: dto.appName || 'Samik_Rider',
    }, user.role);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('delivery/devices/unregister')
  unregisterDeliveryDevice(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UnregisterDevicePushTokenDto,
  ) {
    return this.engagementService.unregisterDevicePushToken(user.userId, dto);
  }
}
