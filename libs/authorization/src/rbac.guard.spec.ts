import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { assertResourceOwnership, assertVendorTenantIsolation, RbacGuard } from './index';

describe('RbacGuard & Tenant Isolation', () => {
  const createCtx = (user: RequestUserContext) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as never;

  it('allows Finance Admin with REFUNDS_APPROVE but blocks Support Agent without permission', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === 'roles') return undefined;
        if (key === 'permissions') return [Permission.REFUNDS_APPROVE];
        return undefined;
      }),
    } as unknown as Reflector;

    const guard = new RbacGuard(reflector);

    expect(
      guard.canActivate(
        createCtx({
          userId: 'fin-1',
          email: 'fin@shopixo.com.np',
          role: UserRole.FINANCE_ADMIN,
          permissions: [],
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        createCtx({
          userId: 'sup-1',
          email: 'sup@shopixo.com.np',
          role: UserRole.SUPPORT_AGENT,
          permissions: [],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('prevents IDOR across customers and tenant leakage across vendors', () => {
    const vendorA: RequestUserContext = {
      userId: 'u-vendor-a',
      email: 'a@vendor.np',
      role: UserRole.VENDOR,
      permissions: [],
      vendorId: 'vendor-a',
    };
    expect(() => assertVendorTenantIsolation(vendorA, 'vendor-b')).toThrow(ForbiddenException);
    expect(() => assertVendorTenantIsolation(vendorA, 'vendor-a')).not.toThrow();

    const cust1: RequestUserContext = {
      userId: 'cust-1',
      email: 'c1@example.np',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    expect(() => assertResourceOwnership(cust1, 'cust-2', true)).toThrow(ForbiddenException);
    expect(() => assertResourceOwnership(cust1, 'cust-1', true)).not.toThrow();
  });

  it('prevents SUPER_ADMIN from bypassing strict panel roles like CUSTOMER or VENDOR', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === 'roles') return [UserRole.CUSTOMER];
        return undefined;
      }),
    } as unknown as Reflector;

    const guard = new RbacGuard(reflector);

    expect(() =>
      guard.canActivate(
        createCtx({
          userId: 'sa-1',
          email: 'superadmin@shopixo.com',
          role: UserRole.SUPER_ADMIN,
          permissions: [],
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(
        createCtx({
          userId: 'cust-1',
          email: 'cust@shopixo.com',
          role: UserRole.CUSTOMER,
          permissions: [],
        }),
      ),
    ).toBe(true);
  });

  it('allows STAFF_ADMIN only when explicitly granted the required permission', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === 'roles') return [UserRole.SUPER_ADMIN, UserRole.STAFF_ADMIN];
        if (key === 'permissions') return [Permission.PRODUCTS_MODERATE];
        return undefined;
      }),
    } as unknown as Reflector;

    const guard = new RbacGuard(reflector);

    expect(() =>
      guard.canActivate(
        createCtx({
          userId: 'st-1',
          email: 'staff@shopixo.com',
          role: UserRole.STAFF_ADMIN,
          permissions: [Permission.SUPPORT_MANAGE],
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(
        createCtx({
          userId: 'st-2',
          email: 'staff2@shopixo.com',
          role: UserRole.STAFF_ADMIN,
          permissions: [Permission.PRODUCTS_MODERATE],
        }),
      ),
    ).toBe(true);
  });
});
