import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type BloggerProfileDocument = HydratedDocument<BloggerProfile>;

@Schema({ collection: 'bloggers', timestamps: true })
export class BloggerProfile {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  bloggerId!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ trim: true })
  mobileNumber?: string;

  @Prop()
  profileImage?: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  username!: string;

  @Prop({
    enum: ['BLOGGER', 'SENIOR_BLOGGER', 'CONTENT_EDITOR', 'BLOG_MANAGER'],
    default: 'BLOGGER',
  })
  bloggerRole!: string;

  @Prop({ type: [String], default: [] })
  assignedCategories!: string[];

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({
    enum: ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'ARCHIVED'],
    default: 'PENDING_ACTIVATION',
    index: true,
  })
  accountStatus!: string;

  @Prop({ index: true })
  editorId?: string;

  @Prop({ type: Date })
  joiningDate?: Date;

  @Prop()
  internalNotes?: string;

  @Prop()
  bio?: string;

  @Prop({ default: 'system' })
  createdBy!: string;

  @Prop({ default: 'system' })
  updatedBy!: string;

  @Prop({ type: Date, default: null })
  archivedAt?: Date | null;
}

export const BloggerProfileSchema = SchemaFactory.createForClass(BloggerProfile);

export type BloggerRoleTemplateDocument = HydratedDocument<BloggerRoleTemplate>;

@Schema({ collection: 'blogger_roles', timestamps: true })
export class BloggerRoleTemplate {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ default: true })
  isSystem!: boolean;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: 'system' })
  updatedBy!: string;
}

export const BloggerRoleTemplateSchema = SchemaFactory.createForClass(BloggerRoleTemplate);

export type BlogCategoryDocument = HydratedDocument<BlogCategory>;

@Schema({ collection: 'blog_categories', timestamps: true })
export class BlogCategory {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop()
  coverImage?: string;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: 0 })
  articleCount!: number;

  @Prop({ default: 'system' })
  createdBy!: string;
}

export const BlogCategorySchema = SchemaFactory.createForClass(BlogCategory);

export type BlogTagDocument = HydratedDocument<BlogTag>;

@Schema({ collection: 'blog_tags', timestamps: true })
export class BlogTag {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: 0 })
  usageCount!: number;
}

export const BlogTagSchema = SchemaFactory.createForClass(BlogTag);

export type BlogArticleDocument = HydratedDocument<BlogArticle>;

@Schema({ collection: 'blog_articles', timestamps: true })
export class BlogArticle {
  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ default: '' })
  shortDescription!: string;

  @Prop({ default: '' })
  contentHtml!: string;

  @Prop()
  featuredImage?: string;

  @Prop({ type: [String], default: [] })
  galleryImages!: string[];

  @Prop({ required: true, lowercase: true, trim: true, index: true })
  categorySlug!: string;

  @Prop({ required: true, trim: true })
  categoryName!: string;

  @Prop({ type: [String], default: [], index: true })
  tags!: string[];

  @Prop({ required: true, index: true })
  authorUserId!: string;

  @Prop()
  authorBloggerId?: string;

  @Prop({ required: true })
  authorName!: string;

  @Prop()
  authorAvatar?: string;

  @Prop({ index: true })
  assignedEditorId?: string;

  @Prop()
  seoTitle?: string;

  @Prop()
  seoDescription?: string;

  @Prop()
  canonicalUrl?: string;

  @Prop()
  ogImage?: string;

  @Prop({ default: 1 })
  estimatedReadingTimeMinutes!: number;

  @Prop({
    enum: [
      'DRAFT',
      'PENDING_REVIEW',
      'CHANGES_REQUESTED',
      'APPROVED',
      'REJECTED',
      'SCHEDULED',
      'PUBLISHED',
      'UNPUBLISHED',
      'ARCHIVED',
    ],
    default: 'DRAFT',
    index: true,
  })
  status!: string;

  @Prop()
  rejectionReason?: string;

  @Prop()
  editorialFeedback?: string;

  @Prop({ type: Date, default: null })
  scheduledPublishAt?: Date | null;

  @Prop({ type: Date, default: null, index: true })
  publishedAt?: Date | null;

  @Prop({ type: Date, default: null })
  lastSavedAt?: Date | null;

  @Prop({ default: 1 })
  revisionNumber!: number;

  @Prop({ default: 0 })
  viewCount!: number;

  @Prop({ default: 0 })
  uniqueReaderCount!: number;

  @Prop({ default: 0 })
  shareCount!: number;

  @Prop()
  lastReviewedBy?: string;

  @Prop()
  lastPublishedBy?: string;
}

export const BlogArticleSchema = SchemaFactory.createForClass(BlogArticle);
BlogArticleSchema.index({ status: 1, publishedAt: -1 });
BlogArticleSchema.index({ categorySlug: 1, status: 1, publishedAt: -1 });

