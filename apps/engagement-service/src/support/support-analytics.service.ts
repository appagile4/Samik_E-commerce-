import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { hasEffectivePermission } from '@app/authorization';
import {
  Permission,
  RequestUserContext,
  SupportDepartmentCode,
  UserRole,
} from '@app/common';
import { SupportTicket, SupportTicketDocument } from '../schemas/engagement.schemas';
import {
  SupportActivityLog,
  SupportActivityLogDocument,
  SupportInvestigationRequest,
  SupportInvestigationDocument,
  SupportStaffProfile,
  SupportStaffProfileDocument,
} from './support.schemas';
import { SupportAuditNotifyService } from './support-audit-notify.service';
import { assertSupportPermission, assertSupportStaffContext } from './support-helper';

@Injectable()
export class SupportAnalyticsService {
  constructor(
    @InjectModel(SupportTicket.name)
    private readonly ticketModel: Model<SupportTicketDocument>,
    @InjectModel(SupportStaffProfile.name)
    private readonly staffModel: Model<SupportStaffProfileDocument>,
    @InjectModel(SupportInvestigationRequest.name)
    private readonly investigationModel: Model<SupportInvestigationDocument>,
    @InjectModel(SupportActivityLog.name)
    private readonly activityModel: Model<SupportActivityLogDocument>,
    private readonly auditNotify: SupportAuditNotifyService,
  ) {}

  private buildMetricsFromTickets(tickets: Array<Record<string, unknown>>) {
    const statusCounts: Record<string, number> = {};
    const categoryCounts: Record<string, number> = {};
    const dailyMap = new Map<string, { date: string; created: number; resolved: number }>();

    let firstResponseTotalMin = 0;
    let firstResponseCount = 0;
    let resolutionTotalMin = 0;
    let resolutionCount = 0;
    let csatTotal = 0;
    let csatCount = 0;
    let slaBreached = 0;
    let slaEvaluated = 0;

    for (const t of tickets) {
      const status = String(t.status || 'OPEN');
      const category = String(t.category || 'GENERAL');
      statusCounts[status] = (statusCounts[status] || 0) + 1;
      categoryCounts[category] = (categoryCounts[category] || 0) + 1;

      const createdAt = t.createdAt ? new Date(t.createdAt as string) : null;
      const firstResp = t.firstResponseAt ? new Date(t.firstResponseAt as string) : null;
      const resolvedAt = t.resolvedAt ? new Date(t.resolvedAt as string) : null;

      if (createdAt) {
        const day = createdAt.toISOString().slice(0, 10);
        const cur = dailyMap.get(day) || { date: day, created: 0, resolved: 0 };
        cur.created += 1;
        dailyMap.set(day, cur);
      }
      if (resolvedAt) {
        const day = resolvedAt.toISOString().slice(0, 10);
        const cur = dailyMap.get(day) || { date: day, created: 0, resolved: 0 };
        cur.resolved += 1;
        dailyMap.set(day, cur);
      }

      if (createdAt && firstResp) {
        firstResponseTotalMin += Math.max(1, (firstResp.getTime() - createdAt.getTime()) / 60_000);
        firstResponseCount += 1;
      }
      if (createdAt && resolvedAt) {
        resolutionTotalMin += Math.max(1, (resolvedAt.getTime() - createdAt.getTime()) / 60_000);
        resolutionCount += 1;
      }
      if (typeof t.csatRating === 'number') {
        csatTotal += t.csatRating;
        csatCount += 1;
      }
      if (t.slaResolutionDueAt) {
        slaEvaluated += 1;
        if (t.slaBreached) slaBreached += 1;
      }
    }

    return {
      totalTickets: tickets.length,
      newTickets: statusCounts.NEW || 0,
      openTickets: (statusCounts.OPEN || 0) + (statusCounts.ASSIGNED || 0),
      inProgress: statusCounts.IN_PROGRESS || 0,
      waitingForCustomer: (statusCounts.WAITING_FOR_CUSTOMER || 0) + (statusCounts.WAITING_USER || 0),
      waitingForInternalTeam: statusCounts.WAITING_FOR_INTERNAL_TEAM || 0,
      escalatedTickets: statusCounts.ESCALATED || 0,
      resolvedTickets: statusCounts.RESOLVED || 0,
      closedTickets: statusCounts.CLOSED || 0,
      reopenedTickets: statusCounts.REOPENED || 0,
      overdueTickets: slaBreached,
      avgFirstResponseMinutes:
        firstResponseCount > 0 ? Math.round(firstResponseTotalMin / firstResponseCount) : 0,
      avgResolutionMinutes:
        resolutionCount > 0 ? Math.round(resolutionTotalMin / resolutionCount) : 0,
      csatScore: csatCount > 0 ? Number((csatTotal / csatCount).toFixed(2)) : 0,
      slaCompliancePct:
        slaEvaluated > 0
          ? Number((((slaEvaluated - slaBreached) / slaEvaluated) * 100).toFixed(1))
          : 100,
      byStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      byCategory: Object.entries(categoryCounts).map(([category, count]) => ({ category, count })),
      dailyVolume: Array.from(dailyMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-14),
    };
  }

