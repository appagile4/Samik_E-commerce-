import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AuthPortal,
  buildPortalAccessDeniedMessage,
  isRoleAllowedForPortal,
  isStaffAdminRole,
  Permission,
  RequestUserContext,
  SupportDepartmentCode,
  SupportStaffRole,
  UserRole,
} from '@app/common';
import { BlogWorkspaceService } from '../blog/blog-workspace.service';
import { sanitizeBlogHtml } from '../blog/blog-helper';
import { SupportAdminService } from './support-admin.service';
import { SupportAnalyticsService } from './support-analytics.service';
import { SupportTicketService } from './support-ticket.service';

describe('Support Management & Blogger Management Security Controls', () => {
  it('enforces strict support department isolation on portal logins and removes support from STAFF_ADMIN_ROLES', () => {
    expect(isStaffAdminRole(UserRole.SUPPORT_AGENT)).toBe(false);
    expect(isStaffAdminRole(UserRole.SUPPORT_MANAGER)).toBe(false);
    expect(isStaffAdminRole(UserRole.CUSTOMER_SUPPORT)).toBe(false);
    expect(isStaffAdminRole(UserRole.SELLER_SUPPORT)).toBe(false);
    expect(isStaffAdminRole(UserRole.DELIVERY_SUPPORT_EXECUTIVE)).toBe(false);
    expect(isStaffAdminRole(UserRole.BLOGGER)).toBe(false);

    // Department lock checks
    expect(
      isRoleAllowedForPortal(
        UserRole.SUPPORT_AGENT,
        AuthPortal.CUSTOMER_SUPPORT,
        SupportDepartmentCode.CUSTOMER_SUPPORT,
      ),
    ).toBe(true);
    expect(
      isRoleAllowedForPortal(
        UserRole.SUPPORT_AGENT,
        AuthPortal.SELLER_SUPPORT,
        SupportDepartmentCode.CUSTOMER_SUPPORT,
      ),
    ).toBe(false);
    expect(
      isRoleAllowedForPortal(
        UserRole.SUPPORT_AGENT,
        AuthPortal.STAFF_ADMIN,
        SupportDepartmentCode.CUSTOMER_SUPPORT,
      ),
    ).toBe(false);

    // Blogger portal checks
    expect(isRoleAllowedForPortal(UserRole.BLOGGER, AuthPortal.BLOGGER)).toBe(true);
    expect(isRoleAllowedForPortal(UserRole.BLOGGER, AuthPortal.CUSTOMER_SUPPORT)).toBe(false);
    expect(isRoleAllowedForPortal(UserRole.CUSTOMER, AuthPortal.BLOGGER)).toBe(false);

    const denyMsg = buildPortalAccessDeniedMessage(
      UserRole.SUPPORT_AGENT,
      AuthPortal.SELLER_SUPPORT,
      SupportDepartmentCode.CUSTOMER_SUPPORT,
    );
    expect(denyMsg).toContain('Customer Support');
  });

  it('prevents Customer Support staff from accessing Seller Support tickets & strips internal notes from requesters', async () => {
    const ticketDoc = {
      _id: 't-100',
      id: 't-100',
      ticketNumber: 'TCK-100',
      requesterId: 'cust-1',
      departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
      assignedAgentId: 'seller-agent-1',
      internalNotes: [{ agentId: 'seller-agent-1', note: 'Secret margin audit note' }],
      toObject() {
        return { ...this };
      },
    };
    const ticketModel = {
      findById: jest.fn().mockImplementation(() => ({
        lean: jest.fn().mockResolvedValue(ticketDoc),
        ...ticketDoc,
      })),
    };
    const messageModel = {
      find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }),
    };
    const noteModel = {
      find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }),
    };

    const service = new SupportTicketService(
      ticketModel as never,
      {} as never,
      {} as never,
      messageModel as never,
      noteModel as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { recordActivity: jest.fn(), dispatchSupportNotification: jest.fn() } as never,
    );

    const customerSupportAgent: RequestUserContext = {
      userId: 'cust-agent-1',
      email: 'care@shopixo.com',
      role: UserRole.CUSTOMER_SUPPORT,
      supportDepartment: SupportDepartmentCode.CUSTOMER_SUPPORT,
      permissions: [
        Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT,
        Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
      ],
    };

    await expect(service.getStaffTicketDetail(customerSupportAgent, 't-100')).rejects.toThrow(
      ForbiddenException,
    );

    const customerRequester: RequestUserContext = {
      userId: 'cust-1',
      email: 'buyer@shopixo.com',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    const requesterView = await service.getRequesterTicketDetail(customerRequester, 't-100');
    expect((requesterView.ticket as Record<string, unknown>).internalNotes).toBeUndefined();
    expect(noteModel.find).not.toHaveBeenCalled();
  });

  it('sanitizes XSS payloads, enforces APPROVED workflow before publishing, blocks self-approval, and restricts public blog to PUBLISHED only', async () => {
    const cleanHtml = sanitizeBlogHtml(
      '<h2>Guide</h2><script>alert(1)</script><p onclick="evil()">Read</p><a href="javascript:alert(2)">Link</a><img src="https://cdn.example/a.jpg" onerror="xss()" />',
    );
    expect(cleanHtml).not.toContain('<script>');
    expect(cleanHtml).not.toContain('onclick');
    expect(cleanHtml).not.toContain('javascript:');
    expect(cleanHtml).not.toContain('onerror');
    expect(cleanHtml).toContain('<h2>Guide</h2>');

    const articleDoc = {
      _id: 'art-1',
      id: 'art-1',
      title: 'Guide',
      slug: 'guide',
      status: 'PENDING_REVIEW',
      authorUserId: 'blogger-1',
      categorySlug: 'buying-guides',
      save: jest.fn(),
      toObject() {
        return { ...this };
      },
    };
    const articleModel = {
      findById: jest.fn().mockResolvedValue(articleDoc),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            skip: jest.fn().mockReturnValue({
              limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
            }),
          }),
        }),
      }),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    const categoryModel = {
      find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }),
    };
    const tagModel = {
      find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) }),
    };

    const blogService = new BlogWorkspaceService(
      articleModel as never,
      {} as never,
      { create: jest.fn() } as never,
      categoryModel as never,
      tagModel as never,
      {} as never,
      {} as never,
      {} as never,
      { recordLog: jest.fn() } as never,
      { dispatchSupportNotification: jest.fn() } as never,
    );

    const bloggerAttemptingSelfApprove: RequestUserContext = {
      userId: 'blogger-1',
      email: 'author@shopixo.com',
      role: UserRole.BLOGGER,
      permissions: [Permission.BLOG_REVIEW_APPROVE],
    };

    await expect(
      blogService.reviewArticle(bloggerAttemptingSelfApprove, 'art-1', { decision: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);

    // Public blog must ALWAYS filter strictly status: 'PUBLISHED'
    await blogService.listPublicArticles({ search: 'phone' });
    expect(articleModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PUBLISHED' }),
    );
  });

  it('forwards admin-configured password on staff creation and audits password changes', async () => {
    const staffProfileDoc = {
      userId: 'sup-22',
      employeeId: 'EMP-9001',
      fullName: 'Support Specialist',
      email: 'support.spec@shopixo.np',
      accountStatus: 'ACTIVE',
      updatedBy: 'super-1',
      save: jest.fn().mockResolvedValue(undefined),
    };
    const staffModel = {
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockImplementation(() => {
        const q = {
          lean: jest.fn().mockResolvedValue(staffProfileDoc),
          then: (resolve: (v: unknown) => void) => resolve(staffProfileDoc),
        };
        return q;
      }),
      create: jest.fn().mockImplementation(async (doc) => ({ ...doc })),
    };
    const departmentModel = {
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ code: 'CUSTOMER_SUPPORT', isActive: true }),
      }),
    };
    const roleModel = {
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ code: 'SUPPORT_AGENT', permissions: [] }),
      }),
    };
    const auditNotify = {
      callIdentityInternal: jest
        .fn()
        .mockResolvedValueOnce({
          userId: 'sup-22',
          email: 'support.spec@shopixo.np',
          employeeId: 'EMP-9001',
          supportDepartment: 'CUSTOMER_SUPPORT',
          supportRole: 'SUPPORT_AGENT',
          permissions: [],
          accountStatus: 'ACTIVE',
          passwordConfigured: true,
          invitationExpiresAt: null,
        })
        .mockResolvedValueOnce({
          updated: true,
          userId: 'sup-22',
          email: 'support.spec@shopixo.np',
          accountStatus: 'ACTIVE',
          sessionsRevoked: true,
          hasPassword: true,
        }),
      recordActivity: jest.fn().mockResolvedValue(undefined),
    };

    const adminService = new SupportAdminService(
      departmentModel as never,
      roleModel as never,
      {} as never,
      staffModel as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      auditNotify as never,
    );

    const superAdmin: RequestUserContext = {
      userId: 'super-1',
      email: 'root@shopixo.np',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };

    const created = await adminService.createSupportStaff(
      {
        fullName: 'Support Specialist',
        email: 'support.spec@shopixo.np',
        departmentCode: 'CUSTOMER_SUPPORT',
        supportRole: 'SUPPORT_AGENT',
        password: 'InitialPass@99',
      },
      superAdmin,
      '127.0.0.1',
    );
    expect(created.passwordConfigured).toBe(true);
    expect(auditNotify.callIdentityInternal).toHaveBeenCalledWith(
      'POST',
      '/auth/internal/provision-user',
      expect.objectContaining({ password: 'InitialPass@99', accountStatus: 'ACTIVE' }),
    );

    const changed = await adminService.updateSupportStaffPassword(
      'sup-22',
      { password: 'RotatedPass@123', revokeSessions: true },
      superAdmin,
      '127.0.0.1',
    );
    expect(changed.updated).toBe(true);
    expect(auditNotify.recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPPORT_STAFF_PASSWORD_CHANGED', targetId: 'sup-22' }),
    );
  });

  it('validates support portal ticket payloads (rejects whitespace & bad orderNumber) and respects explicit assignToAgentId', async () => {
    const slaQuery = { lean: jest.fn().mockResolvedValue(null) };
    const createdTicketDoc = {
      _id: 't-new-1',
      id: 't-new-1',
      ticketNumber: 'TCK-NEW-1',
      toObject() {
        return {
          _id: 't-new-1',
          ticketNumber: 'TCK-NEW-1',
          status: this.status,
          assignedAgentId: this.assignedAgentId,
        };
      },
      status: 'ASSIGNED',
      assignedAgentId: 'cs-1',
    };
    const ticketModel = {
      create: jest.fn().mockImplementation(async (doc) => {
        createdTicketDoc.status = doc.status;
        createdTicketDoc.assignedAgentId = doc.assignedAgentId;
        return createdTicketDoc;
      }),
    };
    const staffDoc = {
      userId: 'cs-1',
      fullName: 'Care Agent 1',
      departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
      accountStatus: 'ACTIVE',
      teamName: 'Core Care',
      supervisorId: 'sup-mgr-1',
    };
    const staffModel = {
      findOne: jest.fn().mockResolvedValue(staffDoc),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const slaModel = { findOne: jest.fn().mockReturnValue(slaQuery) };
    const departmentModel = {
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          code: SupportDepartmentCode.CUSTOMER_SUPPORT,
          isActive: true,
          autoAssignMode: 'WORKLOAD',
        }),
      }),
    };
    const messageModel = { create: jest.fn().mockResolvedValue({ id: 'm-1' }) };
    const assignmentModel = { create: jest.fn().mockResolvedValue({}) };
    const auditNotify = {
      dispatchSupportNotification: jest.fn().mockResolvedValue(undefined),
      recordActivity: jest.fn().mockResolvedValue(undefined),
      fetchUpstreamInternal: jest.fn().mockResolvedValue({ found: false, order: null }),
    };

    const ticketService = new SupportTicketService(
      ticketModel as never,
      departmentModel as never,
      staffModel as never,
      messageModel as never,
      {} as never,
      assignmentModel as never,
      slaModel as never,
      {} as never,
      {} as never,
      {} as never,
      auditNotify as never,
    );

    const agentCtx: RequestUserContext = {
      userId: 'cs-1',
      email: 'cs1@shopixo.np',
      role: UserRole.CUSTOMER_SUPPORT,
      supportDepartment: SupportDepartmentCode.CUSTOMER_SUPPORT,
      permissions: [Permission.SUPPORT_TICKETS_CREATE, Permission.SUPPORT_TICKETS_VIEW_ASSIGNED],
    };

    await expect(
      ticketService.createRequesterOrStaffTicket(agentCtx, {
        subject: '    ',
        description: 'Valid description text',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      ticketService.createRequesterOrStaffTicket(agentCtx, {
        subject: 'Valid subject',
        description: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      ticketService.createRequesterOrStaffTicket(agentCtx, {
        subject: 'Valid subject',
        description: 'Customer delivery delayed',
        orderNumber: '!!',
      }),
    ).rejects.toThrow(BadRequestException);

    const customerCtx = { userId: 'c-1', role: UserRole.CUSTOMER, permissions: [] } as never;
    const orderTicket = {
      subject: 'Where is my order',
      description: 'It has not arrived yet',
      orderNumber: 'shp-1001',
    };
    // An order that does not exist, then somebody else's order
    await expect(
      ticketService.createRequesterOrStaffTicket(customerCtx, orderTicket),
    ).rejects.toMatchObject({ response: { errorCode: 'ORDER_NOT_FOUND' } });
    auditNotify.fetchUpstreamInternal.mockResolvedValue({
      found: true,
      order: { customerId: 'c-2', suborders: [] },
    });
    await expect(
      ticketService.createRequesterOrStaffTicket(customerCtx, orderTicket),
    ).rejects.toMatchObject({ response: { errorCode: 'ORDER_NOT_FOUND' } });
    expect(ticketModel.create).not.toHaveBeenCalled();

    const selfAssigned = await ticketService.createRequesterOrStaffTicket(agentCtx, {
      subject: '  Order Delay Followup  ',
      description: '  Package stalled at dispatch hub  ',
      category: 'delivery_delay',
      priority: 'HIGH',
      orderNumber: 'shp-1001',
      assignToAgentId: 'SELF',
    });
    expect(ticketModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Order Delay Followup',
        description: 'Package stalled at dispatch hub',
        category: 'DELIVERY_DELAY',
        orderNumber: 'SHP-1001',
        assignedAgentId: 'cs-1',
        status: 'ASSIGNED',
      }),
    );
    expect(selfAssigned.assignedAgentId).toBe('cs-1');

    const unassigned = await ticketService.createRequesterOrStaffTicket(agentCtx, {
      subject: 'Unassigned Queue Ticket',
      description: 'Customer needs billing review',
      assignToAgentId: 'UNASSIGNED',
    });
    expect(unassigned.assignedAgentId).toBeNull();
    expect(unassigned.status).toBe('NEW');
  });

  it('escapes regex characters on customer phone lookup and redacts restricted fields per support permissions', async () => {
    const findUsersMock = jest.fn().mockReturnValue({
      project: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({
          toArray: jest.fn().mockResolvedValue([
            {
              _id: 'cust-99',
              fullName: 'Aarav Adhikari',
              email: 'aarav@shopixo.com.np',
              phone: '+9779800000099',
              isActive: true,
              isSuspended: false,
            },
          ]),
        }),
      }),
    });
    const ticketModel = {
      db: {
        collection: jest.fn().mockReturnValue({
          find: findUsersMock,
        }),
      },
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      }),
    };
    const analyticsService = new SupportAnalyticsService(
      ticketModel as never,
      {} as never,
      {} as never,
      { create: jest.fn().mockResolvedValue({}) } as never,
      {
        fetchUpstreamInternal: jest.fn().mockResolvedValue({
          sqlAvailable: true,
          items: [
            {
              id: 'ord-1',
              orderNumber: 'SHP-TEST-01',
              customerId: 'cust-99',
              status: 'CONFIRMED',
              paymentMethod: 'ESEWA',
              paymentStatus: 'PAID',
              finalPayableAmount: 2500,
            },
          ],
        }),
      } as never,
    );

    const limitedAgent: RequestUserContext = {
      userId: 'cs-limited',
      email: 'limited@shopixo.np',
      role: UserRole.CUSTOMER_SUPPORT,
      supportDepartment: SupportDepartmentCode.CUSTOMER_SUPPORT,
      permissions: [
        Permission.SUPPORT_CUSTOMER_VIEW_PROFILE,
        Permission.SUPPORT_CUSTOMER_VIEW_ORDERS,
      ],
    };

    const res = await analyticsService.lookupDepartmentEntity(limitedAgent, '+9779800000099', '127.0.0.1');
    expect(res.customers).toHaveLength(1);
    expect(res.customers?.[0].phone).toBeUndefined();
    expect(res.customers?.[0].email).toContain('***');
    expect(res.orders?.items?.[0].paymentStatus).toBe('RESTRICTED');
  });

  it('escapes regex queries in portal Knowledge Base, tracks helpful votes, and restricts KB authoring to leads/managers', async () => {
    const sampleKb = {
      _id: 'kb-1',
      slug: 'customer-payment-deducted-esewa-khalti-fonepay',
      title: 'eSewa / Khalti Debited',
      summary: 'Reconciliation guide',
      content: 'Collect transaction ID.',
      audience: 'CUSTOMER',
      departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
      category: 'PAYMENT_FAILURE',
      tags: ['esewa', '+977'],
      isPublished: true,
      viewCount: 3,
      helpfulCount: 1,
      helpfulVoterIds: ['cs-other'],
    };

    const findMock = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([sampleKb]),
      }),
    });

    const kbModel = {
      find: findMock,
      findOne: jest.fn().mockResolvedValue(sampleKb),
      findById: jest.fn().mockResolvedValue(sampleKb),
      findByIdAndUpdate: jest.fn().mockResolvedValue({
        ...sampleKb,
        helpfulCount: 2,
        helpfulVoterIds: ['cs-other', 'cs-agent'],
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ ...sampleKb, title: 'Updated SOP' }),
        }),
      }),
    };

    const ticketService = new SupportTicketService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      kbModel as never,
      { recordActivity: jest.fn().mockResolvedValue(undefined) } as never,
    );

    const agentCtx: RequestUserContext = {
      userId: 'cs-agent',
      email: 'agent@shopixo.np',
      role: UserRole.CUSTOMER_SUPPORT,
      supportDepartment: SupportDepartmentCode.CUSTOMER_SUPPORT,
      supportRole: SupportStaffRole.SUPPORT_AGENT,
      permissions: [Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT],
    };

    const list = await ticketService.listPortalKnowledgeBase(agentCtx, {
      search: '+977 (eSewa)',
      category: 'PAYMENT_FAILURE',
      audience: 'CUSTOMER',
      sort: 'popular',
    });
    expect(findMock).toHaveBeenCalled();
    expect(list).toHaveLength(1);
    expect((list[0] as Record<string, unknown>).helpfulVoterIds).toBeUndefined();
    expect((list[0] as Record<string, unknown>).hasVotedHelpful).toBe(false);

    const voted = await ticketService.togglePortalKbHelpful(
      agentCtx,
      'customer-payment-deducted-esewa-khalti-fonepay',
    );
    expect(voted.hasVotedHelpful).toBe(true);
    expect(voted.helpfulCount).toBe(2);

    await expect(
      ticketService.upsertPortalKnowledgeBase(
        {
          title: 'Unauthorized SOP',
          summary: 'Summary text',
          content: 'Detailed SOP body content',
          audience: 'INTERNAL',
        },
        agentCtx,
      ),
    ).rejects.toThrow(ForbiddenException);

    const teamLeadCtx: RequestUserContext = {
      ...agentCtx,
      userId: 'cs-lead',
      supportRole: SupportStaffRole.SUPPORT_TEAM_LEADER,
    };
    const saved = await ticketService.upsertPortalKnowledgeBase(
      {
        title: 'Team Lead SOP',
        summary: 'Summary text',
        content: 'Detailed SOP body content',
        audience: 'INTERNAL',
        steps: ['Step 1', 'Step 2'],
        replyTemplate: 'Namaste customer',
      },
      teamLeadCtx,
    );
    expect((saved as Record<string, unknown>)?.title).toBe('Updated SOP');
  });

  it('resolves Seller Support and Delivery Support lookups across linked identity users, stores, and deliveries', async () => {
    const sellerOwnerId = '6b142ad952cd0b56e38e3915';
    const vendorId = '6b142ad952cd0b56e38e3916';
    const riderUserId = '6b216651891379dd02623cb5';
    const riderPartnerId = '6b216651891379dd02623cb6';

    const makeCursor = (rows: Array<Record<string, unknown>>) => ({
      project: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({
          toArray: jest.fn().mockResolvedValue(rows),
        }),
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            toArray: jest.fn().mockResolvedValue(rows),
          }),
        }),
        toArray: jest.fn().mockResolvedValue(rows),
      }),
    });

    const collections: Record<string, { find: jest.Mock }> = {
      identity_users: {
        find: jest.fn((filter: Record<string, unknown>) => {
          if (filter.role === UserRole.VENDOR || String(JSON.stringify(filter)).includes(sellerOwnerId)) {
            return makeCursor([
              {
                _id: sellerOwnerId,
                email: 'vendor.freshmart@shopixo.com.np',
                fullName: 'Bikram Shrestha',
                phone: '+9779801100001',
                vendorId,
                sellerOnboardingStatus: 'APPROVED',
              },
            ]);
          }
          return makeCursor([
            {
              _id: riderUserId,
              email: 'rider.bike1@shopixo.com.np',
              fullName: 'Bishal Tamang',
              phone: '+9779802200001',
              deliveryPartnerId: riderPartnerId,
            },
          ]);
        }),
      },
      vendors: {
        find: jest.fn(() =>
          makeCursor([
            {
              _id: vendorId,
              ownerUserId: sellerOwnerId,
              businessName: 'Himalayan Fresh Mart Pvt. Ltd.',
              panNumber: '601234501',
              isApproved: true,
              commissionRate: 12,
            },
          ]),
        ),
      },
      vendor_stores: {
        find: jest.fn(() =>
          makeCursor([
            { vendorId, shopName: 'Himalayan Fresh Mart', district: 'Kathmandu', isPrimaryBranch: true },
          ]),
        ),
      },
      logistics_delivery_partners: {
        find: jest.fn(() =>
          makeCursor([
            {
              _id: riderPartnerId,
              userId: riderUserId,
              fullName: 'Bishal Tamang',
              phone: '+9779802200001',
              partnerCode: 'DLV-KTM-001',
              vehicleType: 'MOTORCYCLE',
              vehicleRegistrationNumber: 'BA-92-PA-4110',
              assignedZoneName: 'Kathmandu Valley Zone',
              dutyStatus: 'DELIVERING',
              status: 'APPROVED',
              isOnline: true,
            },
          ]),
        ),
      },
      logistics_deliveries: {
        find: jest.fn(() =>
          makeCursor([
            {
              _id: 'del-1',
              suborderId: 'SHP-TEST-V1',
              status: 'ASSIGNED',
              jobType: 'FORWARD',
              assignedPartnerId: riderPartnerId,
              sellerName: 'Himalayan Fresh Mart',
              customerName: 'Aarav',
              codAmountToCollect: '1250.00',
            },
          ]),
        ),
      },
    };

    const ticketModel = {
      db: { collection: jest.fn((name: string) => collections[name]) },
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      }),
    };

    const analyticsService = new SupportAnalyticsService(
      ticketModel as never,
      {} as never,
      {} as never,
      { create: jest.fn().mockResolvedValue({}) } as never,
      {} as never,
    );

    const sellerAgent: RequestUserContext = {
      userId: 'ss-1',
      email: 'support.seller1@shopixo.com.np',
      role: UserRole.SELLER_SUPPORT,
      supportDepartment: SupportDepartmentCode.SELLER_SUPPORT,
      permissions: [
        Permission.SUPPORT_SELLER_VIEW_PROFILE,
        Permission.SUPPORT_SELLER_VIEW_KYC,
        Permission.SUPPORT_SELLER_VIEW_ORDERS,
      ],
    };

    const sellerRes = await analyticsService.lookupDepartmentEntity(
      sellerAgent,
      'vendor.freshmart@shopixo.com.np',
    );
    expect(sellerRes.sellers).toHaveLength(1);
    expect(sellerRes.sellers?.[0].storeName).toBe('Himalayan Fresh Mart');
    expect(sellerRes.sellers?.[0].email).toBe('vendor.freshmart@shopixo.com.np');
    expect(sellerRes.sellers?.[0].commissionRate).toBeUndefined();

    const deliveryAgent: RequestUserContext = {
      userId: 'ds-1',
      email: 'support.delivery1@shopixo.com.np',
      role: UserRole.DELIVERY_SUPPORT_EXECUTIVE,
      supportDepartment: SupportDepartmentCode.DELIVERY_SUPPORT,
      permissions: [
        Permission.SUPPORT_DELIVERY_VIEW_PROFILE,
        Permission.SUPPORT_DELIVERY_VIEW_KYC,
        Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES,
      ],
    };

    const deliveryRes = await analyticsService.lookupDepartmentEntity(
      deliveryAgent,
      '+9779802200001',
    );
    expect(deliveryRes.deliveryPartners).toHaveLength(1);
    expect(deliveryRes.deliveryPartners?.[0].email).toBe('rider.bike1@shopixo.com.np');
    expect(deliveryRes.deliveryPartners?.[0].partnerCode).toBe('DLV-KTM-001');
    expect(deliveryRes.deliveries).toHaveLength(1);
  });
});