export type BlogArticleRevisionDocument = HydratedDocument<BlogArticleRevision>;

@Schema({ collection: 'blog_article_revisions', timestamps: true })
export class BlogArticleRevision {
  @Prop({ required: true, index: true })
  articleId!: string;

  @Prop({ required: true })
  revisionNumber!: number;

  @Prop({ required: true })
  title!: string;

  @Prop({ default: '' })
  shortDescription!: string;

  @Prop({ default: '' })
  contentHtml!: string;

  @Prop()
  featuredImage?: string;

  @Prop()
  categorySlug?: string;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop()
  seoTitle?: string;

  @Prop()
  seoDescription?: string;

  @Prop({ required: true })
  editedBy!: string;

  @Prop({ required: true })
  editedByName!: string;

  @Prop()
  changeSummary?: string;
}

export const BlogArticleRevisionSchema = SchemaFactory.createForClass(BlogArticleRevision);

export type BlogArticleReviewDocument = HydratedDocument<BlogArticleReview>;

@Schema({ collection: 'blog_article_reviews', timestamps: true })
export class BlogArticleReview {
  @Prop({ required: true, index: true })
  articleId!: string;

  @Prop({ required: true })
  reviewerId!: string;

  @Prop({ required: true })
  reviewerName!: string;

  @Prop({ required: true })
  reviewerRole!: string;

  @Prop({
    enum: ['COMMENT', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'PUBLISHED', 'UNPUBLISHED'],
    required: true,
  })
  decision!: string;

  @Prop({ default: '' })
  comment!: string;

  @Prop()
  reason?: string;
}

export const BlogArticleReviewSchema = SchemaFactory.createForClass(BlogArticleReview);

export type BlogArticleAssignmentDocument = HydratedDocument<BlogArticleAssignment>;

@Schema({ collection: 'blog_article_assignments', timestamps: true })
export class BlogArticleAssignment {
  @Prop({ required: true, index: true })
  articleId!: string;

  @Prop({ required: true, index: true })
  bloggerUserId!: string;

  @Prop()
  editorUserId?: string;

  @Prop({ required: true })
  assignedBy!: string;

  @Prop()
  note?: string;

  @Prop({ type: Date, default: null })
  dueDate?: Date | null;
}

export const BlogArticleAssignmentSchema = SchemaFactory.createForClass(BlogArticleAssignment);

export type BlogArticleAnalyticsDocument = HydratedDocument<BlogArticleAnalytics>;

@Schema({ collection: 'blog_article_analytics', timestamps: true })
export class BlogArticleAnalytics {
  @Prop({ required: true, index: true })
  articleId!: string;

  @Prop({ required: true })
  date!: string;

  @Prop({ default: 0 })
  views!: number;

  @Prop({ default: 0 })
  readers!: number;

  @Prop({ default: 0 })
  shares!: number;

  @Prop({ default: 0 })
  totalReadSeconds!: number;
}

export const BlogArticleAnalyticsSchema = SchemaFactory.createForClass(BlogArticleAnalytics);
BlogArticleAnalyticsSchema.index({ articleId: 1, date: 1 }, { unique: true });

export type BlogMediaAssetDocument = HydratedDocument<BlogMediaAsset>;

@Schema({ collection: 'blog_media_library', timestamps: true })
export class BlogMediaAsset {
  @Prop({ required: true, index: true })
  uploaderUserId!: string;

  @Prop({ required: true })
  url!: string;

  @Prop()
  publicId?: string;

  @Prop({ default: '' })
  altText!: string;

  @Prop({ default: '' })
  caption!: string;

  @Prop({ default: 'image/jpeg' })
  mimeType!: string;

  @Prop({ default: 0 })
  sizeBytes!: number;
}

export const BlogMediaAssetSchema = SchemaFactory.createForClass(BlogMediaAsset);

export type BloggerActivityLogDocument = HydratedDocument<BloggerActivityLog>;

@Schema({ collection: 'blogger_activity_logs', timestamps: true })
export class BloggerActivityLog {
  @Prop({ required: true, index: true })
  actorId!: string;

  @Prop({ required: true })
  actorRole!: string;

  @Prop({ required: true, index: true })
  action!: string;

  @Prop({ required: true })
  targetType!: string;

  @Prop({ required: true, index: true })
  targetId!: string;

  @Prop({ index: true })
  articleId?: string;

  @Prop({ type: Object, default: null })
  beforeData?: Record<string, unknown> | null;

  @Prop({ type: Object, default: null })
  afterData?: Record<string, unknown> | null;

  @Prop()
  reason?: string;

  @Prop()
  ipAddress?: string;
}

export const BloggerActivityLogSchema = SchemaFactory.createForClass(BloggerActivityLog);
BloggerActivityLogSchema.index({ createdAt: -1 });