  async getStaffPortalOverview(user: RequestUserContext) {
    const deptCode = assertSupportStaffContext(user);
    const hasDeptAnalytics = hasEffectivePermission(user, Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT);

    const filter: Record<string, unknown> = { departmentCode: deptCode };
    if (!hasDeptAnalytics) {
      filter.assignedAgentId = user.userId;
    }
    const [tickets, myTickets, staffProfile] = await Promise.all([
      this.ticketModel.find(filter).sort({ createdAt: -1 }).limit(1500).lean(),
      this.ticketModel.find({ departmentCode: deptCode, assignedAgentId: user.userId }).lean(),
      this.staffModel.findOne({ userId: user.userId }).lean(),
    ]);

    const summary = this.buildMetricsFromTickets(tickets as unknown as Array<Record<string, unknown>>);
    const myAssignedActive = myTickets.filter(
      (t) => !['RESOLVED', 'CLOSED'].includes(String(t.status)),
    ).length;

    return {
      departmentCode: deptCode,
      myAssignedCount: myTickets.length,
      myAssignedActive,
      staffProfile,
      ...summary,
    };
  }

  async getAdminGlobalOverview(departmentCode?: string) {
    const filter: Record<string, unknown> = {};
    if (departmentCode && departmentCode !== 'ALL') {
      filter.departmentCode = departmentCode.toUpperCase();
    }

    const [tickets, allStaff, pendingInvestigations] = await Promise.all([
      this.ticketModel.find(filter).sort({ createdAt: -1 }).limit(3000).lean(),
      this.staffModel.find({ archivedAt: null }).lean(),
      this.investigationModel.countDocuments({ status: 'PENDING_ADMIN_REVIEW' }),
    ]);

    const summary = this.buildMetricsFromTickets(tickets as unknown as Array<Record<string, unknown>>);
    const unassignedTickets = tickets.filter((t) => !t.assignedAgentId).length;

    const deptWorkloadMap = new Map<string, { departmentCode: string; total: number; open: number; escalated: number }>();
    for (const t of tickets) {
      const dc = String(t.departmentCode || 'CUSTOMER_SUPPORT');
      const row = deptWorkloadMap.get(dc) || { departmentCode: dc, total: 0, open: 0, escalated: 0 };
      row.total += 1;
      if (!['RESOLVED', 'CLOSED'].includes(String(t.status))) row.open += 1;
      if (t.status === 'ESCALATED') row.escalated += 1;
      deptWorkloadMap.set(dc, row);
    }

    const employeePerformance = allStaff.map((s) => {
      const handled = tickets.filter((t) => t.assignedAgentId === s.userId);
      const metrics = this.buildMetricsFromTickets(
        handled as unknown as Array<Record<string, unknown>>,
      );
      return {
        userId: s.userId,
        employeeId: s.employeeId,
        fullName: s.fullName,
        departmentCode: s.departmentCode,
        supportRole: s.supportRole,
        accountStatus: s.accountStatus,
        activeTicketCount: s.activeTicketCount,
        maxActiveTickets: s.maxActiveTickets,
        totalHandled: handled.length,
        resolvedCount: metrics.resolvedTickets + metrics.closedTickets,
        reopenCount: metrics.reopenedTickets,
        avgFirstResponseMinutes: metrics.avgFirstResponseMinutes,
        avgResolutionMinutes: metrics.avgResolutionMinutes,
        slaCompliancePct: metrics.slaCompliancePct,
        csatScore: metrics.csatScore,
      };
    });

    return {
      totalEmployees: allStaff.length,
      activeEmployees: allStaff.filter((s) => s.accountStatus === 'ACTIVE').length,
      suspendedEmployees: allStaff.filter((s) => s.accountStatus === 'SUSPENDED').length,
      pendingActivationEmployees: allStaff.filter((s) => s.accountStatus === 'PENDING_ACTIVATION')
        .length,
      unassignedTickets,
      pendingInvestigations,
      departmentWorkload: Array.from(deptWorkloadMap.values()),
      employeePerformance,
      ...summary,
    };
  }

