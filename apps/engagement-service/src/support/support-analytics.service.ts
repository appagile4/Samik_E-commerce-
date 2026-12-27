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
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      const digitsOnly = q.replace(/\D/g, '');
      const phonePatterns: Array<Record<string, unknown>> = [{ phone: rx }];
      if (digitsOnly.length >= 6) {
        phonePatterns.push({ phone: new RegExp(digitsOnly.slice(-10), 'i') });
      }

      const canViewProfile = hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_PROFILE);
      const includeContact = hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_CONTACT);
      const canViewOrders = hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_ORDERS);
      const canViewOrderDetails = hasEffectivePermission(
        user,
        Permission.SUPPORT_CUSTOMER_VIEW_ORDER_DETAILS,
      );
      const canViewPayment = hasEffectivePermission(user, Permission.SUPPORT_CUSTOMER_VIEW_PAYMENT);

      const usersCol = this.ticketModel.db.collection('identity_users');
      const matchedUsers = await usersCol
        .find({
          role: UserRole.CUSTOMER,
          $or: [
            { email: rx },
            { fullName: rx },
            ...phonePatterns,
            ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : []),
          ],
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

      const matchedCustomerIds = matchedUsers.map((u) => String(u._id));
      let rawOrders: Record<string, unknown> | null = null;
      if (canViewOrders) {
        const orderParams = new URLSearchParams({ search: q, limit: '10' });
        if (matchedCustomerIds.length > 0) {
          orderParams.set('customerIds', matchedCustomerIds.join(','));
        }
        rawOrders = (await this.auditNotify.fetchUpstreamInternal<Record<string, unknown>>(
          'ORDER_SERVICE_URL',
          'http://localhost:3006',
          `/admin/orders?${orderParams.toString()}`,
        )) as Record<string, unknown> | null;
      }

      const orderItems = Array.isArray(rawOrders?.items)
        ? (rawOrders.items as Array<Record<string, unknown>>)
        : [];
      const missingCustomerIds = Array.from(
        new Set(
          orderItems
            .map((o) => String(o.customerId || '').trim())
            .filter(
              (cid) =>
                cid &&
                !matchedCustomerIds.includes(cid) &&
                Types.ObjectId.isValid(cid),
            ),
        ),
      );
      const extraUsers =
        missingCustomerIds.length > 0
          ? await usersCol
              .find({
                _id: { $in: missingCustomerIds.map((id) => new Types.ObjectId(id)) },
                role: UserRole.CUSTOMER,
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
              .toArray()
          : [];

      const allUsers = [...matchedUsers, ...extraUsers];
      const allCustomerIds = allUsers.map((u) => String(u._id));

      const safeCustomers = allUsers.map((u) => ({
        userId: String(u._id),
        fullName: canViewProfile ? u.fullName : `Customer ${String(u._id).slice(-6)}`,
        email: includeContact
          ? u.email
          : `${String(u.email || '').slice(0, 3)}***@***`,
        phone: includeContact ? u.phone : undefined,
        isActive: u.isActive,
        isSuspended: u.isSuspended,
        createdAt: u.createdAt,
      }));

      const safeOrders = rawOrders
        ? {
            ...rawOrders,
            items: orderItems.map((o) => ({
              id: o.id,
              orderNumber: o.orderNumber,
              customerId: o.customerId,
              status: o.status,
              finalPayableAmount: o.finalPayableAmount,
              currency: o.currency || 'NPR',
              placedAt: o.placedAt || o.createdAt,
              createdAt: o.createdAt,
              paymentMethod: canViewPayment ? o.paymentMethod : 'RESTRICTED',
              paymentStatus: canViewPayment ? o.paymentStatus : 'RESTRICTED',
              addressSnapshot: canViewOrderDetails && includeContact ? o.addressSnapshot : undefined,
              suborders: canViewOrderDetails
                ? o.suborders
                : Array.isArray(o.suborders)
                  ? (o.suborders as Array<Record<string, unknown>>).map((s) => ({
                      id: s.id,
                      suborderNumber: s.suborderNumber,
                      status: s.status,
                    }))
                  : [],
            })),
          }
        : null;

      const ticketOr: Array<Record<string, unknown>> = [{ orderNumber: rx }, { ticketNumber: rx }];
      if (allCustomerIds.length > 0) {
        ticketOr.push({ requesterId: { $in: allCustomerIds } });
      }
      const recentTickets = await this.ticketModel
        .find({
          departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
          $or: ticketOr,
        })
        .select('ticketNumber requesterId orderNumber category subject priority status createdAt updatedAt')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();

      return {
        departmentCode: deptCode,
        query: q,
        customers: safeCustomers,
        orders: safeOrders,
        tickets: recentTickets,
      };
    }

    if (deptCode === SupportDepartmentCode.SELLER_SUPPORT) {
      assertSupportPermission(
        user,
        Permission.SUPPORT_SELLER_VIEW_PROFILE,
        Permission.SUPPORT_SELLER_VIEW_KYC,
        Permission.SUPPORT_SELLER_VIEW_ORDERS,
      );
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      const digitsOnly = q.replace(/\D/g, '');
      const usersCol = this.ticketModel.db.collection('identity_users');
      const vendorsCol = this.ticketModel.db.collection('vendors');
      const storesCol = this.ticketModel.db.collection('vendor_stores');

      const userOr: Array<Record<string, unknown>> = [{ email: rx }, { fullName: rx }, { phone: rx }];
      if (digitsOnly.length >= 6) {
        userOr.push({ phone: new RegExp(digitsOnly.slice(-10), 'i') });
      }
      if (Types.ObjectId.isValid(q)) {
        userOr.push({ _id: new Types.ObjectId(q) }, { vendorId: q });
      }

      const matchedSellerUsers = await usersCol
        .find({ role: UserRole.VENDOR, $or: userOr })
        .project({
          email: 1,
          fullName: 1,
          phone: 1,
          vendorId: 1,
          sellerOnboardingStatus: 1,
          isActive: 1,
          isSuspended: 1,
        })
        .limit(10)
        .toArray();

      const matchedStores = await storesCol
        .find({
          $or: [
            { shopName: rx },
            { slug: rx },
            { district: rx },
            ...(Types.ObjectId.isValid(q) ? [{ vendorId: q }, { _id: new Types.ObjectId(q) }] : []),
          ],
        })
        .project({ vendorId: 1, shopName: 1, district: 1, municipality: 1, isPrimaryBranch: 1 })
        .limit(15)
        .toArray();

      const linkedOwnerIds = matchedSellerUsers.map((u) => String(u._id));
      const linkedVendorObjectIds = Array.from(
        new Set([
          ...matchedSellerUsers
            .map((u) => String(u.vendorId || '').trim())
            .filter((id) => Types.ObjectId.isValid(id)),
          ...matchedStores
            .map((st) => String(st.vendorId || '').trim())
            .filter((id) => Types.ObjectId.isValid(id)),
        ]),
      ).map((id) => new Types.ObjectId(id));

      const vendorOr: Array<Record<string, unknown>> = [
        { businessName: rx },
        { legalBusinessName: rx },
        { panNumber: rx },
        { vatNumber: rx },
        { storeName: rx },
        { ownerEmail: rx },
      ];
      if (Types.ObjectId.isValid(q)) {
        vendorOr.push({ _id: new Types.ObjectId(q) }, { ownerUserId: q });
      }
      if (linkedOwnerIds.length > 0) {
        vendorOr.push({ ownerUserId: { $in: linkedOwnerIds } });
      }
      if (linkedVendorObjectIds.length > 0) {
        vendorOr.push({ _id: { $in: linkedVendorObjectIds } });
      }

      const vendors = await vendorsCol
        .find({ $or: vendorOr })
        .project({
          storeName: 1,
          businessName: 1,
          legalBusinessName: 1,
          ownerUserId: 1,
          ownerEmail: 1,
          panNumber: 1,
          vatNumber: 1,
          kycStatus: 1,
          status: 1,
          isActive: 1,
          isApproved: 1,
          isSuspended: 1,
          commissionRate: 1,
          createdAt: 1,
        })
        .limit(10)
        .toArray();

      const allVendorIds = vendors.map((v) => String(v._id));
      const allOwnerUserIds = Array.from(
        new Set([
          ...linkedOwnerIds,
          ...vendors.map((v) => String(v.ownerUserId || '').trim()).filter(Boolean),
        ]),
      );

      const ownerUsers =
        allOwnerUserIds.length > 0
          ? await usersCol
              .find({
                _id: {
                  $in: allOwnerUserIds
                    .filter((id) => Types.ObjectId.isValid(id))
                    .map((id) => new Types.ObjectId(id)),
                },
              })
              .project({
                email: 1,
                fullName: 1,
                phone: 1,
                sellerOnboardingStatus: 1,
                isActive: 1,
                isSuspended: 1,
              })
              .toArray()
          : [];
      const ownerById = new Map(ownerUsers.map((u) => [String(u._id), u]));

      const extraStores =
        allVendorIds.length > 0
          ? await storesCol
              .find({ vendorId: { $in: allVendorIds } })
              .project({ vendorId: 1, shopName: 1, district: 1, municipality: 1, isPrimaryBranch: 1 })
              .toArray()
          : [];
      const storeByVendorId = new Map<string, Record<string, unknown>>();
      for (const st of [...matchedStores, ...extraStores]) {
        const vid = String(st.vendorId || '');
        if (!vid) continue;
        if (!storeByVendorId.has(vid) || st.isPrimaryBranch) {
          storeByVendorId.set(vid, st as Record<string, unknown>);
        }
      }

      const canProfile = hasEffectivePermission(user, Permission.SUPPORT_SELLER_VIEW_PROFILE);
      const canKyc = hasEffectivePermission(user, Permission.SUPPORT_SELLER_VIEW_KYC);
      const canComm = hasEffectivePermission(user, Permission.SUPPORT_SELLER_VIEW_COMMISSIONS);

      const recentTickets = await this.ticketModel
        .find({
          departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
          $or: [
            { ticketNumber: rx },
            { orderNumber: rx },
            ...(allOwnerUserIds.length > 0 ? [{ requesterId: { $in: allOwnerUserIds } }] : []),
          ],
        })
        .select('ticketNumber requesterId orderNumber category subject priority status createdAt updatedAt')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();

      return {
        departmentCode: deptCode,
        query: q,
        sellers: vendors.map((v) => {
          const owner = ownerById.get(String(v.ownerUserId || ''));
          const store = storeByVendorId.get(String(v._id));
          const derivedStatus = v.isSuspended
            ? 'SUSPENDED'
            : v.isApproved
              ? 'APPROVED'
              : String(v.status || (v.isActive === false ? 'INACTIVE' : 'PENDING'));
          const derivedKyc = canKyc
            ? String(
                v.kycStatus ||
                  owner?.sellerOnboardingStatus ||
                  (v.isApproved ? 'APPROVED' : 'PENDING'),
              )
            : 'RESTRICTED';
          const rawPan = String(v.panNumber || v.vatNumber || '');
          return {
            vendorId: String(v._id),
            storeName: String(store?.shopName || v.storeName || v.businessName || 'Seller Store'),
            businessName: v.businessName || v.legalBusinessName,
            ownerUserId: v.ownerUserId ? String(v.ownerUserId) : undefined,
            ownerName: canProfile && owner?.fullName ? String(owner.fullName) : undefined,
            email: canProfile
              ? String(owner?.email || v.ownerEmail || '')
              : owner?.email
                ? `${String(owner.email).slice(0, 3)}***@***`
                : undefined,
            phone: canProfile && owner?.phone ? String(owner.phone) : undefined,
            district: store?.district ? String(store.district) : undefined,
            panNumber: canKyc && rawPan ? rawPan : rawPan ? `***${rawPan.slice(-3)}` : undefined,
            status: derivedStatus,
            kycStatus: derivedKyc,
            commissionRate: canComm ? v.commissionRate : undefined,
          };
        }),
        tickets: recentTickets,
      };
    }

    if (deptCode === SupportDepartmentCode.DELIVERY_SUPPORT) {
      assertSupportPermission(
        user,
        Permission.SUPPORT_DELIVERY_VIEW_PROFILE,
        Permission.SUPPORT_DELIVERY_VIEW_KYC,
        Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES,
      );
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      const digitsOnly = q.replace(/\D/g, '');
      const usersCol = this.ticketModel.db.collection('identity_users');
      const ridersCol = this.ticketModel.db.collection('logistics_delivery_partners');
      const deliveriesCol = this.ticketModel.db.collection('logistics_deliveries');

      const userOr: Array<Record<string, unknown>> = [{ email: rx }, { fullName: rx }, { phone: rx }];
      if (digitsOnly.length >= 6) {
        userOr.push({ phone: new RegExp(digitsOnly.slice(-10), 'i') });
      }
      if (Types.ObjectId.isValid(q)) {
        userOr.push({ _id: new Types.ObjectId(q) }, { deliveryPartnerId: q });
      }
      const matchedRiderUsers = await usersCol
        .find({ role: UserRole.DELIVERY_PARTNER, $or: userOr })
        .project({ email: 1, fullName: 1, phone: 1, deliveryPartnerId: 1 })
        .limit(10)
        .toArray();
      const matchedUserIds = matchedRiderUsers.map((u) => String(u._id));

      const phoneFilters: Array<Record<string, unknown>> = [{ phone: rx }];
      if (digitsOnly.length >= 6) {
        phoneFilters.push({ phone: new RegExp(digitsOnly.slice(-10), 'i') });
      }
      const riderOr: Array<Record<string, unknown>> = [
        { fullName: rx },
        { email: rx },
        ...phoneFilters,
        { partnerCode: rx },
        { vehicleType: rx },
        { vehicleRegistrationNumber: rx },
        { assignedZoneName: rx },
      ];
      if (Types.ObjectId.isValid(q)) {
        riderOr.push({ _id: new Types.ObjectId(q) }, { userId: q });
      }
      if (matchedUserIds.length > 0) {
        riderOr.push({ userId: { $in: matchedUserIds } });
      }

      const riders = await ridersCol
        .find({ $or: riderOr })
        .project({
          fullName: 1,
          userId: 1,
          email: 1,
          phone: 1,
          partnerCode: 1,
          vehicleType: 1,
          vehicleBrand: 1,
          vehicleModel: 1,
          vehicleRegistrationNumber: 1,
          assignedZoneName: 1,
          dutyStatus: 1,
          activeDeliveriesCount: 1,
          kycStatus: 1,
          status: 1,
          isOnline: 1,
        })
        .limit(10)
        .toArray();

      const allRiderIds = riders.map((r) => String(r._id));
      const allRiderUserIds = Array.from(
        new Set([
          ...matchedUserIds,
          ...riders.map((r) => String(r.userId || '').trim()).filter(Boolean),
        ]),
      );

      const riderUsers =
        allRiderUserIds.length > 0
          ? await usersCol
              .find({
                _id: {
                  $in: allRiderUserIds
                    .filter((id) => Types.ObjectId.isValid(id))
                    .map((id) => new Types.ObjectId(id)),
                },
              })
              .project({ email: 1, fullName: 1, phone: 1 })
              .toArray()
          : [];
      const riderUserById = new Map(riderUsers.map((u) => [String(u._id), u]));

      const canProfile = hasEffectivePermission(user, Permission.SUPPORT_DELIVERY_VIEW_PROFILE);
      const canKyc = hasEffectivePermission(user, Permission.SUPPORT_DELIVERY_VIEW_KYC);
      const canDeliveries = hasEffectivePermission(user, Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES);

      const deliveries = canDeliveries
        ? await deliveriesCol
            .find({
              $or: [
                ...(allRiderIds.length > 0 ? [{ assignedPartnerId: { $in: allRiderIds } }] : []),
                { suborderId: rx },
                { orderId: rx },
                { customerName: rx },
                { sellerName: rx },
                ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : []),
              ],
            })
            .project({
              suborderId: 1,
              orderId: 1,
              status: 1,
              jobType: 1,
              taskKind: 1,
              assignedPartnerId: 1,
              pickupAddress: 1,
              dropAddress: 1,
              customerName: 1,
              sellerName: 1,
              codAmountToCollect: 1,
              createdAt: 1,
            })
            .sort({ createdAt: -1 })
            .limit(8)
            .toArray()
        : [];

      const recentTickets = await this.ticketModel
        .find({
          departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
          $or: [
            { ticketNumber: rx },
            { orderNumber: rx },
            ...(allRiderUserIds.length > 0 ? [{ requesterId: { $in: allRiderUserIds } }] : []),
          ],
        })
        .select('ticketNumber requesterId orderNumber category subject priority status createdAt updatedAt')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();

      return {
        departmentCode: deptCode,
        query: q,
        deliveryPartners: riders.map((r) => {
          const rUser = riderUserById.get(String(r.userId || ''));
          return {
            deliveryPartnerId: String(r._id),
            userId: r.userId ? String(r.userId) : undefined,
            fullName: canProfile ? r.fullName || rUser?.fullName : `Partner ${String(r._id).slice(-6)}`,
            email: canProfile
              ? String(rUser?.email || r.email || '')
              : rUser?.email
                ? `${String(rUser.email).slice(0, 3)}***@***`
                : undefined,
            phone: canProfile ? r.phone || rUser?.phone : undefined,
            partnerCode: r.partnerCode,
            vehicleType: r.vehicleType,
            vehicleLabel: [r.vehicleBrand, r.vehicleModel].filter(Boolean).join(' ') || undefined,
            vehicleRegistrationNumber: canProfile ? r.vehicleRegistrationNumber : undefined,
            assignedZoneName: r.assignedZoneName,
            dutyStatus: r.dutyStatus,
            activeDeliveriesCount: r.activeDeliveriesCount ?? 0,
            status: r.status,
            isOnline: Boolean(r.isOnline),
            kycStatus: canKyc ? String(r.kycStatus || r.status || 'PENDING') : 'RESTRICTED',
          };
        }),
        deliveries: deliveries.map((d) => ({
          deliveryId: String(d._id),
          suborderId: d.suborderId,
          orderId: d.orderId,
          status: d.status,
          jobType: d.jobType || d.taskKind || 'FORWARD',
          assignedPartnerId: d.assignedPartnerId,
          customerName: canProfile ? d.customerName : undefined,
          sellerName: d.sellerName,
          pickupAddress: d.pickupAddress,
          dropAddress: canProfile ? d.dropAddress : undefined,
          codAmountToCollect: d.codAmountToCollect,
          createdAt: d.createdAt,
        })),
        tickets: recentTickets,
      };
    }

    throw new ForbiddenException('Unsupported lookup department scope');
  }
}
