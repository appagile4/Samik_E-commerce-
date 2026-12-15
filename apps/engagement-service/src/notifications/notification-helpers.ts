import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@app/common';

export const STAFF_ADMIN_TEAM_ROLE_MAP: Record<string, { label: string; roles: UserRole[] }> = {
  OPERATIONS: {
    label: 'Operations Team',
    roles: [UserRole.STAFF_ADMIN, UserRole.OPERATIONS_ADMIN],
  },
  FINANCE: {
    label: 'Finance & Settlement Team',
    roles: [UserRole.FINANCE_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_EXECUTIVE],
  },
  SELLER_VERIFICATION: {
    label: 'Seller Verification & Management',
    roles: [UserRole.VENDOR_VERIFICATION_ADMIN],
  },
  PRODUCT_MODERATION: {
    label: 'Product Moderation Team',
    roles: [UserRole.PRODUCT_MODERATION_ADMIN],
  },
  DELIVERY_OPS: {
    label: 'Delivery Operations Team',
    roles: [
      UserRole.DELIVERY_OPS_ADMIN,
      UserRole.DELIVERY_OPS_MANAGER,
      UserRole.DELIVERY_SUPPORT_EXECUTIVE,
    ],
  },
  RETURN_WAREHOUSE: {
    label: 'Returns & Warehouse QC Team',
    roles: [UserRole.RETURN_MANAGER, UserRole.WAREHOUSE_MANAGER, UserRole.WAREHOUSE_STAFF],
  },
  MARKETING_ADS: {
    label: 'Marketing & Advertising Team',
    roles: [UserRole.ADVERTISEMENT_MANAGER, UserRole.MARKETING_ADMIN],
  },
};

export const ROLE_GROUP_MAP: Record<string, UserRole[]> = {
  CUSTOMER: [UserRole.CUSTOMER],
  CUSTOMERS: [UserRole.CUSTOMER],
  SELLER: [UserRole.VENDOR],
  SELLERS: [UserRole.VENDOR],
  VENDOR: [UserRole.VENDOR],
  DELIVERY_PARTNER: [UserRole.DELIVERY_PARTNER],
  DELIVERY_PARTNERS: [UserRole.DELIVERY_PARTNER],
  BLOGGER: [UserRole.BLOGGER],
  BLOGGERS: [UserRole.BLOGGER],
  SUPPORT_STAFF: [
    UserRole.SUPPORT_AGENT,
    UserRole.SUPPORT_MANAGER,
    UserRole.CUSTOMER_SUPPORT,
    UserRole.SELLER_SUPPORT,
    UserRole.DELIVERY_SUPPORT_EXECUTIVE,
  ],
  SUPPORT_AGENT: [UserRole.SUPPORT_AGENT],
  SUPPORT_MANAGER: [UserRole.SUPPORT_MANAGER],
  CUSTOMER_SUPPORT: [UserRole.CUSTOMER_SUPPORT],
  SELLER_SUPPORT: [UserRole.SELLER_SUPPORT],
  STAFF_ADMIN: [
    UserRole.STAFF_ADMIN,
    UserRole.OPERATIONS_ADMIN,
    UserRole.FINANCE_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.FINANCE_EXECUTIVE,
    UserRole.VENDOR_VERIFICATION_ADMIN,
    UserRole.PRODUCT_MODERATION_ADMIN,
    UserRole.DELIVERY_OPS_ADMIN,
    UserRole.DELIVERY_OPS_MANAGER,
    UserRole.RETURN_MANAGER,
    UserRole.WAREHOUSE_MANAGER,
    UserRole.WAREHOUSE_STAFF,
    UserRole.ADVERTISEMENT_MANAGER,
    UserRole.MARKETING_ADMIN,
  ],
  STAFF_ADMINS: [
    UserRole.STAFF_ADMIN,
    UserRole.OPERATIONS_ADMIN,
    UserRole.FINANCE_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.FINANCE_EXECUTIVE,
    UserRole.VENDOR_VERIFICATION_ADMIN,
    UserRole.PRODUCT_MODERATION_ADMIN,
    UserRole.DELIVERY_OPS_ADMIN,
    UserRole.DELIVERY_OPS_MANAGER,
    UserRole.RETURN_MANAGER,
    UserRole.WAREHOUSE_MANAGER,
    UserRole.WAREHOUSE_STAFF,
    UserRole.ADVERTISEMENT_MANAGER,
    UserRole.MARKETING_ADMIN,
  ],
  SUPER_ADMIN: [UserRole.SUPER_ADMIN],
  SUPER_ADMINS: [UserRole.SUPER_ADMIN],
};

export const SUPPORTED_PLACEHOLDERS = [
  'user_name',
  'order_id',
  'seller_name',
  'ticket_id',
  'amount',
  'transaction_id',
  'delivery_partner_name',
  'article_title',
  'scheduled_date',
] as const;

