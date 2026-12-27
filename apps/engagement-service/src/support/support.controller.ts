import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Public } from '@app/authentication';
import { Roles } from '@app/authorization';
import { CloudinaryService } from '@app/cloudinary';
import {
  Permission,
  RequestUserContext,
  SUPPORT_PORTAL_ROLES,
  UserRole,
} from '@app/common';
import {
  AdminCreateSupportStaffDto,
  AdminUpdateSupportStaffDto,
  AdminUpdateSupportStaffPasswordDto,
  AssignOrTransferTicketDto,
  CreateDepartmentTicketDto,
  EscalateTicketDto,
  ReviewInvestigationRequestDto,
  SubmitCsatDto,
  SubmitInvestigationRequestDto,
  TicketConversationReplyDto,
  TicketInternalNoteDto,
  UpdateTicketWorkflowDto,
  UpsertDepartmentDto,
  UpsertKnowledgeBaseDto,
  UpsertSlaRuleDto,
  UpsertSupportRoleDto,
} from './support.dto';
import { assertSupportPermission, assertSupportStaffContext } from './support-helper';
import { SupportAdminService } from './support-admin.service';
import { SupportAnalyticsService } from './support-analytics.service';
import { SupportTicketService } from './support-ticket.service';

@ApiTags('Support Management Operations')
@Controller('support-ops')
export class SupportOpsController {
  constructor(
    private readonly adminService: SupportAdminService,
    private readonly ticketService: SupportTicketService,
    private readonly analyticsService: SupportAnalyticsService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // ==================== PUBLIC HELP & DEPARTMENTS ====================

  @Public()
  @Get('kb/public')
  @ApiOperation({ summary: 'Browse published FAQ & Knowledge Base articles by audience' })
  publicKnowledgeBase(
    @Query('audience') audience = 'CUSTOMER',
    @Query('search') search?: string,
    @Query('category') category?: string,
  ) {
    const safeAudience = ['CUSTOMER', 'SELLER', 'DELIVERY'].includes(audience.toUpperCase())
      ? audience.toUpperCase()
      : 'CUSTOMER';
    return this.ticketService.listPublicKnowledgeBase(safeAudience, search, category);
  }

  @Public()
  @Get('departments/public')
  @ApiOperation({ summary: 'List active support department definitions' })
  publicDepartments() {
    return this.adminService.listDepartments(false);
  }

  // ==================== REQUESTER ENTRY POINTS (Customer / Seller / Delivery) ====================

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Post('tickets')
  @ApiOperation({ summary: 'Create support ticket routed strictly by authenticated portal role' })
  createRequesterTicket(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateDepartmentTicketDto,
    @Req() req: Request,
    @Query('channel') channel?: string,
  ) {
    return this.ticketService.createRequesterOrStaffTicket(user, dto, channel, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Get('tickets/my')
  @ApiOperation({ summary: 'List own support tickets without internal notes' })
  listMyTickets(@CurrentUser() user: RequestUserContext) {
    return this.ticketService.listRequesterTickets(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Get('tickets/my/:ticketId')
  @ApiOperation({ summary: 'View own support ticket thread without private internal notes' })
  getMyTicketDetail(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
  ) {
    return this.ticketService.getRequesterTicketDetail(user, ticketId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Post('tickets/my/:ticketId/reply')
  @ApiOperation({ summary: 'Reply to own support ticket' })
  replyToMyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: TicketConversationReplyDto,
    @Req() req: Request,
  ) {
    return this.ticketService.replyToTicket(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Post('tickets/my/:ticketId/reopen')
  @ApiOperation({ summary: 'Reopen resolved or closed support ticket' })
  reopenMyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() body: { reason?: string },
  ) {
    return this.ticketService.reopenByRequester(user, ticketId, body?.reason || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER, UserRole.VENDOR, UserRole.DELIVERY_PARTNER)
  @Post('tickets/my/:ticketId/csat')
  @ApiOperation({ summary: 'Rate resolved support experience (CSAT)' })
  rateMyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: SubmitCsatDto,
  ) {
    return this.ticketService.submitCsat(user, ticketId, dto);
  }

  @ApiBearerAuth()
  @Roles(
    UserRole.CUSTOMER,
    UserRole.VENDOR,
    UserRole.DELIVERY_PARTNER,
    ...SUPPORT_PORTAL_ROLES,
    UserRole.SUPER_ADMIN,
  )
  @Post('media/signed-upload')
  @ApiOperation({ summary: 'Generate backend-signed Cloudinary parameters for ticket attachments' })
  getAttachmentUploadSignature(
    @CurrentUser() user: RequestUserContext,
    @Body() body?: { mimeType?: string; sizeBytes?: number },
  ) {
    if (body?.mimeType && body?.sizeBytes) {
      this.cloudinary.validateUploadRequest(body.mimeType, body.sizeBytes, 'PUBLIC');
    }
    return this.cloudinary.createSignedUploadParams(`support/${user.userId}`, 'PUBLIC');
  }

  // ==================== SUPPORT STAFF PORTAL (DEPARTMENT + PERMISSION ENFORCED) ====================

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/overview')
  @ApiOperation({ summary: 'Department Support Staff dashboard metrics and charts' })
  portalOverview(@CurrentUser() user: RequestUserContext) {
    return this.analyticsService.getStaffPortalOverview(user);
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/tickets')
  @ApiOperation({ summary: 'List department/team/assigned support tickets per access scope' })
  portalListTickets(
    @CurrentUser() user: RequestUserContext,
    @Query('view') view?: 'MY' | 'DEPARTMENT' | 'UNASSIGNED' | 'ESCALATED' | 'RESOLVED',
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.ticketService.listStaffPortalTickets(user, {
      view,
      status,
      priority,
      category,
      search,
      page,
      limit,
    });
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/tickets')
  @ApiOperation({ summary: 'Create support ticket within own support department' })
  portalCreateTicket(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateDepartmentTicketDto,
    @Req() req: Request,
  ) {
    return this.ticketService.createRequesterOrStaffTicket(
      user,
      dto,
      'SUPPORT_PORTAL',
      req.ip || '',
    );
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/tickets/:ticketId')
  @ApiOperation({ summary: 'View full department ticket thread, internal notes & assignments' })
  portalTicketDetail(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Req() req: Request,
  ) {
    return this.ticketService.getStaffTicketDetail(user, ticketId, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/tickets/:ticketId/reply')
  @ApiOperation({ summary: 'Send support reply to requester' })
  portalReplyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: TicketConversationReplyDto,
    @Req() req: Request,
  ) {
    return this.ticketService.replyToTicket(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/tickets/:ticketId/internal-note')
  @ApiOperation({ summary: 'Add staff-only private internal note' })
  portalInternalNote(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: TicketInternalNoteDto,
    @Req() req: Request,
  ) {
    return this.ticketService.addPrivateInternalNote(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Patch('portal/tickets/:ticketId/assign')
  @ApiOperation({ summary: 'Assign or transfer ticket inside own support department' })
  portalAssignTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: AssignOrTransferTicketDto,
    @Req() req: Request,
  ) {
    return this.ticketService.assignOrTransferTicketStaff(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/tickets/:ticketId/escalate')
  @ApiOperation({ summary: 'Escalate urgent or stalled ticket' })
  portalEscalateTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: EscalateTicketDto,
    @Req() req: Request,
  ) {
    return this.ticketService.escalateTicketStaff(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Patch('portal/tickets/:ticketId/workflow')
  @ApiOperation({ summary: 'Update ticket status, priority, or resolution notes' })
  portalUpdateWorkflow(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: UpdateTicketWorkflowDto,
    @Req() req: Request,
  ) {
    return this.ticketService.updateTicketWorkflow(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/tickets/:ticketId/investigations')
  @ApiOperation({ summary: 'Submit refund/replacement/settlement/penalty approval request' })
  portalSubmitInvestigation(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: SubmitInvestigationRequestDto,
    @Req() req: Request,
  ) {
    return this.ticketService.submitInvestigationRequest(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/lookup')
  @ApiOperation({ summary: 'Permission-gated Customer/Seller/Delivery entity lookup' })
  portalLookup(
    @CurrentUser() user: RequestUserContext,
    @Query('q') q = '',
    @Req() req: Request,
  ) {
    return this.analyticsService.lookupDepartmentEntity(user, q, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/kb')
  @ApiOperation({ summary: 'List department and internal Knowledge Base guides' })
  portalKb(
    @CurrentUser() user: RequestUserContext,
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('audience') audience?: string,
    @Query('sort') sort?: string,
  ) {
    return this.ticketService.listPortalKnowledgeBase(user, { search, category, audience, sort });
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Put('portal/kb')
  @ApiOperation({ summary: 'Create or update department Knowledge Base guide / SOP' })
  portalUpsertKb(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: UpsertKnowledgeBaseDto,
    @Req() req: Request,
  ) {
    return this.ticketService.upsertPortalKnowledgeBase(dto, user, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/kb/:id/view')
  @ApiOperation({ summary: 'Record Knowledge Base guide view' })
  portalKbView(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.ticketService.recordPortalKbView(user, id);
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Post('portal/kb/:id/helpful')
  @ApiOperation({ summary: 'Toggle helpful vote on a Knowledge Base guide' })
  portalKbHelpful(@CurrentUser() user: RequestUserContext, @Param('id') id: string) {
    return this.ticketService.togglePortalKbHelpful(user, id);
  }

  @ApiBearerAuth()
  @Roles(...SUPPORT_PORTAL_ROLES)
  @Get('portal/reports/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Export department ticket CSV report (permission required)' })
  portalExportCsv(@CurrentUser() user: RequestUserContext) {
    const deptCode = assertSupportStaffContext(user);
    assertSupportPermission(user, Permission.SUPPORT_REPORTS_EXPORT);
    return this.adminService.exportTicketsCsv(deptCode);
  }

  // ==================== SUPER ADMIN SUPPORT MANAGEMENT CONSOLE ====================

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/overview')
  @ApiOperation({ summary: 'Super Admin: global cross-department Support Ops overview & SLA analytics' })
  adminOverview(@Query('departmentCode') departmentCode?: string) {
    return this.analyticsService.getAdminGlobalOverview(departmentCode);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/staff')
  @ApiOperation({ summary: 'Super Admin: list all support staff across departments' })
  adminListStaff(
    @Query('departmentCode') departmentCode?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.adminService.listSupportStaff({ departmentCode, status, search });
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/staff')
  @ApiOperation({ summary: 'Super Admin: provision new support staff account & email activation invite' })
  adminCreateStaff(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: AdminCreateSupportStaffDto,
    @Req() req: Request,
  ) {
    return this.adminService.createSupportStaff(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/staff/:userId')
  @ApiOperation({ summary: 'Super Admin: inspect employee login history, tickets, notes & audit logs' })
  adminStaffDetail(@Param('userId') userId: string) {
    return this.adminService.getSupportStaffDetail(userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/staff/:userId')
  @ApiOperation({ summary: 'Super Admin: update department, role, permissions or suspend support staff' })
  adminUpdateStaff(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Body() dto: AdminUpdateSupportStaffDto,
    @Req() req: Request,
  ) {
    return this.adminService.updateSupportStaff(userId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/staff/:userId/resend-invite')
  @ApiOperation({ summary: 'Super Admin: resend expiring activation invite for support staff' })
  adminResendInvite(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.adminService.resendSupportInvite(userId, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/staff/:userId/password')
  @ApiOperation({ summary: 'Super Admin: view decrypted support staff password with audit logging' })
  adminGetStaffPassword(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.adminService.getSupportStaffPassword(userId, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/staff/:userId/password')
  @ApiOperation({ summary: 'Super Admin: change support staff password directly & revoke active sessions' })
  adminUpdateStaffPassword(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Body() dto: AdminUpdateSupportStaffPasswordDto,
    @Req() req: Request,
  ) {
    return this.adminService.updateSupportStaffPassword(userId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/departments')
  @ApiOperation({ summary: 'Super Admin: list all support departments' })
  adminListDepartments() {
    return this.adminService.listDepartments(true);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/departments')
  @ApiOperation({ summary: 'Super Admin: create/update department & auto-assignment rules' })
  adminUpsertDepartment(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertDepartmentDto,
    @Req() req: Request,
  ) {
    return this.adminService.upsertDepartment(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/roles')
  @ApiOperation({ summary: 'Super Admin: list support role templates' })
  adminListRoles() {
    return this.adminService.listRoles();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/roles')
  @ApiOperation({ summary: 'Super Admin: update support role template permissions' })
  adminUpsertRole(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertSupportRoleDto,
    @Req() req: Request,
  ) {
    return this.adminService.upsertRole(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/permissions')
  @ApiOperation({ summary: 'Super Admin: list support granular permissions catalog' })
  adminPermissionsCatalog() {
    return this.adminService.listPermissionsCatalog();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/sla-rules')
  @ApiOperation({ summary: 'Super Admin: list SLA rules by department & priority' })
  adminListSlaRules(@Query('departmentCode') departmentCode?: string) {
    return this.adminService.listSlaRules(departmentCode);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/sla-rules')
  @ApiOperation({ summary: 'Super Admin: configure SLA response & resolution deadlines' })
  adminUpsertSlaRule(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertSlaRuleDto,
    @Req() req: Request,
  ) {
    return this.adminService.upsertSlaRule(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/tickets')
  @ApiOperation({ summary: 'Super Admin: monitor all tickets across all support departments' })
  adminListAllTickets(
    @Query('departmentCode') departmentCode?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('assignedAgentId') assignedAgentId?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.listAllTicketsAdmin({
      departmentCode,
      status,
      priority,
      assignedAgentId,
      category,
      search,
      page,
      limit,
    });
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/tickets/export/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Super Admin: export cross-department tickets CSV report' })
  adminExportTicketsCsv(@Query('departmentCode') departmentCode?: string) {
    return this.adminService.exportTicketsCsv(departmentCode);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/tickets/:ticketId')
  @ApiOperation({ summary: 'Super Admin: full ticket view including private notes & assignment audit' })
  adminGetTicket(@Param('ticketId') ticketId: string) {
    return this.adminService.getAdminTicketFullView(ticketId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/tickets/:ticketId/assign')
  @ApiOperation({ summary: 'Super Admin: reassign/override ticket owner with audit reason' })
  adminAssignTicket(
    @CurrentUser() actor: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: AssignOrTransferTicketDto,
    @Req() req: Request,
  ) {
    return this.adminService.adminOverrideAssignTicket(ticketId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/tickets/:ticketId/escalate')
  @ApiOperation({ summary: 'Super Admin: escalate ticket globally' })
  adminEscalateTicket(
    @CurrentUser() actor: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: EscalateTicketDto,
    @Req() req: Request,
  ) {
    return this.adminService.adminEscalateTicket(ticketId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/investigations')
  @ApiOperation({ summary: 'Super Admin: review refund/settlement/penalty investigation requests from support' })
  adminListInvestigations(
    @Query('departmentCode') departmentCode?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.listInvestigationRequests(departmentCode, status);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/investigations/:id/review')
  @ApiOperation({ summary: 'Super Admin: approve or reject support investigation request' })
  adminReviewInvestigation(
    @CurrentUser() actor: RequestUserContext,
    @Param('id') id: string,
    @Body() dto: ReviewInvestigationRequestDto,
    @Req() req: Request,
  ) {
    return this.adminService.reviewInvestigationRequest(id, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/kb')
  @ApiOperation({ summary: 'Super Admin: list Knowledge Base articles' })
  adminListKb(@Query('audience') audience?: string) {
    return this.adminService.listKnowledgeBaseAdmin(audience);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/kb')
  @ApiOperation({ summary: 'Super Admin: create/update Knowledge Base FAQ guide' })
  adminUpsertKb(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertKnowledgeBaseDto,
  ) {
    return this.adminService.upsertKnowledgeBase(dto, actor);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/activity-logs')
  @ApiOperation({ summary: 'Super Admin: immutable append-only support audit trail' })
  adminActivityLogs(
    @Query('actorId') actorId?: string,
    @Query('ticketId') ticketId?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.listActivityLogs({ actorId, ticketId, action, limit });
  }
}

@ApiTags('Delivery Partner Support')
@Controller('delivery/support')
export class DeliverySupportController {
  constructor(
    private readonly ticketService: SupportTicketService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @Public()
  @Get('kb')
  @ApiOperation({ summary: 'Public Delivery Partner Knowledge Base articles' })
  kb(@Query('search') search?: string, @Query('category') category?: string) {
    return this.ticketService.listPublicKnowledgeBase('DELIVERY', search, category);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('tickets')
  createTicket(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateDepartmentTicketDto,
    @Req() req: Request,
  ) {
    return this.ticketService.createRequesterOrStaffTicket(user, dto, 'DELIVERY_APP', req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('tickets')
  listTickets(@CurrentUser() user: RequestUserContext) {
    return this.ticketService.listRequesterTickets(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('tickets/:ticketId')
  getTicket(@CurrentUser() user: RequestUserContext, @Param('ticketId') ticketId: string) {
    return this.ticketService.getRequesterTicketDetail(user, ticketId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('tickets/:ticketId/reply')
  replyTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: TicketConversationReplyDto,
    @Req() req: Request,
  ) {
    return this.ticketService.replyToTicket(user, ticketId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('tickets/:ticketId/reopen')
  reopenTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() body: { reason?: string },
  ) {
    return this.ticketService.reopenByRequester(user, ticketId, body?.reason || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('tickets/:ticketId/csat')
  rateTicket(
    @CurrentUser() user: RequestUserContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: SubmitCsatDto,
  ) {
    return this.ticketService.submitCsat(user, ticketId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('media/signed-upload')
  signedUpload(
    @CurrentUser() user: RequestUserContext,
    @Body() body?: { mimeType?: string; sizeBytes?: number },
  ) {
    if (body?.mimeType && body?.sizeBytes) {
      this.cloudinary.validateUploadRequest(body.mimeType, body.sizeBytes, 'PUBLIC');
    }
    return this.cloudinary.createSignedUploadParams(`support/${user.userId}`, 'PUBLIC');
  }
}
