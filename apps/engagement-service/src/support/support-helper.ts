import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { hasEffectivePermission } from '@app/authorization';
import {
  isSupportPortalRole,
  normalizeSupportDepartmentCode,
  Permission,
  RequestUserContext,
  resolveDefaultDepartmentForSupportRole,
  SupportDepartmentCode,
  TicketAccessScope,
  UserRole,
} from '@app/common';

export const ALLOWED_SUPPORT_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

export const MAX_SUPPORT_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const SUPPORT_TICKET_STATUSES = [
  'NEW',
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'WAITING_FOR_CUSTOMER',
  'WAITING_FOR_INTERNAL_TEAM',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
] as const;

export const SUPPORT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

export function sanitizeSupportAttachments(
  attachments?: Array<{
    url: string;
    publicId?: string;
    name: string;
    mimeType: string;
    sizeBytes?: number;
  }>,
) {
  if (!attachments || attachments.length === 0) return [];
  if (attachments.length > 6) {
    throw new BadRequestException('Maximum 6 attachments allowed per message');
  }
  return attachments.map((item) => {
    const mime = String(item.mimeType || '').trim().toLowerCase();
    const url = String(item.url || '').trim();
    const name = String(item.name || '').trim();
    const size = Number(item.sizeBytes || 0);
    if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
      throw new BadRequestException(`Invalid attachment URL for "${name || 'file'}"`);
    }
    if (!ALLOWED_SUPPORT_ATTACHMENT_MIMES.has(mime)) {
      throw new BadRequestException(
        `Unsupported attachment file type "${mime}". Allowed: JPG, PNG, WebP, GIF, PDF, TXT, CSV.`,
      );
    }
    if (size > MAX_SUPPORT_ATTACHMENT_BYTES) {
      throw new BadRequestException(`Attachment "${name}" exceeds the 10 MB size limit.`);
    }
    if (/\.(exe|bat|cmd|sh|ps1|msi|js|vbs|html|htm|svg)$/i.test(name)) {
      throw new BadRequestException(`Executable or active script files cannot be attached (${name}).`);
    }
    return {
      url,
      publicId: item.publicId?.trim() || undefined,
      name: name.slice(0, 140),
      mimeType: mime,
      sizeBytes: size,
    };
  });
}

export function resolveStaffDepartment(user: RequestUserContext): string {
  const dept =
    normalizeSupportDepartmentCode(user.supportDepartment) ??
    resolveDefaultDepartmentForSupportRole(user.role);
  if (!dept) {
    throw new ForbiddenException({
      message: 'No support department assigned to this account.',
      errorCode: 'MISSING_SUPPORT_DEPARTMENT',
    });
  }
  return dept;
}

export function assertSupportStaffContext(user: RequestUserContext): string {
  if (user.role === UserRole.SUPER_ADMIN) {
    return SupportDepartmentCode.CUSTOMER_SUPPORT;
  }
  if (!isSupportPortalRole(user.role)) {
    throw new ForbiddenException({
      message: 'Support portal access is restricted to authorized support staff.',
      errorCode: 'FORBIDDEN_SUPPORT_PORTAL',
    });
  }
  return resolveStaffDepartment(user);
}

export function assertSupportPermission(
  user: RequestUserContext,
  ...anyOf: Permission[]
): void {
  if (user.role === UserRole.SUPER_ADMIN) return;
  const ok = anyOf.some((p) => hasEffectivePermission(user, p));
  if (!ok) {
    throw new ForbiddenException({
      message: `Missing required support permission (${anyOf.join(' or ')})`,
      errorCode: 'FORBIDDEN_SUPPORT_PERMISSION',
    });
  }
}

export function getEffectiveTicketScope(user: RequestUserContext): TicketAccessScope {
  if (user.role === UserRole.SUPER_ADMIN) return TicketAccessScope.DEPARTMENT;
  if (hasEffectivePermission(user, Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT)) {
    return TicketAccessScope.DEPARTMENT;
  }
  if (
    user.ticketAccessScope === TicketAccessScope.TEAM ||
    hasEffectivePermission(user, Permission.SUPPORT_TICKETS_VIEW_TEAM)
  ) {
    return TicketAccessScope.TEAM;
  }
  if (user.ticketAccessScope === TicketAccessScope.DEPARTMENT) {
    return TicketAccessScope.DEPARTMENT;
  }
  return TicketAccessScope.ASSIGNED_ONLY;
}

export function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export function escapeSupportRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildKnowledgeBaseUpsertFields(
  dto: {
    slug?: string;
    title: string;
    summary: string;
    content: string;
    audience: string;
    departmentCode?: string;
    category?: string;
    tags?: string[];
    steps?: string[];
    replyTemplate?: string;
    escalationCriteria?: string;
    slaHint?: string;
    isPublished?: boolean;
  },
  actorId: string,
  forcedDepartmentCode?: string,
) {
  const slug = (
    dto.slug?.trim() ||
    dto.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    `kb-${Date.now()}`
  ).slice(0, 96);

  const normalizedDept = forcedDepartmentCode
    ? normalizeSupportDepartmentCode(forcedDepartmentCode)
    : dto.departmentCode
      ? normalizeSupportDepartmentCode(dto.departmentCode)
      : undefined;

  return {
    slug,
    setFields: {
      title: dto.title.trim(),
      summary: dto.summary.trim(),
      content: dto.content.trim(),
      audience: dto.audience,
      ...(normalizedDept ? { departmentCode: normalizedDept } : {}),
      category: (dto.category || 'GENERAL').trim().toUpperCase(),
      tags: (dto.tags ?? []).map((t) => String(t).trim()).filter(Boolean).slice(0, 20),
      steps: (dto.steps ?? []).map((s) => String(s).trim()).filter(Boolean).slice(0, 15),
      replyTemplate: (dto.replyTemplate || '').trim(),
      escalationCriteria: (dto.escalationCriteria || '').trim(),
      slaHint: (dto.slaHint || '').trim(),
      isPublished: dto.isPublished ?? true,
      updatedBy: actorId,
    },
  };
}
