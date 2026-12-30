import {
  Body,
  Controller,
  Delete,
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
import { RequestUserContext, UserRole } from '@app/common';
import {
  AdminCreateBloggerDto,
  AdminUpdateBloggerDto,
  AssignArticleDto,
  ReviewArticleDecisionDto,
  SaveArticleDto,
  SaveBlogMediaDto,
  ScheduleOrPublishArticleDto,
  UpsertBlogCategoryDto,
  UpsertBloggerRoleDto,
} from './blog.dto';
import { BlogAdminService } from './blog-admin.service';
import { BlogWorkspaceService } from './blog-workspace.service';

@ApiTags('Blogger Management & Public Blog')
@Controller('blog')
export class BlogController {
  constructor(
    private readonly adminService: BlogAdminService,
    private readonly workspaceService: BlogWorkspaceService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // ==================== PUBLIC SHOPIXO BLOG (PUBLISHED ONLY) ====================

  @Public()
  @Get('public/articles')
  @ApiOperation({ summary: 'Public Blog: list PUBLISHED articles, categories & tags only' })
  listPublicArticles(
    @Query('search') search?: string,
    @Query('category') categorySlug?: string,
    @Query('tag') tag?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.workspaceService.listPublicArticles({ search, categorySlug, tag, page, limit });
  }

  @Public()
  @Get('public/articles/:slug')
  @ApiOperation({ summary: 'Public Blog: read PUBLISHED article by slug with related stories' })
  getPublicArticle(@Param('slug') slug: string) {
    return this.workspaceService.getPublicArticleBySlug(slug);
  }

  @Public()
  @Post('public/articles/:slug/share')
  @ApiOperation({ summary: 'Public Blog: increment share metric for published article' })
  sharePublicArticle(@Param('slug') slug: string) {
    return this.workspaceService.trackPublicShare(slug);
  }

  @Public()
  @Get('public/categories')
  @ApiOperation({ summary: 'Public Blog: list active public blog categories' })
  publicCategories() {
    return this.adminService.listCategories(false);
  }

  @Public()
  @Get('public/sitemap')
  @ApiOperation({ summary: 'Public Blog: slugs and update timestamps for sitemap.xml' })
  publicSitemap() {
    return this.workspaceService.getPublicSitemapEntries();
  }

  // ==================== BLOGGER WORKSPACE (/blogger/dashboard) ====================

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Get('workspace/overview')
  @ApiOperation({ summary: 'Blogger / Editor workspace overview statistics and charts' })
  workspaceOverview(@CurrentUser() user: RequestUserContext) {
    return this.workspaceService.getWorkspaceOverview(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Get('workspace/categories')
  @ApiOperation({ summary: 'List blog categories visible inside workspace' })
  workspaceCategories() {
    return this.adminService.listCategories(false);
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Get('workspace/articles')
  @ApiOperation({ summary: 'List articles scoped to author ownership or editorial review permission' })
  workspaceListArticles(
    @CurrentUser() user: RequestUserContext,
    @Query('view')
    view?: 'MY' | 'DRAFTS' | 'SUBMITTED' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'SCHEDULED' | 'FEEDBACK' | 'ALL',
    @Query('search') search?: string,
    @Query('categorySlug') categorySlug?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.workspaceService.listWorkspaceArticles(user, {
      view,
      search,
      categorySlug,
      page,
      limit,
    });
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles')
  @ApiOperation({ summary: 'Create a new blog draft article (sanitized HTML + SEO)' })
  workspaceCreateArticle(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SaveArticleDto,
    @Req() req: Request,
  ) {
    return this.workspaceService.createArticle(user, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Get('workspace/articles/:articleId')
  @ApiOperation({ summary: 'Get article detail with revision history & editorial feedback' })
  workspaceGetArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
  ) {
    return this.workspaceService.getWorkspaceArticleDetail(user, articleId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Put('workspace/articles/:articleId')
  @ApiOperation({ summary: 'Save/autosave edits and record new article revision' })
  workspaceUpdateArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Body() dto: SaveArticleDto,
    @Req() req: Request,
  ) {
    return this.workspaceService.updateArticle(user, articleId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Delete('workspace/articles/:articleId')
  @ApiOperation({ summary: 'Delete own DRAFT article' })
  workspaceDeleteDraft(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Req() req: Request,
  ) {
    return this.workspaceService.deleteOwnDraft(user, articleId, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles/:articleId/submit')
  @ApiOperation({ summary: 'Submit draft/revised article into PENDING_REVIEW queue' })
  workspaceSubmitArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Req() req: Request,
  ) {
    return this.workspaceService.submitForReview(user, articleId, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles/:articleId/review')
  @ApiOperation({
    summary: 'Editor / Reviewer action: comment, request revisions, approve (no self-approval), or reject',
  })
  workspaceReviewArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Body() dto: ReviewArticleDecisionDto,
    @Req() req: Request,
  ) {
    return this.workspaceService.reviewArticle(user, articleId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles/:articleId/publish')
  @ApiOperation({ summary: 'Publish immediately or schedule approved article' })
  workspacePublishArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Body() dto: ScheduleOrPublishArticleDto,
    @Req() req: Request,
  ) {
    return this.workspaceService.publishOrScheduleArticle(user, articleId, dto, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles/:articleId/unpublish')
  @ApiOperation({ summary: 'Unpublish live article back offline' })
  workspaceUnpublishArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Req() req: Request,
  ) {
    return this.workspaceService.changeArticleLifecycle(user, articleId, 'UNPUBLISHED', req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/articles/:articleId/archive')
  @ApiOperation({ summary: 'Archive article cleanly' })
  workspaceArchiveArticle(
    @CurrentUser() user: RequestUserContext,
    @Param('articleId') articleId: string,
    @Req() req: Request,
  ) {
    return this.workspaceService.changeArticleLifecycle(user, articleId, 'ARCHIVED', req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/media/signed-upload')
  @ApiOperation({ summary: 'Generate backend-signed Cloudinary parameters for blog images' })
  workspaceMediaSign(
    @CurrentUser() user: RequestUserContext,
    @Body() body?: { mimeType?: string; sizeBytes?: number },
  ) {
    if (body?.mimeType && body?.sizeBytes) {
      this.cloudinary.validateUploadRequest(body.mimeType, body.sizeBytes, 'PUBLIC');
    }
    return this.cloudinary.createSignedUploadParams(`blog/${user.userId}`, 'PUBLIC');
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Get('workspace/media')
  @ApiOperation({ summary: 'List blog media library images' })
  workspaceListMedia(@CurrentUser() user: RequestUserContext) {
    return this.workspaceService.listMediaLibrary(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.BLOGGER, UserRole.SUPER_ADMIN)
  @Post('workspace/media')
  @ApiOperation({ summary: 'Register uploaded Cloudinary image in blog Media Library' })
  workspaceSaveMedia(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: SaveBlogMediaDto,
  ) {
    return this.workspaceService.saveMediaAsset(user, dto);
  }

  // ==================== SUPER ADMIN BLOGGER MANAGEMENT CONSOLE ====================

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/overview')
  @ApiOperation({ summary: 'Super Admin: complete Blogger & editorial performance monitoring' })
  adminOverview() {
    return this.adminService.getAdminBlogOverview();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/bloggers')
  @ApiOperation({ summary: 'Super Admin: list all blogger accounts & activation state' })
  adminListBloggers(
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.adminService.listBloggers({ role, status, search });
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/bloggers')
  @ApiOperation({ summary: 'Super Admin: create blogger account & send expiring activation invite' })
  adminCreateBlogger(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: AdminCreateBloggerDto,
    @Req() req: Request,
  ) {
    return this.adminService.createBlogger(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/bloggers/:userId')
  @ApiOperation({ summary: 'Super Admin: edit blogger role, permissions, categories or status' })
  adminUpdateBlogger(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Body() dto: AdminUpdateBloggerDto,
    @Req() req: Request,
  ) {
    return this.adminService.updateBlogger(userId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/bloggers/:userId/resend-invite')
  @ApiOperation({ summary: 'Super Admin: resend blogger activation invite' })
  adminResendInvite(
    @CurrentUser() actor: RequestUserContext,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.adminService.resendBloggerInvite(userId, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/roles')
  @ApiOperation({ summary: 'Super Admin: list Blogger role templates' })
  adminListRoles() {
    return this.adminService.listRoles();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/roles')
  @ApiOperation({ summary: 'Super Admin: configure Blogger role permissions template' })
  adminUpsertRole(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertBloggerRoleDto,
    @Req() req: Request,
  ) {
    return this.adminService.upsertRole(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/permissions')
  @ApiOperation({ summary: 'Super Admin: list granular Blogger permissions catalog' })
  adminPermissionsCatalog() {
    return this.adminService.listPermissionsCatalog();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/categories')
  @ApiOperation({ summary: 'Super Admin: list all blog categories' })
  adminListCategories() {
    return this.adminService.listCategories(true);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Put('admin/categories')
  @ApiOperation({ summary: 'Super Admin: create/update blog category' })
  adminUpsertCategory(
    @CurrentUser() actor: RequestUserContext,
    @Body() dto: UpsertBlogCategoryDto,
    @Req() req: Request,
  ) {
    return this.adminService.upsertCategory(dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/articles')
  @ApiOperation({ summary: 'Super Admin: monitor all drafts, pending, approved, published & rejected articles' })
  adminListArticles(
    @Query('status') status?: string,
    @Query('categorySlug') categorySlug?: string,
    @Query('authorUserId') authorUserId?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.listAllArticlesAdmin({
      status,
      categorySlug,
      authorUserId,
      search,
      page,
      limit,
    });
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/articles/export/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Super Admin: export blog content performance CSV' })
  adminExportCsv() {
    return this.adminService.exportArticlesCsv();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/articles/:articleId/revisions')
  @ApiOperation({ summary: 'Super Admin: inspect full revision trail for any article' })
  adminArticleRevisions(@Param('articleId') articleId: string) {
    return this.adminService.getArticleRevisionsAdmin(articleId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('admin/articles/:articleId/assign')
  @ApiOperation({ summary: 'Super Admin: assign article to blogger or editor' })
  adminAssignArticle(
    @CurrentUser() actor: RequestUserContext,
    @Param('articleId') articleId: string,
    @Body() dto: AssignArticleDto,
    @Req() req: Request,
  ) {
    return this.adminService.assignArticleToStaff(articleId, dto, actor, req.ip || '');
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/activity-logs')
  @ApiOperation({ summary: 'Super Admin: immutable append-only blogger activity logs' })
  adminActivityLogs(
    @Query('actorId') actorId?: string,
    @Query('articleId') articleId?: string,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.listActivityLogs({ actorId, articleId, limit });
  }
}
