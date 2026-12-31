import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  escapeRegex,
  BLOGGER_ROLE_DEFAULT_PERMISSIONS,
  BloggerRoleType,
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { SupportAuditNotifyService } from '../support/support-audit-notify.service';
import { csvCell } from '../support/support-helper';
import {
  AdminCreateBloggerDto,
  AdminUpdateBloggerDto,
  AssignArticleDto,
  UpsertBlogCategoryDto,
  UpsertBloggerRoleDto,
} from './blog.dto';
import {
  BlogArticle,
  BlogArticleAnalytics,
  BlogArticleAnalyticsDocument,
  BlogArticleAssignment,
  BlogArticleAssignmentDocument,
  BlogArticleDocument,
  BlogArticleRevision,
  BlogArticleRevisionDocument,
  BlogCategory,
  BlogCategoryDocument,
  BloggerActivityLog,
  BloggerActivityLogDocument,
  BloggerProfile,
  BloggerProfileDocument,
  BloggerRoleTemplate,
  BloggerRoleTemplateDocument,
} from './blog.schemas';
import { slugifyBlogText } from './blog-helper';

export const BLOGGER_PERMISSIONS_CATALOG: Array<{
  key: Permission;
  label: string;
  group: string;
  description: string;
}> = [
  { key: Permission.BLOG_ARTICLE_CREATE, label: 'Create Article', group: 'ARTICLE', description: 'Create new draft articles' },
  { key: Permission.BLOG_ARTICLE_EDIT_OWN, label: 'Edit Own Articles', group: 'ARTICLE', description: 'Edit articles authored by self' },
  { key: Permission.BLOG_ARTICLE_EDIT_ASSIGNED, label: 'Edit Assigned Articles', group: 'ARTICLE', description: 'Edit articles assigned to review or co-author' },
  { key: Permission.BLOG_ARTICLE_DELETE_OWN_DRAFT, label: 'Delete Own Drafts', group: 'ARTICLE', description: 'Delete own unpublished DRAFT articles' },
  { key: Permission.BLOG_ARTICLE_SUBMIT, label: 'Submit for Review', group: 'ARTICLE', description: 'Submit articles into editorial review queue' },
  { key: Permission.BLOG_ARTICLE_VIEW_STATUS, label: 'View Article Status', group: 'ARTICLE', description: 'Track editorial approval & publication status' },
  { key: Permission.BLOG_MEDIA_UPLOAD, label: 'Upload Images', group: 'ARTICLE', description: 'Upload media images via Cloudinary into Media Library' },
  { key: Permission.BLOG_ARTICLE_SEO, label: 'Manage Article SEO', group: 'ARTICLE', description: 'Edit SEO title, meta description & OG tags' },
  { key: Permission.BLOG_ARTICLE_CANONICAL, label: 'Manage Canonical URL', group: 'ARTICLE', description: 'Configure canonical SEO URL on articles' },
  { key: Permission.BLOG_ARTICLE_SCHEDULE_OWN, label: 'Schedule Own Articles', group: 'ARTICLE', description: 'Schedule approved articles for future publication' },
  { key: Permission.BLOG_ARTICLE_PUBLISH, label: 'Publish Articles', group: 'ARTICLE', description: 'Publish approved articles immediately' },
  { key: Permission.BLOG_ARTICLE_UNPUBLISH, label: 'Unpublish Articles', group: 'ARTICLE', description: 'Take down published articles from public blog' },
  { key: Permission.BLOG_ARTICLE_ARCHIVE, label: 'Archive Articles', group: 'ARTICLE', description: 'Move articles into read-only archive' },
  { key: Permission.BLOG_ARTICLE_SELF_APPROVE, label: 'Self-Approve Articles', group: 'ARTICLE', description: 'Explicit override allowing author to approve own article' },

  { key: Permission.BLOG_REVIEW_VIEW_SUBMISSIONS, label: 'View Submissions', group: 'REVIEW', description: 'View submitted articles awaiting editorial review' },
  { key: Permission.BLOG_REVIEW_COMMENT, label: 'Add Editorial Comments', group: 'REVIEW', description: 'Post editorial review feedback' },
  { key: Permission.BLOG_REVIEW_REQUEST_REVISIONS, label: 'Request Revisions', group: 'REVIEW', description: 'Send submissions back to author for changes' },
  { key: Permission.BLOG_REVIEW_APPROVE, label: 'Approve Articles', group: 'REVIEW', description: 'Approve submitted articles for publishing' },
  { key: Permission.BLOG_REVIEW_REJECT, label: 'Reject Articles', group: 'REVIEW', description: 'Reject submitted articles with reason' },
  { key: Permission.BLOG_REVIEW_ASSIGN, label: 'Assign Editors & Writers', group: 'REVIEW', description: 'Assign articles to bloggers and editors' },
  { key: Permission.BLOG_REVIEW_PUBLISH_APPROVED, label: 'Publish Approved Articles', group: 'REVIEW', description: 'Publish or schedule approved editorial queue' },

  { key: Permission.BLOG_CATEGORY_VIEW, label: 'View Blog Categories', group: 'CATEGORY', description: 'Browse blog category list' },
  { key: Permission.BLOG_CATEGORY_USE_ASSIGNED, label: 'Use Assigned Categories', group: 'CATEGORY', description: 'Restrict publishing to assigned categories' },
  { key: Permission.BLOG_CATEGORY_CREATE, label: 'Create Blog Categories', group: 'CATEGORY', description: 'Create new public blog categories' },
  { key: Permission.BLOG_CATEGORY_EDIT, label: 'Edit Blog Categories', group: 'CATEGORY', description: 'Edit category names & metadata' },
  { key: Permission.BLOG_CATEGORY_ASSIGN, label: 'Manage Category Assignments', group: 'CATEGORY', description: 'Assign categories across writers' },

  { key: Permission.BLOG_ANALYTICS_OWN, label: 'View Own Analytics', group: 'REPORTING', description: 'View views, readers & shares for own articles' },
  { key: Permission.BLOG_ANALYTICS_TEAM, label: 'View Team Analytics', group: 'REPORTING', description: 'View editorial team analytics across articles' },
  { key: Permission.BLOG_REPORTS_VIEW, label: 'View Content Reports', group: 'REPORTING', description: 'Inspect category and content reports' },
  { key: Permission.BLOG_REPORTS_EXPORT, label: 'Export Content Reports', group: 'REPORTING', description: 'Download CSV content analytics reports' },
];

