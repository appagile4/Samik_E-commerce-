import { sellerApi } from './sellerApi';

export interface BloggerProfileItem {
  _id: string;
  userId: string;
  bloggerId: string;
  fullName: string;
  email: string;
  mobileNumber?: string;
  profileImage?: string;
  username: string;
  bloggerRole: 'BLOGGER' | 'SENIOR_BLOGGER' | 'CONTENT_EDITOR' | 'BLOG_MANAGER';
  assignedCategories: string[];
  permissions: string[];
  accountStatus: 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'ARCHIVED';
  editorId?: string;
  bio?: string;
  lastLoginAt?: string | null;
}

export interface BlogCategoryItem {
  _id: string;
  slug: string;
  name: string;
  description: string;
  coverImage?: string;
  isActive: boolean;
  articleCount: number;
}

export interface BlogArticleItem {
  _id: string;
  title: string;
  slug: string;
  shortDescription: string;
  contentHtml: string;
  featuredImage?: string;
  galleryImages?: string[];
  categorySlug: string;
  categoryName: string;
  tags: string[];
  authorUserId: string;
  authorBloggerId?: string;
  authorName: string;
  authorAvatar?: string;
  assignedEditorId?: string;
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  ogImage?: string;
  estimatedReadingTimeMinutes: number;
  status:
    | 'DRAFT'
    | 'PENDING_REVIEW'
    | 'CHANGES_REQUESTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'SCHEDULED'
    | 'PUBLISHED'
    | 'UNPUBLISHED'
    | 'ARCHIVED';
  rejectionReason?: string;
  editorialFeedback?: string;
  scheduledPublishAt?: string | null;
  publishedAt?: string | null;
  revisionNumber: number;
  viewCount: number;
  uniqueReaderCount: number;
  shareCount: number;
  createdAt?: string;
  updatedAt?: string;
}

const enhanced = sellerApi.enhanceEndpoints({
  addTagTypes: [
    'BlogOverview',
    'BloggersList',
    'BlogArticles',
    'BlogMeta',
    'BlogMedia',
    'BlogLogs',
  ],
});

