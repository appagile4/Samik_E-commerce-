import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { hasEffectivePermission } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { Notification, NotificationDocument } from '../schemas/engagement.schemas';
import { NotificationPreference, NotificationPreferenceDocument } from './notification.schemas';
import { AudienceDefinitionDto } from './notification.dto';
import {
  maskEmail,
  maskPhone,
  normalizeRoleFilterList,
  STAFF_ADMIN_TEAM_ROLE_MAP,
} from './notification-helpers';

export interface ResolvedRecipientUser {
  userId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: string;
  department: string | null;
  city: string | null;
  state: string | null;
  isActive: boolean;
  isSuspended: boolean;
}

export interface AudiencePreviewSummary {
  audienceType: string;
  selectedRoles: string[];
  excludedRoles: string[];
  selectedDepartments: string[];
  selectedTeams: string[];
  selectedIndividualCount: number;
  appliedFilters: Record<string, unknown>;
  eligibleCount: number;
  excludedCount: number;
  invalidContactCount: number;
  invalidByChannel: { EMAIL: number; SMS: number };
  duplicateCount: number;
  byRole: Record<string, number>;
  byDepartment: Record<string, number>;
  samplePreview: Array<{
    userId: string;
    displayName: string;
    role: string;
    department: string | null;
    city: string | null;
    maskedEmail: string | null;
    maskedPhone: string | null;
  }>;
}