@Injectable()
export class BlogAdminService implements OnModuleInit {
  private readonly logger = new Logger(BlogAdminService.name);

  constructor(
    @InjectModel(BloggerProfile.name)
    private readonly bloggerModel: Model<BloggerProfileDocument>,
    @InjectModel(BloggerRoleTemplate.name)
    private readonly roleModel: Model<BloggerRoleTemplateDocument>,
    @InjectModel(BlogCategory.name)
    private readonly categoryModel: Model<BlogCategoryDocument>,
    @InjectModel(BlogArticle.name)
    private readonly articleModel: Model<BlogArticleDocument>,
    @InjectModel(BlogArticleRevision.name)
    private readonly revisionModel: Model<BlogArticleRevisionDocument>,
    @InjectModel(BlogArticleAssignment.name)
    private readonly assignmentModel: Model<BlogArticleAssignmentDocument>,
    @InjectModel(BlogArticleAnalytics.name)
    private readonly analyticsModel: Model<BlogArticleAnalyticsDocument>,
    @InjectModel(BloggerActivityLog.name)
    private readonly activityModel: Model<BloggerActivityLogDocument>,
    private readonly auditNotify: SupportAuditNotifyService,
  ) {}

  async onModuleInit() {
    await this.seedDefaults().catch((err) =>
      this.logger.warn(`Blog defaults seed skipped: ${(err as Error).message}`),
    );
  }

