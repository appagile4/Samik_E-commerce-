'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  CheckCircle2,
  Code,
  Eye,
  Heading2,
  Heading3,
  History,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Monitor,
  Quote,
  Save,
  Send,
  Smartphone,
  Table2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import {
  useCreateBlogArticleMutation,
  useDeleteBlogDraftMutation,
  useGetBlogWorkspaceArticleDetailQuery,
  useGetBlogWorkspaceCategoriesQuery,
  usePublishBlogArticleMutation,
  useReviewBlogArticleMutation,
  useSaveBlogMediaAssetMutation,
  useSignBlogUploadMutation,
  useSubmitBlogArticleMutation,
  useUnpublishBlogArticleMutation,
  useUpdateBlogArticleMutation,
  type BlogArticleItem,
} from '@/store/blogApi';

export function RichArticleEditor({
  articleId,
  userPermissions,
  userId,
  onSaved,
  onDeleted,
}: {
  articleId: string | null;
  userPermissions: Set<string>;
  userId: string;
  onSaved: (article: BlogArticleItem) => void;
  onDeleted: () => void;
}) {
  const hasPerm = (p: string) => userPermissions.has(p);
  const canCanonical = hasPerm('blog.article.canonical');
  const canSeo = hasPerm('blog.article.seo');
  const canSelfApprove = hasPerm('blog.article.self_approve');

  const categoriesQuery = useGetBlogWorkspaceCategoriesQuery();
  const detailQuery = useGetBlogWorkspaceArticleDetailQuery(articleId || '', { skip: !articleId });

  const [createArticle, createState] = useCreateBlogArticleMutation();
  const [updateArticle, updateState] = useUpdateBlogArticleMutation();
  const [deleteDraft] = useDeleteBlogDraftMutation();
  const [submitArticle] = useSubmitBlogArticleMutation();
  const [reviewArticle] = useReviewBlogArticleMutation();
  const [publishArticle] = usePublishBlogArticleMutation();
  const [unpublishArticle] = useUnpublishBlogArticleMutation();
  const [signUpload] = useSignBlogUploadMutation();
  const [saveMediaAsset] = useSaveBlogMediaAssetMutation();

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [contentHtml, setContentHtml] = useState('<p>Write your engaging Shopixo story here...</p>');
  const [featuredImage, setFeaturedImage] = useState('');
  const [categorySlug, setCategorySlug] = useState('buying-guides');
  const [tagsInput, setTagsInput] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [changeSummary] = useState('');
  const [scheduledPublishAt, setScheduledPublishAt] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [previewMode, setPreviewMode] = useState<'EDIT' | 'DESKTOP' | 'MOBILE'>('EDIT');
  const [showRevisions, setShowRevisions] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedIdRef = useRef<string | null>(null);

  useEffect(() => {
    const art = detailQuery.data?.article;
    if (!art || loadedIdRef.current === art._id) return;
    loadedIdRef.current = art._id;
    setTitle(art.title || '');
    setSlug(art.slug || '');
    setShortDescription(art.shortDescription || '');
    setContentHtml(art.contentHtml || '');
    if (editorRef.current) editorRef.current.innerHTML = art.contentHtml || '';
    setFeaturedImage(art.featuredImage || '');
    setCategorySlug(art.categorySlug || 'buying-guides');
    setTagsInput((art.tags || []).join(', '));
    setSeoTitle(art.seoTitle || '');
    setSeoDescription(art.seoDescription || '');
    setCanonicalUrl(art.canonicalUrl || '');
    setOgImage(art.ogImage || '');
    setDirty(false);
  }, [detailQuery.data?.article]);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const handleSave = async (summaryOverride?: string) => {
    const html = editorRef.current?.innerHTML ?? contentHtml;
    const payload: Record<string, unknown> = {
      title: title.trim(),
      slug: slug.trim() || undefined,
      shortDescription: shortDescription.trim(),
      contentHtml: html,
      featuredImage: featuredImage.trim() || undefined,
      categorySlug,
      tags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      seoTitle: canSeo ? seoTitle.trim() || undefined : undefined,
      seoDescription: canSeo ? seoDescription.trim() || undefined : undefined,
      canonicalUrl: canCanonical ? canonicalUrl.trim() || undefined : undefined,
      ogImage: ogImage.trim() || featuredImage.trim() || undefined,
      changeSummary: summaryOverride || changeSummary.trim() || 'Editorial save',
    };

    try {
      const saved = articleId
        ? await updateArticle({ articleId, body: payload }).unwrap()
        : await createArticle(payload).unwrap();
      loadedIdRef.current = saved._id;
      setSlug(saved.slug);
      setDirty(false);
      onSaved(saved);
      notify(summaryOverride || `Saved article (Rev #${saved.revisionNumber})`);
    } catch (err) {
      notify((err as { data?: { message?: string } })?.data?.message || 'Unable to save article');
    }
  };

  // Autosave draft every 20 seconds when editing an existing draft
  useEffect(() => {
    if (!articleId || !dirty || !title.trim()) return;
    const timer = setInterval(() => {
      void handleSave('Autosaved draft snapshot');
    }, 20_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, dirty, title, contentHtml]);

  const execCommand = (cmd: string, value?: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(cmd, false, value);
      setContentHtml(editorRef.current.innerHTML);
      setDirty(true);
    }
  };

  const insertHtmlBlock = (html: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('insertHTML', false, html);
      setContentHtml(editorRef.current.innerHTML);
      setDirty(true);
    }
  };

  const uploadToCloudinary = async (
    file: File,
    opts?: { altText?: string; caption?: string; asFeatured?: boolean },
  ) => {
    try {
      const signed = await signUpload({ mimeType: file.type, sizeBytes: file.size }).unwrap();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signed.apiKey);
      fd.append('timestamp', String(signed.timestamp));
      fd.append('signature', signed.signature);
      fd.append('folder', signed.folder);
      fd.append('type', signed.type);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`, {
        method: 'POST',
        body: fd,
      });
      const json = (await res.json()) as { secure_url?: string; public_id?: string };
      if (!json.secure_url) throw new Error('Cloudinary image upload failed');

      await saveMediaAsset({
        url: json.secure_url,
        publicId: json.public_id,
        altText: opts?.altText || title || file.name,
        caption: opts?.caption || '',
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
      });

      if (opts?.asFeatured) {
        setFeaturedImage(json.secure_url);
        setOgImage((prev) => prev || json.secure_url!);
      } else {
        const alt = (opts?.altText || file.name).replace(/"/g, '&quot;');
        const cap = opts?.caption
          ? `<figcaption style="font-size:12px;color:#64748b;margin-top:4px">${opts.caption}</figcaption>`
          : '';
        insertHtmlBlock(
          `<figure style="margin:16px 0"><img src="${json.secure_url}" alt="${alt}" style="max-width:100%;border-radius:12px" />${cap}</figure><p></p>`,
        );
      }
      setDirty(true);
      notify('Image uploaded to Cloudinary & added cleanly.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Image upload failed');
    }
  };

  const article = detailQuery.data?.article;
  const isOwnArticle = !article || article.authorUserId === userId;
  const wordCount = contentHtml
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const estReadMin = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={article ? `Editing: ${article.title}` : 'Create New Article'}
          subtitle={`Estimated Reading Time: ${estReadMin} min • ${wordCount} words ${dirty ? '• Unsaved edits' : '• Saved'}`}
        />
        <CardBody className="space-y-4">
          {statusMsg && (
            <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2 text-xs font-bold text-[#1D4ED8]">
              {statusMsg}
            </div>
          )}

          {article?.editorialFeedback && (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              <strong>Editorial Feedback:</strong> {article.editorialFeedback}
            </div>
          )}
          {article?.rejectionReason && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              <strong>Rejection Reason:</strong> {article.rejectionReason}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant={previewMode === 'EDIT' ? 'primary' : 'outline'}
                onClick={() => setPreviewMode('EDIT')}
              >
                Editor
              </Button>
              <Button
                size="sm"
                variant={previewMode === 'DESKTOP' ? 'primary' : 'outline'}
                onClick={() => setPreviewMode('DESKTOP')}
              >
                <Monitor className="h-3.5 w-3.5" /> Desktop Preview
              </Button>
              <Button
                size="sm"
                variant={previewMode === 'MOBILE' ? 'primary' : 'outline'}
                onClick={() => setPreviewMode('MOBILE')}
              >
                <Smartphone className="h-3.5 w-3.5" /> Mobile Preview
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {article && (
                <Button size="sm" variant="outline" onClick={() => setShowRevisions((v) => !v)}>
                  <History className="h-3.5 w-3.5" /> Revisions ({article.revisionNumber})
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={createState.isLoading || updateState.isLoading || !title.trim()}
                onClick={() => void handleSave()}
              >
                <Save className="h-3.5 w-3.5" /> Save Draft
              </Button>
              {article && ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(article.status) && hasPerm('blog.article.submit') && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    await submitArticle(article._id).unwrap();
                    notify('Submitted article to editorial review queue.');
                  }}
                >
                  <Send className="h-3.5 w-3.5" /> Submit for Review
                </Button>
              )}
              {article && article.status === 'DRAFT' && hasPerm('blog.article.delete_own_draft') && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    await deleteDraft(article._id).unwrap();
                    onDeleted();
                  }}
                >
                  Delete Draft
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              placeholder="Article Title *"
              className="md:col-span-2 rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm font-bold"
            />
            <input
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setDirty(true);
              }}
              placeholder="url-slug (auto-generated)"
              className="rounded-xl border border-[#CBD5E1] px-3 py-2.5 text-xs font-mono"
            />
            <select
              value={categorySlug}
              onChange={(e) => {
                setCategorySlug(e.target.value);
                setDirty(true);
              }}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold"
            >
              {(categoriesQuery.data ?? []).map((c) => (
                <option key={c.slug} value={c.slug}>
                  Category: {c.name}
                </option>
              ))}
            </select>
            <input
              value={tagsInput}
              onChange={(e) => {
                setTagsInput(e.target.value);
                setDirty(true);
              }}
              placeholder="Tags (comma-separated)"
              className="md:col-span-2 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <input
              value={shortDescription}
              onChange={(e) => {
                setShortDescription(e.target.value);
                setDirty(true);
              }}
              placeholder="Short Description / Excerpt"
              className="md:col-span-3 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>

          {/* Featured Image */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E8F0] p-3">
            <input
              value={featuredImage}
              onChange={(e) => {
                setFeaturedImage(e.target.value);
                setDirty(true);
              }}
              placeholder="Featured Image URL (or upload via Cloudinary)"
              className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs"
            />
            {hasPerm('blog.media.upload') && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold text-[#0049C9]">
                <ImageIcon className="h-3.5 w-3.5" /> Upload Featured Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadToCloudinary(f, { asFeatured: true });
                  }}
                />
              </label>
            )}
          </div>

          {previewMode === 'EDIT' ? (
            <div className="rounded-2xl border border-[#CBD5E1] overflow-hidden">
              {/* Rich Text Toolbar */}
              <div className="flex flex-wrap items-center gap-1 border-b border-[#E2E8F0] bg-[#F8FAFC] p-2">
                <button type="button" onClick={() => execCommand('formatBlock', 'H2')} className="rounded p-1.5 hover:bg-white" title="Heading 2">
                  <Heading2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('formatBlock', 'H3')} className="rounded p-1.5 hover:bg-white" title="Heading 3">
                  <Heading3 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('bold')} className="rounded p-1.5 hover:bg-white" title="Bold">
                  <Bold className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('italic')} className="rounded p-1.5 hover:bg-white" title="Italic">
                  <Italic className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('insertUnorderedList')} className="rounded p-1.5 hover:bg-white" title="Bullet List">
                  <List className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('insertOrderedList')} className="rounded p-1.5 hover:bg-white" title="Numbered List">
                  <ListOrdered className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('formatBlock', 'BLOCKQUOTE')} className="rounded p-1.5 hover:bg-white" title="Quote">
                  <Quote className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = window.prompt('Enter https:// URL');
                    if (url) execCommand('createLink', url);
                  }}
                  className="rounded p-1.5 hover:bg-white"
                  title="Insert Link"
                >
                  <Link2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlBlock(
                      '<table style="width:100%;border-collapse:collapse;margin:12px 0"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px">Feature</th><th style="border:1px solid #cbd5e1;padding:6px">Detail</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px">Spec A</td><td style="border:1px solid #cbd5e1;padding:6px">Value</td></tr></tbody></table><p></p>',
                    )
                  }
                  className="rounded p-1.5 hover:bg-white"
                  title="Insert Table"
                >
                  <Table2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => execCommand('formatBlock', 'PRE')} className="rounded p-1.5 hover:bg-white" title="Code">
                  <Code className="h-4 w-4" />
                </button>
                {hasPerm('blog.media.upload') && (
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white border border-[#CBD5E1] px-2.5 py-1 text-xs font-semibold hover:bg-[#F1F5F9]">
                    <ImageIcon className="h-3.5 w-3.5 text-[#0049C9]" /> Insert Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const altText = window.prompt('Image alt text (for SEO/Accessibility):', title || f.name) || f.name;
                          const caption = window.prompt('Optional caption:', '') || '';
                          void uploadToCloudinary(f, { altText, caption });
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={(e) => {
                  setContentHtml((e.target as HTMLDivElement).innerHTML);
                  setDirty(true);
                }}
                className="min-h-[320px] p-5 text-sm leading-relaxed text-[#0F172A] outline-none prose max-w-none bg-white"
              />
            </div>
          ) : (
            <div
              className={`mx-auto rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm ${
                previewMode === 'MOBILE' ? 'max-w-sm' : 'w-full'
              }`}
            >
              {featuredImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={featuredImage}
                  alt={title}
                  className="mb-4 h-56 w-full rounded-xl object-cover"
                />
              )}
              <Badge tone="blue">{categorySlug}</Badge>
              <h1 className="mt-2 text-2xl font-black text-[#0F172A]">{title || 'Untitled Article'}</h1>
              <p className="mt-1 text-xs text-[#64748B]">{estReadMin} min read</p>
              <p className="mt-2 text-sm text-[#475569]">{shortDescription}</p>
              <div
                className="mt-5 prose max-w-none text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: contentHtml }}
              />
            </div>
          )}

          {/* SEO & SERP Preview */}
          {canSeo && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <p className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-[#0049C9]" /> SEO Metadata &amp; Google Search Preview
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <input
                  value={seoTitle}
                  onChange={(e) => {
                    setSeoTitle(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="SEO Meta Title"
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2"
                />
                <input
                  value={ogImage}
                  onChange={(e) => {
                    setOgImage(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Open Graph Image URL"
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2"
                />
                <input
                  value={seoDescription}
                  onChange={(e) => {
                    setSeoDescription(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="SEO Meta Description (140-160 chars recommended)"
                  className="md:col-span-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2"
                />
                {canCanonical && (
                  <input
                    value={canonicalUrl}
                    onChange={(e) => {
                      setCanonicalUrl(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Canonical URL (Authorized Editors only)"
                    className="md:col-span-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2"
                  />
                )}
              </div>
              <div className="rounded-lg bg-white border p-3 text-xs">
                <p className="text-[#1A0DAB] font-semibold text-sm">{seoTitle || title || 'Article Title'}</p>
                <p className="text-[#006621] text-[11px]">https://shopixo.com/blog/{slug || 'article-slug'}</p>
                <p className="text-[#475569] mt-0.5">{seoDescription || shortDescription || 'Meta description preview...'}</p>
              </div>
            </div>
          )}

          {/* Editorial Review & Publishing Actions (Permission-Gated) */}
          {article &&
            (hasPerm('blog.review.approve') ||
              hasPerm('blog.review.request_revisions') ||
              hasPerm('blog.review.reject') ||
              hasPerm('blog.article.publish') ||
              hasPerm('blog.review.publish_approved')) && (
              <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF]/60 p-4 space-y-3 text-xs">
                <p className="font-extrabold text-[#0F172A]">Editorial Review &amp; Publishing Controls</p>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Editorial comment, revision guidance, or rejection reason..."
                  className="w-full rounded-xl border bg-white p-2.5"
                />
                <div className="flex flex-wrap gap-2 items-center">
                  {hasPerm('blog.review.request_revisions') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await reviewArticle({
                          articleId: article._id,
                          decision: 'CHANGES_REQUESTED',
                          comment: reviewNote || 'Please address editorial notes.',
                        }).unwrap();
                        notify('Changes requested.');
                      }}
                    >
                      Request Revisions
                    </Button>
                  )}
                  {hasPerm('blog.review.approve') && (!isOwnArticle || canSelfApprove) && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        await reviewArticle({
                          articleId: article._id,
                          decision: 'APPROVED',
                          comment: reviewNote || 'Approved for publishing.',
                        }).unwrap();
                        notify('Article approved.');
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve Article
                    </Button>
                  )}
                  {hasPerm('blog.review.reject') && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        await reviewArticle({
                          articleId: article._id,
                          decision: 'REJECTED',
                          reason: reviewNote || 'Does not meet editorial policy.',
                        }).unwrap();
                        notify('Article rejected.');
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </Button>
                  )}
                  {(hasPerm('blog.article.publish') || hasPerm('blog.review.publish_approved')) &&
                    article.status === 'APPROVED' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await publishArticle({ articleId: article._id }).unwrap();
                          notify('Published live on Shopixo Blog!');
                        }}
                      >
                        Publish Immediately
                      </Button>
                    )}
                  {hasPerm('blog.article.unpublish') && article.status === 'PUBLISHED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await unpublishArticle(article._id).unwrap();
                        notify('Article unpublished.');
                      }}
                    >
                      Unpublish
                    </Button>
                  )}
                </div>
                {(hasPerm('blog.article.schedule_own') || hasPerm('blog.article.publish')) &&
                  article.status === 'APPROVED' && (
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <input
                        type="datetime-local"
                        value={scheduledPublishAt}
                        onChange={(e) => setScheduledPublishAt(e.target.value)}
                        className="rounded-lg border bg-white px-2.5 py-1.5"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!scheduledPublishAt}
                        onClick={async () => {
                          await publishArticle({
                            articleId: article._id,
                            scheduledPublishAt: new Date(scheduledPublishAt).toISOString(),
                          }).unwrap();
                          notify('Scheduled publication time saved.');
                        }}
                      >
                        Schedule Publication
                      </Button>
                    </div>
                  )}
              </div>
            )}

          {showRevisions && detailQuery.data && (
            <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2 text-xs">
              <p className="font-bold text-[#0F172A]">Revision History</p>
              {detailQuery.data.revisions.map((r, i) => {
                const rev = r as { revisionNumber?: number; editedByName?: string; changeSummary?: string; createdAt?: string };
                return (
                  <div key={i} className="flex justify-between rounded bg-[#F8FAFC] p-2">
                    <span>
                      <strong>Rev #{rev.revisionNumber}</strong> • {rev.editedByName} — {rev.changeSummary}
                    </span>
                    <span className="text-[#64748B]">
                      {rev.createdAt ? new Date(rev.createdAt).toLocaleString() : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
