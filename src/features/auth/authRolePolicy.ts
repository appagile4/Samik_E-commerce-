import type { AuthTokensResponse } from '@/types/api';

export function getMobilePortalRoleLabel(role?: string | null): string {
  if (role === 'CUSTOMER') return 'Customer';
  if (role === 'VENDOR') return 'Seller';
  if (role === 'DELIVERY_PARTNER') return 'Delivery Partner';
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  return 'Staff Admin';
}

export function assertCustomerRoleAuthTokens(data: AuthTokensResponse): AuthTokensResponse {
  if (!data?.user || data.user.role !== 'CUSTOMER') {
    const label = getMobilePortalRoleLabel(data?.user?.role);
    throw new Error(
      `This account is registered as a ${label}. Please use the ${label} Portal — Samik Mobile App is exclusively for Customers.`,
    );
  }
  return data;
}
