import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { type Model, Types } from 'mongoose';
import { hasEffectivePermission } from '@app/authorization';
import {
  escapeRegex,
  isSupportPortalRole,
  normalizeSupportDepartmentCode,
  Permission,
  RequestUserContext,
  SupportDepartmentCode,
  SupportStaffRole,
  TicketAccessScope,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { SupportTicket, SupportTicketDocument } from '../schemas/engagement.schemas';
import {
  AssignOrTransferTicketDto,
  CreateDepartmentTicketDto,
  EscalateTicketDto,
  SubmitCsatDto,
  SubmitInvestigationRequestDto,
  TicketConversationReplyDto,
  TicketInternalNoteDto,
  UpdateTicketWorkflowDto,
  UpsertKnowledgeBaseDto,
} from './support.dto';
import {
  SupportAssignmentRecord,
  SupportAssignmentDocument,
  SupportAttachmentRecord,
  SupportAttachmentDocument,
  SupportDepartment,
  SupportDepartmentDocument,
  SupportInternalNoteRecord,
  SupportInternalNoteDocument,
  SupportInvestigationRequest,
  SupportInvestigationDocument,
  SupportKnowledgeBaseArticle,
  SupportKnowledgeBaseDocument,
  SupportMessageRecord,
  SupportMessageDocument,
  SupportSlaRule,
  SupportSlaRuleDocument,
  SupportStaffProfile,
  SupportStaffProfileDocument,
} from './support.schemas';
import { SupportAuditNotifyService } from './support-audit-notify.service';
import {
  assertSupportPermission,
  assertSupportStaffContext,
  buildKnowledgeBaseUpsertFields,
  escapeSupportRegex,
  getEffectiveTicketScope,
  sanitizeSupportAttachments,
} from './support-helper';

@Injectable()
export class SupportTicketService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SupportTicketService.name);
  private slaTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectModel(SupportTicket.name)
    private readonly ticketModel: Model<SupportTicketDocument>,
    @InjectModel(SupportDepartment.name)
    private readonly departmentModel: Model<SupportDepartmentDocument>,
    @InjectModel(SupportStaffProfile.name)
    private readonly staffModel: Model<SupportStaffProfileDocument>,
    @InjectModel(SupportMessageRecord.name)
    private readonly messageModel: Model<SupportMessageDocument>,
    @InjectModel(SupportInternalNoteRecord.name)
    private readonly noteModel: Model<SupportInternalNoteDocument>,
    @InjectModel(SupportAssignmentRecord.name)
    private readonly assignmentModel: Model<SupportAssignmentDocument>,
    @InjectModel(SupportSlaRule.name)
    private readonly slaModel: Model<SupportSlaRuleDocument>,
    @InjectModel(SupportAttachmentRecord.name)
    private readonly attachmentModel: Model<SupportAttachmentDocument>,
    @InjectModel(SupportInvestigationRequest.name)
    private readonly investigationModel: Model<SupportInvestigationDocument>,
    @InjectModel(SupportKnowledgeBaseArticle.name)
    private readonly kbModel: Model<SupportKnowledgeBaseDocument>,
    private readonly auditNotify: SupportAuditNotifyService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.slaTimer = setInterval(() => {
        void this.scanSlaBreaches();
      }, 60_000);
      this.slaTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.slaTimer) clearInterval(this.slaTimer);
  }

  private resolveRequesterDepartment(user: RequestUserContext): {
    departmentCode: string;
    requesterType: string;
    channel: string;
  } {
    if (user.role === UserRole.VENDOR) {
      return {
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        requesterType: 'VENDOR',
        channel: 'SELLER_DASHBOARD',
      };
    }
    if (user.role === UserRole.DELIVERY_PARTNER) {
      return {
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        requesterType: 'DELIVERY_PARTNER',
        channel: 'DELIVERY_PARTNER',
      };
    }
    if (isSupportPortalRole(user.role)) {
      return {
        departmentCode: assertSupportStaffContext(user),
        requesterType: 'SUPPORT_STAFF',
        channel: 'SUPPORT_PORTAL',
      };
    }
    return {
      departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
      requesterType: 'CUSTOMER',
      channel: 'CUSTOMER_WEB',
    };
  }

  private async computeSlaDates(departmentCode: string, category: string, priority: string) {
    const normPriority = priority === 'EMERGENCY' ? 'URGENT' : priority;
    const rule =
      (await this.slaModel
        .findOne({ departmentCode, category: category.toUpperCase(), priority: normPriority, isActive: true })
        .lean()) ||
      (await this.slaModel
        .findOne({ departmentCode, category: 'ALL', priority: normPriority, isActive: true })
        .lean());

    const firstResponseMinutes = rule?.firstResponseMinutes ?? 240;
    const resolutionMinutes = rule?.resolutionMinutes ?? 1440;
    const now = Date.now();
    return {
      firstResponseDueAt: new Date(now + firstResponseMinutes * 60_000),
      resolutionDueAt: new Date(now + resolutionMinutes * 60_000),
    };
  }

  private async selectAutoAssignee(departmentCode: string): Promise<SupportStaffProfileDocument | null> {
    const dept = await this.departmentModel.findOne({ code: departmentCode, isActive: true }).lean();
    if (!dept || dept.autoAssignMode === 'MANUAL') return null;

    const candidates = await this.staffModel
      .find({
        departmentCode,
        accountStatus: 'ACTIVE',
        archivedAt: null,
        $expr: { $lt: ['$activeTicketCount', '$maxActiveTickets'] },
      })
      .sort({ activeTicketCount: 1, lastAssignedAt: 1, createdAt: 1 });

    if (candidates.length === 0) return null;

    if (dept.autoAssignMode === 'ROUND_ROBIN') {
      const idx = (dept.roundRobinCursor || 0) % candidates.length;
      await this.departmentModel.updateOne(
        { code: departmentCode },
        { $set: { roundRobinCursor: idx + 1 } },
      );
      return candidates[idx];
    }

    return candidates[0];
  }

  async createRequesterOrStaffTicket(
    user: RequestUserContext,
    dto: CreateDepartmentTicketDto,
    sourceChannel?: string,
    ipAddress = '',
  ) {
    const resolved = this.resolveRequesterDepartment(user);
    if (isSupportPortalRole(user.role)) {
      assertSupportPermission(user, Permission.SUPPORT_TICKETS_CREATE);
    }

    const subject = String(dto.subject || '').trim();
    const description = String(dto.description || '').trim();
    if (subject.length < 4) {
      throw new BadRequestException('Ticket subject must be at least 4 characters long.');
    }
    if (description.length < 5) {
      throw new BadRequestException('Please provide an issue description of at least 5 characters.');
    }

    const attachments = sanitizeSupportAttachments(dto.attachments);
    const category = (dto.category || 'GENERAL').trim().toUpperCase() || 'GENERAL';
    const subcategory = (dto.subcategory || 'GENERAL').trim().toUpperCase() || 'GENERAL';
    const priority = dto.priority || 'MEDIUM';
    const orderNumber = dto.orderNumber?.trim() ? dto.orderNumber.trim().toUpperCase() : null;
    if (orderNumber && !/^[A-Z0-9-]{4,40}$/.test(orderNumber)) {
      throw new BadRequestException(
        'Order number must be 4–40 characters using letters, numbers, or hyphens.',
      );
    }
    if (orderNumber) await this.assertOrderNumberExists(user, orderNumber);
    const sla = await this.computeSlaDates(resolved.departmentCode, category, priority);

    let requesterId = user.userId;
    let requesterType = resolved.requesterType;
    let requesterRole: string = user.role;

    const rawRelated = dto.relatedUserId?.trim();
    if (isSupportPortalRole(user.role) && rawRelated) {
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawRelated);
      const isObjId = Types.ObjectId.isValid(rawRelated);
      const usersCol =
        typeof this.ticketModel.db?.collection === 'function'
          ? this.ticketModel.db.collection('identity_users')
          : null;

      if (usersCol) {
        const isPartnerCode =
          resolved.departmentCode === SupportDepartmentCode.DELIVERY_SUPPORT &&
          /^DLV-[A-Z0-9-]+$/i.test(rawRelated);
        if (!isEmail && !isObjId && !isPartnerCode) {
          const idLabel =
            resolved.departmentCode === SupportDepartmentCode.SELLER_SUPPORT
              ? 'Seller User ID, Vendor ID, or email address'
              : resolved.departmentCode === SupportDepartmentCode.DELIVERY_SUPPORT
                ? 'Rider User ID, Partner ID, Partner Code, or email address'
                : 'Customer User ID or email address';
          throw new BadRequestException(
            `Related account must be a valid ${idLabel}, or left blank.`,
          );
        }
        const escaped = rawRelated.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        let matchedUser = isPartnerCode
          ? null
          : await usersCol.findOne(
              isObjId
                ? { _id: new Types.ObjectId(rawRelated) }
                : { email: new RegExp(`^${escaped}$`, 'i') },
              { projection: { _id: 1, role: 1, fullName: 1, email: 1 } },
            );

        if (!matchedUser && resolved.departmentCode === SupportDepartmentCode.SELLER_SUPPORT && isObjId) {
          const vendorDoc = await this.ticketModel.db
            .collection('vendors')
            .findOne({ _id: new Types.ObjectId(rawRelated) }, { projection: { ownerUserId: 1 } });
          if (vendorDoc?.ownerUserId && Types.ObjectId.isValid(String(vendorDoc.ownerUserId))) {
            matchedUser = await usersCol.findOne(
              { _id: new Types.ObjectId(String(vendorDoc.ownerUserId)) },
              { projection: { _id: 1, role: 1, fullName: 1, email: 1 } },
            );
          }
        }

        if (!matchedUser && resolved.departmentCode === SupportDepartmentCode.DELIVERY_SUPPORT) {
          const riderDoc = await this.ticketModel.db
            .collection('logistics_delivery_partners')
            .findOne(
              isObjId
                ? { _id: new Types.ObjectId(rawRelated) }
                : { partnerCode: new RegExp(`^${escaped}$`, 'i') },
              { projection: { userId: 1 } },
            );
          if (riderDoc?.userId && Types.ObjectId.isValid(String(riderDoc.userId))) {
            matchedUser = await usersCol.findOne(
              { _id: new Types.ObjectId(String(riderDoc.userId)) },
              { projection: { _id: 1, role: 1, fullName: 1, email: 1 } },
            );
          }
        }

        if (!matchedUser) {
          throw new BadRequestException(
            'No registered account was found for that ID or email. Verify via Lookup or leave it blank.',
          );
        }
        const matchedRole = String(matchedUser.role || '');
        const expectedRole =
          resolved.departmentCode === SupportDepartmentCode.SELLER_SUPPORT
            ? UserRole.VENDOR
            : resolved.departmentCode === SupportDepartmentCode.DELIVERY_SUPPORT
              ? UserRole.DELIVERY_PARTNER
              : UserRole.CUSTOMER;
        if (matchedRole !== expectedRole) {
          throw new BadRequestException(
            `That account has role "${matchedRole}" and cannot be linked inside ${resolved.departmentCode}.`,
          );
        }
        requesterId = String(matchedUser._id);
        requesterRole = matchedRole;
        requesterType =
          matchedRole === UserRole.VENDOR
            ? 'VENDOR'
            : matchedRole === UserRole.DELIVERY_PARTNER
              ? 'DELIVERY_PARTNER'
              : 'CUSTOMER';
      } else {
        requesterId = rawRelated;
      }
    }

    let assignedStaff: SupportStaffProfileDocument | null = null;
    const assignTarget = dto.assignToAgentId?.trim();
    if (isSupportPortalRole(user.role) && assignTarget) {
      const upperTarget = assignTarget.toUpperCase();
      if (upperTarget === 'UNASSIGNED') {
        assignedStaff = null;
      } else if (upperTarget === 'AUTO') {
        assignedStaff = await this.selectAutoAssignee(resolved.departmentCode);
      } else {
        const targetUserId = upperTarget === 'SELF' ? user.userId : assignTarget;
        if (targetUserId !== user.userId) {
          assertSupportPermission(
            user,
            Permission.SUPPORT_TICKETS_ASSIGN,
            Permission.SUPPORT_TICKETS_TRANSFER,
          );
        }
        assignedStaff = await this.staffModel.findOne({
          userId: targetUserId,
          departmentCode: resolved.departmentCode,
          accountStatus: 'ACTIVE',
          archivedAt: null,
        });
        if (!assignedStaff && targetUserId !== user.userId) {
          throw new BadRequestException(
            'Selected support agent was not found or is not active in this department.',
          );
        }
      }
    } else {
      assignedStaff = await this.selectAutoAssignee(resolved.departmentCode);
    }

    const ticketNumber = `TCK-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const ticket = await this.ticketModel.create({
      ticketNumber,
      requesterId,
      requesterType,
      requesterRole,
      departmentCode: resolved.departmentCode,
      orderId: dto.relatedOrderId?.trim() || null,
      orderNumber,
      category,
      subcategory,
      subject,
      description,
      attachments: attachments.map((a) => a.url),
      priority,
      status: assignedStaff ? 'ASSIGNED' : 'NEW',
      assignedAgentId: assignedStaff?.userId || null,
      assignedTeam: assignedStaff?.teamName || null,
      supervisorId: assignedStaff?.supervisorId || null,
      channel: sourceChannel || resolved.channel,
      slaDueAt: sla.resolutionDueAt,
      slaFirstResponseDueAt: sla.firstResponseDueAt,
      slaResolutionDueAt: sla.resolutionDueAt,
      lastMessageAt: new Date(),
      messages: [
        {
          senderId: user.userId,
          senderRole: user.role,
          body: description,
          attachments: attachments.map((a) => a.url),
          sentAt: new Date().toISOString(),
        },
      ],
    });

    const msg = await this.messageModel.create({
      ticketId: ticket.id,
      ticketNumber,
      senderId: user.userId,
      senderRole: user.role,
      senderName: user.email,
      senderDepartment: isSupportPortalRole(user.role) ? resolved.departmentCode : undefined,
      body: description,
      messageType: isSupportPortalRole(user.role) ? 'AGENT_REPLY' : 'USER_REPLY',
      attachments,
    });

    for (const att of attachments) {
      await this.attachmentModel.create({
        ticketId: ticket.id,
        messageId: msg.id,
        uploaderId: user.userId,
        url: att.url,
        publicId: att.publicId,
        fileName: att.name,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes || 0,
        scannedClean: true,
      });
    }

    if (assignedStaff) {
      await this.staffModel.updateOne(
        { userId: assignedStaff.userId },
        { $inc: { activeTicketCount: 1 }, $set: { lastAssignedAt: new Date() } },
      );
      await this.assignmentModel.create({
        ticketId: ticket.id,
        ticketNumber,
        toAgentId: assignedStaff.userId,
        toAgentName: assignedStaff.fullName,
        departmentCode: resolved.departmentCode,
        assignedBy: isSupportPortalRole(user.role) ? user.userId : 'SYSTEM_AUTO_ASSIGN',
        assignmentMode: isSupportPortalRole(user.role) ? 'MANUAL' : 'AUTO',
      });
      await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_ASSIGNED, {
        userId: assignedStaff.userId,
        ticketId: ticket.id,
        ticketNumber,
        departmentCode: resolved.departmentCode,
        priority,
      });
    }

    await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_CREATED, {
      userId: requesterId,
      ticketId: ticket.id,
      ticketNumber,
      departmentCode: resolved.departmentCode,
      priority,
      notifySuperAdmin: priority === 'URGENT',
    });

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: resolved.departmentCode,
      action: 'TICKET_CREATED',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      afterData: {
        ticketNumber,
        departmentCode: resolved.departmentCode,
        priority,
        assignedAgentId: assignedStaff?.userId || null,
      },
      ipAddress,
    });

    return this.sanitizeTicketForRequester(
      ticket.toObject() as unknown as Record<string, unknown>,
    );
  }

  /** Rejects typos and other people's orders. If the order service is down the ticket still goes in. */
  async assertOrderNumberExists(user: RequestUserContext, orderNumber: string) {
    // Riders quote the delivery number shown in their app, which is not an order number
    if (user.role === UserRole.DELIVERY_PARTNER && orderNumber.startsWith('DLV-')) return;

    const lookup = await this.auditNotify.fetchUpstreamInternal<{
      found?: boolean;
      order?: {
        customerId: string;
        suborders: Array<{ vendorId: string; deliveryPartnerId: string | null }>;
      } | null;
    }>(
      'ORDER_SERVICE_URL',
      'http://localhost:3006',
      `/orders/internal/by-number/${encodeURIComponent(orderNumber)}`,
    );
    if (typeof lookup?.found !== 'boolean') return;

    const order = lookup.order;
    const isOwnOrder =
      user.role === UserRole.CUSTOMER
        ? order?.customerId === user.userId
        : user.role === UserRole.VENDOR
          ? order?.suborders.some((s) => s.vendorId === user.vendorId)
          : user.role === UserRole.DELIVERY_PARTNER
            ? order?.suborders.some((s) => s.deliveryPartnerId === user.deliveryPartnerId)
            : true;
    if (!lookup.found || !isOwnOrder) {
      throw new BadRequestException({
        message: `Order number ${orderNumber} was not found. Please check it or leave it blank.`,
        errorCode: 'ORDER_NOT_FOUND',
      });
    }
  }

  private sanitizeTicketForRequester(ticket: Record<string, unknown>) {
    const clean = { ...ticket };
    delete clean.internalNotes;
    return clean;
  }

  async listRequesterTickets(user: RequestUserContext) {
    const tickets = await this.ticketModel
      .find({ requesterId: user.userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return tickets.map((t) => this.sanitizeTicketForRequester(t as unknown as Record<string, unknown>));
  }

  async getRequesterTicketDetail(user: RequestUserContext, ticketId: string) {
    const ticket = await this.ticketModel.findById(ticketId).lean();
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.requesterId !== user.userId) {
      throw new ForbiddenException('You do not have access to this support ticket');
    }

    const messages = await this.messageModel.find({ ticketId }).sort({ createdAt: 1 }).lean();
    // STRICT SECURITY: NEVER query or return SupportInternalNoteRecord here
    return {
      ticket: this.sanitizeTicketForRequester(ticket as unknown as Record<string, unknown>),
      messages,
    };
  }

  async listStaffPortalTickets(
    user: RequestUserContext,
    query: {
      view?: 'MY' | 'DEPARTMENT' | 'UNASSIGNED' | 'ESCALATED' | 'RESOLVED';
      status?: string;
      priority?: string;
      category?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const deptCode = assertSupportStaffContext(user);
    assertSupportPermission(
      user,
      Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
      Permission.SUPPORT_TICKETS_VIEW_TEAM,
      Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT,
    );

    const staff = await this.staffModel.findOne({ userId: user.userId }).lean();
    const scope = getEffectiveTicketScope(user);
    const filter: Record<string, unknown> = { departmentCode: deptCode };

    if (query.view === 'MY') {
      filter.assignedAgentId = user.userId;
    } else if (query.view === 'UNASSIGNED') {
      if (scope === TicketAccessScope.ASSIGNED_ONLY) {
        throw new ForbiddenException('Your ticket access scope is restricted to assigned tickets.');
      }
      filter.assignedAgentId = null;
    } else if (query.view === 'ESCALATED') {
      filter.status = 'ESCALATED';
      if (scope === TicketAccessScope.ASSIGNED_ONLY) filter.assignedAgentId = user.userId;
    } else if (query.view === 'RESOLVED') {
      filter.status = { $in: ['RESOLVED', 'CLOSED'] };
      if (scope === TicketAccessScope.ASSIGNED_ONLY) filter.assignedAgentId = user.userId;
    } else {
      if (scope === TicketAccessScope.ASSIGNED_ONLY) {
        filter.assignedAgentId = user.userId;
      } else if (scope === TicketAccessScope.TEAM) {
        filter.$or = [
          { assignedAgentId: user.userId },
          { assignedAgentId: null },
          ...(staff?.teamName ? [{ assignedTeam: staff.teamName }] : []),
          ...(staff?.supervisorId ? [{ supervisorId: staff.supervisorId }] : []),
        ];
      }
    }

    if (query.status && query.status !== 'ALL' && !filter.status) filter.status = query.status;
    if (query.priority && query.priority !== 'ALL') filter.priority = query.priority;
    if (query.category && query.category !== 'ALL') filter.category = query.category.toUpperCase();
    if (query.search?.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        { $or: [{ ticketNumber: rx }, { subject: rx }, { requesterId: rx }, { orderId: rx }] },
      ];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const [items, total] = await Promise.all([
      this.ticketModel.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.ticketModel.countDocuments(filter),
    ]);

    const departmentAgents = await this.staffModel
      .find({ departmentCode: deptCode, accountStatus: 'ACTIVE', archivedAt: null })
      .select('userId employeeId fullName supportRole activeTicketCount maxActiveTickets')
      .lean();

    return { items, total, page, limit, departmentCode: deptCode, scope, departmentAgents };
  }

  private async loadAndAuthorizeTicketForStaff(
    user: RequestUserContext,
    ticketId: string,
  ): Promise<{ ticket: SupportTicketDocument; departmentCode: string }> {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (user.role === UserRole.SUPER_ADMIN) {
      return { ticket, departmentCode: ticket.departmentCode };
    }
    const staffDept = assertSupportStaffContext(user);
    if (normalizeSupportDepartmentCode(ticket.departmentCode) !== staffDept) {
      throw new ForbiddenException({
        message: `Access denied: ticket belongs to ${ticket.departmentCode}, not ${staffDept}.`,
        errorCode: 'CROSS_DEPARTMENT_FORBIDDEN',
      });
    }
    const scope = getEffectiveTicketScope(user);
    if (
      scope === TicketAccessScope.ASSIGNED_ONLY &&
      ticket.assignedAgentId &&
      ticket.assignedAgentId !== user.userId
    ) {
      throw new ForbiddenException('Access denied: ticket is assigned to another agent.');
    }
    return { ticket, departmentCode: staffDept };
  }

  async getStaffTicketDetail(user: RequestUserContext, ticketId: string, ipAddress = '') {
    assertSupportPermission(
      user,
      Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
      Permission.SUPPORT_TICKETS_VIEW_TEAM,
      Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT,
    );
    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);

    const [messages, internalNotes, assignments, investigations] = await Promise.all([
      this.messageModel.find({ ticketId }).sort({ createdAt: 1 }).lean(),
      this.noteModel.find({ ticketId }).sort({ createdAt: 1 }).lean(),
      this.assignmentModel.find({ ticketId }).sort({ createdAt: -1 }).lean(),
      this.investigationModel.find({ ticketId }).sort({ createdAt: -1 }).lean(),
    ]);

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: 'TICKET_VIEWED',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      ipAddress,
    });

    return { ticket: ticket.toObject(), messages, internalNotes, assignments, investigations };
  }

  async replyToTicket(
    user: RequestUserContext,
    ticketId: string,
    dto: TicketConversationReplyDto,
    ipAddress = '',
  ) {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');

    const isStaffOrAdmin = isSupportPortalRole(user.role) || user.role === UserRole.SUPER_ADMIN;
    if (isStaffOrAdmin) {
      assertSupportPermission(user, Permission.SUPPORT_TICKETS_REPLY);
      await this.loadAndAuthorizeTicketForStaff(user, ticketId);
    } else if (ticket.requesterId !== user.userId) {
      throw new ForbiddenException('You can only reply to your own support tickets');
    }

    const attachments = sanitizeSupportAttachments(dto.attachments);
    if (attachments.length > 0 && isSupportPortalRole(user.role)) {
      assertSupportPermission(user, Permission.SUPPORT_TICKETS_UPLOAD);
    }

    const msg = await this.messageModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      senderId: user.userId,
      senderRole: user.role,
      senderName: user.email,
      senderDepartment: isSupportPortalRole(user.role) ? ticket.departmentCode : undefined,
      body: dto.message.trim(),
      messageType: isStaffOrAdmin ? 'AGENT_REPLY' : 'USER_REPLY',
      attachments,
    });

    for (const att of attachments) {
      await this.attachmentModel.create({
        ticketId: ticket.id,
        messageId: msg.id,
        uploaderId: user.userId,
        url: att.url,
        publicId: att.publicId,
        fileName: att.name,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes || 0,
      });
    }

    const now = new Date();
    const prevStatus = ticket.status;
    ticket.messages.push({
      senderId: user.userId,
      senderRole: user.role,
      body: dto.message.trim(),
      attachments: attachments.map((a) => a.url),
      sentAt: now.toISOString(),
    });
    ticket.lastMessageAt = now;

    if (isStaffOrAdmin) {
      if (!ticket.firstResponseAt) ticket.firstResponseAt = now;
      ticket.status = dto.nextStatus || 'WAITING_FOR_CUSTOMER';
    } else if (['WAITING_USER', 'WAITING_FOR_CUSTOMER'].includes(ticket.status)) {
      ticket.status = ticket.assignedAgentId ? 'IN_PROGRESS' : 'OPEN';
    }
    await ticket.save();

    if (isStaffOrAdmin) {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_UPDATED, {
        userId: ticket.requesterId,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        status: ticket.status,
      });
    } else if (ticket.assignedAgentId) {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_UPDATED, {
        userId: ticket.assignedAgentId,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        fromRequester: true,
      });
    }

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: isSupportPortalRole(user.role) ? ticket.departmentCode : undefined,
      action: 'TICKET_REPLY_SENT',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      beforeData: { status: prevStatus },
      afterData: { status: ticket.status, messageId: msg.id },
      ipAddress,
    });

    return {
      message: msg.toObject(),
      ticket: isStaffOrAdmin
        ? ticket.toObject()
        : this.sanitizeTicketForRequester(
            ticket.toObject() as unknown as Record<string, unknown>,
          ),
    };
  }

  async addPrivateInternalNote(
    user: RequestUserContext,
    ticketId: string,
    dto: TicketInternalNoteDto,
    ipAddress = '',
  ) {
    assertSupportPermission(user, Permission.SUPPORT_TICKETS_INTERNAL_NOTE);
    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);
    const attachments = sanitizeSupportAttachments(dto.attachments);

    const noteDoc = await this.noteModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      authorId: user.userId,
      authorName: user.email,
      authorRole: user.role,
      note: dto.note.trim(),
      attachments,
    });

    ticket.internalNotes.push({
      agentId: user.userId,
      note: dto.note.trim(),
      createdAt: new Date().toISOString(),
    });
    await ticket.save();

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: 'TICKET_INTERNAL_NOTE_ADDED',
      targetType: 'INTERNAL_NOTE',
      targetId: noteDoc.id,
      ticketId: ticket.id,
      ipAddress,
    });

    return noteDoc.toObject();
  }

  async assignOrTransferTicketStaff(
    user: RequestUserContext,
    ticketId: string,
    dto: AssignOrTransferTicketDto,
    ipAddress = '',
  ) {
    assertSupportPermission(user, Permission.SUPPORT_TICKETS_ASSIGN, Permission.SUPPORT_TICKETS_TRANSFER);
    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);

    const targetAgent = await this.staffModel.findOne({
      userId: dto.agentUserId,
      departmentCode,
      accountStatus: 'ACTIVE',
      archivedAt: null,
    });
    if (!targetAgent) {
      throw new BadRequestException(
        `Target support agent must be ACTIVE in department ${departmentCode}`,
      );
    }
    if (!dto.overrideLimit && targetAgent.activeTicketCount >= targetAgent.maxActiveTickets) {
      throw new BadRequestException(
        `${targetAgent.fullName} has reached maximum active ticket limit (${targetAgent.maxActiveTickets})`,
      );
    }

    const previousAgent = ticket.assignedAgentId;
    ticket.assignedAgentId = targetAgent.userId;
    ticket.assignedTeam = targetAgent.teamName ?? null;
    ticket.supervisorId = targetAgent.supervisorId ?? null;
    if (['NEW', 'OPEN', 'REOPENED'].includes(ticket.status)) ticket.status = 'ASSIGNED';
    await ticket.save();

    if (previousAgent && previousAgent !== targetAgent.userId) {
      await this.staffModel.updateOne(
        { userId: previousAgent, activeTicketCount: { $gt: 0 } },
        { $inc: { activeTicketCount: -1 } },
      );
    }
    if (previousAgent !== targetAgent.userId) {
      await this.staffModel.updateOne(
        { userId: targetAgent.userId },
        { $inc: { activeTicketCount: 1 }, $set: { lastAssignedAt: new Date() } },
      );
    }

    const rec = await this.assignmentModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      fromAgentId: previousAgent || undefined,
      toAgentId: targetAgent.userId,
      toAgentName: targetAgent.fullName,
      departmentCode,
      assignedBy: user.userId,
      assignmentMode: previousAgent ? 'TRANSFER' : 'MANUAL',
      reason: dto.reason,
    });

    await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_ASSIGNED, {
      userId: targetAgent.userId,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      departmentCode,
      transferred: Boolean(previousAgent),
    });

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: previousAgent ? 'TICKET_TRANSFERRED' : 'TICKET_ASSIGNED',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      beforeData: { assignedAgentId: previousAgent },
      afterData: { assignedAgentId: targetAgent.userId },
      reason: dto.reason,
      ipAddress,
    });

    return { ticket: ticket.toObject(), assignment: rec.toObject() };
  }

  async escalateTicketStaff(
    user: RequestUserContext,
    ticketId: string,
    dto: EscalateTicketDto,
    ipAddress = '',
  ) {
    assertSupportPermission(user, Permission.SUPPORT_TICKETS_ESCALATE);
    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);

    ticket.status = 'ESCALATED';
    ticket.priority = 'URGENT';
    ticket.escalationLevel = Math.max(ticket.escalationLevel || 0, dto.escalationLevel ?? 1);
    ticket.escalatedAt = new Date();
    ticket.escalatedBy = user.userId;
    if (dto.escalateToAgentId) {
      const senior = await this.staffModel.findOne({
        userId: dto.escalateToAgentId,
        departmentCode,
        accountStatus: 'ACTIVE',
      });
      if (!senior) throw new BadRequestException('Escalation target agent not found in department');
      ticket.assignedAgentId = senior.userId;
    }
    await ticket.save();

    await this.messageModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      senderId: user.userId,
      senderRole: user.role,
      senderName: 'System Escalation',
      messageType: 'SYSTEM_EVENT',
      body: `Ticket escalated (Level ${ticket.escalationLevel}) for priority resolution.`,
    });

    await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_ESCALATED, {
      userId: ticket.requesterId,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      departmentCode,
      notifySuperAdmin: true,
      reason: dto.reason,
    });

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: 'TICKET_ESCALATED',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      reason: dto.reason,
      ipAddress,
    });

    return ticket.toObject();
  }

  async updateTicketWorkflow(
    user: RequestUserContext,
    ticketId: string,
    dto: UpdateTicketWorkflowDto,
    ipAddress = '',
  ) {
    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);
    const prev = { status: ticket.status, priority: ticket.priority };

    if (dto.status === 'CLOSED') {
      assertSupportPermission(user, Permission.SUPPORT_TICKETS_CLOSE);
    } else if (dto.status === 'REOPENED') {
      assertSupportPermission(user, Permission.SUPPORT_TICKETS_REOPEN);
    } else {
      assertSupportPermission(
        user,
        Permission.SUPPORT_TICKETS_REPLY,
        Permission.SUPPORT_TICKETS_CLOSE,
      );
    }

    const now = new Date();
    if (dto.status) {
      ticket.status = dto.status;
      if (dto.status === 'RESOLVED') {
        ticket.resolvedAt = now;
        ticket.resolutionSummary = dto.resolutionSummary || ticket.resolutionSummary || 'Issue resolved';
        if (ticket.assignedAgentId) {
          await this.staffModel.updateOne(
            { userId: ticket.assignedAgentId },
            { $inc: { resolvedTicketCount: 1, activeTicketCount: -1 } },
          );
        }
        await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_RESOLVED, {
          userId: ticket.requesterId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
        });
      } else if (dto.status === 'CLOSED') {
        ticket.closedAt = now;
        await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_CLOSED, {
          userId: ticket.requesterId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
        });
      } else if (dto.status === 'REOPENED') {
        ticket.reopenedAt = now;
        ticket.reopenCount = (ticket.reopenCount || 0) + 1;
        await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_REOPENED, {
          userId: ticket.assignedAgentId || ticket.requesterId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
        });
      }
    }

    if (dto.priority) ticket.priority = dto.priority;
    if (dto.resolutionSummary) ticket.resolutionSummary = dto.resolutionSummary;
    await ticket.save();

    await this.messageModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      senderId: user.userId,
      senderRole: user.role,
      senderName: 'Workflow Update',
      messageType: 'SYSTEM_EVENT',
      body: `Status updated from ${prev.status} to ${ticket.status}${dto.resolutionSummary ? ` — ${dto.resolutionSummary}` : ''}`,
    });

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: `TICKET_STATUS_${ticket.status}`,
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      beforeData: prev,
      afterData: { status: ticket.status, priority: ticket.priority },
      reason: dto.reason,
      ipAddress,
    });

    return ticket.toObject();
  }

  async reopenByRequester(user: RequestUserContext, ticketId: string, reason: string) {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.requesterId !== user.userId) {
      throw new ForbiddenException('Cannot reopen another account ticket');
    }
    if (!['RESOLVED', 'CLOSED'].includes(ticket.status)) {
      throw new BadRequestException('Only resolved or closed tickets can be reopened');
    }
    ticket.status = 'REOPENED';
    ticket.reopenedAt = new Date();
    ticket.reopenCount = (ticket.reopenCount || 0) + 1;
    await ticket.save();

    await this.messageModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      senderId: user.userId,
      senderRole: user.role,
      senderName: user.email,
      messageType: 'USER_REPLY',
      body: `Reopen requested: ${reason || 'Issue still persists'}`,
    });

    if (ticket.assignedAgentId) {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_REOPENED, {
        userId: ticket.assignedAgentId,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
      });
    }
    return this.sanitizeTicketForRequester(
      ticket.toObject() as unknown as Record<string, unknown>,
    );
  }

  async submitCsat(user: RequestUserContext, ticketId: string, dto: SubmitCsatDto) {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.requesterId !== user.userId) {
      throw new ForbiddenException('You can only rate your own support ticket');
    }
    ticket.csatRating = dto.rating;
    ticket.csatComment = dto.comment?.trim() || null;
    await ticket.save();
    return { rated: true, rating: ticket.csatRating };
  }

  async submitInvestigationRequest(
    user: RequestUserContext,
    ticketId: string,
    dto: SubmitInvestigationRequestDto,
    ipAddress = '',
  ) {
    const permByType: Record<string, Permission> = {
      REFUND_APPROVAL: Permission.SUPPORT_CUSTOMER_REQUEST_REFUND,
      REPLACEMENT_APPROVAL: Permission.SUPPORT_CUSTOMER_REQUEST_REPLACEMENT,
      SETTLEMENT_INVESTIGATION: Permission.SUPPORT_SELLER_REQUEST_SETTLEMENT_INV,
      PAYMENT_INVESTIGATION: Permission.SUPPORT_SELLER_REQUEST_PAYMENT_INV,
      PENALTY_REVIEW: Permission.SUPPORT_DELIVERY_REQUEST_PENALTY_REVIEW,
      PAYOUT_INVESTIGATION: Permission.SUPPORT_DELIVERY_REQUEST_PAYOUT_INV,
    };
    const requiredPerm = permByType[dto.requestType];
    if (!requiredPerm) {
      throw new BadRequestException('Invalid investigation request type');
    }
    assertSupportPermission(user, requiredPerm);

    const { ticket, departmentCode } = await this.loadAndAuthorizeTicketForStaff(user, ticketId);

    // Strictly submit supervised approval request; Support Staff NEVER alters financial ledgers directly
    const reqNumber = `INV-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const doc = await this.investigationModel.create({
      requestNumber: reqNumber,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      departmentCode,
      requestType: dto.requestType,
      requestedBy: user.userId,
      requestedByName: user.email,
      summary: dto.summary.trim(),
      metadata: dto.metadata ?? {},
      status: 'PENDING_ADMIN_REVIEW',
    });

    await this.noteModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      authorId: user.userId,
      authorName: user.email,
      authorRole: user.role,
      note: `[Approval Request ${reqNumber}] ${dto.requestType}: ${dto.summary}`,
    });

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: departmentCode,
      action: `SUPPORT_${dto.requestType}_REQUESTED`,
      targetType: 'INVESTIGATION_REQUEST',
      targetId: doc.id,
      ticketId: ticket.id,
      afterData: { requestNumber: reqNumber, requestType: dto.requestType },
      ipAddress,
    });

    return doc.toObject();
  }

  async listPublicKnowledgeBase(
    audience: string,
    search?: string,
    category?: string,
  ): Promise<Array<Record<string, unknown>>> {
    const filter: Record<string, unknown> = {
      audience: audience.toUpperCase(),
      isPublished: true,
    };
    if (category && category !== 'ALL') filter.category = category.toUpperCase();
    if (search?.trim()) {
      const rx = new RegExp(escapeSupportRegex(search.trim()), 'i');
      filter.$or = [{ title: rx }, { summary: rx }, { content: rx }, { tags: rx }];
    }
    return this.kbModel
      .find(filter)
      .select('-helpfulVoterIds')
      .sort({ helpfulCount: -1, createdAt: -1 })
      .lean();
  }

  private canManagePortalKb(user: RequestUserContext): boolean {
    return (
      user.role === UserRole.SUPER_ADMIN ||
      user.role === UserRole.SUPPORT_MANAGER ||
      user.supportRole === SupportStaffRole.SUPPORT_MANAGER ||
      user.supportRole === SupportStaffRole.SUPPORT_TEAM_LEADER ||
      hasEffectivePermission(user, Permission.SUPPORT_ADMIN_MANAGE) ||
      hasEffectivePermission(user, Permission.SUPPORT_ASSIGN) ||
      hasEffectivePermission(user, Permission.SUPPORT_TICKETS_ASSIGN)
    );
  }

  private async assertAuthorizedPortalKbArticle(user: RequestUserContext, idOrSlug: string) {
    const deptCode = assertSupportStaffContext(user);
    const key = String(idOrSlug || '').trim();
    if (!key) {
      throw new NotFoundException('Knowledge Base article not found');
    }
    const article = Types.ObjectId.isValid(key)
      ? await this.kbModel.findById(key)
      : await this.kbModel.findOne({ slug: key.toLowerCase() });
    if (!article) {
      throw new NotFoundException('Knowledge Base article not found');
    }
    const allowed =
      user.role === UserRole.SUPER_ADMIN ||
      article.departmentCode === deptCode ||
      (article.audience === 'INTERNAL' && !article.departmentCode);
    if (!allowed) {
      throw new ForbiddenException(
        'You are not authorized to access Knowledge Base guides from another support department.',
      );
    }
    if (!article.isPublished && !this.canManagePortalKb(user)) {
      throw new ForbiddenException('This Knowledge Base draft is restricted to department leads.');
    }
    return { article, deptCode };
  }

  async listPortalKnowledgeBase(
    user: RequestUserContext,
    query?: { search?: string; category?: string; audience?: string; sort?: string },
  ): Promise<Array<Record<string, unknown>>> {
    const deptCode = assertSupportStaffContext(user);
    const andClauses: Array<Record<string, unknown>> = [
      {
        $or: [
          { departmentCode: deptCode },
          { audience: 'INTERNAL', departmentCode: { $in: [null, ''] } },
          { audience: 'INTERNAL', departmentCode: { $exists: false } },
        ],
      },
    ];
    if (!this.canManagePortalKb(user)) {
      andClauses.push({ isPublished: { $ne: false } });
    }
    if (query?.category && query.category !== 'ALL') {
      andClauses.push({ category: query.category.trim().toUpperCase() });
    }
    if (query?.audience && query.audience !== 'ALL') {
      andClauses.push({ audience: query.audience.trim().toUpperCase() });
    }
    if (query?.search?.trim()) {
      const rx = new RegExp(escapeSupportRegex(query.search.trim()), 'i');
      andClauses.push({
        $or: [
          { title: rx },
          { summary: rx },
          { content: rx },
          { tags: rx },
          { category: rx },
          { replyTemplate: rx },
          { steps: rx },
        ],
      });
    }

    const sortKey = (query?.sort || 'helpful').toLowerCase();
    const sortSpec: Record<string, 1 | -1> =
      sortKey === 'popular'
        ? { viewCount: -1, helpfulCount: -1, updatedAt: -1 }
        : sortKey === 'recent'
          ? { updatedAt: -1, createdAt: -1 }
          : { helpfulCount: -1, viewCount: -1, updatedAt: -1 };

    const docs = await this.kbModel
      .find(andClauses.length === 1 ? andClauses[0] : { $and: andClauses })
      .sort(sortSpec)
      .lean();

    return docs.map((doc) => {
      const voters = Array.isArray(doc.helpfulVoterIds) ? doc.helpfulVoterIds : [];
      const { helpfulVoterIds: _voters, ...rest } = doc;
      void _voters;
      return {
        ...rest,
        hasVotedHelpful: voters.includes(user.userId),
      };
    });
  }

  async recordPortalKbView(user: RequestUserContext, idOrSlug: string) {
    const { article } = await this.assertAuthorizedPortalKbArticle(user, idOrSlug);
    const updated = await this.kbModel
      .findByIdAndUpdate(article._id, { $inc: { viewCount: 1 } }, { new: true })
      .select('slug viewCount helpfulCount')
      .lean();
    return {
      _id: String(updated?._id ?? article._id),
      slug: updated?.slug ?? article.slug,
      viewCount: updated?.viewCount ?? (article.viewCount || 0) + 1,
      helpfulCount: updated?.helpfulCount ?? article.helpfulCount ?? 0,
    };
  }

  async togglePortalKbHelpful(user: RequestUserContext, idOrSlug: string) {
    const { article, deptCode } = await this.assertAuthorizedPortalKbArticle(user, idOrSlug);
    const existingVoters = Array.isArray(article.helpfulVoterIds) ? article.helpfulVoterIds : [];
    const alreadyVoted = existingVoters.includes(user.userId);

    let updated: SupportKnowledgeBaseDocument | null;
    if (alreadyVoted) {
      const nextCount = Math.max(0, (article.helpfulCount || 0) - 1);
      updated = await this.kbModel.findByIdAndUpdate(
        article._id,
        {
          $pull: { helpfulVoterIds: user.userId },
          $set: { helpfulCount: nextCount },
        },
        { new: true },
      );
    } else {
      updated = await this.kbModel.findByIdAndUpdate(
        article._id,
        {
          $addToSet: { helpfulVoterIds: user.userId },
          $inc: { helpfulCount: 1 },
        },
        { new: true },
      );
    }

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: deptCode,
      action: alreadyVoted ? 'SUPPORT_KB_UNVOTED_HELPFUL' : 'SUPPORT_KB_VOTED_HELPFUL',
      targetType: 'KNOWLEDGE_BASE',
      targetId: String(article._id),
      afterData: { slug: article.slug, helpfulCount: updated?.helpfulCount ?? 0 },
    });

    return {
      _id: String(updated?._id ?? article._id),
      slug: updated?.slug ?? article.slug,
      viewCount: updated?.viewCount ?? article.viewCount ?? 0,
      helpfulCount: updated?.helpfulCount ?? 0,
      hasVotedHelpful: !alreadyVoted,
    };
  }

  async upsertPortalKnowledgeBase(
    dto: UpsertKnowledgeBaseDto,
    user: RequestUserContext,
    ipAddress = '',
  ): Promise<Record<string, unknown> | null> {
    const deptCode = assertSupportStaffContext(user);
    if (!this.canManagePortalKb(user)) {
      throw new ForbiddenException(
        'Only Support Team Leaders, Support Managers, or Super Admin can publish or edit Knowledge Base SOPs.',
      );
    }
    const { slug, setFields } = buildKnowledgeBaseUpsertFields(
      dto,
      user.userId,
      user.role === UserRole.SUPER_ADMIN ? dto.departmentCode || deptCode : deptCode,
    );
    const saved = await this.kbModel
      .findOneAndUpdate(
        { slug },
        {
          $set: setFields,
          $setOnInsert: { createdBy: user.userId },
        },
        { upsert: true, new: true },
      )
      .select('-helpfulVoterIds')
      .lean();

    await this.auditNotify.recordActivity({
      actorId: user.userId,
      actorRole: user.role,
      actorDepartment: deptCode,
      action: 'SUPPORT_KB_UPSERTED',
      targetType: 'KNOWLEDGE_BASE',
      targetId: String(saved?._id || slug),
      afterData: { slug, title: setFields.title, category: setFields.category },
      ipAddress,
    });

    return saved;
  }

  private async scanSlaBreaches() {
    try {
      const now = new Date();
      const breached = await this.ticketModel
        .find({
          status: { $nin: ['RESOLVED', 'CLOSED'] },
          slaBreached: false,
          $or: [
            { slaFirstResponseDueAt: { $lt: now }, firstResponseAt: null },
            { slaResolutionDueAt: { $lt: now }, resolvedAt: null },
          ],
        })
        .limit(50);

      for (const t of breached) {
        t.slaBreached = true;
        await t.save();
        await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_SLA_BREACHED, {
          userId: t.assignedAgentId || t.requesterId,
          ticketId: t.id,
          ticketNumber: t.ticketNumber,
          departmentCode: t.departmentCode,
          notifySuperAdmin: true,
        });
      }
    } catch (err) {
      this.logger.debug(`SLA scan deferred: ${(err as Error).message}`);
    }
  }
}
