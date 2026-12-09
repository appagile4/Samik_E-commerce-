import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { hasEffectivePermission } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';

/**
 * Strips script execution vectors, dangerous tags, inline event handlers,
 * and unsafe URL schemes while preserving safe editorial HTML tags.
 */
export function sanitizeBlogHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  let clean = String(rawHtml);

  // Drop active tags completely along with inner text
  clean = clean.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  clean = clean.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '');
  clean = clean.replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '');
  clean = clean.replace(/<embed\b[^>]*\/?>/gi, '');
  clean = clean.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '');
  clean = clean.replace(/<\/?(form|input|button|textarea|select|meta|link|base)\b[^>]*>/gi, '');

  // Strip inline event handlers like onclick=, onerror=, onload=
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:, vbscript:, data:text/html schemes in href/src
  clean = clean.replace(
    /\b(href|src)\s*=\s*(["'])\s*(javascript|vbscript|data\s*:\s*text\/html):[^"']*\2/gi,
    '$1=$2#$2',
  );
  clean = clean.replace(
    /\b(href|src)\s*=\s*(javascript|vbscript):[^\s>]*/gi,
    '$1="#"',
  );

  // Ensure external links include rel="noopener noreferrer"
  clean = clean.replace(
    /<a\b([^>]*href=["']https?:\/\/[^"']+["'][^>]*)>/gi,
    (_m, attrs: string) =>
      /rel=/i.test(attrs) ? `<a${attrs}>` : `<a${attrs} rel="noopener noreferrer" target="_blank">`,
  );

  return clean.trim();
}

export function estimateReadingTimeMinutes(html: string): number {
  const plainText = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = plainText ? plainText.split(' ').length : 0;
  return Math.max(1, Math.ceil(words / 200));
}

export function slugifyBlogText(value: string): string {
  const s = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!s) throw new BadRequestException('Title must contain alphanumeric characters to form a slug');
  return s.slice(0, 110);
}

export function assertBlogPermission(
  user: RequestUserContext,
  ...anyOf: Permission[]
): void {
  if (user.role === UserRole.SUPER_ADMIN) return;
  if (user.role !== UserRole.BLOGGER) {
    throw new ForbiddenException({
      message: 'Blogger workspace access is strictly limited to Blogger or Super Admin accounts.',
      errorCode: 'FORBIDDEN_BLOG_ROLE',
    });
  }
  const ok = anyOf.some((p) => hasEffectivePermission(user, p));
  if (!ok) {
    throw new ForbiddenException({
      message: `Missing required editorial permission (${anyOf.join(' or ')})`,
      errorCode: 'FORBIDDEN_BLOG_PERMISSION',
    });
  }
}

export function validateSafeImageUrl(url?: string | null): string | undefined {
  if (!url || !url.trim()) return undefined;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    throw new BadRequestException('Media URL must start with https:// or http://');
  }
  return trimmed;
}