export const blogApi = enhanced.injectEndpoints({
  endpoints: (builder) => ({
    // Public Blog
    getPublicBlogArticles: builder.query<
      {
        items: BlogArticleItem[];
        total: number;
        page: number;
        limit: number;
        categories: BlogCategoryItem[];
        tags: Array<{ slug: string; name: string; usageCount: number }>;
      },
      { search?: string; category?: string; tag?: string; page?: number; limit?: number } | void
    >({
      query: (q) => {
        const sp = new URLSearchParams();
        if (q?.search) sp.set('search', q.search);
        if (q?.category) sp.set('category', q.category);
        if (q?.tag) sp.set('tag', q.tag);
        if (q?.page) sp.set('page', String(q.page));
        if (q?.limit) sp.set('limit', String(q.limit));
        return `/blog/public/articles?${sp.toString()}`;
      },
    }),
    getPublicBlogArticle: builder.query<
      {
        article: BlogArticleItem;
        author: { fullName: string; username?: string; profileImage?: string; bio?: string; bloggerRole?: string };
        relatedArticles: BlogArticleItem[];
      },
      string
    >({
      query: (slug) => `/blog/public/articles/${encodeURIComponent(slug)}`,
    }),
    trackBlogShare: builder.mutation<{ shared: boolean; shareCount: number }, string>({
      query: (slug) => ({
        url: `/blog/public/articles/${encodeURIComponent(slug)}/share`,
        method: 'POST',
      }),
    }),

    // Blogger & Editor Workspace
    getBlogWorkspaceOverview: builder.query<Record<string, unknown>, void>({
      query: () => '/blog/workspace/overview',
      providesTags: ['BlogOverview'],
    }),
    getBlogWorkspaceCategories: builder.query<BlogCategoryItem[], void>({
      query: () => '/blog/workspace/categories',
      providesTags: ['BlogMeta'],
    }),
    getBlogWorkspaceArticles: builder.query<
      { items: BlogArticleItem[]; total: number; page: number; limit: number },
      { view?: string; search?: string; categorySlug?: string; page?: number } | void
    >({
      query: (q) => {
        const sp = new URLSearchParams();
        if (q?.view) sp.set('view', q.view);
        if (q?.search) sp.set('search', q.search);
        if (q?.categorySlug) sp.set('categorySlug', q.categorySlug);
        if (q?.page) sp.set('page', String(q.page));
        return `/blog/workspace/articles?${sp.toString()}`;
      },
      providesTags: ['BlogArticles'],
    }),
    getBlogWorkspaceArticleDetail: builder.query<
      {
        article: BlogArticleItem;
        revisions: Array<Record<string, unknown>>;
        reviews: Array<Record<string, unknown>>;
      },
      string
    >({
      query: (articleId) => `/blog/workspace/articles/${articleId}`,
      providesTags: ['BlogArticles'],
    }),
    createBlogArticle: builder.mutation<BlogArticleItem, Record<string, unknown>>({
      query: (body) => ({ url: '/blog/workspace/articles', method: 'POST', body }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogLogs'],
    }),
    updateBlogArticle: builder.mutation<
      BlogArticleItem,
      { articleId: string; body: Record<string, unknown> }
    >({
      query: ({ articleId, body }) => ({
        url: `/blog/workspace/articles/${articleId}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogLogs'],
    }),
    deleteBlogDraft: builder.mutation<unknown, string>({
      query: (articleId) => ({ url: `/blog/workspace/articles/${articleId}`, method: 'DELETE' }),
      invalidatesTags: ['BlogArticles', 'BlogOverview'],
    }),
    submitBlogArticle: builder.mutation<BlogArticleItem, string>({
      query: (articleId) => ({
        url: `/blog/workspace/articles/${articleId}/submit`,
        method: 'POST',
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogLogs'],
    }),
    reviewBlogArticle: builder.mutation<
      BlogArticleItem,
      {
        articleId: string;
        decision: 'COMMENT' | 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED';
        comment?: string;
        reason?: string;
      }
    >({
      query: ({ articleId, ...body }) => ({
        url: `/blog/workspace/articles/${articleId}/review`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogLogs'],
    }),
    publishBlogArticle: builder.mutation<
      BlogArticleItem,
      { articleId: string; scheduledPublishAt?: string; comment?: string }
    >({
      query: ({ articleId, ...body }) => ({
        url: `/blog/workspace/articles/${articleId}/publish`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogMeta', 'BlogLogs'],
    }),
    unpublishBlogArticle: builder.mutation<BlogArticleItem, string>({
      query: (articleId) => ({
        url: `/blog/workspace/articles/${articleId}/unpublish`,
        method: 'POST',
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogMeta', 'BlogLogs'],
    }),
    archiveBlogArticle: builder.mutation<BlogArticleItem, string>({
      query: (articleId) => ({
        url: `/blog/workspace/articles/${articleId}/archive`,
        method: 'POST',
      }),
      invalidatesTags: ['BlogArticles', 'BlogOverview', 'BlogLogs'],
    }),
    signBlogUpload: builder.mutation<
      {
        cloudName: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
        type: string;
      },
      { mimeType?: string; sizeBytes?: number } | void
    >({
      query: (body) => ({
        url: '/blog/workspace/media/signed-upload',
        method: 'POST',
        body: body || {},
      }),
    }),
    getBlogMediaLibrary: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/blog/workspace/media',
      providesTags: ['BlogMedia'],
    }),
    saveBlogMediaAsset: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/blog/workspace/media', method: 'POST', body }),
      invalidatesTags: ['BlogMedia'],
    }),

    // Super Admin Blogger Console
    getAdminBlogOverview: builder.query<Record<string, unknown>, void>({
      query: () => '/blog/admin/overview',
      providesTags: ['BlogOverview'],
    }),
    getAdminBloggers: builder.query<
      BloggerProfileItem[],
      { role?: string; status?: string; search?: string } | void
    >({
      query: (q) => {
        const sp = new URLSearchParams();
        if (q?.role) sp.set('role', q.role);
        if (q?.status) sp.set('status', q.status);
        if (q?.search) sp.set('search', q.search);
        return `/blog/admin/bloggers?${sp.toString()}`;
      },
      providesTags: ['BloggersList'],
    }),
    createAdminBlogger: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/blog/admin/bloggers', method: 'POST', body }),
      invalidatesTags: ['BloggersList', 'BlogOverview', 'BlogLogs'],
    }),
    updateAdminBlogger: builder.mutation<unknown, { userId: string; body: Record<string, unknown> }>({
      query: ({ userId, body }) => ({
        url: `/blog/admin/bloggers/${userId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['BloggersList', 'BlogOverview', 'BlogLogs'],
    }),
    resendBloggerInvite: builder.mutation<unknown, string>({
      query: (userId) => ({ url: `/blog/admin/bloggers/${userId}/resend-invite`, method: 'POST' }),
      invalidatesTags: ['BloggersList', 'BlogLogs'],
    }),
    getAdminBloggerRoles: builder.query<
      Array<{ _id: string; code: string; name: string; description: string; permissions: string[]; isActive: boolean }>,
      void
    >({
      query: () => '/blog/admin/roles',
      providesTags: ['BlogMeta'],
    }),
    upsertAdminBloggerRole: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/blog/admin/roles', method: 'PUT', body }),
      invalidatesTags: ['BlogMeta', 'BlogLogs'],
    }),
    getAdminBlogPermissions: builder.query<
      Array<{ key: string; label: string; group: string; description: string }>,
      void
    >({
      query: () => '/blog/admin/permissions',
      providesTags: ['BlogMeta'],
    }),
    getAdminBlogCategories: builder.query<BlogCategoryItem[], void>({
      query: () => '/blog/admin/categories',
      providesTags: ['BlogMeta'],
    }),
    upsertAdminBlogCategory: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/blog/admin/categories', method: 'PUT', body }),
      invalidatesTags: ['BlogMeta', 'BlogLogs'],
    }),
    getAdminBlogArticles: builder.query<
      { items: BlogArticleItem[]; total: number; page: number; limit: number },
      { status?: string; categorySlug?: string; authorUserId?: string; search?: string; page?: number } | void
    >({
      query: (q) => {
        const sp = new URLSearchParams();
        if (q?.status) sp.set('status', q.status);
        if (q?.categorySlug) sp.set('categorySlug', q.categorySlug);
        if (q?.authorUserId) sp.set('authorUserId', q.authorUserId);
        if (q?.search) sp.set('search', q.search);
        if (q?.page) sp.set('page', String(q.page));
        return `/blog/admin/articles?${sp.toString()}`;
      },
      providesTags: ['BlogArticles'],
    }),
    getAdminArticleRevisions: builder.query<Array<Record<string, unknown>>, string>({
      query: (articleId) => `/blog/admin/articles/${articleId}/revisions`,
    }),
    assignAdminArticle: builder.mutation<
      unknown,
      { articleId: string; bloggerUserId?: string; editorUserId?: string; note?: string; dueDate?: string }
    >({
      query: ({ articleId, ...body }) => ({
        url: `/blog/admin/articles/${articleId}/assign`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['BlogArticles', 'BlogLogs'],
    }),
    getAdminBlogLogs: builder.query<Array<Record<string, unknown>>, { limit?: number } | void>({
      query: (q) => `/blog/admin/activity-logs?limit=${q?.limit ?? 80}`,
      providesTags: ['BlogLogs'],
    }),
  }),
});

export const {
  useGetPublicBlogArticlesQuery,
  useGetPublicBlogArticleQuery,
  useTrackBlogShareMutation,
  useGetBlogWorkspaceOverviewQuery,
  useGetBlogWorkspaceCategoriesQuery,
  useGetBlogWorkspaceArticlesQuery,
  useGetBlogWorkspaceArticleDetailQuery,
  useCreateBlogArticleMutation,
  useUpdateBlogArticleMutation,
  useDeleteBlogDraftMutation,
  useSubmitBlogArticleMutation,
  useReviewBlogArticleMutation,
  usePublishBlogArticleMutation,
  useUnpublishBlogArticleMutation,
  useArchiveBlogArticleMutation,
  useSignBlogUploadMutation,
  useGetBlogMediaLibraryQuery,
  useSaveBlogMediaAssetMutation,
  useGetAdminBlogOverviewQuery,
  useGetAdminBloggersQuery,
  useCreateAdminBloggerMutation,
  useUpdateAdminBloggerMutation,
  useResendBloggerInviteMutation,
  useGetAdminBloggerRolesQuery,
  useUpsertAdminBloggerRoleMutation,
  useGetAdminBlogPermissionsQuery,
  useGetAdminBlogCategoriesQuery,
  useUpsertAdminBlogCategoryMutation,
  useGetAdminBlogArticlesQuery,
  useGetAdminArticleRevisionsQuery,
  useAssignAdminArticleMutation,
  useGetAdminBlogLogsQuery,
} = blogApi;