  async lookupDepartmentEntity(
    user: RequestUserContext,
    query: string,
    ipAddress = '',
  ) {
    const q = query.trim();
    if (!q) return { results: [] };
    const deptCode = assertSupportStaffContext(user);

    await this.activityModel
      .create({
        actorId: user.userId,
        actorRole: user.role,
        actorDepartment: deptCode,
        action: 'SUPPORT_ENTITY_LOOKUP',
        targetType: deptCode,
        targetId: q,
        ipAddress,
      })
      .catch(() => undefined);

    if (deptCode === SupportDepartmentCode.CUSTOMER_SUPPORT) {
      assertSupportPermission(
        user,
        Permission.SUPPORT_CUSTOMER_VIEW_PROFILE,
        Permission.SUPPORT_CUSTOMER_VIEW_ORDERS,
      );
      const rx = new RegExp(q, 'i');
      const usersCol = this.ticketModel.db.collection('identity_users');
      const matchedUsers = await usersCol
        .find({
          role: UserRole.CUSTOMER,
          $or: [{ email: rx }, { fullName: rx }, ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : [])],
        })
        .project({
          email: 1,
          fullName: 1,
          phone: 1,
          isActive: 1,
          isSuspended: 1,
          createdAt: 1,
        })
        .limit(10)
        .toArray();

      const includeContact = hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_CONTACT);
      const safeCustomers = matchedUsers.map((u) => ({
        userId: String(u._id),
        fullName: u.fullName,
        email: includeContact ? u.email : `${String(u.email).slice(0, 3)}***@***`,
        phone: includeContact ? u.phone : undefined,
        isActive: u.isActive,
        isSuspended: u.isSuspended,
      }));

      let orders: unknown = null;
      if (hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_ORDERS)) {
        orders = await this.auditNotify.fetchUpstreamInternal(
          'ORDER_SERVICE_URL',
          'http://localhost:3006',
          `/admin/orders?search=${encodeURIComponent(q)}&limit=10`,
        );
      }

      return { departmentCode: deptCode, customers: safeCustomers, orders };
    }

    if (deptCode === SupportDepartmentCode.SELLER_SUPPORT) {
      assertSupportPermission(
        user,
        Permission.SUPPORT_SELLER_VIEW_PROFILE,
        Permission.SUPPORT_SELLER_VIEW_KYC,
        Permission.SUPPORT_SELLER_VIEW_ORDERS,
      );
      const rx = new RegExp(q, 'i');
      const vendorsCol = this.ticketModel.db.collection('vendors');
      const vendors = await vendorsCol
        .find({
          $or: [{ storeName: rx }, { businessName: rx }, { ownerEmail: rx }, ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : [])],
        })
        .project({
          storeName: 1,
          businessName: 1,
          ownerUserId: 1,
          kycStatus: 1,
          status: 1,
          commissionRate: 1,
          createdAt: 1,
        })
        .limit(10)
        .toArray();

      const canKyc = hasEffectivePermission(user, Permission.SUPPORT_SELLER_VIEW_KYC);
      const canComm = hasEffectivePermission(user, Permission.SUPPORT_SELLER_VIEW_COMMISSIONS);
      return {
        departmentCode: deptCode,
        sellers: vendors.map((v) => ({
          vendorId: String(v._id),
          storeName: v.storeName || v.businessName,
          ownerUserId: v.ownerUserId,
          status: v.status,
          kycStatus: canKyc ? v.kycStatus : 'RESTRICTED',
          commissionRate: canComm ? v.commissionRate : undefined,
        })),
      };
    }

    if (deptCode === SupportDepartmentCode.DELIVERY_SUPPORT) {
      assertSupportPermission(
        user,
        Permission.SUPPORT_DELIVERY_VIEW_PROFILE,
        Permission.SUPPORT_DELIVERY_VIEW_KYC,
        Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES,
      );
      const rx = new RegExp(q, 'i');
      const ridersCol = this.ticketModel.db.collection('logistics_delivery_partners');
      const riders = await ridersCol
        .find({
          $or: [{ fullName: rx }, { email: rx }, { phone: rx }, { vehicleType: rx }, ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : [])],
        })
        .project({
          fullName: 1,
          userId: 1,
          phone: 1,
          vehicleType: 1,
          kycStatus: 1,
          status: 1,
          isOnline: 1,
        })
        .limit(10)
        .toArray();

      const canKyc = hasEffectivePermission(user, Permission.SUPPORT_DELIVERY_VIEW_KYC);
      return {
        departmentCode: deptCode,
        deliveryPartners: riders.map((r) => ({
          deliveryPartnerId: String(r._id),
          userId: r.userId,
          fullName: r.fullName,
          phone: r.phone,
          vehicleType: r.vehicleType,
          status: r.status,
          isOnline: r.isOnline,
          kycStatus: canKyc ? r.kycStatus : 'RESTRICTED',
        })),
      };
    }

    throw new ForbiddenException('Unsupported lookup department scope');
  }
}
