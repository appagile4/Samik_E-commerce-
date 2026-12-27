import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { PaginationQueryDto, Permission, RequestUserContext, UserRole } from '@app/common';
import { CreateAddressDto, UpdateAddressDto, UpsertProfileDto } from './dto/user.dto';
import { UserService } from './user.service';

@ApiTags('Users & Nepal Addresses')
@ApiBearerAuth()
@Controller()
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Roles(UserRole.CUSTOMER)
  @Get('users/me')
  @ApiOperation({ summary: 'Get authenticated customer profile' })
  getMyProfile(@CurrentUser() user: RequestUserContext) {
    return this.userService.getOrCreateProfile(user.userId, user.email);
  }

  @Roles(UserRole.CUSTOMER)
  @Put('users/me')
  @ApiOperation({ summary: 'Update authenticated customer profile' })
  updateMyProfile(@CurrentUser() user: RequestUserContext, @Body() dto: UpsertProfileDto) {
    return this.userService.updateProfile(user.userId, user.email, dto);
  }

  @Roles(UserRole.CUSTOMER)
  @Post('users/me/deletion-request')
  @ApiOperation({ summary: 'Submit customer account deletion request' })
  requestDeletion(@CurrentUser() user: RequestUserContext) {
    return this.userService.requestAccountDeletion(user.userId);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('users/internal/:userId/deleted')
  @ApiOperation({ summary: 'Internal: anonymize profile and clear saved addresses on account deletion' })
  markCustomerDeletedInternal(@Param('userId') userId: string) {
    return this.userService.markCustomerDeletedInternal(userId);
  }

  @Get('users/admin/customers')
  @Permissions(Permission.USERS_READ)
  @ApiOperation({ summary: 'Superadmin/Support customer search and listing' })
  listCustomers(@Query() query: PaginationQueryDto & { search?: string }) {
    return this.userService.listCustomersAdmin(query);
  }

  @Roles(UserRole.CUSTOMER)
  @Get('addresses')
  @ApiOperation({ summary: 'List customer Nepal delivery addresses' })
  listAddresses(@CurrentUser() user: RequestUserContext) {
    return this.userService.listAddresses(user.userId);
  }

  @Roles(UserRole.CUSTOMER)
  @Post('addresses')
  @ApiOperation({
    summary: 'Create Nepal delivery address (Province/District/Municipality/Ward/GPS)',
  })
  createAddress(@CurrentUser() user: RequestUserContext, @Body() dto: CreateAddressDto) {
    return this.userService.addAddress(user.userId, dto);
  }

  @Roles(UserRole.CUSTOMER)
  @Patch('addresses/:addressId')
  @ApiOperation({ summary: 'Update customer delivery address' })
  updateAddress(
    @CurrentUser() user: RequestUserContext,
    @Param('addressId') addressId: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.userService.updateAddress(user.userId, addressId, dto);
  }

  @Roles(UserRole.CUSTOMER)
  @Delete('addresses/:addressId')
  @ApiOperation({ summary: 'Delete customer delivery address' })
  deleteAddress(@CurrentUser() user: RequestUserContext, @Param('addressId') addressId: string) {
    return this.userService.deleteAddress(user.userId, addressId);
  }
}
