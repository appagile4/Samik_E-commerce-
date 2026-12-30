import { Body, Controller, ForbiddenException, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, InternalOnly, OptionalAuth, Public } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import {
  ConfirmSellerEmailOtpDto,
  ConfirmSellerMobileOtpDto,
  LinkSellerVendorDto,
  SellerRegisterDto,
  SendSellerEmailOtpDto,
  SendSellerMobileOtpDto,
} from './dto/seller-auth.dto';
import { SellerAuthService } from './seller-auth.service';

@ApiTags('Seller Account Registration & Dual OTP')
@Controller()
export class SellerAuthController {
  constructor(private readonly sellerAuthService: SellerAuthService) {}

  @Public()
  @Post('seller/register')
  @ApiOperation({
    summary: 'Register new Seller account before independent Email & Mobile OTP verification',
  })
  register(@Body() dto: SellerRegisterDto, @Req() req: Request) {
    return this.sellerAuthService.registerSellerAccount(dto, req.ip || '');
  }

  @Public()
  @OptionalAuth()
  @Post('seller/verify-email/send-otp')
  @ApiOperation({ summary: 'Send independent 6-digit email OTP (60s cooldown, 5m TTL)' })
  sendEmailOtp(
    @Body() dto: SendSellerEmailOtpDto,
    @Req() req: Request,
    @CurrentUser() user?: RequestUserContext,
  ) {
    return this.sellerAuthService.sendSellerEmailOtp(dto, req.ip || '', user);
  }

  @Public()
  @Post('seller/verify-email/confirm-otp')
  @ApiOperation({ summary: 'Confirm email OTP and set emailVerified=true (independent of mobile)' })
  confirmEmailOtp(@Body() dto: ConfirmSellerEmailOtpDto, @Req() req: Request) {
    return this.sellerAuthService.confirmSellerEmailOtp(dto, req.ip || '');
  }

  @Public()
  @OptionalAuth()
  @Post('seller/verify-mobile/send-otp')
  @ApiOperation({ summary: 'Send independent 6-digit mobile SMS OTP (60s cooldown, 5m TTL)' })
  sendMobileOtp(
    @Body() dto: SendSellerMobileOtpDto,
    @Req() req: Request,
    @CurrentUser() user?: RequestUserContext,
  ) {
    return this.sellerAuthService.sendSellerMobileOtp(dto, req.ip || '', user);
  }

  @Public()
  @OptionalAuth()
  @Post('seller/verify-mobile/confirm-otp')
  @ApiOperation({ summary: 'Confirm mobile OTP and set phoneVerified=true (independent of email)' })
  confirmMobileOtp(
    @Body() dto: ConfirmSellerMobileOtpDto,
    @Req() req: Request,
    @CurrentUser() user?: RequestUserContext,
  ) {
    return this.sellerAuthService.confirmSellerMobileOtp(dto, req.ip || '', user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('seller/verification-state')
  @ApiOperation({
    summary: 'Get authenticated seller verification flags (emailVerified & mobileVerified)',
  })
  getMyVerificationState(@CurrentUser() user: RequestUserContext) {
    return this.sellerAuthService.getSellerVerificationState(user.userId);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Get('auth/internal/seller-state/:userId')
  @ApiOperation({ summary: 'Internal/admin lookup of seller identity verification state' })
  getUserState(@CurrentUser() caller: RequestUserContext, @Param('userId') userId: string) {
    if (caller.userId !== userId && !caller.permissions.includes(Permission.VENDORS_READ)) {
      throw new ForbiddenException('You do not have permission to view this seller account.');
    }
    return this.sellerAuthService.getSellerVerificationState(userId);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Permissions(Permission.VENDORS_APPROVE)
  @Post('auth/internal/seller-link-vendor')
  @ApiOperation({ summary: 'Link approved vendorId and onboarding status onto Identity User' })
  linkVendor(@Body() dto: LinkSellerVendorDto) {
    return this.sellerAuthService.linkSellerVendorContext(dto);
  }
}