  private async seedDefaults() {
    const roles: Array<{
      code: BloggerRoleType;
      name: string;
      description: string;
      permissions: Permission[];
    }> = [
      {
        code: BloggerRoleType.BLOGGER,
        name: 'Blogger / Author',
        description: 'Writes drafts, uploads media, manages SEO basics & submits articles for review.',
        permissions: BLOGGER_ROLE_DEFAULT_PERMISSIONS[BloggerRoleType.BLOGGER],
      },
      {
        code: BloggerRoleType.SENIOR_BLOGGER,
        name: 'Senior Blogger',
        description: 'Authors articles and provides editorial feedback on assigned categories.',
        permissions: BLOGGER_ROLE_DEFAULT_PERMISSIONS[BloggerRoleType.SENIOR_BLOGGER],
      },
      {
        code: BloggerRoleType.CONTENT_EDITOR,
        name: 'Content Editor',
        description: 'Reviews submissions, edits copy & SEO, requests revisions, approves/rejects articles.',
        permissions: BLOGGER_ROLE_DEFAULT_PERMISSIONS[BloggerRoleType.CONTENT_EDITOR],
      },
      {
        code: BloggerRoleType.BLOG_MANAGER,
        name: 'Blog Manager',
        description: 'Full editorial schedule control, publishing approval, category & team analytics.',
        permissions: BLOGGER_ROLE_DEFAULT_PERMISSIONS[BloggerRoleType.BLOG_MANAGER],
      },
    ];

    for (const r of roles) {
      await this.roleModel.updateOne(
        { code: r.code },
        { $setOnInsert: { ...r, isSystem: true, isActive: true, updatedBy: 'system' } },
        { upsert: true },
      );
    }

    const categories = [
      { slug: 'buying-guides', name: 'Buying Guides', description: 'Expert buying advice for gadgets, fashion & home essentials' },
      { slug: 'tech-reviews', name: 'Tech & Gadgets', description: 'Deep reviews of smartphones, audio & electronics in Nepal' },
      { slug: 'fashion-lifestyle', name: 'Fashion & Lifestyle', description: 'Seasonal looks, ethnic wear & everyday wardrobe picks' },
      { slug: 'seller-spotlights', name: 'Seller Stories', description: 'Behind-the-scenes stories of trusted Samik merchants' },
      { slug: 'shopixo-updates', name: 'Platform News', description: 'Feature releases, festival sales & shopping tips' },
    ];
    for (const c of categories) {
      await this.categoryModel.updateOne(
        { slug: c.slug },
        { $setOnInsert: { ...c, isActive: true, createdBy: 'system' } },
        { upsert: true },
      );
    }
  }

  async recordLog(params: {
    actorId: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    articleId?: string;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
    reason?: string;
    ipAddress?: string;
  }) {
    await this.activityModel.create(params).catch((err) =>
      this.logger.warn(`Failed to write blogger activity log: ${(err as Error).message}`),
    );
  }

