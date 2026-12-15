'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import {
  useAdminEscalateTicketMutation,
  useCreateAdminSupportStaffMutation,
  useGetAdminInvestigationsQuery,
  useGetAdminKbQuery,
  useGetAdminSlaRulesQuery,
  useGetAdminSupportDepartmentsQuery,
  useGetAdminSupportLogsQuery,
  useGetAdminSupportOverviewQuery,
  useGetAdminSupportPermissionsQuery,
  useGetAdminSupportRolesQuery,
  useGetAdminSupportStaffDetailQuery,
  useGetAdminSupportStaffQuery,
  useGetAdminSupportTicketDetailQuery,
  useGetAdminSupportTicketsQuery,
  useLazyGetAdminSupportStaffPasswordQuery,
  useOverrideAssignTicketMutation,
  useResendSupportInviteMutation,
  useReviewInvestigationMutation,
  useUpdateAdminSupportStaffMutation,
  useUpdateAdminSupportStaffPasswordMutation,
  useUpsertAdminKbMutation,
  useUpsertAdminSlaRuleMutation,
  useUpsertAdminSupportDepartmentMutation,
  useUpsertAdminSupportRoleMutation,
} from '@/store/supportOpsApi';

function generateSupportPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return pool[buf[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j =
      typeof window !== 'undefined' && window.crypto?.getRandomValues
        ? (() => {
            const b = new Uint32Array(1);
            window.crypto.getRandomValues(b);
            return b[0] % (i + 1);
          })()
        : Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

type SubTab =
  | 'OVERVIEW'
  | 'STAFF'
  | 'CREATE_STAFF'
  | 'DEPARTMENTS'
  | 'ROLES'
  | 'TICKETS'
  | 'INVESTIGATIONS'
  | 'SLA_KB'
  | 'LOGS';

export function AdminSupportManagementSection() {
  const [subTab, setSubTab] = useState<SubTab>('OVERVIEW');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [staffStatusFilter, setStaffStatusFilter] = useState('ALL');
  const [staffSearch, setStaffSearch] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatus, setTicketStatus] = useState('ALL');
  const [toast, setToast] = useState<string | null>(null);

  // Create Staff form
  const [fullName, setFullName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [departmentCode, setDepartmentCode] = useState('CUSTOMER_SUPPORT');
  const [supportRole, setSupportRole] = useState('SUPPORT_AGENT');
  const [ticketAccessScope, setTicketAccessScope] = useState<'ASSIGNED_ONLY' | 'TEAM' | 'DEPARTMENT'>('DEPARTMENT');
  const [supervisorId, setSupervisorId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [maxActiveTickets, setMaxActiveTickets] = useState(25);
  const [internalNotes, setInternalNotes] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [staffPassword, setStaffPassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(true);
  const [sendActivationInstead, setSendActivationInstead] = useState(false);

  // Staff password view & change state
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [loadingPasswordUserId, setLoadingPasswordUserId] = useState<string | null>(null);
  const [copiedUserKey, setCopiedUserKey] = useState<string | null>(null);
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [showNewStaffPassword, setShowNewStaffPassword] = useState(false);
  const [revokeSessionsOnPwChange, setRevokeSessionsOnPwChange] = useState(true);

  // Dept form
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [newDeptMode, setNewDeptMode] = useState<'MANUAL' | 'ROUND_ROBIN' | 'WORKLOAD' | 'CATEGORY' | 'PRIORITY'>('WORKLOAD');

  // Role edit form
  const [editRoleCode, setEditRoleCode] = useState('SUPPORT_AGENT');
  const [editRoleName, setEditRoleName] = useState('Support Agent');
  const [editRolePerms, setEditRolePerms] = useState<string[]>([]);

  // SLA form
  const [slaDept, setSlaDept] = useState('CUSTOMER_SUPPORT');
  const [slaPriority, setSlaPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('HIGH');
  const [slaFirstMin, setSlaFirstMin] = useState(60);
  const [slaResMin, setSlaResMin] = useState(720);

  // KB form
  const [kbTitle, setKbTitle] = useState('');
  const [kbAudience, setKbAudience] = useState<'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL'>('CUSTOMER');
  const [kbSummary, setKbSummary] = useState('');
  const [kbContent, setKbContent] = useState('');

  // Staff edit perms drawer state
  const [editStaffPerms, setEditStaffPerms] = useState<string[]>([]);
  const [editStaffDept, setEditStaffDept] = useState('');
  const [editStaffRole, setEditStaffRole] = useState('');
  const [editStaffScope, setEditStaffScope] = useState('DEPARTMENT');
  const [overrideAgentId, setOverrideAgentId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const overviewQuery = useGetAdminSupportOverviewQuery(deptFilter);
  const staffQuery = useGetAdminSupportStaffQuery({
    departmentCode: deptFilter,
    status: staffStatusFilter,
    search: staffSearch || undefined,
  });
  const staffDetailQuery = useGetAdminSupportStaffDetailQuery(selectedStaffId || '', {
    skip: !selectedStaffId,
  });
  const deptsQuery = useGetAdminSupportDepartmentsQuery();
  const rolesQuery = useGetAdminSupportRolesQuery();
  const permsQuery = useGetAdminSupportPermissionsQuery();
  const slaQuery = useGetAdminSlaRulesQuery(deptFilter === 'ALL' ? undefined : deptFilter);
  const kbQuery = useGetAdminKbQuery();
  const ticketsQuery = useGetAdminSupportTicketsQuery({
    departmentCode: deptFilter,
    status: ticketStatus,
    search: ticketSearch || undefined,
  });
  const ticketDetailQuery = useGetAdminSupportTicketDetailQuery(selectedTicketId || '', {
    skip: !selectedTicketId,
  });
  const investigationsQuery = useGetAdminInvestigationsQuery(deptFilter);
  const logsQuery = useGetAdminSupportLogsQuery({ limit: 80 });

  const [createStaff, createStaffState] = useCreateAdminSupportStaffMutation();
  const [updateStaff] = useUpdateAdminSupportStaffMutation();
  const [resendInvite] = useResendSupportInviteMutation();
  const [fetchStaffPassword] = useLazyGetAdminSupportStaffPasswordQuery();
  const [updateStaffPassword, updateStaffPwState] = useUpdateAdminSupportStaffPasswordMutation();
  const [upsertDept] = useUpsertAdminSupportDepartmentMutation();
  const [upsertRole] = useUpsertAdminSupportRoleMutation();
  const [upsertSla] = useUpsertAdminSlaRuleMutation();
  const [upsertKb] = useUpsertAdminKbMutation();
  const [overrideAssign] = useOverrideAssignTicketMutation();
  const [adminEscalate] = useAdminEscalateTicketMutation();
  const [reviewInvestigation] = useReviewInvestigationMutation();

  const groupedPerms = useMemo(() => {
    const map: Record<string, Array<{ key: string; label: string; description: string }>> = {};
    for (const p of permsQuery.data ?? []) {
      map[p.group] = map[p.group] || [];
      map[p.group].push(p);
    }
    return map;
  }, [permsQuery.data]);

  const applyRolePreset = (roleCode: string, dept: string) => {
    const roleObj = (rolesQuery.data ?? []).find((r) => r.code === roleCode);
    const base = roleObj?.permissions ?? [];
    const prefix =
      dept === 'SELLER_SUPPORT'
        ? 'support.seller.'
        : dept === 'DELIVERY_SUPPORT'
          ? 'support.delivery.'
          : 'support.customer.';
    const deptKeys = (permsQuery.data ?? [])
      .filter((p) => p.key.startsWith(prefix))
      .map((p) => p.key);
    setSelectedPerms(Array.from(new Set([...base, ...deptKeys])));
  };

  const handleToggleRevealPassword = async (userId: string) => {
    if (revealedPasswords[userId] !== undefined) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      return;
    }
    setLoadingPasswordUserId(userId);
    try {
      const res = await fetchStaffPassword(userId, false).unwrap();
      if (res.password) {
        setRevealedPasswords((prev) => ({ ...prev, [userId]: res.password as string }));
      } else {
        notify(
          res.hasPassword
            ? 'Legacy account password hash cannot be decrypted. Set a new password below to view & sync it.'
            : 'No password has been set yet (account is awaiting activation or password assignment).',
        );
      }
    } catch (err) {
      notify((err as { data?: { message?: string } })?.data?.message || 'Could not load password');
    } finally {
      setLoadingPasswordUserId(null);
    }
  };

  const handleCopyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedUserKey(key);
      setTimeout(() => setCopiedUserKey((curr) => (curr === key ? null : curr)), 2000);
    } catch {
      notify('Clipboard copy unavailable; please copy manually.');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPassword = sendActivationInstead ? '' : staffPassword.trim();
    if (!sendActivationInstead && trimmedPassword.length < 8) {
      notify('Please set an initial password of at least 8 characters (or choose email activation link).');
      return;
    }
    try {
      const createdRes = (await createStaff({
        fullName,
        employeeId: employeeId || undefined,
        email,
        mobileNumber: mobileNumber || undefined,
        departmentCode,
        supportRole,
        permissions: selectedPerms,
        ticketAccessScope,
        supervisorId: supervisorId || undefined,
        teamName: teamName || undefined,
        maxActiveTickets: Number(maxActiveTickets),
        internalNotes: internalNotes || undefined,
        password: trimmedPassword || undefined,
      }).unwrap()) as { message?: string; profile?: { userId?: string } };
      if (createdRes?.profile?.userId && trimmedPassword) {
        setRevealedPasswords((prev) => ({
          ...prev,
          [createdRes.profile!.userId!]: trimmedPassword,
        }));
      }
      setFullName('');
      setEmployeeId('');
      setEmail('');
      setMobileNumber('');
      setInternalNotes('');
      setStaffPassword('');
      setSendActivationInstead(false);
      setSubTab('STAFF');
      notify(
        createdRes?.message ||
          (trimmedPassword
            ? 'Support staff account created and activated with the configured password.'
            : 'Support staff provisioned. Activation email dispatched.'),
      );
    } catch (err) {
      notify((err as { data?: { message?: string } })?.data?.message || 'Provisioning failed');
    }
  };

  const handleDownloadCsv = async () => {
    const tokens = window.localStorage.getItem('shopixo_auth_tokens');
    const parsed = tokens ? (JSON.parse(tokens) as { accessToken?: string }) : null;
    const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';
    const res = await fetch(`${base}/support-ops/admin/tickets/export/csv?departmentCode=${deptFilter}`, {
      headers: parsed?.accessToken ? { Authorization: `Bearer ${parsed.accessToken}` } : {},
    });
    if (!res.ok) return;
    const csv = await res.text();
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `shopixo-support-tickets-${deptFilter.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ov = overviewQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#0F172A] flex items-center gap-2">
            <Headphones className="h-5 w-5 text-[#0049C9]" />
            Enterprise Support Management Console
          </h2>
          <p className="text-xs text-[#64748B]">
            Provision Customer/Seller/Delivery Support accounts, enforce department isolation, monitor tickets &amp; SLA compliance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold"
          >
            <option value="ALL">All Support Departments</option>
            {(deptsQuery.data ?? []).map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
          <Button size="sm" variant="primary" onClick={() => setSubTab('CREATE_STAFF')}>
            <UserPlus className="h-4 w-4" /> Create Support Account
          </Button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-2.5 text-xs font-bold text-[#1D4ED8]">
          {toast}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2E8F0] pb-3">
        {(
          [
            ['OVERVIEW', 'Overview'],
            ['STAFF', 'All Support Staff'],
            ['CREATE_STAFF', 'Create Support Account'],
            ['DEPARTMENTS', 'Departments & Auto-Assign'],
            ['ROLES', 'Roles & Permissions'],
            ['TICKETS', 'All Tickets Monitoring'],
            ['INVESTIGATIONS', 'Approval Requests'],
            ['SLA_KB', 'SLA & Knowledge Base'],
            ['LOGS', 'Support Activity Logs'],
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
            {[
              ['Support Employees', ov?.totalEmployees ?? 0, 'text-[#0F172A]'],
              ['Active Staff', ov?.activeEmployees ?? 0, 'text-[#059669]'],
              ['Suspended Staff', ov?.suspendedEmployees ?? 0, 'text-[#DC2626]'],
              ['Total Tickets', ov?.totalTickets ?? 0, 'text-[#0049C9]'],
              ['Unassigned Queue', ov?.unassignedTickets ?? 0, 'text-[#D97706]'],
              ['Escalated Tickets', ov?.escalatedTickets ?? 0, 'text-[#B91C1C]'],
              ['Resolved Tickets', ov?.resolvedTickets ?? 0, 'text-[#047857]'],
              ['Overdue SLA', ov?.overdueTickets ?? 0, 'text-[#DC2626]'],
              ['Avg First Resp', `${ov?.avgFirstResponseMinutes ?? 0}m`, 'text-[#0F172A]'],
              ['Avg Resolution', `${ov?.avgResolutionMinutes ?? 0}m`, 'text-[#0F172A]'],
              ['SLA Compliance', `${ov?.slaCompliancePct ?? 100}%`, 'text-[#059669]'],
              ['CSAT Score', `${ov?.csatScore ?? 0}/5`, 'text-[#0049C9]'],
            ].map(([label, val, cls]) => (
              <Card key={String(label)}>
                <CardBody className="p-3.5">
                  <p className="text-[11px] font-semibold text-[#64748B]">{label}</p>
                  <p className={`mt-1 text-xl font-black ${cls}`}>{val}</p>
                </CardBody>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader title="Department Workload" />
              <CardBody className="space-y-2.5">
                {(ov?.departmentWorkload ?? []).map((w) => (
                  <div
                    key={w.departmentCode}
                    className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-3 text-xs"
                  >
                    <span className="font-bold">{w.departmentCode}</span>
                    <div className="flex gap-2">
                      <Badge tone="blue">Total: {w.total}</Badge>
                      <Badge tone="amber">Open: {w.open}</Badge>
                      <Badge tone="danger">Escalated: {w.escalated}</Badge>
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Employee Performance & SLA Quality" />
              <CardBody className="space-y-2 max-h-72 overflow-y-auto">
                {(ov?.employeePerformance ?? []).map((emp) => (
                  <div
                    key={emp.userId}
                    className="flex items-center justify-between rounded-xl border border-[#E2E8F0] p-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#0F172A]">
                        {emp.fullName} <span className="font-mono text-[#64748B]">({emp.employeeId})</span>
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {emp.departmentCode} • Active {emp.activeTicketCount}/{emp.maxActiveTickets} • Resolved {emp.resolvedCount} • Reopened {emp.reopenCount}
                      </p>
                    </div>
                    <Badge tone={emp.slaCompliancePct >= 90 ? 'emerald' : 'amber'}>
                      SLA {emp.slaCompliancePct}%
                    </Badge>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {subTab === 'STAFF' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className={selectedStaffId ? 'xl:col-span-7' : 'xl:col-span-12'}>
            <Card>
              <CardHeader
                title="Support Staff Directory"
                subtitle="View activation status, department scope, active tickets & security state"
              />
              <CardBody className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <input
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="Search name, email, Employee ID..."
                    className="flex-1 min-w-48 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                  />
                  <select
                    value={staffStatusFilter}
                    onChange={(e) => setStaffStatusFilter(e.target.value)}
                    className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
                  >
                    <option value="ALL">All Status</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PENDING_ACTIVATION">PENDING_ACTIVATION</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="DEACTIVATED">DEACTIVATED</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="py-2.5 pr-3">Employee</th>
                        <th className="py-2.5 pr-3">Department</th>
                        <th className="py-2.5 pr-3">Role / Scope</th>
                        <th className="py-2.5 pr-3">Load</th>
                        <th className="py-2.5 pr-3">Password</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {(staffQuery.data ?? []).map((s) => (
                        <tr key={s.userId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-[#0F172A]">{s.fullName}</p>
                            <p className="text-[11px] text-[#64748B]">
                              {s.employeeId} • {s.email}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">{s.departmentCode}</td>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold">{s.supportRole}</p>
                            <p className="text-[11px] text-[#64748B]">{s.ticketAccessScope}</p>
                          </td>
                          <td className="py-2.5 pr-3">
                            {s.activeTicketCount}/{s.maxActiveTickets}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-1.5">
                              {revealedPasswords[s.userId] ? (
                                <span className="font-mono text-[11px] bg-[#F1F5F9] px-1.5 py-0.5 rounded border border-[#E2E8F0] text-[#0F172A]">
                                  {revealedPasswords[s.userId]}
                                </span>
                              ) : (
                                <span className="font-mono text-[11px] text-[#64748B]">
                                  {s.hasPassword ? '••••••••' : 'Not set'}
                                </span>
                              )}
                              {s.hasPassword ? (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleRevealPassword(s.userId)}
                                  disabled={loadingPasswordUserId === s.userId}
                                  title={revealedPasswords[s.userId] ? 'Hide password' : 'View password'}
                                  className="rounded p-1 hover:bg-[#F1F5F9] text-[#475569] disabled:opacity-50"
                                >
                                  {revealedPasswords[s.userId] ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              ) : null}
                              {revealedPasswords[s.userId] ? (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(revealedPasswords[s.userId], `row-${s.userId}`)}
                                  title="Copy password"
                                  className="rounded p-1 hover:bg-[#F1F5F9] text-[#0049C9]"
                                >
                                  {copiedUserKey === `row-${s.userId}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge
                              tone={
                                s.accountStatus === 'ACTIVE'
                                  ? 'emerald'
                                  : s.accountStatus === 'SUSPENDED'
                                    ? 'danger'
                                    : 'amber'
                              }
                            >
                              {s.accountStatus}
                            </Badge>
                          </td>
                          <td className="py-2.5 flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedStaffId(s.userId);
                                setEditStaffPerms(s.permissions || []);
                                setEditStaffDept(s.departmentCode);
                                setEditStaffRole(s.supportRole);
                                setEditStaffScope(s.ticketAccessScope);
                                setNewStaffPassword('');
                                setShowNewStaffPassword(false);
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" /> Inspect
                            </Button>
                            {s.accountStatus !== 'SUSPENDED' ? (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={async () => {
                                  await updateStaff({
                                    userId: s.userId,
                                    body: { accountStatus: 'SUSPENDED', reason: 'Admin suspension' },
                                  }).unwrap();
                                  notify(`${s.fullName} suspended and active sessions revoked.`);
                                }}
                              >
                                Suspend
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={async () => {
                                  await updateStaff({
                                    userId: s.userId,
                                    body: { accountStatus: 'ACTIVE', reason: 'Reactivated by admin' },
                                  }).unwrap();
                                  notify(`${s.fullName} reactivated.`);
                                }}
                              >
                                Activate
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          </div>

          {selectedStaffId && staffDetailQuery.data && (
            <div className="xl:col-span-5 space-y-3">
              <Card>
                <CardHeader
                  title="Employee Governance, Tickets & Activity"
                  subtitle={`Live audit view for user ${selectedStaffId}`}
                />
                <CardBody className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editStaffDept}
                      onChange={(e) => setEditStaffDept(e.target.value)}
                      className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                    >
                      {(deptsQuery.data ?? []).map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editStaffRole}
                      onChange={(e) => setEditStaffRole(e.target.value)}
                      className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                    >
                      {(rolesQuery.data ?? []).map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editStaffScope}
                      onChange={(e) => setEditStaffScope(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                    >
                      <option value="ASSIGNED_ONLY">Scope: ASSIGNED_ONLY</option>
                      <option value="TEAM">Scope: TEAM</option>
                      <option value="DEPARTMENT">Scope: DEPARTMENT</option>
                    </select>
                  </div>

                  <div>
                    <p className="font-bold text-[#0F172A] mb-1.5">
                      Custom Assigned Permissions ({editStaffPerms.length})
                    </p>
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-[#E2E8F0] p-2 space-y-1">
                      {(permsQuery.data ?? []).map((p) => (
                        <label key={p.key} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editStaffPerms.includes(p.key)}
                            onChange={(e) =>
                              setEditStaffPerms((prev) =>
                                e.target.checked
                                  ? [...prev, p.key]
                                  : prev.filter((x) => x !== p.key),
                              )
                            }
                          />
                          <span>
                            {p.label} <span className="text-[#94A3B8]">({p.group})</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        await updateStaff({
                          userId: selectedStaffId,
                          body: {
                            departmentCode: editStaffDept,
                            supportRole: editStaffRole,
                            ticketAccessScope: editStaffScope,
                            permissions: editStaffPerms,
                            reason: 'Super Admin permission sync',
                          },
                        }).unwrap();
                        notify('Permissions updated & synchronized immediately.');
                      }}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Save Changes
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await resendInvite(selectedStaffId).unwrap();
                        setRevealedPasswords((prev) => {
                          const next = { ...prev };
                          delete next[selectedStaffId];
                          return next;
                        });
                        notify('Fresh expiring activation invite emailed.');
                      }}
                    >
                      <Mail className="h-3.5 w-3.5" /> Reset Access / Resend Invite
                    </Button>
                  </div>

                  {/* Login Credentials & Password Management */}
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-[#0F172A] flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-[#0049C9]" />
                        Support Login Password
                      </p>
                      <span className="text-[11px] font-mono text-[#64748B]">
                        {(staffDetailQuery.data.profile as { email?: string })?.email}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">Current Password</p>
                        <p className="font-mono text-xs font-semibold text-[#0F172A] break-all">
                          {revealedPasswords[selectedStaffId]
                            ? revealedPasswords[selectedStaffId]
                            : (staffDetailQuery.data.passwordStatus as { hasPassword?: boolean })?.hasPassword
                              ? '••••••••••••'
                              : 'Not set (pending activation)'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          disabled={loadingPasswordUserId === selectedStaffId}
                          onClick={() => void handleToggleRevealPassword(selectedStaffId)}
                        >
                          {revealedPasswords[selectedStaffId] ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Hide
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" /> View Password
                            </>
                          )}
                        </Button>
                        {revealedPasswords[selectedStaffId] ? (
                          <Button
                            size="sm"
                            variant="outline"
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                revealedPasswords[selectedStaffId],
                                `detail-${selectedStaffId}`,
                              )
                            }
                          >
                            {copiedUserKey === `detail-${selectedStaffId}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold text-[#334155]">Set / Change Password</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative flex-1 min-w-44">
                          <input
                            type={showNewStaffPassword ? 'text' : 'password'}
                            value={newStaffPassword}
                            onChange={(e) => setNewStaffPassword(e.target.value)}
                            placeholder="New password (min 8 chars)"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 pr-8 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewStaffPassword((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B]"
                            title={showNewStaffPassword ? 'Hide' : 'Show'}
                          >
                            {showNewStaffPassword ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const gen = generateSupportPassword(12);
                            setNewStaffPassword(gen);
                            setShowNewStaffPassword(true);
                          }}
                        >
                          <RefreshCw className="h-3 w-3" /> Generate
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={updateStaffPwState.isLoading || newStaffPassword.trim().length < 8}
                          onClick={async () => {
                            const nextPw = newStaffPassword.trim();
                            if (nextPw.length < 8) {
                              notify('Password must be at least 8 characters.');
                              return;
                            }
                            try {
                              await updateStaffPassword({
                                userId: selectedStaffId,
                                password: nextPw,
                                revokeSessions: revokeSessionsOnPwChange,
                              }).unwrap();
                              setRevealedPasswords((prev) => ({
                                ...prev,
                                [selectedStaffId]: nextPw,
                              }));
                              setNewStaffPassword('');
                              notify('Support staff password updated cleanly.');
                            } catch (err) {
                              notify(
                                (err as { data?: { message?: string } })?.data?.message ||
                                  'Failed to update password',
                              );
                            }
                          }}
                        >
                          {updateStaffPwState.isLoading ? 'Saving...' : 'Change Password'}
                        </Button>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={revokeSessionsOnPwChange}
                          onChange={(e) => setRevokeSessionsOnPwChange(e.target.checked)}
                        />
                        <span>Revoke active login sessions immediately after password change</span>
                      </label>
                    </div>
                  </div>

                  <div className="border-t pt-3 space-y-1.5 max-h-48 overflow-y-auto">
                    <p className="font-bold text-[#0F172A]">
                      Recent Activity ({((staffDetailQuery.data.activityLogs as unknown[]) ?? []).length}) &amp; Login Sessions ({((staffDetailQuery.data.loginHistory as unknown[]) ?? []).length})
                    </p>
                    {((staffDetailQuery.data.activityLogs as Array<{ action?: string; targetId?: string; createdAt?: string }>) ?? []).slice(0, 12).map((l, idx) => (
                      <div key={idx} className="rounded bg-[#F8FAFC] p-2 text-[11px]">
                        <span className="font-bold">{l.action}</span> • {l.targetId}
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>
            </div>
          )}
        </div>
      )}

      {subTab === 'CREATE_STAFF' && (
        <Card>
          <CardHeader
            title="Provision New Support Staff Account"
            subtitle="Set an initial password directly so the employee can log in immediately (Super Admin can view & update passwords anytime), or optionally send a 48-hour activation link."
          />
          <CardBody>
            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name *"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="Employee ID (auto if blank)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
                />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Corporate Email Address *"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="Mobile Number (+977...)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <select
                  value={departmentCode}
                  onChange={(e) => {
                    setDepartmentCode(e.target.value);
                    applyRolePreset(supportRole, e.target.value);
                  }}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold"
                >
                  {(deptsQuery.data ?? []).map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
                <select
                  value={supportRole}
                  onChange={(e) => {
                    setSupportRole(e.target.value);
                    applyRolePreset(e.target.value, departmentCode);
                  }}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold"
                >
                  {(rolesQuery.data ?? []).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  value={ticketAccessScope}
                  onChange={(e) =>
                    setTicketAccessScope(e.target.value as 'ASSIGNED_ONLY' | 'TEAM' | 'DEPARTMENT')
                  }
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
                >
                  <option value="DEPARTMENT">Ticket Scope: DEPARTMENT</option>
                  <option value="TEAM">Ticket Scope: TEAM</option>
                  <option value="ASSIGNED_ONLY">Ticket Scope: ASSIGNED_ONLY</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={maxActiveTickets}
                  onChange={(e) => setMaxActiveTickets(Number(e.target.value))}
                  placeholder="Max Active Tickets"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name (optional)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={supervisorId}
                  onChange={(e) => setSupervisorId(e.target.value)}
                  placeholder="Supervisor User ID (optional)"
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
                <input
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Internal HR / Onboarding Notes"
                  className="md:col-span-2 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>

              {/* Support Account Password Setup */}
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-[#0049C9]" />
                      Set Login Password
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Minimum 8 characters. Encrypted safely for Super Admin retrieval &amp; direct password rotation.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-[#334155] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendActivationInstead}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSendActivationInstead(checked);
                        if (checked) setStaffPassword('');
                      }}
                    />
                    <span>Send 48h activation invite link instead</span>
                  </label>
                </div>

                {!sendActivationInstead ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-56">
                      <input
                        required
                        minLength={8}
                        maxLength={64}
                        type={showCreatePassword ? 'text' : 'password'}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Enter initial password (min 8 chars) *"
                        className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 pr-9 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B]"
                        title={showCreatePassword ? 'Hide password' : 'Show password'}
                      >
                        {showCreatePassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setStaffPassword(generateSupportPassword(12));
                        setShowCreatePassword(true);
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Generate Password
                    </Button>
                    {staffPassword ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopyText(staffPassword, 'create-form')}
                      >
                        {copiedUserKey === 'create-form' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-[#475569]">
                    Account will be created with PENDING_ACTIVATION status and a 48-hour setup link will be emailed.
                  </p>
                )}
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
                    onClick={() => applyRolePreset(supportRole, departmentCode)}
                  >
                    Load Role + Department Defaults
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {Object.entries(groupedPerms).map(([group, list]) => (
                    <div key={group} className="rounded-xl border border-[#E2E8F0] p-3 space-y-1.5">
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
                                    : prev.filter((k) => k !== p.key),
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

              <Button type="submit" variant="primary" size="lg" disabled={createStaffState.isLoading}>
                <UserPlus className="h-4 w-4" />
                {createStaffState.isLoading
                  ? 'Provisioning Account...'
                  : sendActivationInstead
                    ? 'Create Account & Email Activation Link'
                    : 'Create Active Support Account with Password'}
              </Button>
            </form>
          </CardBody>
        </Card>
      )}

      {subTab === 'DEPARTMENTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader title="Configured Support Departments" />
            <CardBody className="space-y-2.5">
              {(deptsQuery.data ?? []).map((d) => (
                <div key={d.code} className="rounded-xl border border-[#E2E8F0] p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0F172A]">
                      {d.name} <span className="font-mono text-[#64748B]">({d.code})</span>
                    </span>
                    <Badge tone="blue">{d.autoAssignMode}</Badge>
                  </div>
                  <p className="text-[#475569]">{d.description}</p>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Add Department or Update Auto-Assignment Rule"
              subtitle="Extensible department architecture without rewriting authentication"
            />
            <CardBody className="space-y-3">
              <input
                value={newDeptCode}
                onChange={(e) => setNewDeptCode(e.target.value)}
                placeholder="Department Code e.g. VIP_CONCIERGE_SUPPORT"
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
              />
              <input
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                placeholder="Display Name"
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <input
                value={newDeptDesc}
                onChange={(e) => setNewDeptDesc(e.target.value)}
                placeholder="Department responsibilities description"
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <select
                value={newDeptMode}
                onChange={(e) =>
                  setNewDeptMode(
                    e.target.value as 'MANUAL' | 'ROUND_ROBIN' | 'WORKLOAD' | 'CATEGORY' | 'PRIORITY',
                  )
                }
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold"
              >
                <option value="WORKLOAD">Auto-Assign: Workload Balanced</option>
                <option value="ROUND_ROBIN">Auto-Assign: Round Robin</option>
                <option value="CATEGORY">Auto-Assign: Category Match</option>
                <option value="PRIORITY">Auto-Assign: Priority Queue</option>
                <option value="MANUAL">Manual Queue Assignment Only</option>
              </select>
              <Button
                variant="primary"
                onClick={async () => {
                  await upsertDept({
                    code: newDeptCode,
                    name: newDeptName,
                    description: newDeptDesc,
                    autoAssignMode: newDeptMode,
                  }).unwrap();
                  notify('Support department configuration saved.');
                }}
              >
                Save Department Rule
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {subTab === 'ROLES' && (
        <Card>
          <CardHeader title="Customize Support Role Templates" />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(rolesQuery.data ?? []).map((r) => (
                <Button
                  key={r.code}
                  size="sm"
                  variant={editRoleCode === r.code ? 'primary' : 'outline'}
                  onClick={() => {
                    setEditRoleCode(r.code);
                    setEditRoleName(r.name);
                    setEditRolePerms(r.permissions || []);
                  }}
                >
                  {r.name} ({(r.permissions || []).length})
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto rounded-xl border p-3 text-xs">
              {(permsQuery.data ?? []).map((p) => (
                <label key={p.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editRolePerms.includes(p.key)}
                    onChange={(e) =>
                      setEditRolePerms((prev) =>
                        e.target.checked ? [...prev, p.key] : prev.filter((x) => x !== p.key),
                      )
                    }
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <Button
              variant="primary"
              onClick={async () => {
                await upsertRole({
                  code: editRoleCode,
                  name: editRoleName,
                  permissions: editRolePerms,
                }).unwrap();
                notify(`Updated role template ${editRoleCode}.`);
              }}
            >
              Save Role Template
            </Button>
          </CardBody>
        </Card>
      )}

      {subTab === 'TICKETS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 space-y-3">
            <Card>
              <CardBody className="p-3.5 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <input
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    placeholder="Ticket ID, subject, order #..."
                    className="flex-1 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs"
                  />
                  <select
                    value={ticketStatus}
                    onChange={(e) => setTicketStatus(e.target.value)}
                    className="rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-xs font-semibold"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="NEW">NEW</option>
                    <option value="ASSIGNED">ASSIGNED</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="WAITING_FOR_CUSTOMER">WAITING_FOR_CUSTOMER</option>
                    <option value="ESCALATED">ESCALATED</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                  <Button size="sm" variant="outline" onClick={handleDownloadCsv}>
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                </div>

                <div className="space-y-2 max-h-[65vh] overflow-y-auto">
                  {(ticketsQuery.data?.items ?? []).map((t) => (
                    <button
                      key={t._id}
                      type="button"
                      onClick={() => setSelectedTicketId(t._id)}
                      className={`w-full text-left rounded-xl border p-3 text-xs ${
                        selectedTicketId === t._id ? 'border-[#0049C9] bg-[#EFF6FF]' : 'border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span className="font-mono text-[#0049C9]">{t.ticketNumber}</span>
                        <span>
                          {t.departmentCode} • {t.status}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-[#0F172A]">{t.subject}</p>
                    </button>
                  ))}
                </div>
              </CardBody>
            </Card>
          </div>

          <div className="xl:col-span-6">
            {selectedTicketId && ticketDetailQuery.data ? (
              <Card>
                <CardHeader
                  title="Global Ticket Audit, Internal Notes & Override Assignment"
                  subtitle={`Ticket ID: ${selectedTicketId}`}
                />
                <CardBody className="space-y-3 text-xs">
                  <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2 max-h-44 overflow-y-auto">
                    <p className="text-[11px] font-bold uppercase text-[#64748B]">Public Ticket Messages</p>
                    {((ticketDetailQuery.data.messages as Array<{ senderName?: string; senderRole?: string; message?: string; body?: string }>) ?? []).map((m, i) => (
                      <div key={i} className="rounded bg-[#F8FAFC] p-2">
                        <span className="font-bold text-[#0F172A]">{m.senderName || m.senderRole || 'User'}: </span>
                        <span>{m.message || m.body}</span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-2 max-h-36 overflow-y-auto">
                    <p className="text-[11px] font-bold uppercase text-[#92400E]">Staff Internal Notes (Private)</p>
                    {((ticketDetailQuery.data.internalNotes as Array<{ authorName?: string; note?: string }>) ?? []).map((n, i) => (
                      <div key={i} className="rounded bg-[#FFFBEB] p-2">
                        <span className="font-bold text-[#92400E]">{n.authorName}: </span>
                        <span>{n.note}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={overrideAgentId}
                      onChange={(e) => setOverrideAgentId(e.target.value)}
                      className="flex-1 rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-xs"
                    >
                      <option value="">Override Assign to Same-Department Employee...</option>
                      {(staffQuery.data ?? [])
                        .filter(
                          (s) =>
                            s.accountStatus === 'ACTIVE' &&
                            (!ticketDetailQuery.data?.departmentCode ||
                              s.departmentCode === ticketDetailQuery.data.departmentCode),
                        )
                        .map((s) => (
                          <option key={s.userId} value={s.userId}>
                            {s.fullName} ({s.departmentCode})
                          </option>
                        ))}
                    </select>
                    <input
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Audit reason..."
                      className="rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!overrideAgentId}
                      onClick={async () => {
                        await overrideAssign({
                          ticketId: selectedTicketId,
                          agentUserId: overrideAgentId,
                          reason: overrideReason || 'Super Admin reassignment',
                        }).unwrap();
                        notify('Super Admin assignment override applied.');
                      }}
                    >
                      Reassign
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await adminEscalate({
                        ticketId: selectedTicketId,
                        reason: 'Super Admin priority escalation',
                      }).unwrap();
                      notify('Ticket globally escalated.');
                    }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" /> Force Escalate
                  </Button>
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardBody className="py-16 text-center text-xs text-[#64748B]">
                  Select a ticket from the queue to inspect internal notes or override assignments.
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      )}

      {subTab === 'INVESTIGATIONS' && (
        <Card>
          <CardHeader
            title="Support Investigation & Refund Approval Requests"
            subtitle="Support agents cannot mutate wallets or settlements directly; approve or reject their escalated requests here."
          />
          <CardBody className="space-y-2.5 text-xs">
            {(investigationsQuery.data ?? []).map((inv) => {
              const r = inv as {
                _id: string;
                requestNumber: string;
                requestType: string;
                departmentCode: string;
                requestedByName: string;
                summary: string;
                status: string;
              };
              return (
                <div
                  key={r._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3"
                >
                  <div>
                    <p className="font-bold text-[#0F172A]">
                      {r.requestNumber} • {r.requestType} ({r.departmentCode})
                    </p>
                    <p className="text-[#475569] mt-0.5">{r.summary}</p>
                    <p className="text-[11px] text-[#64748B]">Requested by {r.requestedByName}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={r.status === 'APPROVED' ? 'emerald' : r.status === 'REJECTED' ? 'danger' : 'amber'}>
                      {r.status}
                    </Badge>
                    {r.status === 'PENDING_ADMIN_REVIEW' && (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            void reviewInvestigation({ id: r._id, status: 'APPROVED' })
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            void reviewInvestigation({ id: r._id, status: 'REJECTED' })
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}

      {subTab === 'SLA_KB' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader title="Configurable SLA Targets (Minutes)" />
            <CardBody className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={slaDept}
                  onChange={(e) => setSlaDept(e.target.value)}
                  className="rounded-lg border px-2.5 py-2"
                >
                  {(deptsQuery.data ?? []).map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.code}
                    </option>
                  ))}
                </select>
                <select
                  value={slaPriority}
                  onChange={(e) =>
                    setSlaPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT')
                  }
                  className="rounded-lg border px-2.5 py-2"
                >
                  <option value="URGENT">URGENT</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
                <input
                  type="number"
                  value={slaFirstMin}
                  onChange={(e) => setSlaFirstMin(Number(e.target.value))}
                  placeholder="First Response (min)"
                  className="rounded-lg border px-2.5 py-2"
                />
                <input
                  type="number"
                  value={slaResMin}
                  onChange={(e) => setSlaResMin(Number(e.target.value))}
                  placeholder="Resolution Target (min)"
                  className="rounded-lg border px-2.5 py-2"
                />
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={async () => {
                  await upsertSla({
                    departmentCode: slaDept,
                    priority: slaPriority,
                    firstResponseMinutes: slaFirstMin,
                    resolutionMinutes: slaResMin,
                  }).unwrap();
                  notify('SLA policy updated.');
                }}
              >
                Save SLA Policy
              </Button>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pt-2">
                {(slaQuery.data ?? []).map((r, i) => {
                  const row = r as {
                    departmentCode: string;
                    priority: string;
                    firstResponseMinutes: number;
                    resolutionMinutes: number;
                  };
                  return (
                    <div key={i} className="flex justify-between rounded bg-[#F8FAFC] p-2">
                      <span className="font-bold">
                        {row.departmentCode} ({row.priority})
                      </span>
                      <span>
                        1st Resp: {row.firstResponseMinutes}m • Resolve: {row.resolutionMinutes}m
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Knowledge Base & Help Guides Publisher" />
            <CardBody className="space-y-3 text-xs">
              <input
                value={kbTitle}
                onChange={(e) => setKbTitle(e.target.value)}
                placeholder="Guide Title"
                className="w-full rounded-lg border px-3 py-2"
              />
              <select
                value={kbAudience}
                onChange={(e) =>
                  setKbAudience(e.target.value as 'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL')
                }
                className="w-full rounded-lg border px-3 py-2 font-bold"
              >
                <option value="CUSTOMER">Audience: CUSTOMER</option>
                <option value="SELLER">Audience: SELLER</option>
                <option value="DELIVERY">Audience: DELIVERY</option>
                <option value="INTERNAL">Audience: INTERNAL STAFF ONLY</option>
              </select>
              <input
                value={kbSummary}
                onChange={(e) => setKbSummary(e.target.value)}
                placeholder="Short summary"
                className="w-full rounded-lg border px-3 py-2"
              />
              <textarea
                rows={3}
                value={kbContent}
                onChange={(e) => setKbContent(e.target.value)}
                placeholder="Full guide content..."
                className="w-full rounded-lg border p-2.5"
              />
              <Button
                size="sm"
                variant="primary"
                disabled={!kbTitle.trim()}
                onClick={async () => {
                  await upsertKb({
                    title: kbTitle,
                    audience: kbAudience,
                    summary: kbSummary,
                    content: kbContent,
                    isPublished: true,
                  }).unwrap();
                  setKbTitle('');
                  setKbSummary('');
                  setKbContent('');
                  notify('Knowledge Base guide published.');
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Publish FAQ / Guide
              </Button>
              <p className="text-[#64748B]">Published Articles: {(kbQuery.data ?? []).length}</p>
            </CardBody>
          </Card>
        </div>
      )}

      {subTab === 'LOGS' && (
        <Card>
          <CardHeader
            title="Immutable Support Activity Logs"
            subtitle="Append-only audit trail across provisioning, permissions, views, notes, transfers & escalations"
          />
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
                <div key={i} className="flex flex-wrap justify-between gap-2 rounded-lg border p-2.5">
                  <div>
                    <Badge tone="blue">{l.action}</Badge>{' '}
                    <span className="font-semibold">
                      {l.targetType}: {l.targetId}
                    </span>{' '}
                    <span className="text-[#64748B]">by {l.actorId} ({l.actorRole})</span>
                    {l.reason && <p className="text-[11px] text-[#475569] mt-0.5">Reason: {l.reason}</p>}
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
