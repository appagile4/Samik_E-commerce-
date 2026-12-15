'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Mail,
  Plus,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import {
  useAssignAdminArticleMutation,
  useCreateAdminBloggerMutation,
  useGetAdminArticleRevisionsQuery,
  useGetAdminBlogArticlesQuery,
  useGetAdminBlogCategoriesQuery,
  useGetAdminBlogLogsQuery,
  useGetAdminBlogOverviewQuery,
  useGetAdminBlogPermissionsQuery,
  useGetAdminBloggerRolesQuery,
  useGetAdminBloggersQuery,
  usePublishBlogArticleMutation,
  useResendBloggerInviteMutation,
  useReviewBlogArticleMutation,
  useUnpublishBlogArticleMutation,
  useUpdateAdminBloggerMutation,
  useUpsertAdminBlogCategoryMutation,
  useUpsertAdminBloggerRoleMutation,
} from '@/store/blogApi';

type SubTab =
  | 'OVERVIEW'
  | 'BLOGGERS'
  | 'CREATE_BLOGGER'
  | 'ROLES_PERMS'
  | 'CATEGORIES'
  | 'ARTICLES'
  | 'LOGS';

export function AdminBloggerManagementSection() {
  const [subTab, setSubTab] = useState<SubTab>('OVERVIEW');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [articleStatusFilter, setArticleStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedBloggerId, setSelectedBloggerId] = useState<string | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Create Blogger form
  const [fullName, setFullName] = useState('');
  const [bloggerId, setBloggerId] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [username, setUsername] = useState('');
  const [bloggerRole, setBloggerRole] = useState<'BLOGGER' | 'SENIOR_BLOGGER' | 'CONTENT_EDITOR' | 'BLOG_MANAGER'>('BLOGGER');
  const [assignedCategories, setAssignedCategories] = useState<string[]>([]);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  // Edit blogger state
  const [editRole, setEditRole] = useState('BLOGGER');
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [editCats, setEditCats] = useState<string[]>([]);

  // Category form
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Role edit form
  const [editRoleTplCode, setEditRoleTplCode] = useState('BLOGGER');
  const [editRoleTplName, setEditRoleTplName] = useState('Blogger / Author');
  const [editRoleTplPerms, setEditRoleTplPerms] = useState<string[]>([]);

  // Article moderation form
  const [reviewComment, setReviewComment] = useState('');
  const [assignAuthorId, setAssignAuthorId] = useState('');
  const [assignEditorId, setAssignEditorId] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const overviewQuery = useGetAdminBlogOverviewQuery();
  const bloggersQuery = useGetAdminBloggersQuery({
    status: statusFilter,
    search: search || undefined,
  });
  const rolesQuery = useGetAdminBloggerRolesQuery();
  const permsQuery = useGetAdminBlogPermissionsQuery();
  const categoriesQuery = useGetAdminBlogCategoriesQuery();
  const articlesQuery = useGetAdminBlogArticlesQuery({
    status: articleStatusFilter,
    search: search || undefined,
  });
  const revisionsQuery = useGetAdminArticleRevisionsQuery(selectedArticleId || '', {
    skip: !selectedArticleId,
  });
  const logsQuery = useGetAdminBlogLogsQuery({ limit: 80 });

  const [createBlogger, createState] = useCreateAdminBloggerMutation();
  const [updateBlogger] = useUpdateAdminBloggerMutation();
  const [resendInvite] = useResendBloggerInviteMutation();
  const [upsertRole] = useUpsertAdminBloggerRoleMutation();
  const [upsertCategory] = useUpsertAdminBlogCategoryMutation();
  const [reviewArticle] = useReviewBlogArticleMutation();
  const [publishArticle] = usePublishBlogArticleMutation();
  const [unpublishArticle] = useUnpublishBlogArticleMutation();
  const [assignArticle] = useAssignAdminArticleMutation();

  const groupedPerms = useMemo(() => {
    const map: Record<string, Array<{ key: string; label: string }>> = {};
    for (const p of permsQuery.data ?? []) {
      map[p.group] = map[p.group] || [];
      map[p.group].push(p);
    }
    return map;
  }, [permsQuery.data]);

  const applyRolePreset = (code: string) => {
    const found = (rolesQuery.data ?? []).find((r) => r.code === code);
    setSelectedPerms(found?.permissions ?? []);
  };

  const handleCreateBlogger = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createBlogger({
        fullName,
        bloggerId: bloggerId || undefined,
        email,
        mobileNumber: mobileNumber || undefined,
        username,
        bloggerRole,
        assignedCategories,
        permissions: selectedPerms,
        bio: bio || undefined,
        internalNotes: internalNotes || undefined,
      }).unwrap();
      setFullName('');
      setBloggerId('');
      setEmail('');
      setMobileNumber('');
      setUsername('');
      setBio('');
      setInternalNotes('');
      setSubTab('BLOGGERS');
      notify('Blogger account provisioned & activation invitation sent.');
    } catch (err) {
      notify((err as { data?: { message?: string } })?.data?.message || 'Failed creating blogger');
    }
  };

  const handleExportCsv = async () => {
    const tokens = window.localStorage.getItem('shopixo_auth_tokens');
    const parsed = tokens ? (JSON.parse(tokens) as { accessToken?: string }) : null;
    const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
    const res = await fetch(`${base}/blog/admin/articles/export/csv`, {
      headers: parsed?.accessToken ? { Authorization: `Bearer ${parsed.accessToken}` } : {},
    });
    if (!res.ok) return;
    const csv = await res.text();
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shopixo-blog-articles-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const ov = (overviewQuery.data ?? {}) as Record<string, unknown>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#0F172A] flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#0049C9]" />
            Blogger &amp; Editorial Management System
          </h2>
          <p className="text-xs text-[#64748B]">
            Create Blogger accounts, manage editorial roles &amp; categories, review pending submissions &amp; monitor published articles.
          </p>
        </div>
        <Button size="sm" variant="primary" onClick={() => setSubTab('CREATE_BLOGGER')}>
          <UserPlus className="h-4 w-4" /> Create Blogger Account
        </Button>
      </div>

      {toast && (
        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-2.5 text-xs font-bold text-[#1D4ED8]">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-[#E2E8F0] pb-3">
        {(
          [
            ['OVERVIEW', 'Overview'],
            ['BLOGGERS', 'All Bloggers'],
            ['CREATE_BLOGGER', 'Create Blogger Account'],
            ['ROLES_PERMS', 'Roles & Permissions'],
            ['CATEGORIES', 'Blog Categories'],
            ['ARTICLES', 'Articles & Approvals'],
            ['LOGS', 'Blogger Activity Logs'],
          ] as Array<[SubTab, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === k
                ? 'bg-[#0049C9] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'OVERVIEW' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-3">
            {(
              [
                ['Total Bloggers', Number(ov.totalBloggers ?? 0), 'text-[#0F172A]'],
                ['Active Bloggers', Number(ov.activeBloggers ?? 0), 'text-[#059669]'],
                ['Suspended', Number(ov.suspendedBloggers ?? 0), 'text-[#DC2626]'],
                ['Total Articles', Number(ov.totalArticles ?? 0), 'text-[#0049C9]'],
                ['Pending Approval', Number(ov.pendingApproval ?? 0), 'text-[#D97706]'],
                ['Published', Number(ov.published ?? 0), 'text-[#059669]'],
                ['Scheduled', Number(ov.scheduled ?? 0), 'text-[#7C3AED]'],
                ['Rejected', Number(ov.rejected ?? 0), 'text-[#B91C1C]'],
                ['Drafts', Number(ov.drafts ?? 0), 'text-[#475569]'],
                ['Total Views', Number(ov.totalViews ?? 0), 'text-[#0284C7]'],
                ['Total Readers', Number(ov.totalReaders ?? 0), 'text-[#0F172A]'],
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

          <Card>
            <CardHeader title="Blogger Productivity & Views" />
            <CardBody className="space-y-2 text-xs">
              {((ov.bloggerPerformance as Array<Record<string, unknown>>) ?? []).map((b) => (
                <div
                  key={String(b.userId)}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] p-3"
                >
                  <div>
                    <p className="font-bold text-[#0F172A]">
                      {String(b.fullName)} (@{String(b.username)}) • {String(b.bloggerRole)}
                    </p>
                    <p className="text-[#64748B]">
                      Articles: {String(b.totalArticles)} • Published: {String(b.publishedCount)} • Pending: {String(b.pendingReviewCount)}
                    </p>
                  </div>
                  <Badge tone="blue">{String(b.totalViews)} Views</Badge>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      )}

      {subTab === 'BLOGGERS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className={selectedBloggerId ? 'xl:col-span-7' : 'xl:col-span-12'}>
            <Card>
              <CardHeader title="Blogger Accounts Directory" />
              <CardBody className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search blogger name, email, username..."
                    className="flex-1 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                  />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PENDING_ACTIVATION">PENDING_ACTIVATION</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                  </select>
                </div>

                <div className="space-y-2">
                  {(bloggersQuery.data ?? []).map((b) => (
                    <div
                      key={b.userId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0F172A]">
                          {b.fullName} <span className="font-mono text-[#0049C9]">({b.bloggerId})</span>
                        </p>
                        <p className="text-[#64748B]">
                          @{b.username} • {b.email} • Role: {b.bloggerRole}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={
                            b.accountStatus === 'ACTIVE'
                              ? 'emerald'
                              : b.accountStatus === 'SUSPENDED'
                                ? 'danger'
                                : 'amber'
                          }
                        >
                          {b.accountStatus}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedBloggerId(b.userId);
                            setEditRole(b.bloggerRole);
                            setEditPerms(b.permissions || []);
                            setEditCats(b.assignedCategories || []);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Configure
                        </Button>
                        {b.accountStatus !== 'SUSPENDED' ? (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              await updateBlogger({
                                userId: b.userId,
                                body: { accountStatus: 'SUSPENDED', reason: 'Admin suspension' },
                              }).unwrap();
                              notify(`${b.fullName} suspended.`);
                            }}
                          >
                            Suspend
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={async () => {
                              await updateBlogger({
                                userId: b.userId,
                                body: { accountStatus: 'ACTIVE', reason: 'Admin reactivation' },
                              }).unwrap();
                              notify(`${b.fullName} reactivated.`);
                            }}
                          >
                            Activate
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          </div>

          {selectedBloggerId && (
            <div className="xl:col-span-5">
              <Card>
                <CardHeader title="Edit Blogger Role, Categories & Permissions" />
                <CardBody className="space-y-3 text-xs">
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-2 font-bold"
                  >
                    {(rolesQuery.data ?? []).map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <div>
                    <p className="font-bold mb-1">Assigned Categories (blank = all active)</p>
                    <div className="flex flex-wrap gap-2">
                      {(categoriesQuery.data ?? []).map((c) => (
                        <label key={c.slug} className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editCats.includes(c.slug)}
                            onChange={(e) =>
                              setEditCats((prev) =>
                                e.target.checked
                                  ? [...prev, c.slug]
                                  : prev.filter((x) => x !== c.slug),
                              )
                            }
                          />
                          <span>{c.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-lg border p-2 space-y-1">
                    {(permsQuery.data ?? []).map((p) => (
                      <label key={p.key} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editPerms.includes(p.key)}
                          onChange={(e) =>
                            setEditPerms((prev) =>
                              e.target.checked
                                ? [...prev, p.key]
                                : prev.filter((x) => x !== p.key),
                            )
                          }
                        />
                        <span>{p.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        await updateBlogger({
                          userId: selectedBloggerId,
                          body: {
                            bloggerRole: editRole,
                            assignedCategories: editCats,
                            permissions: editPerms,
                            reason: 'Super Admin role/permission update',
                          },
                        }).unwrap();
                        notify('Blogger permissions updated & applied immediately.');
                      }}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Save Changes
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await resendInvite(selectedBloggerId).unwrap();
                        notify('Activation invitation re-emailed.');
                      }}
                    >
                      <Mail className="h-3.5 w-3.5" /> Resend Invite
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </div>
          )}
        </div>
      )}

      {subTab === 'CREATE_BLOGGER' && (
        <Card>
          <CardHeader
            title="Create Blogger Account"
            subtitle="Provision writer, senior blogger, content editor or blog manager with activation invite."
          />
          <CardBody>
            <form onSubmit={handleCreateBlogger} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name *"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username * (e.g. aarav_writes)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={bloggerId}
                  onChange={(e) => setBloggerId(e.target.value)}
                  placeholder="Blogger ID (auto if blank)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
                />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address *"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="Mobile Number"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <select
                  value={bloggerRole}
                  onChange={(e) => {
                    const v = e.target.value as 'BLOGGER' | 'SENIOR_BLOGGER' | 'CONTENT_EDITOR' | 'BLOG_MANAGER';
                    setBloggerRole(v);
                    applyRolePreset(v);
                  }}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold"
                >
                  {(rolesQuery.data ?? []).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <input
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Author Bio (shown publicly under published articles)"
                  className="md:col-span-2 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Internal Editorial Notes"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-2 text-xs">
                <p className="font-bold text-[#0F172A]">Assigned Blog Categories</p>
                <div className="flex flex-wrap gap-3">
                  {(categoriesQuery.data ?? []).map((c) => (
                    <label key={c.slug} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={assignedCategories.includes(c.slug)}
                        onChange={(e) =>
                          setAssignedCategories((prev) =>
                            e.target.checked
                              ? [...prev, c.slug]
                              : prev.filter((x) => x !== c.slug),
                          )
                        }
                      />
                      <span>{c.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#0F172A]">
                    Granular Permissions ({selectedPerms.length} selected)
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyRolePreset(bloggerRole)}
                  >
                    Load Role Defaults
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {Object.entries(groupedPerms).map(([group, list]) => (
                    <div key={group} className="rounded-xl border border-[#E2E8F0] p-3 space-y-1">
                      <p className="text-[11px] font-extrabold text-[#0049C9]">{group}</p>
                      <div className="space-y-1 max-h-48 overflow-y-auto text-[11px]">
                        {list.map((p) => (
                          <label key={p.key} className="flex items-start gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedPerms.includes(p.key)}
                              onChange={(e) =>
                                setSelectedPerms((prev) =>
                                  e.target.checked
                                    ? [...prev, p.key]
                                    : prev.filter((x) => x !== p.key),
                                )
                              }
                            />
                            <span>{p.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" disabled={createState.isLoading}>
                <UserPlus className="h-4 w-4" />
                {createState.isLoading ? 'Creating Blogger...' : 'Provision Blogger & Send Invite'}
              </Button>
            </form>
          </CardBody>
        </Card>
      )}

      {subTab === 'ROLES_PERMS' && (
        <Card>
          <CardHeader title="Configure Blogger Role Permission Templates" />
          <CardBody className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              {(rolesQuery.data ?? []).map((r) => (
                <Button
                  key={r.code}
                  size="sm"
                  variant={editRoleTplCode === r.code ? 'primary' : 'outline'}
                  onClick={() => {
                    setEditRoleTplCode(r.code);
                    setEditRoleTplName(r.name);
                    setEditRoleTplPerms(r.permissions || []);
                  }}
                >
                  {r.name}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 rounded-xl border p-3 max-h-64 overflow-y-auto">
              {(permsQuery.data ?? []).map((p) => (
                <label key={p.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editRoleTplPerms.includes(p.key)}
                    onChange={(e) =>
                      setEditRoleTplPerms((prev) =>
                        e.target.checked ? [...prev, p.key] : prev.filter((x) => x !== p.key),
                      )
                    }
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                await upsertRole({
                  code: editRoleTplCode,
                  name: editRoleTplName,
                  permissions: editRoleTplPerms,
                }).unwrap();
                notify(`Updated ${editRoleTplCode} template.`);
              }}
            >
              Save Role Template
            </Button>
          </CardBody>
        </Card>
      )}

      {subTab === 'CATEGORIES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader title="Public Blog Categories" />
            <CardBody className="space-y-2 text-xs">
              {(categoriesQuery.data ?? []).map((c) => (
                <div key={c.slug} className="flex justify-between rounded-xl border p-3">
                  <div>
                    <p className="font-bold text-[#0F172A]">{c.name}</p>
                    <p className="text-[#64748B]">/{c.slug} • {c.description}</p>
                  </div>
                  <Badge tone="blue">{c.articleCount} articles</Badge>
                </div>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Create or Update Blog Category" />
            <CardBody className="space-y-3 text-xs">
              <input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category Name *"
                className="w-full rounded-xl border px-3 py-2"
              />
              <input
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                placeholder="URL Slug (auto if blank)"
                className="w-full rounded-xl border px-3 py-2 font-mono"
              />
              <input
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Description"
                className="w-full rounded-xl border px-3 py-2"
              />
              <Button
                variant="primary"
                onClick={async () => {
                  await upsertCategory({
                    name: catName,
                    slug: catSlug || undefined,
                    description: catDesc,
                  }).unwrap();
                  setCatName('');
                  setCatSlug('');
                  setCatDesc('');
                  notify('Blog category saved.');
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Save Category
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {subTab === 'ARTICLES' && (
        <div className="space-y-3">
          <Card>
            <CardBody className="p-3.5 flex flex-wrap gap-2 items-center justify-between">
              <div className="flex flex-wrap gap-2">
                {['ALL', 'DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'REJECTED'].map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={articleStatusFilter === st ? 'primary' : 'outline'}
                    onClick={() => setArticleStatusFilter(st)}
                  >
                    {st}
                  </Button>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" /> Export Articles CSV
              </Button>
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 space-y-2">
              {(articlesQuery.data?.items ?? []).map((art) => (
                <Card key={art._id}>
                  <CardBody className="p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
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
                        <span className="font-mono text-[#64748B]">/{art.slug}</span>
                      </div>
                      <p className="mt-1 font-extrabold text-sm text-[#0F172A]">{art.title}</p>
                      <p className="text-[#64748B]">
                        By {art.authorName} • {art.categoryName} • Rev #{art.revisionNumber} • {art.viewCount} views
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => setSelectedArticleId(art._id)}>
                        <Eye className="h-3.5 w-3.5" /> Inspect / Moderate
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>

            <div className="xl:col-span-5">
              {selectedArticleId ? (
                <Card>
                  <CardHeader title="Super Admin Editorial Controls & Revisions" />
                  <CardBody className="space-y-3 text-xs">
                    <textarea
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Review note / rejection reason..."
                      className="w-full rounded-xl border p-2.5"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await reviewArticle({
                            articleId: selectedArticleId,
                            decision: 'APPROVED',
                            comment: reviewComment || 'Approved by Super Admin',
                          }).unwrap();
                          notify('Article approved.');
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await reviewArticle({
                            articleId: selectedArticleId,
                            decision: 'CHANGES_REQUESTED',
                            comment: reviewComment || 'Please revise and resubmit',
                          }).unwrap();
                          notify('Changes requested.');
                        }}
                      >
                        Request Changes
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await reviewArticle({
                            articleId: selectedArticleId,
                            decision: 'REJECTED',
                            reason: reviewComment || 'Rejected by editorial admin',
                          }).unwrap();
                          notify('Article rejected.');
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await publishArticle({ articleId: selectedArticleId }).unwrap();
                          notify('Article published live!');
                        }}
                      >
                        Publish Now
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await unpublishArticle(selectedArticleId).unwrap();
                          notify('Article unpublished.');
                        }}
                      >
                        Unpublish
                      </Button>
                    </div>

                    <div className="border-t pt-2 space-y-2">
                      <p className="font-bold">Reassign Blogger / Editor</p>
                      <div className="flex gap-2">
                        <select
                          value={assignAuthorId}
                          onChange={(e) => setAssignAuthorId(e.target.value)}
                          className="flex-1 rounded-lg border px-2 py-1.5"
                        >
                          <option value="">Keep Author</option>
                          {(bloggersQuery.data ?? []).map((b) => (
                            <option key={b.userId} value={b.userId}>
                              Author: {b.fullName}
                            </option>
                          ))}
                        </select>
                        <select
                          value={assignEditorId}
                          onChange={(e) => setAssignEditorId(e.target.value)}
                          className="flex-1 rounded-lg border px-2 py-1.5"
                        >
                          <option value="">Select Editor</option>
                          {(bloggersQuery.data ?? []).map((b) => (
                            <option key={b.userId} value={b.userId}>
                              Editor: {b.fullName}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await assignArticle({
                              articleId: selectedArticleId,
                              bloggerUserId: assignAuthorId || undefined,
                              editorUserId: assignEditorId || undefined,
                            }).unwrap();
                            notify('Article assignment updated.');
                          }}
                        >
                          Assign
                        </Button>
                      </div>
                    </div>

                    <div className="border-t pt-2 space-y-1.5 max-h-48 overflow-y-auto">
                      <p className="font-bold">Revision History ({(revisionsQuery.data ?? []).length})</p>
                      {(revisionsQuery.data ?? []).map((rev, idx) => {
                        const r = rev as { revisionNumber?: number; editedByName?: string; changeSummary?: string };
                        return (
                          <div key={idx} className="rounded bg-[#F8FAFC] p-2">
                            <span className="font-bold">Rev #{r.revisionNumber}</span> by {r.editedByName} — {r.changeSummary}
                          </div>
                        );
                      })}
                    </div>
                  </CardBody>
                </Card>
              ) : (
                <Card>
                  <CardBody className="py-16 text-center text-xs text-[#64748B]">
                    Select an article to moderate approvals, publishing &amp; revisions.
                  </CardBody>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'LOGS' && (
        <Card>
          <CardHeader title="Immutable Blogger Activity Logs" />
          <CardBody className="space-y-1.5 max-h-[60vh] overflow-y-auto text-xs">
            {(logsQuery.data ?? []).map((log, i) => {
              const l = log as {
                action: string;
                actorId: string;
                actorRole: string;
                targetType: string;
                targetId: string;
                reason?: string;
                createdAt?: string;
              };
              return (
                <div key={i} className="flex justify-between rounded-lg border p-2.5">
                  <div>
                    <Badge tone="blue">{l.action}</Badge>{' '}
                    <span className="font-semibold">
                      {l.targetType}: {l.targetId}
                    </span>{' '}
                    <span className="text-[#64748B]">by {l.actorId}</span>
                    {l.reason && <p className="text-[#475569] mt-0.5">Note: {l.reason}</p>}
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    {l.createdAt ? new Date(l.createdAt).toLocaleString() : ''}
                  </span>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