  async createBlogger(dto: AdminCreateBloggerDto, actor: RequestUserContext, ipAddress = '') {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (username.length < 3) throw new BadRequestException('Valid username (min 3 chars) required');

    const dup = await this.bloggerModel.findOne({
      archivedAt: null,
      $or: [{ email }, { username }],
    });
    if (dup) {
      throw new ConflictException('A blogger with this email or username already exists');
    }

    const roleTpl = await this.roleModel.findOne({ code: dto.bloggerRole, isActive: true }).lean();
    if (!roleTpl) throw new BadRequestException(`Blogger role "${dto.bloggerRole}" is not configured`);

    const effectivePerms =
      dto.permissions && dto.permissions.length > 0
        ? Array.from(new Set(dto.permissions))
        : Array.from(new Set(roleTpl.permissions || []));

    const assignedCategories = Array.isArray(dto.assignedCategories)
      ? dto.assignedCategories.map((c) => c.trim().toLowerCase()).filter(Boolean)
      : [];

    const identityRes = await this.auditNotify.callIdentityInternal<{
      userId: string;
      email: string;
      bloggerId: string;
      bloggerRole: string;
      username: string;
      invitationExpiresAt: string;
    }>('POST', '/auth/internal/provision-user', {
      email,
      fullName: dto.fullName.trim(),
      phone: dto.mobileNumber?.trim(),
      avatarUrl: dto.profileImage,
      role: UserRole.BLOGGER,
      permissions: effectivePerms,
      accountType: 'BLOGGER',
      username,
      bloggerId: dto.bloggerId?.trim().toUpperCase(),
      bloggerRole: dto.bloggerRole,
      assignedBlogCategories: assignedCategories,
      editorId: dto.editorId,
      joiningDate: dto.joiningDate,
      internalNotes: dto.internalNotes,
      accountStatus: 'PENDING_ACTIVATION',
      createdBy: actor.userId,
    });

    const profile = await this.bloggerModel.create({
      userId: identityRes.userId,
      bloggerId: identityRes.bloggerId,
      fullName: dto.fullName.trim(),
      email: identityRes.email,
      mobileNumber: dto.mobileNumber?.trim(),
      profileImage: dto.profileImage,
      username,
      bloggerRole: dto.bloggerRole,
      assignedCategories,
      permissions: effectivePerms,
      accountStatus: 'PENDING_ACTIVATION',
      editorId: dto.editorId,
      joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : new Date(),
      internalNotes: dto.internalNotes,
      bio: dto.bio,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    });

    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'BLOGGER_ACCOUNT_CREATED',
      targetType: 'BLOGGER',
      targetId: profile.userId,
      afterData: {
        bloggerId: profile.bloggerId,
        email: profile.email,
        bloggerRole: profile.bloggerRole,
        permissions: profile.permissions,
      },
      ipAddress,
    });

    return {
      profile,
      invitationExpiresAt: identityRes.invitationExpiresAt,
      message: 'Blogger account provisioned. Activation invitation sent to email.',
    };
  }

  async listBloggers(query: {
    role?: string;
    status?: string;
    search?: string;
  }): Promise<Array<Record<string, unknown>>> {
    const filter: Record<string, unknown> = { archivedAt: null };
    if (query.role && query.role !== 'ALL') filter.bloggerRole = query.role;
    if (query.status && query.status !== 'ALL') filter.accountStatus = query.status;
    if (query.search?.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ fullName: rx }, { email: rx }, { username: rx }, { bloggerId: rx }];
    }
    const list = await this.bloggerModel.find(filter).sort({ createdAt: -1 }).lean();
    if (list.length === 0) return [];

    const usersCol = this.bloggerModel.db.collection('identity_users');
    const idDocs = await usersCol
      .find(
        { email: { $in: list.map((b) => b.email) } },
        { projection: { email: 1, accountStatus: 1, activationPending: 1, isActive: 1, isSuspended: 1, lastLoginAt: 1 } },
      )
      .toArray();
    const idMap = new Map(idDocs.map((u) => [String(u.email).toLowerCase(), u]));

    const synced: Array<Record<string, unknown>> = [];
    for (const b of list) {
      const idUser = idMap.get(b.email.toLowerCase());
      let liveStatus = b.accountStatus;
      if (idUser) {
        if (idUser.isSuspended) liveStatus = 'SUSPENDED';
        else if (idUser.accountStatus === 'ACTIVE' && idUser.isActive) liveStatus = 'ACTIVE';
        else if (idUser.activationPending) liveStatus = 'PENDING_ACTIVATION';
        if (liveStatus !== b.accountStatus) {
          await this.bloggerModel.updateOne({ _id: b._id }, { $set: { accountStatus: liveStatus } });
        }
      }
      synced.push({ ...b, accountStatus: liveStatus, lastLoginAt: idUser?.lastLoginAt ?? null });
    }
    return synced;
  }

  async updateBlogger(
    userId: string,
    dto: AdminUpdateBloggerDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const profile = await this.bloggerModel.findOne({ userId });
    if (!profile) throw new NotFoundException('Blogger profile not found');

    const beforeData = {
      bloggerRole: profile.bloggerRole,
      permissions: profile.permissions,
      assignedCategories: profile.assignedCategories,
      accountStatus: profile.accountStatus,
    };

    const securityPayload: Record<string, unknown> = { actorId: actor.userId };
    if (dto.fullName !== undefined) {
      profile.fullName = dto.fullName.trim();
      securityPayload.fullName = profile.fullName;
    }
    if (dto.mobileNumber !== undefined) {
      profile.mobileNumber = dto.mobileNumber.trim();
      securityPayload.phone = profile.mobileNumber;
    }
    if (dto.profileImage !== undefined) {
      profile.profileImage = dto.profileImage;
      securityPayload.avatarUrl = profile.profileImage;
    }
    if (dto.bloggerRole !== undefined) {
      profile.bloggerRole = dto.bloggerRole;
      securityPayload.bloggerRole = dto.bloggerRole;
    }
    if (dto.assignedCategories !== undefined) {
      profile.assignedCategories = dto.assignedCategories.map((c) => c.trim().toLowerCase());
      securityPayload.assignedBlogCategories = profile.assignedCategories;
    }
    if (dto.permissions !== undefined) {
      profile.permissions = Array.from(new Set(dto.permissions));
      securityPayload.permissions = profile.permissions;
    }
    if (dto.editorId !== undefined) {
      profile.editorId = dto.editorId;
      securityPayload.editorId = dto.editorId;
    }
    if (dto.internalNotes !== undefined) profile.internalNotes = dto.internalNotes;
    if (dto.bio !== undefined) profile.bio = dto.bio;

    if (dto.accountStatus !== undefined) {
      profile.accountStatus = dto.accountStatus;
      securityPayload.accountStatus = dto.accountStatus;
      if (dto.accountStatus === 'SUSPENDED') {
        securityPayload.isSuspended = true;
        securityPayload.suspensionReason = dto.reason || 'Suspended by Super Admin';
        securityPayload.revokeSessions = true;
      } else if (dto.accountStatus === 'DEACTIVATED' || dto.accountStatus === 'ARCHIVED') {
        securityPayload.isActive = false;
        securityPayload.revokeSessions = true;
        if (dto.accountStatus === 'ARCHIVED') profile.archivedAt = new Date();
      } else if (dto.accountStatus === 'ACTIVE') {
        securityPayload.isSuspended = false;
        securityPayload.isActive = true;
      }
    }

    profile.updatedBy = actor.userId;

    await this.auditNotify.callIdentityInternal(
      'PATCH',
      `/auth/internal/users/${userId}/security`,
      securityPayload,
    );
    await profile.save();

    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action:
        dto.accountStatus === 'SUSPENDED' ? 'BLOGGER_ACCOUNT_SUSPENDED' : 'BLOGGER_ACCOUNT_UPDATED',
      targetType: 'BLOGGER',
      targetId: userId,
      beforeData,
      afterData: {
        bloggerRole: profile.bloggerRole,
        permissions: profile.permissions,
        assignedCategories: profile.assignedCategories,
        accountStatus: profile.accountStatus,
      },
      reason: dto.reason,
      ipAddress,
    });

    return profile.toObject();
  }

  async resendBloggerInvite(userId: string, actor: RequestUserContext, ipAddress = '') {
    const profile = await this.bloggerModel.findOne({ userId });
    if (!profile) throw new NotFoundException('Blogger not found');
    const res = await this.auditNotify.callIdentityInternal<{ resent: boolean; expiresAt: string }>(
      'POST',
      `/auth/internal/users/${userId}/resend-invite`,
      { actorId: actor.userId },
    );
    profile.accountStatus = 'PENDING_ACTIVATION';
    profile.updatedBy = actor.userId;
    await profile.save();

    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'BLOGGER_INVITE_RESENT',
      targetType: 'BLOGGER',
      targetId: userId,
      afterData: { expiresAt: res.expiresAt },
      ipAddress,
    });

    return res;
  }

  async listRoles() {
    return this.roleModel.find().sort({ name: 1 }).lean();
  }

  async upsertRole(dto: UpsertBloggerRoleDto, actor: RequestUserContext, ipAddress = '') {
    const code = dto.code.trim().toUpperCase().replace(/\s+/g, '_');
    const doc = await this.roleModel.findOneAndUpdate(
      { code },
      {
        $set: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          permissions: Array.from(new Set(dto.permissions)),
          isActive: dto.isActive ?? true,
          updatedBy: actor.userId,
        },
      },
      { upsert: true, new: true },
    );
    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'BLOGGER_ROLE_UPDATED',
      targetType: 'BLOGGER_ROLE',
      targetId: code,
      afterData: { permissions: doc.permissions },
      ipAddress,
    });
    return doc;
  }

  listPermissionsCatalog() {
    return BLOGGER_PERMISSIONS_CATALOG;
  }

  async listCategories(includeInactive = false) {
    const filter = includeInactive ? {} : { isActive: true };
    return this.categoryModel.find(filter).sort({ name: 1 }).lean();
  }

  async upsertCategory(dto: UpsertBlogCategoryDto, actor: RequestUserContext, ipAddress = '') {
    const slug = slugifyBlogText(dto.slug?.trim() || dto.name);
    const doc = await this.categoryModel.findOneAndUpdate(
      { slug },
      {
        $set: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          coverImage: dto.coverImage,
          isActive: dto.isActive ?? true,
        },
        $setOnInsert: { createdBy: actor.userId },
      },
      { upsert: true, new: true },
    );
    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_CATEGORY_UPSERTED',
      targetType: 'BLOG_CATEGORY',
      targetId: slug,
      afterData: { name: doc.name, isActive: doc.isActive },
      ipAddress,
    });
    return doc;
  }

  async assignArticleToStaff(
    articleId: string,
    dto: AssignArticleDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');
    if (dto.bloggerUserId) {
      const author = await this.bloggerModel.findOne({ userId: dto.bloggerUserId, archivedAt: null });
      if (!author) throw new NotFoundException('Target blogger not found');
      article.authorUserId = author.userId;
      article.authorBloggerId = author.bloggerId;
      article.authorName = author.fullName;
      article.authorAvatar = author.profileImage;
    }
    if (dto.editorUserId !== undefined) {
      article.assignedEditorId = dto.editorUserId || undefined;
    }
    await article.save();

    const assignment = await this.assignmentModel.create({
      articleId: article.id,
      bloggerUserId: article.authorUserId,
      editorUserId: article.assignedEditorId,
      assignedBy: actor.userId,
      note: dto.note,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
    });

    await this.recordLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_ARTICLE_ASSIGNED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      afterData: { authorUserId: article.authorUserId, assignedEditorId: article.assignedEditorId },
      reason: dto.note,
      ipAddress,
    });

    return { article: article.toObject(), assignment: assignment.toObject() };
  }

  async listAllArticlesAdmin(query: {
    status?: string;
    categorySlug?: string;
    authorUserId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'ALL') filter.status = query.status;
    if (query.categorySlug && query.categorySlug !== 'ALL') {
      filter.categorySlug = query.categorySlug.toLowerCase();
    }
    if (query.authorUserId && query.authorUserId !== 'ALL') {
      filter.authorUserId = query.authorUserId;
    }
    if (query.search?.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ title: rx }, { slug: rx }, { authorName: rx }];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const [items, total] = await Promise.all([
      this.articleModel.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.articleModel.countDocuments(filter),
    ]);
    return { items, total, page, limit };
  }

  async getAdminBlogOverview() {
    const [bloggers, articles, analytics] = await Promise.all([
      this.bloggerModel.find({ archivedAt: null }).lean(),
      this.articleModel.find().lean(),
      this.analyticsModel.find().sort({ date: -1 }).limit(200).lean(),
    ]);

    const statusCounts: Record<string, number> = {};
    const categoryCounts: Record<string, number> = {};
    let totalViews = 0;
    let totalReaders = 0;

    for (const a of articles) {
      statusCounts[a.status] = (statusCounts[a.status] || 0) + 1;
      categoryCounts[a.categoryName || a.categorySlug] =
        (categoryCounts[a.categoryName || a.categorySlug] || 0) + 1;
      totalViews += a.viewCount || 0;
      totalReaders += a.uniqueReaderCount || 0;
    }

    const bloggerPerformance = bloggers.map((b) => {
      const owned = articles.filter((a) => a.authorUserId === b.userId);
      return {
        userId: b.userId,
        bloggerId: b.bloggerId,
        fullName: b.fullName,
        username: b.username,
        bloggerRole: b.bloggerRole,
        accountStatus: b.accountStatus,
        totalArticles: owned.length,
        publishedCount: owned.filter((a) => a.status === 'PUBLISHED').length,
        pendingReviewCount: owned.filter((a) => a.status === 'PENDING_REVIEW').length,
        rejectedCount: owned.filter((a) => a.status === 'REJECTED').length,
        totalViews: owned.reduce((acc, a) => acc + (a.viewCount || 0), 0),
      };
    });

    return {
      totalBloggers: bloggers.length,
      activeBloggers: bloggers.filter((b) => b.accountStatus === 'ACTIVE').length,
      suspendedBloggers: bloggers.filter((b) => b.accountStatus === 'SUSPENDED').length,
      totalArticles: articles.length,
      drafts: statusCounts.DRAFT || 0,
      pendingApproval: statusCounts.PENDING_REVIEW || 0,
      changesRequested: statusCounts.CHANGES_REQUESTED || 0,
      approved: statusCounts.APPROVED || 0,
      scheduled: statusCounts.SCHEDULED || 0,
      published: statusCounts.PUBLISHED || 0,
      rejected: statusCounts.REJECTED || 0,
      totalViews,
      totalReaders,
      byStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      byCategory: Object.entries(categoryCounts).map(([category, count]) => ({ category, count })),
      analyticsTimeline: analytics.slice(0, 14).reverse(),
      bloggerPerformance,
    };
  }

  async listActivityLogs(query: { actorId?: string; articleId?: string; limit?: number }) {
    const filter: Record<string, unknown> = {};
    if (query.actorId) filter.actorId = query.actorId;
    if (query.articleId) filter.articleId = query.articleId;
    const limit = Math.min(200, Math.max(1, Number(query.limit || 80)));
    return this.activityModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  }

  async getArticleRevisionsAdmin(articleId: string) {
    return this.revisionModel.find({ articleId }).sort({ revisionNumber: -1 }).lean();
  }

  async exportArticlesCsv(): Promise<string> {
    const articles = await this.articleModel.find().sort({ createdAt: -1 }).limit(1000).lean();
    const header = [
      'Slug',
      'Title',
      'Category',
      'Author',
      'Status',
      'Views',
      'Shares',
      'Reading Min',
      'Published At',
    ].join(',');
    const rows = articles.map((a) =>
      [
        csvCell(a.slug),
        csvCell(a.title),
        csvCell(a.categoryName),
        csvCell(a.authorName),
        csvCell(a.status),
        csvCell(a.viewCount || 0),
        csvCell(a.shareCount || 0),
        csvCell(a.estimatedReadingTimeMinutes || 1),
        csvCell(a.publishedAt ? new Date(a.publishedAt).toISOString() : ''),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  }
}
