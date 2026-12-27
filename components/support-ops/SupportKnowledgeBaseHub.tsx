'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  Hash,
  ListChecks,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import {
  extractSupportApiError,
  type SupportKnowledgeBaseItem,
  useGetSupportPortalKbQuery,
  useRecordSupportPortalKbViewMutation,
  useToggleSupportPortalKbHelpfulMutation,
  useUpsertSupportPortalKbMutation,
} from '@/store/supportOpsApi';

interface SupportKnowledgeBaseHubProps {
  departmentCode: 'CUSTOMER_SUPPORT' | 'SELLER_SUPPORT' | 'DELIVERY_SUPPORT';
  canManageKb: boolean;
  activeTicketNumber?: string | null;
  onUseTemplateInActiveTicket?: (templateText: string, article: SupportKnowledgeBaseItem) => void;
  onStartTicketFromArticle: (article: SupportKnowledgeBaseItem) => void;
  onNotify: (text: string, type?: 'info' | 'error') => void;
}

const AUDIENCE_LABEL: Record<string, string> = {
  CUSTOMER: 'Customer Guide',
  SELLER: 'Seller Guide',
  DELIVERY: 'Delivery Guide',
  INTERNAL: 'Internal SOP',
};

function formatCategoryLabel(category: string): string {
  return category
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function defaultAudienceForDepartment(
  departmentCode: SupportKnowledgeBaseHubProps['departmentCode'],
): 'CUSTOMER' | 'SELLER' | 'DELIVERY' {
  if (departmentCode === 'SELLER_SUPPORT') return 'SELLER';
  if (departmentCode === 'DELIVERY_SUPPORT') return 'DELIVERY';
  return 'CUSTOMER';
}

export function SupportKnowledgeBaseHub({
  departmentCode,
  canManageKb,
  activeTicketNumber,
  onUseTemplateInActiveTicket,
  onStartTicketFromArticle,
  onNotify,
}: SupportKnowledgeBaseHubProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'helpful' | 'popular' | 'recent'>('helpful');

  const [selectedSlugOrId, setSelectedSlugOrId] = useState<string | null>(null);
  const [checkedStepsByArticle, setCheckedStepsByArticle] = useState<Record<string, number[]>>({});
  const [copiedArticleId, setCopiedArticleId] = useState<string | null>(null);
  const [viewOverrides, setViewOverrides] = useState<Record<string, number>>({});
  const recordedViewsRef = useRef<Set<string>>(new Set());

  // Editor Bottom Sheet state (leads / managers / Super Admin)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | undefined>(undefined);
  const [formTitle, setFormTitle] = useState('');
  const [formSummary, setFormSummary] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formAudience, setFormAudience] = useState<'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL'>(
    defaultAudienceForDepartment(departmentCode),
  );
  const [formCategory, setFormCategory] = useState('ORDER_ISSUE');
  const [formSlaHint, setFormSlaHint] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formStepsText, setFormStepsText] = useState('');
  const [formEscalation, setFormEscalation] = useState('');
  const [formReplyTemplate, setFormReplyTemplate] = useState('');
  const [formPublished, setFormPublished] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const kbQuery = useGetSupportPortalKbQuery({
    search: debouncedSearch || undefined,
    audience: audienceFilter === 'ALL' ? undefined : audienceFilter,
    category: categoryFilter === 'ALL' ? undefined : categoryFilter,
    sort: sortBy,
  });

  // Fetch unfiltered counts once cleanly from backend for dynamic category chips when filters narrow
  const allKbMetaQuery = useGetSupportPortalKbQuery({ sort: 'helpful' });

  const [recordView] = useRecordSupportPortalKbViewMutation();
  const [toggleHelpful, helpfulState] = useToggleSupportPortalKbHelpfulMutation();
  const [upsertKb, upsertState] = useUpsertSupportPortalKbMutation();

  const articles = useMemo(() => kbQuery.data ?? [], [kbQuery.data]);
  const allArticles = useMemo(() => allKbMetaQuery.data ?? articles, [allKbMetaQuery.data, articles]);

  const externalAudience = defaultAudienceForDepartment(departmentCode);

  const stats = useMemo(() => {
    const total = allArticles.length;
    const customerOrPartner = allArticles.filter((a) => a.audience !== 'INTERNAL').length;
    const internalSops = allArticles.filter((a) => a.audience === 'INTERNAL').length;
    const helpfulSum = allArticles.reduce((acc, a) => acc + (Number(a.helpfulCount) || 0), 0);
    return { total, customerOrPartner, internalSops, helpfulSum };
  }, [allArticles]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const art of allArticles) {
      const cat = String(art.category || 'GENERAL').toUpperCase();
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [allArticles]);

  const activeArticle = useMemo(() => {
    if (articles.length === 0) return null;
    if (selectedSlugOrId) {
      const matched = articles.find(
        (a) => a._id === selectedSlugOrId || a.slug === selectedSlugOrId,
      );
      if (matched) return matched;
    }
    return articles[0];
  }, [articles, selectedSlugOrId]);

  const trackArticleView = (article: SupportKnowledgeBaseItem) => {
    const key = article._id || article.slug;
    if (!key || recordedViewsRef.current.has(key)) return;
    recordedViewsRef.current.add(key);
    void recordView(key)
      .unwrap()
      .then((res) => {
        setViewOverrides((prev) => ({ ...prev, [article._id]: res.viewCount }));
      })
      .catch(() => {
        recordedViewsRef.current.delete(key);
      });
  };

  const handleSelectArticle = (article: SupportKnowledgeBaseItem) => {
    setSelectedSlugOrId(article._id || article.slug);
    trackArticleView(article);
  };

  // Track initial auto-selected article view cleanly once
  useEffect(() => {
    if (activeArticle && !selectedSlugOrId) {
      trackArticleView(activeArticle);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeArticle?._id]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDebouncedSearch(searchInput.trim());
    void kbQuery.refetch();
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setAudienceFilter('ALL');
    setCategoryFilter('ALL');
    setSortBy('helpful');
  };

  const handleToggleChecklistStep = (articleId: string, stepIdx: number) => {
    setCheckedStepsByArticle((prev) => {
      const current = prev[articleId] ?? [];
      const exists = current.includes(stepIdx);
      const next = exists ? current.filter((i) => i !== stepIdx) : [...current, stepIdx];
      return { ...prev, [articleId]: next };
    });
  };

  const handleCopyReply = async (article: SupportKnowledgeBaseItem) => {
    const template = (article.replyTemplate || article.content || '').trim();
    if (!template) return;
    try {
      await navigator.clipboard.writeText(template);
      setCopiedArticleId(article._id);
      onNotify('Customer response script copied to clipboard.');
      window.setTimeout(() => {
        setCopiedArticleId((cur) => (cur === article._id ? null : cur));
      }, 2200);
    } catch {
      onNotify('Clipboard access blocked. Please select and copy the script text manually.', 'error');
    }
  };

  const handleHelpfulToggle = async (article: SupportKnowledgeBaseItem) => {
    try {
      const res = await toggleHelpful(article._id || article.slug).unwrap();
      onNotify(
        res.hasVotedHelpful
          ? `Marked "${article.title}" helpful.`
          : 'Removed helpful vote from article.',
      );
    } catch (err) {
      onNotify(
        extractSupportApiError(err, 'Unable to record helpful feedback right now.'),
        'error',
      );
    }
  };

  const openEditorForNew = () => {
    setEditingSlug(undefined);
    setFormTitle('');
    setFormSummary('');
    setFormContent('');
    setFormAudience(externalAudience);
    setFormCategory(categoryFilter !== 'ALL' ? categoryFilter : 'ORDER_ISSUE');
    setFormSlaHint('');
    setFormTags('');
    setFormStepsText('');
    setFormEscalation('');
    setFormReplyTemplate('');
    setFormPublished(true);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditorForArticle = (article: SupportKnowledgeBaseItem) => {
    setEditingSlug(article.slug);
    setFormTitle(article.title);
    setFormSummary(article.summary);
    setFormContent(article.content);
    setFormAudience(article.audience);
    setFormCategory(article.category || 'GENERAL');
    setFormSlaHint(article.slaHint || '');
    setFormTags((article.tags ?? []).join(', '));
    setFormStepsText((article.steps ?? []).join('\n'));
    setFormEscalation(article.escalationCriteria || '');
    setFormReplyTemplate(article.replyTemplate || '');
    setFormPublished(article.isPublished !== false);
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveArticle = async () => {
    setFormError(null);
    if (formTitle.trim().length < 3) {
      setFormError('Title must be at least 3 characters.');
      return;
    }
    if (formSummary.trim().length < 5) {
      setFormError('Summary must be at least 5 characters.');
      return;
    }
    if (formContent.trim().length < 10) {
      setFormError('Policy & details must be at least 10 characters.');
      return;
    }
    try {
      const saved = await upsertKb({
        slug: editingSlug,
        title: formTitle.trim(),
        summary: formSummary.trim(),
        content: formContent.trim(),
        audience: formAudience,
        departmentCode,
        category: formCategory.trim().toUpperCase() || 'GENERAL',
        tags: formTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        steps: formStepsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        escalationCriteria: formEscalation.trim() || undefined,
        replyTemplate: formReplyTemplate.trim() || undefined,
        slaHint: formSlaHint.trim() || undefined,
        isPublished: formPublished,
      }).unwrap();
      setSelectedSlugOrId(saved._id || saved.slug);
      setEditorOpen(false);
      onNotify(editingSlug ? `Updated guide "${saved.title}".` : `Published "${saved.title}".`);
    } catch (err) {
      const msg = extractSupportApiError(err, 'Unable to save Knowledge Base guide.');
      setFormError(msg);
    }
  };

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(debouncedSearch) ||
    audienceFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    sortBy !== 'helpful';

  const deptTitle =
    departmentCode === 'SELLER_SUPPORT'
      ? 'Seller Support Playbooks'
      : departmentCode === 'DELIVERY_SUPPORT'
        ? 'Delivery Support Playbooks'
        : 'Customer Care Playbooks';

  const activeSteps = activeArticle?.steps ?? [];
  const activeChecked = activeArticle ? (checkedStepsByArticle[activeArticle._id] ?? []) : [];
  const checklistPct =
    activeSteps.length > 0 ? Math.round((activeChecked.length / activeSteps.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Intelligent Command Header + Real Metrics + Smart Search */}
      <section className="relative overflow-hidden rounded-2xl border border-[#DBEAFE] bg-gradient-to-br from-white via-[#F8FAFF] to-[#EEF2FF] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C7D2FE] bg-white/90 px-3 py-1 text-[11px] font-bold text-[#0049C9] shadow-2xs">
              <Sparkles className="h-3.5 w-3.5 text-[#4F46E5]" />
              <span>{deptTitle} • SOP Copilot Hub</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
              Knowledge Base &amp; Guided Resolution Runbooks
            </h2>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
              Instant policy lookup, interactive verification checklists, escalation guardrails, and
              approved reply scripts scoped to your department.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full sm:w-auto">
              {[
                { label: 'Total Guides', value: stats.total, tone: 'text-[#0F172A]' },
                {
                  label: externalAudience === 'CUSTOMER' ? 'Customer Guides' : 'Partner Guides',
                  value: stats.customerOrPartner,
                  tone: 'text-[#0049C9]',
                },
                { label: 'Internal SOPs', value: stats.internalSops, tone: 'text-[#6D28D9]' },
                { label: 'Helpful Votes', value: stats.helpfulSum, tone: 'text-[#059669]' },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[#E2E8F0] bg-white/95 px-3 py-2 shadow-2xs min-w-[96px]"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    {kpi.label}
                  </p>
                  <p className={`text-lg font-extrabold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
                </div>
              ))}
            </div>
            {canManageKb && (
              <Button type="button" variant="primary" size="sm" onClick={openEditorForNew}>
                <Plus className="h-4 w-4" /> New SOP / Guide
              </Button>
            )}
          </div>
        </div>

        {/* Smart Search Bar + Audience & Sort Controls */}
        <form onSubmit={handleSearchSubmit} className="mt-5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Search Knowledge Base articles and SOPs"
                placeholder="Search SOPs, refund timelines, eSewa/Khalti issues, OTP rules, or #tags..."
                className="w-full rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-9 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-2xs focus:border-[#0049C9] focus:outline-none focus:ring-2 focus:ring-[#0049C9]/15"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                  }}
                  aria-label="Clear search query"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Sort Knowledge Base articles"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'helpful' | 'popular' | 'recent')
                }
                className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs font-semibold text-[#334155] focus:border-[#0049C9] focus:outline-none"
              >
                <option value="helpful">Sort: Most Helpful</option>
                <option value="popular">Sort: Most Viewed</option>
                <option value="recent">Sort: Recently Updated</option>
              </select>
              <Button type="submit" variant="primary" size="md">
                <Search className="h-4 w-4" /> Search
              </Button>
              {hasActiveFilters && (
                <Button type="button" variant="outline" size="md" onClick={handleClearFilters}>
                  <RotateCcw className="h-3.5 w-3.5" /> Clear
                </Button>
              )}
            </div>
          </div>

          {/* Audience Switcher + Category Chips */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 gap-1">
              {[
                { key: 'ALL', label: 'All Guides' },
                {
                  key: externalAudience,
                  label: externalAudience === 'CUSTOMER' ? 'Customer Facing' : 'Partner Facing',
                },
                { key: 'INTERNAL', label: 'Internal Agent SOPs' },
              ].map((opt) => {
                const active = audienceFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAudienceFilter(opt.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0049C9] text-white shadow-2xs'
                        : 'text-[#475569] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={categoryFilter === 'ALL'}
                onClick={() => setCategoryFilter('ALL')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  categoryFilter === 'ALL'
                    ? 'border-[#0049C9] bg-[#EFF6FF] text-[#0049C9]'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                }`}
              >
                All Topics ({allArticles.length})
              </button>
              {categories.map(([cat, count]) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(active ? 'ALL' : cat)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0049C9] bg-[#EFF6FF] text-[#0049C9]'
                        : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                    }`}
                  >
                    {formatCategoryLabel(cat)} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </section>

      {/* API Error Alert */}
      {kbQuery.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {extractSupportApiError(
              kbQuery.error,
              'Could not load Knowledge Base guides right now.',
            )}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => void kbQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {/* Initial Loading Skeletons */}
      {kbQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-5 space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-2xl border border-[#E2E8F0] bg-white p-4 animate-pulse"
              />
            ))}
          </div>
          <div className="md:col-span-7 h-96 rounded-2xl border border-[#E2E8F0] bg-white p-6 animate-pulse" />
        </div>
      ) : articles.length === 0 ? (
        /* Clean Empty State */
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#0049C9]">
            <BookOpen className="h-6 w-6" />
          </div>
          <h3 className="text-base font-extrabold text-[#0F172A]">
            No Knowledge Base guides matched your filters
          </h3>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            Try searching broader terms like <span className="font-semibold">refund</span>,{' '}
            <span className="font-semibold">eSewa</span>, <span className="font-semibold">OTP</span>
            , or reset your active topic filters.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            {hasActiveFilters && (
              <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset All Filters
              </Button>
            )}
            {canManageKb && (
              <Button type="button" variant="primary" size="sm" onClick={openEditorForNew}>
                <Plus className="h-3.5 w-3.5" /> Create SOP Guide
              </Button>
            )}
          </div>
        </div>
      ) : (
        /* Split Master-Detail Knowledge Hub */
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Selectable Playbook Directory */}
          <div className="md:col-span-5 space-y-2.5 md:max-h-[760px] md:overflow-y-auto md:pr-1">
            <div className="flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <span>Matching Guides ({articles.length})</span>
              {kbQuery.isFetching && <span className="text-[#0049C9]">Updating...</span>}
            </div>
            {articles.map((art) => {
              const isSelected = activeArticle?._id === art._id || activeArticle?.slug === art.slug;
              const isInternal = art.audience === 'INTERNAL';
              const liveViews = viewOverrides[art._id] ?? art.viewCount ?? 0;
              return (
                <div
                  key={art._id || art.slug}
                  className={`group rounded-2xl border transition-all ${
                    isSelected
                      ? 'border-[#0049C9] bg-gradient-to-br from-[#EFF6FF] via-white to-[#F5F3FF] ring-2 ring-[#0049C9]/15 shadow-sm'
                      : 'border-[#E2E8F0] bg-white hover:border-[#93C5FD] hover:shadow-2xs'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectArticle(art)}
                    className="w-full rounded-t-2xl text-left p-4 space-y-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0049C9]/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={isInternal ? 'amber' : 'blue'}>
                          {AUDIENCE_LABEL[art.audience] || art.audience}
                        </Badge>
                        <Badge tone="neutral">{formatCategoryLabel(art.category)}</Badge>
                        {art.isPublished === false && <Badge tone="danger">DRAFT</Badge>}
                      </div>
                      <span className="inline-flex items-center gap-2 text-[11px] text-[#64748B] tabular-nums">
                        <span className="inline-flex items-center gap-1" title="Views">
                          <Eye className="h-3 w-3" /> {liveViews}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            art.hasVotedHelpful ? 'text-[#059669]' : ''
                          }`}
                          title="Helpful votes"
                        >
                          <ThumbsUp className="h-3 w-3" /> {art.helpfulCount ?? 0}
                        </span>
                      </span>
                    </div>

                    <h3 className="text-sm font-extrabold text-[#0F172A] group-hover:text-[#0049C9] transition-colors">
                      {art.title}
                    </h3>
                    <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                      {art.summary}
                    </p>
                  </button>

                  {Array.isArray(art.tags) && art.tags.length > 0 && (
                    <div className="px-4 pb-3 flex flex-wrap gap-1">
                      {art.tags.slice(0, 5).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setSearchInput(tag);
                            setDebouncedSearch(tag);
                          }}
                          className="inline-flex items-center gap-0.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#475569] hover:border-[#93C5FD] hover:text-[#0049C9] cursor-pointer"
                        >
                          <Hash className="h-2.5 w-2.5" />
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Pane: Structured Playbook & Reply Studio */}
          {activeArticle && (
            <article className="md:col-span-7 rounded-2xl border border-[#E2E8F0] bg-white shadow-sm overflow-hidden">
              {/* Article Hero */}
              <div className="border-b border-[#E2E8F0] bg-gradient-to-r from-[#F8FAFC] via-white to-[#EFF6FF]/60 p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={activeArticle.audience === 'INTERNAL' ? 'amber' : 'blue'}>
                      {AUDIENCE_LABEL[activeArticle.audience] || activeArticle.audience}
                    </Badge>
                    <Badge tone="emerald">{formatCategoryLabel(activeArticle.category)}</Badge>
                    {activeArticle.isPublished === false && <Badge tone="danger">DRAFT</Badge>}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Eye className="h-3.5 w-3.5" />{' '}
                      {viewOverrides[activeArticle._id] ?? activeArticle.viewCount ?? 0} views
                    </span>
                    {activeArticle.updatedAt && (
                      <span>
                        Updated {new Date(activeArticle.updatedAt).toLocaleDateString()}
                      </span>
                    )}
                    {canManageKb && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditorForArticle(activeArticle)}
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit SOP
                      </Button>
                    )}
                  </div>
                </div>

                <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] leading-snug">
                  {activeArticle.title}
                </h2>

                {activeArticle.slaHint && (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1 text-xs font-semibold text-[#0369A1]">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>{activeArticle.slaHint}</span>
                  </div>
                )}
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {/* Summary Executive Brief */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748B]">
                    Summary &amp; Policy Context
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                    {activeArticle.summary}
                  </p>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed whitespace-pre-line pt-1.5">
                    {activeArticle.content}
                  </p>
                </div>

                {/* Interactive Verification Steps Checklist */}
                {activeSteps.length > 0 && (
                  <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FAFF] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ListChecks className="h-4 w-4 text-[#0049C9]" />
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                          Resolution Checklist ({activeChecked.length}/{activeSteps.length})
                        </h3>
                      </div>
                      {activeChecked.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckedStepsByArticle((prev) => ({
                              ...prev,
                              [activeArticle._id]: [],
                            }))
                          }
                          className="text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                        >
                          Reset checklist
                        </button>
                      )}
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className="h-full rounded-full bg-[#0049C9] transition-all duration-300"
                        style={{ width: `${checklistPct}%` }}
                      />
                    </div>

                    <ol className="space-y-2">
                      {activeSteps.map((step, idx) => {
                        const checked = activeChecked.includes(idx);
                        return (
                          <li key={idx}>
                            <button
                              type="button"
                              aria-pressed={checked}
                              onClick={() => handleToggleChecklistStep(activeArticle._id, idx)}
                              className={`w-full flex items-start gap-3 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                                checked
                                  ? 'border-[#A7F3D0] bg-[#ECFDF5]/70 text-[#065F46]'
                                  : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:border-[#93C5FD]'
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${
                                  checked
                                    ? 'bg-[#059669] text-white'
                                    : 'bg-[#EFF6FF] text-[#0049C9]'
                                }`}
                              >
                                {checked ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                              </span>
                              <span className={checked ? 'line-through opacity-85' : ''}>
                                {step}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}

                {/* Escalation Guardrail Callout */}
                {activeArticle.escalationCriteria && (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 flex items-start gap-3">
                    <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#92400E]">
                        When to Escalate
                      </p>
                      <p className="text-xs text-[#78350F] leading-relaxed">
                        {activeArticle.escalationCriteria}
                      </p>
                    </div>
                  </div>
                )}

                {/* Approved Response Script + Ticket Actions */}
                {activeArticle.replyTemplate && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
                        Approved Customer Response Script
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleCopyReply(activeArticle)}
                        >
                          {copiedArticleId === activeArticle._id ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" /> Copied Script
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy Script
                            </>
                          )}
                        </Button>

                        {activeTicketNumber && onUseTemplateInActiveTicket && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              onUseTemplateInActiveTicket(
                                activeArticle.replyTemplate || activeArticle.content,
                                activeArticle,
                              )
                            }
                          >
                            <MessageSquarePlus className="h-3.5 w-3.5" /> Insert into{' '}
                            {activeTicketNumber}
                          </Button>
                        )}
                      </div>
                    </div>

                    <pre className="whitespace-pre-wrap rounded-xl border border-[#CBD5E1] bg-white p-3.5 font-sans text-xs text-[#1E293B] leading-relaxed">
                      {activeArticle.replyTemplate}
                    </pre>
                  </div>
                )}

                {/* Helpful Feedback + Create Ticket Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={activeArticle.hasVotedHelpful ? 'primary' : 'outline'}
                      disabled={helpfulState.isLoading}
                      onClick={() => void handleHelpfulToggle(activeArticle)}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      {activeArticle.hasVotedHelpful
                        ? `Helpful (${activeArticle.helpfulCount ?? 0})`
                        : `Mark Helpful (${activeArticle.helpfulCount ?? 0})`}
                    </Button>
                    <span className="text-[11px] text-[#64748B]">
                      Did this guide resolve the inquiry quickly?
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onStartTicketFromArticle(activeArticle)}
                  >
                    <FilePlus2 className="h-3.5 w-3.5" /> Create Ticket with This Topic
                  </Button>
                </div>
              </div>
            </article>
          )}
        </div>
      )}

      {/* Non-Dismissible Bottom Sheet SOP Editor (Team Leaders / Managers / Super Admin) */}
      <BottomSheetModal
        open={editorOpen}
        title={editingSlug ? 'Edit Knowledge Base SOP' : 'Publish New Knowledge Base SOP'}
        subtitle={`Department: ${departmentCode} — visible immediately inside portal lookup & guided steps`}
        mode="form"
        size="lg"
        saveLabel={editingSlug ? 'Save SOP Changes' : 'Publish SOP'}
        saving={upsertState.isLoading}
        onSave={handleSaveArticle}
        onDiscard={() => {
          setEditorOpen(false);
          setFormError(null);
        }}
      >
        <div className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Guide Title *
              </label>
              <input
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. eSewa Payment Debited Verification Runbook"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Audience
              </label>
              <select
                value={formAudience}
                onChange={(e) =>
                  setFormAudience(
                    e.target.value as 'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL',
                  )
                }
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              >
                <option value={externalAudience}>
                  {AUDIENCE_LABEL[externalAudience]} (Public + Portal)
                </option>
                <option value="INTERNAL">Internal Agent SOP Only</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Category Code
              </label>
              <input
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value.toUpperCase())}
                placeholder="ORDER_ISSUE / PAYMENT_FAILURE / REFUND_STATUS"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm font-mono focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                SLA Target Hint
              </label>
              <input
                value={formSlaHint}
                onChange={(e) => setFormSlaHint(e.target.value)}
                placeholder="e.g. Target First Response: 15 min"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Search Tags (comma separated)
              </label>
              <input
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="refund, esewa, return"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Short Summary *
              </label>
              <input
                value={formSummary}
                onChange={(e) => setFormSummary(e.target.value)}
                placeholder="Concise one-line overview shown in search cards"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Policy &amp; Detailed Guidance *
              </label>
              <textarea
                rows={3}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="Full operational context and eligibility rules..."
                className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Checklist Steps (one step per line)
              </label>
              <textarea
                rows={3}
                value={formStepsText}
                onChange={(e) => setFormStepsText(e.target.value)}
                placeholder="Step 1: Verify SHP order status in Customer Lookup&#10;Step 2: Request transaction screenshot"
                className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Escalation Criteria
              </label>
              <input
                value={formEscalation}
                onChange={(e) => setFormEscalation(e.target.value)}
                placeholder="When should an agent escalate this case?"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Approved Customer Reply Script
              </label>
              <textarea
                rows={3}
                value={formReplyTemplate}
                onChange={(e) => setFormReplyTemplate(e.target.value)}
                placeholder="Namaste {customerName}, ..."
                className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm focus:border-[#0049C9] focus:outline-none"
              />
            </div>

            <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={formPublished}
                onChange={(e) => setFormPublished(e.target.checked)}
                className="rounded border-[#CBD5E1]"
              />
              Publish immediately to department agents (and public Help Center if audience is{' '}
              {externalAudience})
            </label>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
}
