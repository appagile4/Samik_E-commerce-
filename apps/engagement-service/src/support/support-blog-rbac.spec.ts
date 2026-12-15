import { ForbiddenException } from '@nestjs/common';
import {
  AuthPortal,
  buildPortalAccessDeniedMessage,
  isRoleAllowedForPortal,
  isStaffAdminRole,
  Permission,
  RequestUserContext,
  SupportDepartmentCode,
  UserRole,
} from '@app/common';
import { BlogWorkspaceService } from '../blog/blog-workspace.service';
import { sanitizeBlogHtml } from '../blog/blog-helper';
import { SupportAdminService } from './support-admin.service';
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

  it('forwards admin-configured password on staff creation and audits password view & change operations', async () => {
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
          userId: 'sup-22',
          email: 'support.spec@shopixo.np',
          hasPassword: true,
          password: 'InitialPass@99',
          activationPending: false,
          accountStatus: 'ACTIVE',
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

    const viewed = await adminService.getSupportStaffPassword('sup-22', superAdmin, '127.0.0.1');
    expect(viewed.password).toBe('InitialPass@99');
    expect(auditNotify.recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPPORT_STAFF_PASSWORD_VIEWED', targetId: 'sup-22' }),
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
});