export const MANDATORY_SECURITY_CATEGORIES = new Set([
  'SECURITY_ALERT',
  'ACCOUNT_SECURITY',
  'MAINTENANCE_ALERT',
]);

export function sanitizePlainText(value: string): string {
  return String(value ?? '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

export function sanitizeEmailHtml(html: string): string {
  return String(html ?? '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function validateActionUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length > 500) {
    throw new BadRequestException('Action URL exceeds maximum length of 500 characters');
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    throw new BadRequestException('Unsafe action URL scheme is not permitted');
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw new BadRequestException('Protocol-relative action URLs are not permitted');
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      throw new BadRequestException('Action URL must use relative /path or https:// protocol');
    }
    return trimmed;
  } catch {
    throw new BadRequestException('Invalid action URL format');
  }
}

export function extractTemplatePlaceholders(texts: Array<string | undefined | null>): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  for (const t of texts) {
    if (!t) continue;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(t)) !== null) {
      found.add(match[1]);
    }
  }
  return Array.from(found);
}

export function validateTemplatePlaceholders(
  texts: Array<string | undefined | null>,
  allowedExtra: string[] = [],
): string[] {
  const used = extractTemplatePlaceholders(texts);
  const allowed = new Set<string>([...SUPPORTED_PLACEHOLDERS, ...allowedExtra]);
  const invalid = used.filter((key) => !allowed.has(key));
  if (invalid.length > 0) {
    throw new BadRequestException(
      `Unsupported template placeholders: ${invalid.map((k) => `{{${k}}}`).join(', ')}. Supported placeholders: ${Array.from(allowed)
        .map((k) => `{{${k}}}`)
        .join(', ')}`,
    );
  }
  return used;
}

export function renderTemplateString(
  template: string,
  variables: Record<string, string | undefined | null>,
): string {
  return String(template ?? '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key) => {
    const val = variables[key];
    return val !== undefined && val !== null && String(val).trim() ? String(val).trim() : '';
  });
}

export function maskEmail(email?: string | null): string | null {
  if (!email) return null;
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.trim();
  if (cleaned.length <= 4) return '****';
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-2)}`;
}

export function normalizeRoleFilterList(roles?: string[]): UserRole[] {
  if (!roles || roles.length === 0) return [];
  const expanded = new Set<UserRole>();
  const validRoleSet = new Set<string>(Object.values(UserRole));
  for (const r of roles) {
    const upper = String(r).trim().toUpperCase();
    if (ROLE_GROUP_MAP[upper]) {
      for (const mapped of ROLE_GROUP_MAP[upper]) expanded.add(mapped);
    } else if (validRoleSet.has(upper)) {
      expanded.add(upper as UserRole);
    }
  }
  return Array.from(expanded);
}

export function mapEventCategoryFromName(eventName: string, category?: string | null): string {
  if (category && category.trim()) return category.trim().toUpperCase();
  const key = eventName.toLowerCase();
  if (key.includes('payment') || key.includes('payout') || key.includes('withdrawal') || key.includes('settlement') || key.includes('earning') || key.includes('incentive')) {
    return key.includes('refund') ? 'REFUND_UPDATE' : 'PAYMENT_UPDATE';
  }
  if (key.includes('refund')) return 'REFUND_UPDATE';
  if (key.includes('return') || key.includes('replacement')) return 'ORDER_UPDATE';
  if (key.includes('delivery')) return 'DELIVERY_UPDATE';
  if (key.includes('order')) return 'ORDER_UPDATE';
  if (key.includes('support')) return 'SUPPORT_UPDATE';
  if (key.includes('blog')) return 'BLOG_UPDATE';
  if (key.includes('seller') || key.includes('vendor') || key.includes('product') || key.includes('inventory') || key.includes('ad')) {
    return 'SELLER_UPDATE';
  }
  if (key.includes('security') || key.includes('otp') || key.includes('suspended') || key.includes('permissions')) {
    return 'SECURITY_ALERT';
  }
  if (key.includes('policy') || key.includes('staff') || key.includes('system')) {
    return 'SYSTEM_ANNOUNCEMENT';
  }
  return 'GENERAL_ANNOUNCEMENT';
}

export function preferenceGroupForCategory(category: string): string {
  switch (category) {
    case 'SECURITY_ALERT':
    case 'ACCOUNT_SECURITY':
    case 'MAINTENANCE_ALERT':
      return 'ACCOUNT_SECURITY';
    case 'PAYMENT_UPDATE':
    case 'REFUND_UPDATE':
      return 'PAYMENT_UPDATE';
    case 'ORDER_UPDATE':
    case 'DELIVERY_UPDATE':
      return 'ORDER_UPDATE';
    case 'SUPPORT_UPDATE':
      return 'SUPPORT_UPDATE';
    case 'PROMOTIONAL_OFFER':
      return 'PROMOTIONAL_OFFER';
    case 'BLOG_UPDATE':
      return 'BLOG_UPDATE';
    default:
      return 'GENERAL_ANNOUNCEMENT';
  }
}
