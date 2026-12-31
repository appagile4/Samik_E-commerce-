import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { hasEffectivePermission } from '@app/authorization';
import { escapeRegex, Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { SupportAuditNotifyService } from '../support/support-audit-notify.service';
import {
  ReviewArticleDecisionDto,
  SaveArticleDto,
  SaveBlogMediaDto,
  ScheduleOrPublishArticleDto,
} from './blog.dto';
import {
  BlogArticle,
  BlogArticleAnalytics,
  BlogArticleAnalyticsDocument,
  BlogArticleDocument,
  BlogArticleRevision,
  BlogArticleRevisionDocument,
  BlogArticleReview,
  BlogArticleReviewDocument,
  BlogCategory,
  BlogCategoryDocument,
  BloggerProfile,
  BloggerProfileDocument,
  BlogMediaAsset,
  BlogMediaAssetDocument,
  BlogTag,
  BlogTagDocument,
} from './blog.schemas';
import { BlogAdminService } from './blog-admin.service';
import {
  assertBlogPermission,
  estimateReadingTimeMinutes,
  sanitizeBlogHtml,
  slugifyBlogText,
  validateSafeImageUrl,
} from './blog-helper';

@Injectable()
export class BlogWorkspaceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BlogWorkspaceService.name);
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectModel(BlogArticle.name)
    private readonly articleModel: Model<BlogArticleDocument>,
    @InjectModel(BlogArticleRevision.name)
    private readonly revisionModel: Model<BlogArticleRevisionDocument>,
    @InjectModel(BlogArticleReview.name)
    private readonly reviewModel: Model<BlogArticleReviewDocument>,
    @InjectModel(BlogCategory.name)
    private readonly categoryModel: Model<BlogCategoryDocument>,
    @InjectModel(BlogTag.name)
    private readonly tagModel: Model<BlogTagDocument>,
    @InjectModel(BlogArticleAnalytics.name)
    private readonly analyticsModel: Model<BlogArticleAnalyticsDocument>,
    @InjectModel(BlogMediaAsset.name)
    private readonly mediaModel: Model<BlogMediaAssetDocument>,
    @InjectModel(BloggerProfile.name)
    private readonly bloggerModel: Model<BloggerProfileDocument>,
    private readonly adminService: BlogAdminService,
    private readonly auditNotify: SupportAuditNotifyService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.schedulerTimer = setInterval(() => {
        void this.publishDueScheduledArticles();
      }, 60_000);
      this.schedulerTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
  }

  private async publishDueScheduledArticles() {
    try {
      const due = await this.articleModel
        .find({ status: 'SCHEDULED', scheduledPublishAt: { $lte: new Date() } })
        .limit(20);
      for (const art of due) {
        art.status = 'PUBLISHED';
        art.publishedAt = new Date();
        art.lastPublishedBy = 'SYSTEM_SCHEDULER';
        await art.save();
        await this.categoryModel.updateOne(
          { slug: art.categorySlug },
          { $inc: { articleCount: 1 } },
        );
        await this.reviewModel.create({
          articleId: art.id,
          reviewerId: 'SYSTEM_SCHEDULER',
          reviewerName: 'Scheduled Publisher',
          reviewerRole: 'SYSTEM',
          decision: 'PUBLISHED',
          comment: 'Scheduled publication window reached.',
        });
        await this.auditNotify.dispatchSupportNotification(DomainEventName.BLOG_ARTICLE_PUBLISHED, {
          userId: art.authorUserId,
          articleId: art.id,
          title: art.title,
          slug: art.slug,
        });
      }
    } catch (err) {
      this.logger.debug(`Scheduled article publish sweep skipped: ${(err as Error).message}`);
    }
  }

  async getWorkspaceOverview(user: RequestUserContext) {
    assertBlogPermission(
      user,
      Permission.BLOG_ARTICLE_VIEW_STATUS,
      Permission.BLOG_ANALYTICS_OWN,
      Permission.BLOG_ANALYTICS_TEAM,
      Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
    );

    const canTeamAnalytics =
      user.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(user, Permission.BLOG_ANALYTICS_TEAM);

    const filter: Record<string, unknown> = canTeamAnalytics ? {} : { authorUserId: user.userId };
    const [articles, profile] = await Promise.all([
      this.articleModel.find(filter).sort({ updatedAt: -1 }).lean(),
      this.bloggerModel.findOne({ userId: user.userId }).lean(),
    ]);

    const statusCounts: Record<string, number> = {};
    const catPerformance: Record<string, { category: string; articles: number; views: number }> = {};
    const monthlyMap = new Map<string, { month: string; created: number; published: number }>();

    let totalViews = 0;
    let totalReaders = 0;
    let totalReadMin = 0;

    for (const a of articles) {
      statusCounts[a.status] = (statusCounts[a.status] || 0) + 1;
      totalViews += a.viewCount || 0;
      totalReaders += a.uniqueReaderCount || 0;
      totalReadMin += a.estimatedReadingTimeMinutes || 1;

      const catKey = a.categoryName || a.categorySlug;
      const cEntry = catPerformance[catKey] || { category: catKey, articles: 0, views: 0 };
      cEntry.articles += 1;
      cEntry.views += a.viewCount || 0;
      catPerformance[catKey] = cEntry;

      const createdAt = (a as unknown as { createdAt?: Date }).createdAt;
      if (createdAt) {
        const m = new Date(createdAt).toISOString().slice(0, 7);
        const cur = monthlyMap.get(m) || { month: m, created: 0, published: 0 };
        cur.created += 1;
        monthlyMap.set(m, cur);
      }
      if (a.publishedAt) {
        const m = new Date(a.publishedAt).toISOString().slice(0, 7);
        const cur = monthlyMap.get(m) || { month: m, created: 0, published: 0 };
        cur.published += 1;
        monthlyMap.set(m, cur);
      }
    }

    return {
      profile,
      scope: canTeamAnalytics ? 'TEAM' : 'OWN',
      totalArticles: articles.length,
      draftArticles: statusCounts.DRAFT || 0,
      submittedForReview: statusCounts.PENDING_REVIEW || 0,
      changesRequested: statusCounts.CHANGES_REQUESTED || 0,
      approvedArticles: statusCounts.APPROVED || 0,
      publishedArticles: statusCounts.PUBLISHED || 0,
      rejectedArticles: statusCounts.REJECTED || 0,
      scheduledArticles: statusCounts.SCHEDULED || 0,
      totalViews,
      totalReaders,
      avgReadingTimeMinutes:
        articles.length > 0 ? Number((totalReadMin / articles.length).toFixed(1)) : 0,
      byStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      categoryPerformance: Object.values(catPerformance),
      monthlyActivity: Array.from(monthlyMap.values()).sort((a, b) =>
        a.month.localeCompare(b.month),
      ),
    };
  }

  async listWorkspaceArticles(
    user: RequestUserContext,
    query: {
      view?: 'MY' | 'DRAFTS' | 'SUBMITTED' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'SCHEDULED' | 'FEEDBACK' | 'ALL';
      search?: string;
      categorySlug?: string;
      page?: number;
      limit?: number;
    },
  ) {
    assertBlogPermission(
      user,
      Permission.BLOG_ARTICLE_VIEW_STATUS,
      Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
    );

    const canViewSubmissions =
      user.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(user, Permission.BLOG_REVIEW_VIEW_SUBMISSIONS);
    const filter: Record<string, unknown> = {};

    if (!canViewSubmissions || ['MY', 'DRAFTS', 'FEEDBACK'].includes(query.view ?? '')) {
      filter.authorUserId = user.userId;
    }

    if (query.view === 'DRAFTS') filter.status = { $in: ['DRAFT', 'CHANGES_REQUESTED'] };
    else if (query.view === 'SUBMITTED' || query.view === 'PENDING_REVIEW') {
      filter.status = 'PENDING_REVIEW';
    } else if (query.view === 'PUBLISHED') filter.status = 'PUBLISHED';
    else if (query.view === 'REJECTED') filter.status = 'REJECTED';
    else if (query.view === 'SCHEDULED') filter.status = 'SCHEDULED';
    else if (query.view === 'FEEDBACK') {
      const written = { $nin: [null, ''] };
      filter.$and = [{ $or: [{ editorialFeedback: written }, { rejectionReason: written }] }];
    }

    if (query.categorySlug && query.categorySlug !== 'ALL') {
      filter.categorySlug = query.categorySlug.toLowerCase();
    }
    if (query.search?.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ title: rx }, { slug: rx }, { tags: rx }];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const [items, total] = await Promise.all([
      this.articleModel.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.articleModel.countDocuments(filter),
    ]);

    return { items, total, page, limit };
  }

  async getWorkspaceArticleDetail(user: RequestUserContext, articleId: string) {
    assertBlogPermission(
      user,
      Permission.BLOG_ARTICLE_VIEW_STATUS,
      Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
      Permission.BLOG_ARTICLE_EDIT_OWN,
      Permission.BLOG_ARTICLE_EDIT_ASSIGNED,
    );

    const article = await this.articleModel.findById(articleId).lean();
    if (!article) throw new NotFoundException('Article not found');

    const isOwner = article.authorUserId === user.userId;
    const canReview =
      user.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(user, Permission.BLOG_REVIEW_VIEW_SUBMISSIONS) ||
      hasEffectivePermission(user, Permission.BLOG_ARTICLE_EDIT_ASSIGNED);
    if (!isOwner && !canReview) {
      throw new ForbiddenException('You do not have permission to inspect another author article');
    }

    const [revisions, reviews] = await Promise.all([
      this.revisionModel.find({ articleId }).sort({ revisionNumber: -1 }).limit(30).lean(),
      this.reviewModel.find({ articleId }).sort({ createdAt: -1 }).limit(30).lean(),
    ]);
    return { article, revisions, reviews };
  }

  private async ensureCategoryAllowed(
    user: RequestUserContext,
    categorySlug: string,
  ): Promise<BlogCategoryDocument> {
    const slug = categorySlug.trim().toLowerCase();
    const cat = await this.categoryModel.findOne({ slug, isActive: true });
    if (!cat) throw new BadRequestException(`Blog category "${categorySlug}" does not exist`);

    if (user.role !== UserRole.SUPER_ADMIN) {
      const profile = await this.bloggerModel.findOne({ userId: user.userId }).lean();
      const allowedCats = profile?.assignedCategories || user.assignedBlogCategories || [];
      if (
        allowedCats.length > 0 &&
        hasEffectivePermission(user, Permission.BLOG_CATEGORY_USE_ASSIGNED) &&
        !allowedCats.includes(slug)
      ) {
        throw new ForbiddenException(
          `Your account is restricted to assigned categories: ${allowedCats.join(', ')}`,
        );
      }
    }
    return cat;
  }

  async createArticle(user: RequestUserContext, dto: SaveArticleDto, ipAddress = '') {
    assertBlogPermission(user, Permission.BLOG_ARTICLE_CREATE);

    const category = await this.ensureCategoryAllowed(user, dto.categorySlug);
    const baseSlug = slugifyBlogText(dto.slug?.trim() || dto.title);
    const existingSlug = await this.articleModel.exists({ slug: baseSlug });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    if (dto.canonicalUrl?.trim()) {
      assertBlogPermission(user, Permission.BLOG_ARTICLE_CANONICAL);
    }

    const sanitizedHtml = sanitizeBlogHtml(dto.contentHtml);
    const tags = Array.from(
      new Set((dto.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)),
    );
    for (const tag of tags) {
      await this.tagModel.updateOne(
        { slug: slugifyBlogText(tag) },
        { $set: { name: tag }, $inc: { usageCount: 1 } },
        { upsert: true },
      );
    }

    const profile = await this.bloggerModel.findOne({ userId: user.userId }).lean();

    const article = await this.articleModel.create({
      title: dto.title.trim(),
      slug,
      shortDescription: dto.shortDescription?.trim() || '',
      contentHtml: sanitizedHtml,
      featuredImage: validateSafeImageUrl(dto.featuredImage),
      galleryImages: (dto.galleryImages ?? []).map((u) => validateSafeImageUrl(u)).filter(Boolean) as string[],
      categorySlug: category.slug,
      categoryName: category.name,
      tags,
      authorUserId: user.userId,
      authorBloggerId: profile?.bloggerId || user.bloggerId,
      authorName: profile?.fullName || user.email,
      authorAvatar: profile?.profileImage,
      assignedEditorId: profile?.editorId,
      seoTitle: dto.seoTitle?.trim(),
      seoDescription: dto.seoDescription?.trim(),
      canonicalUrl: validateSafeImageUrl(dto.canonicalUrl),
      ogImage: validateSafeImageUrl(dto.ogImage || dto.featuredImage),
      estimatedReadingTimeMinutes: estimateReadingTimeMinutes(sanitizedHtml),
      status: 'DRAFT',
      lastSavedAt: new Date(),
      revisionNumber: 1,
    });

    await this.revisionModel.create({
      articleId: article.id,
      revisionNumber: 1,
      title: article.title,
      shortDescription: article.shortDescription,
      contentHtml: article.contentHtml,
      featuredImage: article.featuredImage,
      categorySlug: article.categorySlug,
      tags: article.tags,
      seoTitle: article.seoTitle,
      seoDescription: article.seoDescription,
      editedBy: user.userId,
      editedByName: article.authorName,
      changeSummary: dto.changeSummary || 'Initial draft created',
    });

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: 'BLOG_ARTICLE_CREATED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      afterData: { title: article.title, slug: article.slug, status: 'DRAFT' },
      ipAddress,
    });

    return article.toObject();
  }

  async updateArticle(
    user: RequestUserContext,
    articleId: string,
    dto: SaveArticleDto,
    ipAddress = '',
  ) {
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');

    const isOwner = article.authorUserId === user.userId;
    if (isOwner) {
      assertBlogPermission(user, Permission.BLOG_ARTICLE_EDIT_OWN, Permission.BLOG_ARTICLE_EDIT_ASSIGNED);
    } else {
      assertBlogPermission(user, Permission.BLOG_ARTICLE_EDIT_ASSIGNED);
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      article.status === 'PUBLISHED' &&
      !hasEffectivePermission(user, Permission.BLOG_REVIEW_APPROVE) &&
      !hasEffectivePermission(user, Permission.BLOG_ARTICLE_EDIT_ASSIGNED)
    ) {
      throw new ForbiddenException('Published articles must be edited by an authorized Editor or Manager');
    }

    const category = await this.ensureCategoryAllowed(user, dto.categorySlug);
    if (dto.canonicalUrl?.trim() && dto.canonicalUrl.trim() !== article.canonicalUrl) {
      assertBlogPermission(user, Permission.BLOG_ARTICLE_CANONICAL);
    }

    if (dto.slug?.trim()) {
      const requestedSlug = slugifyBlogText(dto.slug);
      if (requestedSlug !== article.slug) {
        const exists = await this.articleModel.exists({ slug: requestedSlug, _id: { $ne: article._id } });
        if (exists) throw new ConflictException('Slug is already in use by another article');
        article.slug = requestedSlug;
      }
    }

    const sanitizedHtml = sanitizeBlogHtml(dto.contentHtml);
    const nextRev = (article.revisionNumber || 1) + 1;

    article.title = dto.title.trim();
    article.shortDescription = dto.shortDescription?.trim() || '';
    article.contentHtml = sanitizedHtml;
    article.featuredImage = validateSafeImageUrl(dto.featuredImage);
    article.galleryImages = (dto.galleryImages ?? [])
      .map((u) => validateSafeImageUrl(u))
      .filter(Boolean) as string[];
    article.categorySlug = category.slug;
    article.categoryName = category.name;
    article.tags = Array.from(
      new Set((dto.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)),
    );
    article.seoTitle = dto.seoTitle?.trim();
    article.seoDescription = dto.seoDescription?.trim();
    article.canonicalUrl = dto.canonicalUrl ? validateSafeImageUrl(dto.canonicalUrl) : undefined;
    article.ogImage = validateSafeImageUrl(dto.ogImage || dto.featuredImage);
    article.estimatedReadingTimeMinutes = estimateReadingTimeMinutes(sanitizedHtml);
    article.lastSavedAt = new Date();
    article.revisionNumber = nextRev;
    await article.save();

    await this.revisionModel.create({
      articleId: article.id,
      revisionNumber: nextRev,
      title: article.title,
      shortDescription: article.shortDescription,
      contentHtml: article.contentHtml,
      featuredImage: article.featuredImage,
      categorySlug: article.categorySlug,
      tags: article.tags,
      seoTitle: article.seoTitle,
      seoDescription: article.seoDescription,
      editedBy: user.userId,
      editedByName: user.email,
      changeSummary: dto.changeSummary || `Saved revision #${nextRev}`,
    });

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: 'BLOG_ARTICLE_EDITED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      afterData: { revisionNumber: nextRev, status: article.status },
      ipAddress,
    });

    return article.toObject();
  }

  async deleteOwnDraft(user: RequestUserContext, articleId: string, ipAddress = '') {
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');
    if (user.role !== UserRole.SUPER_ADMIN) {
      assertBlogPermission(user, Permission.BLOG_ARTICLE_DELETE_OWN_DRAFT);
      if (article.authorUserId !== user.userId) {
        throw new ForbiddenException('You can only delete your own drafts');
      }
    }
    if (article.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT articles can be deleted; archive submitted articles instead');
    }
    await this.articleModel.deleteOne({ _id: article._id });
    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: 'BLOG_ARTICLE_DELETED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      beforeData: { title: article.title },
      ipAddress,
    });
    return { deleted: true };
  }

  async submitForReview(user: RequestUserContext, articleId: string, ipAddress = '') {
    assertBlogPermission(user, Permission.BLOG_ARTICLE_SUBMIT);
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');
    if (user.role !== UserRole.SUPER_ADMIN && article.authorUserId !== user.userId) {
      throw new ForbiddenException('You can only submit your own articles');
    }
    if (!['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(article.status)) {
      throw new BadRequestException(`Article in status ${article.status} cannot be submitted`);
    }

    const prevStatus = article.status;
    article.status = 'PENDING_REVIEW';
    article.rejectionReason = undefined;
    await article.save();

    await this.reviewModel.create({
      articleId: article.id,
      reviewerId: user.userId,
      reviewerName: user.email,
      reviewerRole: user.role,
      decision: 'COMMENT',
      comment: 'Submitted article for editorial review.',
    });

    if (article.assignedEditorId) {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.BLOG_ARTICLE_SUBMITTED, {
        userId: article.assignedEditorId,
        articleId: article.id,
        title: article.title,
      });
    }

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: 'BLOG_ARTICLE_SUBMITTED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      beforeData: { status: prevStatus },
      afterData: { status: 'PENDING_REVIEW' },
      ipAddress,
    });

    return article.toObject();
  }

  async reviewArticle(
    user: RequestUserContext,
    articleId: string,
    dto: ReviewArticleDecisionDto,
    ipAddress = '',
  ) {
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');

    if (dto.decision === 'COMMENT') {
      assertBlogPermission(user, Permission.BLOG_REVIEW_COMMENT);
    } else if (dto.decision === 'CHANGES_REQUESTED') {
      assertBlogPermission(user, Permission.BLOG_REVIEW_REQUEST_REVISIONS);
    } else if (dto.decision === 'APPROVED') {
      assertBlogPermission(user, Permission.BLOG_REVIEW_APPROVE);
    } else if (dto.decision === 'REJECTED') {
      assertBlogPermission(user, Permission.BLOG_REVIEW_REJECT);
    }

    // Strict workflow rule: Authors cannot approve their own articles unless Super Admin grants explicit override
    if (
      dto.decision === 'APPROVED' &&
      article.authorUserId === user.userId &&
      user.role !== UserRole.SUPER_ADMIN &&
      !hasEffectivePermission(user, Permission.BLOG_ARTICLE_SELF_APPROVE)
    ) {
      throw new ForbiddenException({
        message: 'Authors are not permitted to approve their own articles.',
        errorCode: 'SELF_APPROVAL_FORBIDDEN',
      });
    }

    const prevStatus = article.status;
    if (dto.decision === 'CHANGES_REQUESTED') {
      article.status = 'CHANGES_REQUESTED';
      article.editorialFeedback = dto.comment || dto.reason || 'Revisions requested by editor.';
    } else if (dto.decision === 'APPROVED') {
      article.status = 'APPROVED';
      article.editorialFeedback = dto.comment || 'Approved for publishing.';
    } else if (dto.decision === 'REJECTED') {
      if (!dto.reason && !dto.comment) {
        throw new BadRequestException('Rejection reason is required');
      }
      article.status = 'REJECTED';
      article.rejectionReason = dto.reason || dto.comment;
    }
    article.lastReviewedBy = user.userId;
    await article.save();

    await this.reviewModel.create({
      articleId: article.id,
      reviewerId: user.userId,
      reviewerName: user.email,
      reviewerRole: user.role,
      decision: dto.decision,
      comment: dto.comment || dto.reason || '',
      reason: dto.reason,
    });

    const eventMap: Record<string, DomainEventName | undefined> = {
      CHANGES_REQUESTED: DomainEventName.BLOG_ARTICLE_CHANGES_REQUESTED,
      APPROVED: DomainEventName.BLOG_ARTICLE_APPROVED,
      REJECTED: DomainEventName.BLOG_ARTICLE_REJECTED,
    };
    const ev = eventMap[dto.decision];
    if (ev) {
      await this.auditNotify.dispatchSupportNotification(ev, {
        userId: article.authorUserId,
        articleId: article.id,
        title: article.title,
        reason: dto.reason || dto.comment,
      });
    }

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: `BLOG_ARTICLE_${dto.decision}`,
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      beforeData: { status: prevStatus },
      afterData: { status: article.status },
      reason: dto.reason || dto.comment,
      ipAddress,
    });

    return article.toObject();
  }

  async publishOrScheduleArticle(
    user: RequestUserContext,
    articleId: string,
    dto: ScheduleOrPublishArticleDto,
    ipAddress = '',
  ) {
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');

    const isSchedule = Boolean(dto.scheduledPublishAt);
    if (isSchedule) {
      const canScheduleOwn =
        article.authorUserId === user.userId &&
        hasEffectivePermission(user, Permission.BLOG_ARTICLE_SCHEDULE_OWN);
      if (!canScheduleOwn) {
        assertBlogPermission(
          user,
          Permission.BLOG_ARTICLE_PUBLISH,
          Permission.BLOG_REVIEW_PUBLISH_APPROVED,
        );
      }
    } else {
      assertBlogPermission(
        user,
        Permission.BLOG_ARTICLE_PUBLISH,
        Permission.BLOG_REVIEW_PUBLISH_APPROVED,
      );
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      !['APPROVED', 'SCHEDULED', 'UNPUBLISHED'].includes(article.status)
    ) {
      throw new BadRequestException(
        `Article must be APPROVED before publishing (current status: ${article.status})`,
      );
    }

    const prevStatus = article.status;
    if (isSchedule) {
      const schedDate = new Date(dto.scheduledPublishAt!);
      if (Number.isNaN(schedDate.getTime()) || schedDate <= new Date()) {
        throw new BadRequestException('Scheduled publication time must be a valid future timestamp');
      }
      article.status = 'SCHEDULED';
      article.scheduledPublishAt = schedDate;
    } else {
      article.status = 'PUBLISHED';
      article.publishedAt = article.publishedAt || new Date();
      article.scheduledPublishAt = null;
      article.lastPublishedBy = user.userId;
      await this.categoryModel.updateOne({ slug: article.categorySlug }, { $inc: { articleCount: 1 } });
    }
    await article.save();

    await this.reviewModel.create({
      articleId: article.id,
      reviewerId: user.userId,
      reviewerName: user.email,
      reviewerRole: user.role,
      decision: isSchedule ? 'COMMENT' : 'PUBLISHED',
      comment:
        dto.comment ||
        (isSchedule
          ? `Scheduled for ${article.scheduledPublishAt?.toISOString()}`
          : 'Published live to Shopixo Blog'),
    });

    await this.auditNotify.dispatchSupportNotification(
      isSchedule ? DomainEventName.BLOG_ARTICLE_SCHEDULED : DomainEventName.BLOG_ARTICLE_PUBLISHED,
      {
        userId: article.authorUserId,
        articleId: article.id,
        title: article.title,
        slug: article.slug,
      },
    );

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: isSchedule ? 'BLOG_ARTICLE_SCHEDULED' : 'BLOG_ARTICLE_PUBLISHED',
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      beforeData: { status: prevStatus },
      afterData: {
        status: article.status,
        publishedAt: article.publishedAt,
        scheduledPublishAt: article.scheduledPublishAt,
      },
      ipAddress,
    });

    return article.toObject();
  }

  async changeArticleLifecycle(
    user: RequestUserContext,
    articleId: string,
    targetStatus: 'UNPUBLISHED' | 'ARCHIVED',
    ipAddress = '',
  ) {
    assertBlogPermission(
      user,
      targetStatus === 'UNPUBLISHED'
        ? Permission.BLOG_ARTICLE_UNPUBLISH
        : Permission.BLOG_ARTICLE_ARCHIVE,
    );
    const article = await this.articleModel.findById(articleId);
    if (!article) throw new NotFoundException('Article not found');

    const prevStatus = article.status;
    article.status = targetStatus;
    await article.save();

    if (prevStatus === 'PUBLISHED') {
      await this.categoryModel.updateOne(
        { slug: article.categorySlug, articleCount: { $gt: 0 } },
        { $inc: { articleCount: -1 } },
      );
    }

    await this.adminService.recordLog({
      actorId: user.userId,
      actorRole: user.role,
      action: `BLOG_ARTICLE_${targetStatus}`,
      targetType: 'BLOG_ARTICLE',
      targetId: article.id,
      articleId: article.id,
      beforeData: { status: prevStatus },
      afterData: { status: targetStatus },
      ipAddress,
    });
    return article.toObject();
  }

  async listMediaLibrary(user: RequestUserContext) {
    assertBlogPermission(
      user,
      Permission.BLOG_MEDIA_UPLOAD,
      Permission.BLOG_ARTICLE_EDIT_OWN,
      Permission.BLOG_ARTICLE_EDIT_ASSIGNED,
    );
    const canSeeAll =
      user.role === UserRole.SUPER_ADMIN ||
      hasEffectivePermission(user, Permission.BLOG_ANALYTICS_TEAM);
    const filter = canSeeAll ? {} : { uploaderUserId: user.userId };
    return this.mediaModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  }

  async saveMediaAsset(user: RequestUserContext, dto: SaveBlogMediaDto) {
    assertBlogPermission(user, Permission.BLOG_MEDIA_UPLOAD);
    const cleanUrl = validateSafeImageUrl(dto.url);
    if (!cleanUrl) throw new BadRequestException('Image URL is required');
    return this.mediaModel.create({
      uploaderUserId: user.userId,
      url: cleanUrl,
      publicId: dto.publicId,
      altText: dto.altText?.trim() || '',
      caption: dto.caption?.trim() || '',
      mimeType: dto.mimeType || 'image/jpeg',
      sizeBytes: dto.sizeBytes || 0,
    });
  }

  // ==================== STRICT PUBLIC BLOG (PUBLISHED ONLY) ====================

  async listPublicArticles(query: {
    search?: string;
    categorySlug?: string;
    tag?: string;
    page?: number;
    limit?: number;
  }) {
    // STRICT SECURITY: NEVER return DRAFT, PENDING_REVIEW, REJECTED, SCHEDULED, UNPUBLISHED or ARCHIVED
    const filter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (query.categorySlug?.trim()) filter.categorySlug = query.categorySlug.trim().toLowerCase();
    if (query.tag?.trim()) filter.tags = query.tag.trim().toLowerCase();
    if (query.search?.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [
        { title: rx },
        { shortDescription: rx },
        { categoryName: rx },
        { tags: rx },
      ];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(40, Math.max(1, Number(query.limit || 12)));

    const [items, total, categories, tags] = await Promise.all([
      this.articleModel
        .find(filter)
        .select('-editorialFeedback -rejectionReason')
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.articleModel.countDocuments(filter),
      this.categoryModel.find({ isActive: true }).sort({ name: 1 }).lean(),
      this.tagModel.find().sort({ usageCount: -1 }).limit(24).lean(),
    ]);

    return { items, total, page, limit, categories, tags };
  }

  async getPublicArticleBySlug(slug: string) {
    const cleanSlug = slug.trim().toLowerCase();
    const article = await this.articleModel
      .findOneAndUpdate(
        { slug: cleanSlug, status: 'PUBLISHED' },
        { $inc: { viewCount: 1, uniqueReaderCount: 1 } },
        { new: true },
      )
      .select('-editorialFeedback -rejectionReason')
      .lean();
    if (!article) {
      throw new NotFoundException('Published blog article not found');
    }

    const today = new Date().toISOString().slice(0, 10);
    await this.analyticsModel
      .updateOne(
        { articleId: String(article._id), date: today },
        { $inc: { views: 1, readers: 1 } },
        { upsert: true },
      )
      .catch(() => undefined);

    const [authorProfile, relatedArticles] = await Promise.all([
      this.bloggerModel
        .findOne({ userId: article.authorUserId })
        .select('fullName username profileImage bio bloggerRole -_id')
        .lean(),
      this.articleModel
        .find({
          status: 'PUBLISHED',
          categorySlug: article.categorySlug,
          _id: { $ne: article._id },
        })
        .select('title slug shortDescription featuredImage categoryName categorySlug estimatedReadingTimeMinutes publishedAt authorName')
        .sort({ publishedAt: -1 })
        .limit(4)
        .lean(),
    ]);

    return {
      article,
      author: authorProfile || { fullName: article.authorName },
      relatedArticles,
    };
  }

  async trackPublicShare(slug: string) {
    const article = await this.articleModel.findOneAndUpdate(
      { slug: slug.trim().toLowerCase(), status: 'PUBLISHED' },
      { $inc: { shareCount: 1 } },
      { new: true },
    );
    if (!article) throw new NotFoundException('Published article not found');
    const today = new Date().toISOString().slice(0, 10);
    await this.analyticsModel.updateOne(
      { articleId: article.id, date: today },
      { $inc: { shares: 1 } },
      { upsert: true },
    );
    return { shared: true, shareCount: article.shareCount };
  }

  async getPublicSitemapEntries() {
    const [articles, categories] = await Promise.all([
      this.articleModel
        .find({ status: 'PUBLISHED' })
        .select('slug categorySlug publishedAt updatedAt')
        .sort({ publishedAt: -1 })
        .limit(2000)
        .lean(),
      this.categoryModel.find({ isActive: true }).select('slug updatedAt').lean(),
    ]);
    return { articles, categories };
  }
}
