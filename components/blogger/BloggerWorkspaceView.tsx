'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Edit3,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Send,
  Shield,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { RichArticleEditor } from '@/components/blogger/RichArticleEditor';
import { UniversalNotificationBell } from '@/components/notifications/UniversalNotificationBell';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import {
  useGetBlogMediaLibraryQuery,
  useGetBlogWorkspaceArticlesQuery,
  useGetBlogWorkspaceOverviewQuery,
} from '@/store/blogApi';

type TabKey =
  | 'DASHBOARD'
  | 'MY_ARTICLES'
  | 'CREATE'
  | 'DRAFTS'
  | 'SUBMITTED'
  | 'PENDING_REVIEW'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'SCHEDULED'
  | 'FEEDBACK'
  | 'MEDIA'
  | 'ANALYTICS'
  | 'NOTIFICATIONS'
  | 'PROFILE'
  | 'SECURITY';

const EMPTY_LIST_TITLES: Partial<Record<TabKey, string>> = {
  DRAFTS: 'No drafts or revisions',
  SUBMITTED: 'No submitted articles',
  PENDING_REVIEW: 'Nothing is waiting for review',
  PUBLISHED: 'No published articles yet',
  REJECTED: 'No rejected articles',
  SCHEDULED: 'No scheduled articles',
  FEEDBACK: 'No editorial feedback yet',
};

