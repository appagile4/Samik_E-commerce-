import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Global,
  Injectable,
  Module,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  isAnyAdminRole,
  isSupportPortalRole,
  normalizeSupportDepartmentCode,
  Permission,
  RequestUserContext,
  resolveDefaultDepartmentForSupportRole,
  ROLE_DEFAULT_PERMISSIONS,
  UserRole,
} from '@app/common';

export const ROLES_KEY = 'roles';
export const PERMISSIONS_KEY = 'permissions';
export const ANY_PERMISSIONS_KEY = 'anyPermissions';
export const SUPPORT_DEPARTMENTS_KEY = 'supportDepartments';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
export const Permissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
export const AnyPermission = (...permissions: Permission[]) =>
  SetMetadata(ANY_PERMISSIONS_KEY, permissions);
export const SupportDepartments = (...departments: string[]) =>
  SetMetadata(SUPPORT_DEPARTMENTS_KEY, departments);

export function getEffectiveUserPermissions(user: RequestUserContext): Set<string> {
  if (user.role === UserRole.SUPER_ADMIN) {
    return new Set(Object.values(Permission));
  }
  const granted = user.permissions ?? [];
  // Identity already worked out the full list (role settings plus personal grants). Adding the
  // built-in defaults again would hand back permissions an admin took away.
  if (granted.length > 0 || user.supportRole || user.bloggerRole) {
    return new Set(granted);
  }
  return new Set(ROLE_DEFAULT_PERMISSIONS[user.role as UserRole] ?? []);
}

export function hasEffectivePermission(user: RequestUserContext, permission: Permission | string): boolean {
  return getEffectiveUserPermissions(user).has(permission);
}

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const internalOnly = this.reflector.getAllAndOverride<boolean>('isInternalServiceOnly', [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyPermissions = this.reflector.getAllAndOverride<Permission[]>(ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredDepartments = this.reflector.getAllAndOverride<string[]>(SUPPORT_DEPARTMENTS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest<{
      user?: RequestUserContext;
      isInternalServiceCall?: boolean;
    }>();

    if (internalOnly && !req.isInternalServiceCall) {
      throw new ForbiddenException({
        message: 'Access denied for this request.',
        errorCode: 'INTERNAL_SERVICE_ONLY',
      });
    }

    if (
      !requiredRoles?.length &&
      !requiredPermissions?.length &&
      !anyPermissions?.length &&
      !requiredDepartments?.length
    ) {
      return true;
    }

    const user = req.user;
    if (!user) {
      throw new ForbiddenException({
        message: 'Access denied. Please sign in and try again.',
        errorCode: 'FORBIDDEN',
      });
    }

    // Strict @Roles enforcement: SUPER_ADMIN does NOT bypass panel-isolated roles (e.g. CUSTOMER/VENDOR/DELIVERY_PARTNER)
    if (requiredRoles?.length) {
      if (!requiredRoles.includes(user.role as UserRole)) {
        throw new ForbiddenException({
          message: 'You are not authorized to perform this action for your account role',
          errorCode: 'FORBIDDEN_ROLE',
        });
      }
    } else if (
      (requiredPermissions?.length || anyPermissions?.length) &&
      !isAnyAdminRole(user.role) &&
      !isSupportPortalRole(user.role) &&
      user.role !== UserRole.BLOGGER
    ) {
      throw new ForbiddenException({
        message: 'Administrative privileges required',
        errorCode: 'FORBIDDEN_ROLE',
      });
    }

    if (requiredDepartments?.length && user.role !== UserRole.SUPER_ADMIN) {
      const userDept =
        normalizeSupportDepartmentCode(user.supportDepartment) ??
        resolveDefaultDepartmentForSupportRole(user.role);
      const allowed = requiredDepartments.map((d) => normalizeSupportDepartmentCode(d));
      if (!isSupportPortalRole(user.role) || !userDept || !allowed.includes(userDept)) {
        throw new ForbiddenException({
          message: 'Cross-department support access is not authorized for your account',
          errorCode: 'FORBIDDEN_DEPARTMENT',
        });
      }
    }

    if (requiredPermissions?.length) {
      if (user.role === UserRole.SUPER_ADMIN) {
        return true;
      }
      const effectivePerms = getEffectiveUserPermissions(user);
      const hasAll = requiredPermissions.every((p) => effectivePerms.has(p));
      if (!hasAll) {
        throw new ForbiddenException({
          message: 'You do not have permission to perform this action.',
          errorCode: 'FORBIDDEN_PERMISSION',
        });
      }
    }

    if (anyPermissions?.length) {
      if (user.role === UserRole.SUPER_ADMIN) {
        return true;
      }
      const effectivePerms = getEffectiveUserPermissions(user);
      const hasOne = anyPermissions.some((p) => effectivePerms.has(p));
      if (!hasOne) {
        throw new ForbiddenException({
          message: 'You do not have permission to perform this action.',
          errorCode: 'FORBIDDEN_PERMISSION',
        });
      }
    }

    return true;
  }
}

export function assertResourceOwnership(
  user: RequestUserContext,
  resourceOwnerId: string,
  allowAdmin = true,
): void {
  if (allowAdmin && user.role === UserRole.SUPER_ADMIN) {
    return;
  }
  if (user.userId !== resourceOwnerId) {
    throw new ForbiddenException({
      message: 'You do not have access to this item.',
      errorCode: 'RESOURCE_FORBIDDEN',
    });
  }
}

export function assertVendorTenantIsolation(
  user: RequestUserContext,
  targetVendorId: string,
  allowAdmin = true,
): void {
  if (
    allowAdmin &&
    (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.VENDOR_VERIFICATION_ADMIN)
  ) {
    return;
  }
  if (!user.vendorId || user.vendorId !== targetVendorId) {
    throw new ForbiddenException({
      message: 'You do not have permission to access another seller account.',
      errorCode: 'VENDOR_TENANT_FORBIDDEN',
    });
  }
}

@Global()
@Module({
  providers: [RbacGuard],
  exports: [RbacGuard],
})
export class AuthorizationModule {}
