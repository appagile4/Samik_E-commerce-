import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import {
  Permission,
  RequestUserContext,
  ROLE_DEFAULT_PERMISSIONS,
  STAFF_ADMIN_ROLES,
  UserRole,
} from '@app/common';
import { AuthService } from './auth.service';
import {
  AssignUserRoleDto,
  CreateStaffAdminDto,
  UpdateRolePermissionsDto,
} from './dto/auth.dto';

@ApiTags('RBAC & Permissions')
@ApiBearerAuth()
@Controller('rbac')
export class RbacController {
  constructor(private readonly authService: AuthService) {}

  @Get('users')
  @Roles(UserRole.SUPER_ADMIN)
  @Permissions(Permission.USERS_READ)
  @ApiOperation({ summary: 'List registered accounts and staff roles for RBAC assignment' })
  listUsers(@Query('search') search?: string, @Query('role') role?: string) {
    return this.authService.listUsersForRbacAdmin(search, role);
  }

  @Get('roles')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all RBAC roles and default permissions' })
  listRoles() {
    return {
      roles: Object.values(UserRole),
      staffRoles: STAFF_ADMIN_ROLES,
      permissions: Object.values(Permission),
      defaults: ROLE_DEFAULT_PERMISSIONS,
    };
  }

  @Post('staff-admins')
  @Roles(UserRole.SUPER_ADMIN)
  @Permissions(Permission.USERS_UPDATE)
  @ApiOperation({ summary: 'Super Admin: create a dedicated Staff Admin account with assigned permissions' })
  createStaffAdmin(@Body() dto: CreateStaffAdminDto, @CurrentUser() actor: RequestUserContext) {
    return this.authService.createStaffAdmin(dto, actor.userId);
  }

  @Put('roles/:role/permissions')
  @Roles(UserRole.SUPER_ADMIN)
  @Permissions(Permission.SETTINGS_UPDATE)
  @ApiOperation({ summary: 'Update granular permissions for a role' })
  updateRolePermissions(
    @Param('role') role: UserRole,
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() actor: RequestUserContext,
  ) {
    return this.authService.updateRolePermissions(role, dto.permissions, actor.userId);
  }

  @Patch('users/:userId/role')
  @Roles(UserRole.SUPER_ADMIN)
  @Permissions(Permission.USERS_UPDATE)
  @ApiOperation({ summary: 'Assign sub-admin/staff role and granular permissions to a user' })
  assignUserRole(
    @Param('userId') userId: string,
    @Body() dto: AssignUserRoleDto,
    @CurrentUser() actor: RequestUserContext,
  ) {
    return this.authService.assignUserRole(userId, dto, actor.userId);
  }

  @Patch('users/:userId/suspend')
  @Roles(UserRole.SUPER_ADMIN)
  @Permissions(Permission.USERS_UPDATE)
  @ApiOperation({ summary: 'Suspend or reactivate user account' })
  setSuspension(
    @Param('userId') userId: string,
    @Body() body: { suspended: boolean; reason?: string },
    @CurrentUser() actor: RequestUserContext,
  ) {
    return this.authService.setUserSuspension(userId, body.suspended, body.reason, actor.userId);
  }
}