export function BloggerWorkspaceView() {
  const { user, logout, setSession } = useAppContext();
  const perms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);
  const hasPerm = (p: string) => perms.has(p);

  const [tab, setTab] = useState<TabKey>('DASHBOARD');
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const reqTab = new URLSearchParams(window.location.search).get('tab')?.toUpperCase();
      if (reqTab === 'NOTIFICATIONS') {
        setTab('NOTIFICATIONS');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const viewParam =
    tab === 'DRAFTS'
      ? 'DRAFTS'
      : tab === 'SUBMITTED'
        ? 'SUBMITTED'
        : tab === 'PENDING_REVIEW'
          ? 'PENDING_REVIEW'
          : tab === 'PUBLISHED'
            ? 'PUBLISHED'
            : tab === 'REJECTED'
              ? 'REJECTED'
              : tab === 'SCHEDULED'
                ? 'SCHEDULED'
                : tab === 'FEEDBACK'
                  ? 'FEEDBACK'
                  : 'MY';

  const overviewQuery = useGetBlogWorkspaceOverviewQuery(undefined, { pollingInterval: 30_000 });
  const articlesQuery = useGetBlogWorkspaceArticlesQuery(
    { view: viewParam, search: search || undefined },
    { pollingInterval: 20_000 },
  );
  const mediaQuery = useGetBlogMediaLibraryQuery(undefined, { skip: tab !== 'MEDIA' });

  const sidebar: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }> = [
    { key: 'DASHBOARD', label: 'Dashboard', icon: BarChart3, visible: true },
    { key: 'MY_ARTICLES', label: 'My Articles', icon: BookOpen, visible: true },
    { key: 'CREATE', label: 'Create New Article', icon: FilePlus2, visible: hasPerm('blog.article.create') },
    { key: 'DRAFTS', label: 'Drafts & Revisions', icon: FolderOpen, visible: true },
    { key: 'SUBMITTED', label: 'Submitted Articles', icon: Send, visible: true },
    { key: 'PENDING_REVIEW', label: 'Pending Review Queue', icon: Edit3, visible: hasPerm('blog.review.view_submissions') },
    { key: 'PUBLISHED', label: 'Published Articles', icon: CheckCircle2, visible: true },
    { key: 'REJECTED', label: 'Rejected Articles', icon: XCircle, visible: true },
    { key: 'SCHEDULED', label: 'Scheduled Articles', icon: CalendarClock, visible: true },
    { key: 'FEEDBACK', label: 'Editorial Feedback', icon: MessageSquare, visible: true },
    { key: 'MEDIA', label: 'Media Library', icon: ImageIcon, visible: hasPerm('blog.media.upload') || hasPerm('blog.article.edit_own') },
    { key: 'ANALYTICS', label: 'Analytics', icon: BarChart3, visible: hasPerm('blog.analytics.own') || hasPerm('blog.analytics.team') },
    { key: 'NOTIFICATIONS', label: 'Notifications', icon: Bell, visible: true },
    { key: 'PROFILE', label: 'My Profile', icon: User, visible: true },
    { key: 'SECURITY', label: 'Security Settings', icon: KeyRound, visible: true },
  ];

  const ov = (overviewQuery.data ?? {}) as Record<string, unknown>;
  const articles = articlesQuery.data?.items ?? [];

  const isListTab = [
    'MY_ARTICLES',
    'DRAFTS',
    'SUBMITTED',
    'PENDING_REVIEW',
    'PUBLISHED',
    'REJECTED',
    'SCHEDULED',
    'FEEDBACK',
  ].includes(tab);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    if (newPass !== confirmPass) {
      setSecMsg({ type: 'error', text: 'The two new passwords do not match.' });
      return;
    }
    setSecBusy(true);
    try {
      const res = await apiRequest<{
        accessToken?: string;
        refreshToken?: string;
        user?: NonNullable<typeof user>;
      }>('/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: curPass,
          password: newPass,
          confirmPassword: confirmPass,
        }),
      });
      // Changing the password ends every session, this browser continues on the new one
      const nextUser = res.user ?? user;
      if (res.accessToken && res.refreshToken && nextUser) {
        setSession(res.accessToken, res.refreshToken, nextUser);
      }
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setSecMsg({ type: 'success', text: 'Your password has been updated.' });
    } catch (err) {
      setSecMsg({
        type: 'error',
        text:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to update your password right now. Please try again.',
      });
    } finally {
      setSecBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-30 h-16 border-b border-[#E2E8F0] bg-white px-4 lg:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden rounded-lg p-2 text-[#475569] hover:bg-[#F1F5F9]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0049C9] text-white">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#0F172A]">Shopixo Editorial Studio</p>
            <p className="text-[11px] text-[#64748B]">
              {user?.fullName} • @{user?.username || 'blogger'} • {user?.bloggerRole || 'BLOGGER'} • {user?.bloggerId || ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <UniversalNotificationBell
            onOpenCenter={() => setTab('NOTIFICATIONS')}
            label="Alerts"
          />
          {hasPerm('blog.article.create') && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setSelectedArticleId(null);
                setTab('CREATE');
              }}
            >
              <FilePlus2 className="h-4 w-4" /> New Article
            </Button>
          )}
          <Button size="sm" variant="danger" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" /> Sign Out
          </Button>
        </div>
      </header>

      <div className="flex-1 flex relative">
        <aside
          className={`${
            mobileOpen ? 'fixed inset-y-16 left-0 z-20 block' : 'hidden'
          } lg:block w-60 shrink-0 border-r border-[#E2E8F0] bg-white p-3 space-y-1`}
        >
          {sidebar
            .filter((s) => s.visible)
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'CREATE') setSelectedArticleId(null);
                    setTab(item.key);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                    tab === item.key
                      ? 'bg-[#EFF6FF] text-[#0049C9]'
                      : 'text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </aside>

        <main className="flex-1 p-4 lg:p-6 space-y-5 overflow-x-hidden">
          {tab === 'DASHBOARD' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-3">
                {(
                  [
                    ['Total Articles', Number(ov.totalArticles ?? 0), 'text-[#0049C9]'],
                    ['Drafts', Number(ov.draftArticles ?? 0), 'text-[#475569]'],
                    ['Pending Review', Number(ov.submittedForReview ?? 0), 'text-[#D97706]'],
                    ['Approved', Number(ov.approvedArticles ?? 0), 'text-[#0284C7]'],
                    ['Published', Number(ov.publishedArticles ?? 0), 'text-[#059669]'],
                    ['Scheduled', Number(ov.scheduledArticles ?? 0), 'text-[#7C3AED]'],
                    ['Rejected', Number(ov.rejectedArticles ?? 0), 'text-[#DC2626]'],
                    ['Total Views', Number(ov.totalViews ?? 0), 'text-[#0049C9]'],
                    ['Total Readers', Number(ov.totalReaders ?? 0), 'text-[#0F172A]'],
                    ['Avg Read Time', `${Number(ov.avgReadingTimeMinutes ?? 0)}m`, 'text-[#047857]'],
                  ] as Array<[string, string | number, string]>
                ).map(([label, val, cls]) => (
                  <Card key={String(label)}>
                    <CardBody className="p-3.5">
                      <p className="text-[11px] font-semibold text-[#64748B]">{label}</p>
                      <p className={`mt-1 text-xl font-black ${cls}`}>{String(val)}</p>
                    </CardBody>
                  </Card>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                  <CardHeader title="Category Views & Article Distribution" />
                  <CardBody className="space-y-2.5 text-xs">
                    {((ov.categoryPerformance as Array<{ category: string; articles: number; views: number }>) ?? []).map((c) => (
                      <div key={c.category} className="flex justify-between rounded-xl border p-2.5">
                        <span className="font-bold">{c.category}</span>
                        <span>
                          {c.articles} articles • {c.views} views
                        </span>
                      </div>
                    ))}
                  </CardBody>
                </Card>
                <Card>
                  <CardHeader title="Monthly Content Activity" />
                  <CardBody className="space-y-2 text-xs">
                    {((ov.monthlyActivity as Array<{ month: string; created: number; published: number }>) ?? []).map((m) => (
                      <div key={m.month} className="flex justify-between rounded-xl border p-2.5">
                        <span className="font-mono font-bold">{m.month}</span>
                        <span>
                          Created: {m.created} • Published: {m.published}
                        </span>
                      </div>
                    ))}
                  </CardBody>
                </Card>
              </div>
            </div>
          )}

          {tab === 'CREATE' && (
            <RichArticleEditor
              articleId={selectedArticleId}
              userPermissions={perms}
              userId={user?.id || ''}
              onSaved={(art) => setSelectedArticleId(art._id)}
              onDeleted={() => {
                setSelectedArticleId(null);
                setTab('MY_ARTICLES');
              }}
            />
          )}

          {isListTab && (
            <div className="space-y-3">
              <div className="flex gap-2 max-w-md">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search articles..."
                  className="flex-1 rounded-xl border border-[#CBD5E1] px-3.5 py-2 text-xs bg-white"
                />
              </div>
              {articlesQuery.isLoading && <Skeleton className="h-40 w-full" />}
              {articlesQuery.isError && (
                <ErrorState
                  title="Unable to load articles"
                  message="Please check your connection and try again."
                  onRetry={() => void articlesQuery.refetch()}
                />
              )}
              {articlesQuery.isSuccess && articles.length === 0 && (
                <EmptyState
                  icon={BookOpen}
                  title={search ? 'No articles match your search' : EMPTY_LIST_TITLES[tab] || 'No articles yet'}
                  description={
                    tab === 'FEEDBACK'
                      ? 'Comments from editors on your articles will appear here.'
                      : 'Articles will appear here once there are any in this list.'
                  }
                />
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {articles.map((art) => (
                  <Card key={art._id}>
                    <CardBody className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <Badge
                          tone={
                            art.status === 'PUBLISHED'
                              ? 'emerald'
                              : art.status === 'REJECTED'
                                ? 'danger'
                                : 'blue'
                          }
                        >
                          {art.status}
                        </Badge>
                        <span className="text-[#64748B]">
                          Rev #{art.revisionNumber} • {art.viewCount} views
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold text-[#0F172A]">{art.title}</h3>
                      <p className="text-[#475569] line-clamp-2">{art.shortDescription}</p>
                      {(art.editorialFeedback || art.rejectionReason) && (
                        <p className="rounded bg-[#FFFBEB] p-2 text-[11px] text-[#92400E]">
                          Feedback: {art.rejectionReason || art.editorialFeedback}
                        </p>
                      )}
                      <div className="pt-1 flex justify-end">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setSelectedArticleId(art._id);
                            setTab('CREATE');
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Open in Editor
                        </Button>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {tab === 'MEDIA' && (
            <Card>
              <CardHeader title="Cloudinary Blog Media Library" />
              <CardBody className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(mediaQuery.data ?? []).map((m, idx) => {
                  const asset = m as { url?: string; altText?: string };
                  return (
                    <div key={idx} className="rounded-xl border overflow-hidden bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={asset.url} alt={asset.altText || 'Blog media'} className="h-32 w-full object-cover" />
                      <p className="p-2 text-[11px] truncate text-[#475569]">{asset.altText || asset.url}</p>
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          )}

          {tab === 'ANALYTICS' && (
            <Card>
              <CardHeader title={`Analytics (${String(ov.scope || 'OWN')})`} />
              <CardBody className="text-xs space-y-2">
                <p>Total Views: {String(ov.totalViews ?? 0)}</p>
                <p>Total Readers: {String(ov.totalReaders ?? 0)}</p>
                <p>Average Reading Time: {String(ov.avgReadingTimeMinutes ?? 1)} mins</p>
              </CardBody>
            </Card>
          )}

          {tab === 'NOTIFICATIONS' && (
            <UniversalNotificationCenter portalLabel="Shopixo Editorial Studio" />
          )}

          {tab === 'PROFILE' && user && (
            <Card className="max-w-xl">
              <CardHeader title="Blogger Profile & Editorial Permissions" />
              <CardBody className="space-y-3 text-xs">
                <p><strong>Name:</strong> {user.fullName}</p>
                <p><strong>Blogger ID:</strong> {user.bloggerId || 'N/A'}</p>
                <p><strong>Username:</strong> @{user.username || 'N/A'}</p>
                <p><strong>Editorial Role:</strong> {user.bloggerRole || 'BLOGGER'}</p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {(user.permissions || []).map((p) => (
                    <Badge key={p} tone="blue">{p}</Badge>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {tab === 'SECURITY' && (
            <Card className="max-w-md">
              <CardHeader title="Change Blogger Password" />
              <CardBody>
                <form onSubmit={handlePasswordChange} className="space-y-3">
                  {secMsg && (
                    <p
                      role={secMsg.type === 'error' ? 'alert' : 'status'}
                      className={
                        secMsg.type === 'error'
                          ? 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700'
                          : 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800'
                      }
                    >
                      {secMsg.text}
                    </p>
                  )}
                  <input
                    type="password"
                    required
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="New strong password"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <Button type="submit" variant="primary" loading={secBusy}>
                    <Shield className="h-4 w-4" /> Update Password
                  </Button>
                </form>
              </CardBody>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}
