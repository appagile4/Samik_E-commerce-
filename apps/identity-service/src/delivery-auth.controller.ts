import { Body, Controller, Delete, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Public } from '@app/authentication';
import { Roles } from '@app/authorization';
import { RequestUserContext, UserRole } from '@app/common';
import {
  DeliveryDeleteAccountDto,
  DeliveryForgotPasswordDto,
  DeliveryLoginDto,
  DeliveryRefreshDto,
  DeliveryRegisterDto,
  DeliveryResetPasswordDto,
  DeliverySendOtpDto,
  DeliveryVerifyOtpDto,
} from './dto/delivery-auth.dto';
import { DeliveryAuthService } from './delivery-auth.service';

@ApiTags('Delivery Partner Authentication')
@Controller('delivery/auth')
export class DeliveryAuthController {
  constructor(private readonly deliveryAuthService: DeliveryAuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register dedicated Delivery Partner account (role strictly locked server-side)',
  })
  register(@Body() dto: DeliveryRegisterDto, @Req() req: Request) {
    return this.deliveryAuthService.register(dto, req.ip || '');
  }

  @Public()
  @Post('send-otp')
  @ApiOperation({ summary: 'Send 6-digit OTP via Mobile SMS or Email for Delivery Partner' })
  sendOtp(@Body() dto: DeliverySendOtpDto, @Req() req: Request) {
    return this.deliveryAuthService.sendOtp(dto, req.ip || '');
  }

  @Public()
  @Post('verify-otp')
  @ApiOperation({ summary: 'Verify Delivery Partner Mobile, Email, or Password Reset OTP' })
  verifyOtp(@Body() dto: DeliveryVerifyOtpDto, @Req() req: Request) {
    return this.deliveryAuthService.verifyOtp(dto, req.ip || '');
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Delivery Partner portal sign-in (blocks all other account roles)' })
  login(@Body() dto: DeliveryLoginDto, @Req() req: Request) {
    return this.deliveryAuthService.login(dto, req.ip || '');
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate Delivery Partner refresh token with role validation' })
  refresh(@Body() dto: DeliveryRefreshDto, @Req() req: Request) {
    return this.deliveryAuthService.refresh(dto.refreshToken, req.ip || '');
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Initiate password reset OTP for Delivery Partner account' })
  forgotPassword(@Body() dto: DeliveryForgotPasswordDto, @Req() req: Request) {
    return this.deliveryAuthService.forgotPassword(dto, req.ip || '');
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset Delivery Partner password with verified resetToken' })
  resetPassword(@Body() dto: DeliveryResetPasswordDto) {
    return this.deliveryAuthService.resetPassword(dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('logout')
  @ApiOperation({ summary: 'Sign out current Delivery Partner device session' })
  logout(@CurrentUser() user: RequestUserContext) {
    return this.deliveryAuthService.logout(user.userId, user.sessionId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated Delivery Partner identity & verification state' })
  me(@CurrentUser() user: RequestUserContext) {
    return this.deliveryAuthService.getProfile(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('account/deletion-eligibility')
  @ApiOperation({ summary: 'Check Delivery Partner account deletion eligibility (duty, jobs, COD, deposit)' })
  getPartnerDeletionEligibility(@CurrentUser() user: RequestUserContext) {
    return this.deliveryAuthService.getPartnerDeletionEligibility(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('account/delete')
  @ApiOperation({ summary: 'Permanently delete Delivery Partner account after eligibility checks' })
  deletePartnerAccount(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: DeliveryDeleteAccountDto,
  ) {
    return this.deliveryAuthService.deletePartnerAccount(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Delete('account')
  @ApiOperation({ summary: 'Permanently delete Delivery Partner account (DELETE alias)' })
  deletePartnerAccountAlias(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: DeliveryDeleteAccountDto,
  ) {
    return this.deliveryAuthService.deletePartnerAccount(user, dto);
  }
}
