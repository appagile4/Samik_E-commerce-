export type PortalKind =
  | 'CUSTOMER'
  | 'SELLER'
  | 'DELIVERY'
  | 'STAFF_ADMIN'
  | 'SUPER_ADMIN'
  | 'CUSTOMER_SUPPORT'
  | 'SELLER_SUPPORT'
  | 'DELIVERY_SUPPORT'
  | 'BLOGGER';

export const STAFF_ADMIN_ROLES = [
  'STAFF_ADMIN',
  'OPERATIONS_ADMIN',
  'FINANCE_ADMIN',
  'FINANCE_MANAGER',
  'FINANCE_EXECUTIVE',
  'VENDOR_VERIFICATION_ADMIN',
  'PRODUCT_MODERATION_ADMIN',
  'DELIVERY_OPS_ADMIN',
  'DELIVERY_OPS_MANAGER',
  'RETURN_MANAGER',
  'WAREHOUSE_MANAGER',
  'WAREHOUSE_STAFF',
  'ADVERTISEMENT_MANAGER',
  'MARKETING_ADMIN',
] as const;

export const SUPPORT_PORTAL_ROLES = [
  'SUPPORT_MANAGER',
  'SUPPORT_AGENT',
  'CUSTOMER_SUPPORT',
  'SELLER_SUPPORT',
  'DELIVERY_SUPPORT_EXECUTIVE',
] as const;

export function isCustomerRole(role?: string | null): boolean {
  return role === 'CUSTOMER';
}

export function isSellerRole(role?: string | null): boolean {
  return role === 'VENDOR';
}

export function isDeliveryPartnerRole(role?: string | null): boolean {
  return role === 'DELIVERY_PARTNER';
}

export function isStaffAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return (STAFF_ADMIN_ROLES as readonly string[]).includes(role);
}

export function isSupportPortalRole(role?: string | null): boolean {
  if (!role) return false;
  return (SUPPORT_PORTAL_ROLES as readonly string[]).includes(role);
}

export function isBloggerRole(role?: string | null): boolean {
  return role === 'BLOGGER';
}

export function isSuperAdminRole(role?: string | null): boolean {
  return role === 'SUPER_ADMIN';
}

export function isAnyAdminRole(role?: string | null): boolean {
  return isSuperAdminRole(role) || isStaffAdminRole(role);
}

export function resolveSupportDepartment(
  supportDepartment?: string | null,
  role?: string | null,
): string | null {
  const upper = supportDepartment?.trim().toUpperCase();
  if (upper === 'VENDOR_SUPPORT') return 'CUSTOMER_SUPPORT';
  if (upper) return upper;
  if (role === 'CUSTOMER_SUPPORT') return 'CUSTOMER_SUPPORT';
  if (role === 'SELLER_SUPPORT') return 'SELLER_SUPPORT';
  if (role === 'DELIVERY_SUPPORT_EXECUTIVE') return 'DELIVERY_SUPPORT';
  return null;
}

export function isRoleAllowedForPortal(
  role: string | null | undefined,
  portal: PortalKind,
  supportDepartment?: string | null,
): boolean {
  if (!role) return false;
  const dept = resolveSupportDepartment(supportDepartment, role);
  switch (portal) {
    case 'CUSTOMER':
      return isCustomerRole(role);
    case 'SELLER':
      return isSellerRole(role);
    case 'DELIVERY':
      return isDeliveryPartnerRole(role);
    case 'STAFF_ADMIN':
      return isStaffAdminRole(role);
    case 'SUPER_ADMIN':
      return isSuperAdminRole(role);
    case 'CUSTOMER_SUPPORT':
      return isSupportPortalRole(role) && dept === 'CUSTOMER_SUPPORT';
    case 'SELLER_SUPPORT':
      return isSupportPortalRole(role) && dept === 'SELLER_SUPPORT';
    case 'DELIVERY_SUPPORT':
      return isSupportPortalRole(role) && dept === 'DELIVERY_SUPPORT';
    case 'BLOGGER':
      return isBloggerRole(role);
    default:
      return false;
  }
}