@Injectable()
export class NotificationAudienceService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel: Model<NotificationPreferenceDocument>,
  ) {}

  private db() {
    return this.notificationModel.db;
  }

  private getAllowedRolesForActor(actor: RequestUserContext): Set<string> | null {
    if (
      actor.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(actor, Permission.NOTIFICATIONS_BROADCAST_GLOBAL)
    ) {
      return null; // unrestricted role targeting
    }
    if (!hasEffectivePermission(actor, Permission.NOTIFICATIONS_BROADCAST_SCOPED)) {
      throw new ForbiddenException('You do not have permission to resolve broadcast audiences');
    }
    // Scoped Staff Admins can target operational roles authorized via their permissions
    const allowed = new Set<string>();
    if (hasEffectivePermission(actor, Permission.USERS_READ) || hasEffectivePermission(actor, Permission.ORDERS_READ)) {
      allowed.add(UserRole.CUSTOMER);
    }
    if (hasEffectivePermission(actor, Permission.VENDORS_READ)) {
      allowed.add(UserRole.VENDOR);
    }
    if (hasEffectivePermission(actor, Permission.DELIVERY_MANAGE)) {
      allowed.add(UserRole.DELIVERY_PARTNER);
    }
    if (hasEffectivePermission(actor, Permission.SUPPORT_MANAGE)) {
      for (const r of [
        UserRole.SUPPORT_AGENT,
        UserRole.SUPPORT_MANAGER,
        UserRole.CUSTOMER_SUPPORT,
        UserRole.SELLER_SUPPORT,
        UserRole.DELIVERY_SUPPORT_EXECUTIVE,
      ]) {
        allowed.add(r);
      }
    }
    if (hasEffectivePermission(actor, Permission.BLOG_ADMIN_MANAGE)) {
      allowed.add(UserRole.BLOGGER);
    }
    if (allowed.size === 0) {
      allowed.add(UserRole.CUSTOMER);
    }
    return allowed;
  }

  assertActorCanTargetAudience(actor: RequestUserContext, audience: AudienceDefinitionDto): void {
    const canGlobal =
      actor.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(actor, Permission.NOTIFICATIONS_BROADCAST_GLOBAL);
    if (audience.audienceType === 'EVERYONE' && !canGlobal) {
      throw new ForbiddenException(
        'Only Super Admin or explicitly authorized global broadcast staff may broadcast to Everyone',
      );
    }
    if (
      audience.includeSuperAdmins &&
      actor.role !== UserRole.SUPER_ADMIN &&
      !hasEffectivePermission(actor, Permission.NOTIFICATIONS_TARGET_SUPER_ADMIN)
    ) {
      throw new ForbiddenException('Explicit Super Admin target permission is required to notify Super Admins');
    }

    const allowedRoles = this.getAllowedRolesForActor(actor);
    if (allowedRoles) {
      const requestedRoles = normalizeRoleFilterList(audience.selectedRoles);
      if (requestedRoles.includes(UserRole.SUPER_ADMIN)) {
        throw new ForbiddenException('Scoped staff cannot target Super Admins');
      }
      const unauthorized = requestedRoles.filter((r) => !allowedRoles.has(r));
      if (unauthorized.length > 0) {
        throw new ForbiddenException(
          `Your scoped broadcast permission does not allow targeting roles: ${unauthorized.join(', ')}`,
        );
      }
    }
  }

  async searchSelectableRecipients(params: {
    search?: string;
    role?: string;
    department?: string;
    limit?: number;
  }) {
    const limit = Math.min(50, Math.max(5, Number(params.limit || 25)));
    const q = (params.search || '').trim();
    const mongoFilter: Record<string, unknown> = {
      isActive: { $ne: false },
      isSuspended: { $ne: true },
      deletedAt: null,
      accountStatus: { $nin: ['SUSPENDED', 'DEACTIVATED', 'DELETED', 'ARCHIVED'] },
    };

    if (params.role && params.role !== 'ALL') {
      const normalized = normalizeRoleFilterList([params.role]);
      if (normalized.length > 0) {
        mongoFilter.role = { $in: normalized };
      }
    }

    if (params.department && params.department !== 'ALL') {
      mongoFilter.supportDepartment = params.department.toUpperCase();
    }

    let vendorMatchedUserIds: string[] = [];
    let partnerMatchedUserIds: string[] = [];

    if (q) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const [vendors, partners] = await Promise.all([
        this.db()
          .collection('vendors')
          .find(
            {
              $or: [
                { businessName: regex },
                { legalBusinessName: regex },
              ],
            },
            { projection: { ownerUserId: 1 } },
          )
          .limit(30)
          .toArray()
          .catch(() => []),
        this.db()
          .collection('logistics_delivery_partners')
          .find(
            {
              $or: [{ fullName: regex }, { phone: regex }],
            },
            { projection: { userId: 1 } },
          )
          .limit(30)
          .toArray()
          .catch(() => []),
      ]);

      vendorMatchedUserIds = vendors
        .map((v) => (v.ownerUserId ? String(v.ownerUserId) : ''))
        .filter(Boolean);
      partnerMatchedUserIds = partners
        .map((p) => (p.userId ? String(p.userId) : ''))
        .filter(Boolean);

      const orClauses: Record<string, unknown>[] = [
        { fullName: regex },
        { email: regex },
        { phone: regex },
        { employeeId: regex },
        { bloggerId: regex },
        { vendorId: regex },
        { deliveryPartnerId: regex },
      ];
      if (Types.ObjectId.isValid(q)) {
        orClauses.push({ _id: new Types.ObjectId(q) });
      }
      const extraUserIds = [...vendorMatchedUserIds, ...partnerMatchedUserIds]
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      if (extraUserIds.length > 0) {
        orClauses.push({ _id: { $in: extraUserIds } });
      }
      mongoFilter.$or = orClauses;
    }

    const users = await this.db()
      .collection('identity_users')
      .find(mongoFilter, {
        projection: {
          _id: 1,
          fullName: 1,
          email: 1,
          phone: 1,
          role: 1,
          employeeId: 1,
          bloggerId: 1,
          vendorId: 1,
          deliveryPartnerId: 1,
          supportDepartment: 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return users.map((u) => ({
      userId: String(u._id),
      fullName: String(u.fullName || 'Shopixo User'),
      role: String(u.role || 'CUSTOMER'),
      department: u.supportDepartment ? String(u.supportDepartment) : null,
      employeeId: u.employeeId ? String(u.employeeId) : null,
      bloggerId: u.bloggerId ? String(u.bloggerId) : null,
      vendorId: u.vendorId ? String(u.vendorId) : null,
      deliveryPartnerId: u.deliveryPartnerId ? String(u.deliveryPartnerId) : null,
      maskedEmail: maskEmail(u.email ? String(u.email) : null),
      maskedPhone: maskPhone(u.phone ? String(u.phone) : null),
    }));
  }

  /**
   * Resolves all eligible recipient records and exclusion statistics for an audience definition.
   * Performs deduplication and applies customer/seller/delivery/staff role-specific filters without exposing raw PII.
   */
  async resolveAudienceUsers(
    audience: AudienceDefinitionDto,
    channels: string[] = ['IN_APP'],
  ): Promise<{
    eligibleUsers: ResolvedRecipientUser[];
    summary: AudiencePreviewSummary;
  }> {
    const usersCol = this.db().collection('identity_users');

    let targetRoles: UserRole[] = [];
    const excludedRoles = new Set<string>(normalizeRoleFilterList(audience.excludedRoles));
    const selectedDepartments = (audience.selectedDepartments ?? [])
      .map((d) => String(d).trim().toUpperCase())
      .filter(Boolean);
    const selectedTeams = (audience.selectedTeams ?? [])
      .map((t) => String(t).trim().toUpperCase())
      .filter(Boolean);
    const rawIndividualIds = (audience.selectedUserIds ?? [])
      .map((id) => String(id).trim())
      .filter(Boolean);

    const uniqueIndividualIds = Array.from(new Set(rawIndividualIds));
    let inputDuplicates = rawIndividualIds.length - uniqueIndividualIds.length;

    const baseQuery: Record<string, unknown> = { deletedAt: null };

    switch (audience.audienceType) {
      case 'EVERYONE': {
        if (!audience.includeSuperAdmins) {
          excludedRoles.add(UserRole.SUPER_ADMIN);
        }
        if (excludedRoles.size > 0) {
          baseQuery.role = { $nin: Array.from(excludedRoles) };
        }
        break;
      }
      case 'ROLE':
      case 'MULTIPLE_ROLES': {
        targetRoles = normalizeRoleFilterList(audience.selectedRoles);
        if (targetRoles.length === 0) {
          throw new BadRequestException('Please select at least one target role');
        }
        const effectiveRoles = targetRoles.filter((r) => !excludedRoles.has(r));
        baseQuery.role = { $in: effectiveRoles };
        break;
      }
      case 'DEPARTMENT': {
        if (selectedDepartments.length === 0) {
          throw new BadRequestException('Please select at least one support department');
        }
        baseQuery.supportDepartment = { $in: selectedDepartments };
        if (excludedRoles.size > 0) {
          baseQuery.role = { $nin: Array.from(excludedRoles) };
        }
        break;
      }
      case 'TEAM': {
        if (selectedTeams.length === 0 && selectedDepartments.length === 0) {
          throw new BadRequestException('Please select at least one staff team or department');
        }
        const teamRoles = new Set<UserRole>();
        for (const team of selectedTeams) {
          const entry = STAFF_ADMIN_TEAM_ROLE_MAP[team];
          if (entry) entry.roles.forEach((r) => teamRoles.add(r));
        }
        if (teamRoles.size > 0 && selectedDepartments.length > 0) {
          baseQuery.$or = [
            { role: { $in: Array.from(teamRoles) } },
            { supportDepartment: { $in: selectedDepartments } },
          ];
        } else if (teamRoles.size > 0) {
          baseQuery.role = { $in: Array.from(teamRoles) };
        } else if (selectedDepartments.length > 0) {
          baseQuery.supportDepartment = { $in: selectedDepartments };
        }
        break;
      }
      case 'INDIVIDUALS': {
        if (uniqueIndividualIds.length === 0) {
          throw new BadRequestException('Please select at least one recipient user');
        }
        const objIds = uniqueIndividualIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id));
        if (objIds.length === 0) {
          throw new BadRequestException('No valid recipient IDs supplied');
        }
        baseQuery._id = { $in: objIds };
        break;
      }
      case 'FILTERS': {
        if (audience.selectedRoles && audience.selectedRoles.length > 0) {
          targetRoles = normalizeRoleFilterList(audience.selectedRoles).filter(
            (r) => !excludedRoles.has(r),
          );
          if (targetRoles.length > 0) baseQuery.role = { $in: targetRoles };
        } else if (!audience.includeSuperAdmins) {
          baseQuery.role = { $ne: UserRole.SUPER_ADMIN };
        }
        break;
      }
      default:
        throw new BadRequestException(`Unsupported audienceType: ${audience.audienceType}`);
    }

    const filters = audience.filters ?? {};
    if (filters.department) {
      baseQuery.supportDepartment = String(filters.department).trim().toUpperCase();
    }
    if (filters.designation) {
      const normalizedDes = normalizeRoleFilterList([filters.designation]);
      if (normalizedDes.length > 0) {
        baseQuery.role = { $in: normalizedDes };
      }
    }
    if (filters.team) {
      const teamEntry = STAFF_ADMIN_TEAM_ROLE_MAP[String(filters.team).trim().toUpperCase()];
      if (teamEntry) {
        baseQuery.role = { $in: teamEntry.roles };
      }
    }
    if (filters.registeredFrom || filters.registeredTo) {
      const createdAtRange: Record<string, Date> = {};
      if (filters.registeredFrom) createdAtRange.$gte = new Date(filters.registeredFrom);
      if (filters.registeredTo) createdAtRange.$lte = new Date(filters.registeredTo);
      baseQuery.createdAt = createdAtRange;
    }
    if (typeof filters.lastActiveDays === 'number' && filters.lastActiveDays > 0) {
      const cutoff = new Date(Date.now() - filters.lastActiveDays * 86_400_000);
      baseQuery.lastLoginAt = { $gte: cutoff };
    }

    const rawCandidates = await usersCol
      .find(baseQuery, {
        projection: {
          _id: 1,
          email: 1,
          phone: 1,
          fullName: 1,
          role: 1,
          isActive: 1,
          isSuspended: 1,
          accountStatus: 1,
          activationPending: 1,
          supportDepartment: 1,
          sellerOnboardingStatus: 1,
          vendorId: 1,
          deliveryPartnerId: 1,
        },
      })
      .toArray();

    // Load enrichment lookups if needed for city/state/KYC/availability/marketing filtering
    const needsLocationOrSellerFilter = Boolean(
      filters.city ||
        filters.state ||
        filters.kycStatus ||
        filters.sellerStatus ||
        filters.partnerStatus ||
        filters.category ||
        typeof filters.availabilityOnline === 'boolean' ||
        filters.marketingOptInOnly ||
        filters.status,
    );

    const candidateUserIds = rawCandidates.map((u) => String(u._id));
    const addressMap = new Map<string, { city: string | null; state: string | null }>();
    const vendorMap = new Map<
      string,
      { status: string; isApproved: boolean; isActive: boolean; isSuspended: boolean; categories: string[]; city: string | null; state: string | null }
    >();
    const partnerMap = new Map<
      string,
      { status: string; isOnline: boolean; city: string | null; state: string | null }
    >();
    const optInUsers = new Set<string>();

    if (candidateUserIds.length > 0 && needsLocationOrSellerFilter) {
      const [addresses, sellerAccounts, vendors, stores, partners, prefs] = await Promise.all([
        this.db()
          .collection('customer_addresses')
          .find(
            { userId: { $in: candidateUserIds } },
            { projection: { userId: 1, district: 1, municipality: 1, province: 1, isDefault: 1 } },
          )
          .toArray()
          .catch(() => []),
        this.db()
          .collection('seller_accounts')
          .find(
            { ownerUserId: { $in: candidateUserIds } },
            { projection: { ownerUserId: 1, status: 1, approvedVendorId: 1 } },
          )
          .toArray()
          .catch(() => []),
        this.db()
          .collection('vendors')
          .find(
            { ownerUserId: { $in: candidateUserIds } },
            { projection: { _id: 1, ownerUserId: 1, isApproved: 1, isActive: 1, isSuspended: 1, approvedCategories: 1 } },
          )
          .toArray()
          .catch(() => []),
        this.db()
          .collection('vendor_stores')
          .find(
            { isPrimaryBranch: true },
            { projection: { vendorId: 1, district: 1, municipality: 1, province: 1 } },
          )
          .toArray()
          .catch(() => []),
        this.db()
          .collection('logistics_delivery_partners')
          .find(
            { userId: { $in: candidateUserIds } },
            { projection: { userId: 1, status: 1, isOnline: 1, district: 1, municipality: 1, province: 1 } },
          )
          .toArray()
          .catch(() => []),
        filters.marketingOptInOnly
          ? this.preferenceModel
              .find(
                {
                  userId: { $in: candidateUserIds },
                  'categoryPreferences.PROMOTIONAL_OFFER': true,
                },
                { userId: 1 },
              )
              .lean()
          : Promise.resolve([]),
      ]);

      for (const a of addresses) {
        const uid = String(a.userId);
        if (!addressMap.has(uid) || a.isDefault) {
          addressMap.set(uid, {
            city: String(a.municipality || a.district || ''),
            state: String(a.province || ''),
          });
        }
      }

      const storeByVendorId = new Map<string, { city: string | null; state: string | null }>();
      for (const s of stores) {
        storeByVendorId.set(String(s.vendorId), {
          city: String(s.municipality || s.district || ''),
          state: String(s.province || ''),
        });
      }

      const accStatusByOwner = new Map<string, string>();
      for (const acc of sellerAccounts) {
        accStatusByOwner.set(String(acc.ownerUserId), String(acc.status || ''));
      }

      for (const v of vendors) {
        const owner = String(v.ownerUserId);
        const loc = storeByVendorId.get(String(v._id)) ?? { city: null, state: null };
        vendorMap.set(owner, {
          status: accStatusByOwner.get(owner) || (v.isApproved ? 'APPROVED' : 'PENDING'),
          isApproved: Boolean(v.isApproved),
          isActive: Boolean(v.isActive),
          isSuspended: Boolean(v.isSuspended),
          categories: Array.isArray(v.approvedCategories) ? v.approvedCategories.map(String) : [],
          city: loc.city,
          state: loc.state,
        });
      }

      for (const p of partners) {
        partnerMap.set(String(p.userId), {
          status: String(p.status || 'SUBMITTED'),
          isOnline: Boolean(p.isOnline),
          city: String(p.municipality || p.district || ''),
          state: String(p.province || ''),
        });
      }

      for (const pref of prefs) {
        optInUsers.add(String((pref as { userId: string }).userId));
      }
    }

    const seenUserIds = new Set<string>();
    const eligibleUsers: ResolvedRecipientUser[] = [];
    let excludedCount = 0;
    let invalidEmailCount = 0;
    let invalidSmsCount = 0;
    let invalidContactUsers = 0;
    const byRole: Record<string, number> = {};
    const byDepartment: Record<string, number> = {};

    const cityNeedle = filters.city ? String(filters.city).trim().toLowerCase() : null;
    const stateNeedle = filters.state ? String(filters.state).trim().toLowerCase() : null;

    for (const u of rawCandidates) {
      const uid = String(u._id);
      if (seenUserIds.has(uid)) {
        inputDuplicates += 1;
        continue;
      }
      seenUserIds.add(uid);

      const isActive = u.isActive !== false;
      const isSuspended = Boolean(u.isSuspended);
      const accountStatus = String(u.accountStatus || 'ACTIVE').toUpperCase();
      if (
        !isActive ||
        isSuspended ||
        ['SUSPENDED', 'DEACTIVATED', 'DELETED', 'ARCHIVED'].includes(accountStatus)
      ) {
        excludedCount += 1;
        continue;
      }

      const role = String(u.role || UserRole.CUSTOMER);
      const vInfo = vendorMap.get(uid);
      const pInfo = partnerMap.get(uid);
      const aInfo = addressMap.get(uid);

      const city = vInfo?.city || pInfo?.city || aInfo?.city || null;
      const state = vInfo?.state || pInfo?.state || aInfo?.state || null;

      if (filters.status && accountStatus !== String(filters.status).trim().toUpperCase()) {
        excludedCount += 1;
        continue;
      }
      if (cityNeedle && !(city || '').toLowerCase().includes(cityNeedle)) {
        continue;
      }
      if (stateNeedle && !(state || '').toLowerCase().includes(stateNeedle)) {
        continue;
      }
      if (filters.sellerStatus || filters.kycStatus) {
        const expected = String(filters.sellerStatus || filters.kycStatus).toUpperCase();
        const actualSeller = String(
          vInfo?.status || u.sellerOnboardingStatus || '',
        ).toUpperCase();
        if (role === UserRole.VENDOR && actualSeller !== expected) {
          continue;
        }
        if (role === UserRole.DELIVERY_PARTNER && filters.kycStatus) {
          if (String(pInfo?.status || '').toUpperCase() !== expected) continue;
        }
      }
      if (filters.partnerStatus) {
        if (
          role === UserRole.DELIVERY_PARTNER &&
          String(pInfo?.status || '').toUpperCase() !==
            String(filters.partnerStatus).toUpperCase()
        ) {
          continue;
        }
      }
      if (typeof filters.availabilityOnline === 'boolean') {
        if (role === UserRole.DELIVERY_PARTNER && Boolean(pInfo?.isOnline) !== filters.availabilityOnline) {
          continue;
        }
      }
      if (filters.category) {
        const catNeedle = String(filters.category).trim().toLowerCase();
        if (
          role === UserRole.VENDOR &&
          !vInfo?.categories.some((c) => c.toLowerCase().includes(catNeedle))
        ) {
          continue;
        }
      }
      if (filters.marketingOptInOnly && !optInUsers.has(uid)) {
        continue;
      }

      const email = u.email ? String(u.email).trim() : null;
      const phone = u.phone ? String(u.phone).trim() : null;
      let userHasMissingContact = false;
      if (channels.includes('EMAIL') && (!email || !email.includes('@'))) {
        invalidEmailCount += 1;
        userHasMissingContact = true;
      }
      if (channels.includes('SMS') && (!phone || phone.length < 7)) {
        invalidSmsCount += 1;
        userHasMissingContact = true;
      }
      if (userHasMissingContact) invalidContactUsers += 1;

      const dept = u.supportDepartment ? String(u.supportDepartment) : null;
      eligibleUsers.push({
        userId: uid,
        email,
        phone,
        fullName: String(u.fullName || 'Shopixo User'),
        role,
        department: dept,
        city,
        state,
        isActive: true,
        isSuspended: false,
      });

      byRole[role] = (byRole[role] || 0) + 1;
      if (dept) byDepartment[dept] = (byDepartment[dept] || 0) + 1;
    }

    const summary: AudiencePreviewSummary = {
      audienceType: audience.audienceType,
      selectedRoles: audience.selectedRoles ?? [],
      excludedRoles: Array.from(excludedRoles),
      selectedDepartments,
      selectedTeams,
      selectedIndividualCount: uniqueIndividualIds.length,
      appliedFilters: filters as Record<string, unknown>,
      eligibleCount: eligibleUsers.length,
      excludedCount,
      invalidContactCount: invalidContactUsers,
      invalidByChannel: { EMAIL: invalidEmailCount, SMS: invalidSmsCount },
      duplicateCount: inputDuplicates,
      byRole,
      byDepartment,
      samplePreview: eligibleUsers.slice(0, 12).map((u) => ({
        userId: u.userId,
        displayName: u.fullName,
        role: u.role,
        department: u.department,
        city: u.city,
        maskedEmail: maskEmail(u.email),
        maskedPhone: maskPhone(u.phone),
      })),
    };

    return { eligibleUsers, summary };
  }
}