export function getRoleDisplayName(
  role?: string | null,
  supportDepartment?: string | null,
): string {
  if (role === 'CUSTOMER') return 'Customer';
  if (role === 'VENDOR') return 'Seller';
  if (role === 'DELIVERY_PARTNER') return 'Delivery Partner';
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'BLOGGER') return 'Blogger';
  if (isSupportPortalRole(role)) {
    const dept = resolveSupportDepartment(supportDepartment, role);
    if (dept === 'SELLER_SUPPORT') return 'Seller Support';
    if (dept === 'DELIVERY_SUPPORT') return 'Delivery Partner Support';
    if (dept === 'CUSTOMER_SUPPORT') return 'Customer Support';
    return 'Support Staff';
  }
  if (isStaffAdminRole(role)) return 'Staff Admin';
  return 'User';
}

export function getPortalLoginPath(
  portalOrRole?: string | null,
  supportDepartment?: string | null,
): string {
  if (portalOrRole === 'BLOGGER') return '/blogger-login';
  if (portalOrRole === 'CUSTOMER_SUPPORT') return '/customer-support-login';
  if (portalOrRole === 'SELLER_SUPPORT') return '/seller-support-login';
  if (portalOrRole === 'DELIVERY_SUPPORT' || portalOrRole === 'DELIVERY_SUPPORT_EXECUTIVE') {
    return '/delivery-support-login';
  }
  if (isSupportPortalRole(portalOrRole)) {
    const dept = resolveSupportDepartment(supportDepartment, portalOrRole);
    if (dept === 'SELLER_SUPPORT') return '/seller-support-login';
    if (dept === 'DELIVERY_SUPPORT') return '/delivery-support-login';
    return '/customer-support-login';
  }
  switch (portalOrRole) {
    case 'CUSTOMER':
      return '/customer/login';
    case 'SELLER':
    case 'VENDOR':
      return '/seller/login';
    case 'DELIVERY':
    case 'DELIVERY_PARTNER':
      return '/delivery/login';
    case 'STAFF_ADMIN':
      return '/staff-admin';
    case 'SUPER_ADMIN':
      return '/super-admin';
    default:
      return isStaffAdminRole(portalOrRole) ? '/staff-admin' : '/customer/login';
  }
}

export function getPortalDashboardPath(
  role?: string | null,
  supportDepartment?: string | null,
): string {
  if (role === 'CUSTOMER') return '/customer';
  if (role === 'VENDOR') return '/seller/dashboard';
  if (role === 'DELIVERY_PARTNER') return '/delivery/onboarding';
  if (role === 'SUPER_ADMIN') return '/super-admin';
  if (role === 'BLOGGER') return '/blogger/dashboard';
  if (isSupportPortalRole(role)) {
    const dept = resolveSupportDepartment(supportDepartment, role);
    if (dept === 'SELLER_SUPPORT') return '/support-portal/seller';
    if (dept === 'DELIVERY_SUPPORT') return '/support-portal/delivery';
    return '/support-portal/customer';
  }
  if (isStaffAdminRole(role)) return '/staff-admin';
  return '/';
}

export function buildPortalUnauthorizedMessage(
  userRole: string | null | undefined,
  targetPortal: PortalKind,
  supportDepartment?: string | null,
): string {
  if (!userRole) {
    return 'Please sign in with an authorized account to access this panel.';
  }
  if (targetPortal === 'STAFF_ADMIN' || targetPortal === 'SUPER_ADMIN') {
    if (userRole === 'SUPER_ADMIN' && targetPortal === 'STAFF_ADMIN') {
      return 'This account is registered as a Super Admin. Please use the Super Admin Login.';
    }
    if (isStaffAdminRole(userRole) && targetPortal === 'SUPER_ADMIN') {
      return 'This account is registered as a Staff Admin. Please use the Staff Admin Login.';
    }
    if (isSupportPortalRole(userRole) || isBloggerRole(userRole)) {
      const label = getRoleDisplayName(userRole, supportDepartment);
      return `You are not authorized to access the Admin Panel. This account belongs to ${label}.`;
    }
    return 'You are not authorized to access the Admin Panel.';
  }
  const roleLabel = getRoleDisplayName(userRole, supportDepartment);
  return `This account is registered as a ${roleLabel}. Please use the ${roleLabel} Login.`;
}
