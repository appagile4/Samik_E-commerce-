import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { Roles } from '@app/authorization';
import { AuthPortal, RequestUserContext, UserRole } from '@app/common';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  CompleteActivationDto,
  CompleteEmailRegistrationDto,
  DeleteAccountDto,
  ExchangeGoogleAuthCodeDto,
  ExchangeGoogleCodeDto,
  ExchangeMobileGoogleCodeDto,
  GoogleIdTokenDto,
  InternalProvisionManagedUserDto,
  InternalSetManagedPasswordDto,
  InternalUpdateManagedUserSecurityDto,
  PartnerOrVendorSignupDto,
  PasswordLoginDto,
  PortalIdentifierLoginDto,
  RefreshTokenDto,
  RequestOtpDto,
  ResetPasswordDto,
  SetupPasswordDto,
  VerifyActivationDto,
  VerifyOtpDto,
} from './dto/auth.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('email/password/login')
  @ApiOperation({ summary: 'Continue with Email + Password login (portal-checked)' })
  loginWithPassword(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', dto.portal ?? AuthPortal.CUSTOMER);
  }

  @Public()
  @Post('customer/login')
  @ApiOperation({ summary: 'Customer Portal login (CUSTOMER role only)' })
  loginCustomer(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', AuthPortal.CUSTOMER);
  }

  @Public()
  @Post('customer/register')
  @ApiOperation({ summary: 'Customer registration endpoint (CUSTOMER role enforced)' })
  registerCustomer(@Body() dto: CompleteEmailRegistrationDto, @Req() req: Request) {
    return this.authService.completeEmailRegistration(dto, req.ip || '');
  }

  @Public()
  @Post('seller/login')
  @ApiOperation({ summary: 'Seller Portal login (VENDOR/SELLER role only)' })
  loginSeller(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', AuthPortal.SELLER);
  }

  @Public()
  @Post('delivery/login')
  @ApiOperation({ summary: 'Delivery Partner Portal login (DELIVERY_PARTNER role only)' })
  loginDeliveryPartner(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', AuthPortal.DELIVERY);
  }

  @Public()
  @Post('staff-admin/login')
  @ApiOperation({ summary: 'Staff Admin Portal login (STAFF_ADMIN & department staff roles only)' })
  loginStaffAdmin(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', AuthPortal.STAFF_ADMIN);
  }

  @Public()
  @Post('super-admin/login')
  @ApiOperation({ summary: 'Super Admin Portal login (SUPER_ADMIN role only)' })
  loginSuperAdmin(@Body() dto: PasswordLoginDto, @Req() req: Request) {
    return this.authService.loginWithPassword(dto, req.ip || '', AuthPortal.SUPER_ADMIN);
  }

  @Public()
  @Post('support/customer/login')
  @ApiOperation({ summary: 'Customer Support Portal login (CUSTOMER_SUPPORT department only)' })
  loginCustomerSupport(@Body() dto: PortalIdentifierLoginDto, @Req() req: Request) {
    return this.authService.loginPortalWithIdentifier(dto, req.ip || '', AuthPortal.CUSTOMER_SUPPORT);
  }

  @Public()
  @Post('support/vendor/login')
  @ApiOperation({
    summary: 'Compatibility alias for Customer Support Portal login (CUSTOMER_SUPPORT department)',
  })
  loginVendorSupportAlias(@Body() dto: PortalIdentifierLoginDto, @Req() req: Request) {
    return this.authService.loginPortalWithIdentifier(dto, req.ip || '', AuthPortal.CUSTOMER_SUPPORT);
  }

  @Public()
  @Post('support/seller/login')
  @ApiOperation({ summary: 'Seller Support Portal login (SELLER_SUPPORT department only)' })
  loginSellerSupport(@Body() dto: PortalIdentifierLoginDto, @Req() req: Request) {
    return this.authService.loginPortalWithIdentifier(dto, req.ip || '', AuthPortal.SELLER_SUPPORT);
  }

  @Public()
  @Post('support/delivery/login')
  @ApiOperation({
    summary: 'Delivery Partner Support Portal login (DELIVERY_SUPPORT department only)',
  })
  loginDeliverySupport(@Body() dto: PortalIdentifierLoginDto, @Req() req: Request) {
    return this.authService.loginPortalWithIdentifier(dto, req.ip || '', AuthPortal.DELIVERY_SUPPORT);
  }

  @Public()
  @Post('support/portal/:departmentCode/login')
  @ApiOperation({
    summary: 'Dynamic Support Department Portal login supporting Super Admin custom departments',
  })
  loginDynamicSupportDepartment(
    @Param('departmentCode') departmentCode: string,
    @Body() dto: PortalIdentifierLoginDto,
    @Req() req: Request,
  ) {
    return this.authService.loginDynamicSupportDepartment(departmentCode, dto, req.ip || '');
  }

  @Public()
  @Post('blogger/login')
  @ApiOperation({ summary: 'Blogger Portal login (BLOGGER role only)' })
  loginBlogger(@Body() dto: PortalIdentifierLoginDto, @Req() req: Request) {
    return this.authService.loginPortalWithIdentifier(dto, req.ip || '', AuthPortal.BLOGGER);
  }

  @Public()
  @Post('activation/verify')
  @ApiOperation({ summary: 'Verify expiring account activation token for Support/Blogger onboarding' })
  verifyActivation(@Body() dto: VerifyActivationDto) {
    return this.authService.verifyActivationToken(dto.token);
  }

  @Public()
  @Post('activation/complete')
  @ApiOperation({ summary: 'Activate Support/Blogger account by setting strong password' })
  completeActivation(@Body() dto: CompleteActivationDto, @Req() req: Request) {
    return this.authService.completeAccountActivation(dto, req.ip || '');
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('internal/provision-user')
  @ApiOperation({
    summary: 'Internal: Super Admin provisions Support Staff or Blogger with activation invite',
  })
  provisionManagedUser(@Body() dto: InternalProvisionManagedUserDto) {
    return this.authService.provisionManagedUserInternal(dto);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('internal/users/:userId/resend-invite')
  @ApiOperation({
    summary: 'Internal: resend expiring activation link for Support Staff or Blogger',
  })
  resendManagedUserInvite(
    @Param('userId') userId: string,
    @Body() body: { actorId?: string },
  ) {
    return this.authService.resendManagedUserInvitationInternal(userId, body?.actorId || 'system');
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('internal/users/:userId/security')
  @ApiOperation({
    summary:
      'Internal: sync Support/Blogger department, role, permissions, or status and revoke sessions immediately',
  })
  updateManagedUserSecurity(
    @Param('userId') userId: string,
    @Body() dto: InternalUpdateManagedUserSecurityDto,
  ) {
    return this.authService.updateManagedUserSecurityInternal(userId, dto);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Get('internal/users/:userId/managed-password')
  @ApiOperation({
    summary: 'Internal: Super Admin decrypts current support staff password from encrypted vault',
  })
  getManagedUserPassword(@Param('userId') userId: string) {
    return this.authService.getManagedUserPasswordInternal(userId);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch('internal/users/:userId/managed-password')
  @ApiOperation({
    summary: 'Internal: Super Admin updates support staff password and revokes active sessions',
  })
  setManagedUserPassword(
    @Param('userId') userId: string,
    @Body() dto: InternalSetManagedPasswordDto,
  ) {
    return this.authService.setManagedUserPasswordInternal(userId, dto);
  }

  @Public()
  @Post('email/otp/request')
  @ApiOperation({ summary: 'Request time-limited 6-digit email verification OTP' })
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestEmailOtp(dto);
  }

  @Public()
  @Post('email/otp/verify')
  @ApiOperation({ summary: 'Verify email OTP for login, new registration, or password reset' })
  verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    return this.authService.verifyEmailOtp(dto, req.ip || '');
  }

  @Public()
  @Post('email/register')
  @ApiOperation({
    summary: 'Complete new customer registration with password after OTP verification',
  })
  completeEmailRegistration(@Body() dto: CompleteEmailRegistrationDto, @Req() req: Request) {
    return this.authService.completeEmailRegistration(dto, req.ip || '');
  }

  @Public()
  @Get('google')
  @ApiOperation({ summary: 'Redirect browser to Google OAuth 2.0 consent screen' })
  async startGoogleOAuth(
    @Req() req: Request,
    @Res() res: Response,
    @Query('redirect_uri') redirectUri?: string,
  ) {
    try {
      const url = await this.authService.buildGoogleOAuthAuthorizeUrl(redirectUri, {
        origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        referer: typeof req.headers.referer === 'string' ? req.headers.referer : undefined,
      });
      return res.redirect(302, url);
    } catch (err) {
      const frontendBase = this.configService
        .get<string>('PUBLIC_APP_URL', 'http://localhost:3100')
        .replace(/\/$/, '');
      const msg =
        err instanceof Error
          ? err.message
          : 'Google Sign-In is temporarily unavailable. Please try again or use email sign-in.';
      return res.redirect(302, `${frontendBase}/auth?google_error=${encodeURIComponent(msg)}`);
    }
  }

  @Public()
  @Get('google/callback')
  @ApiOperation({ summary: 'Handle Google OAuth 2.0 authorization code callback redirect' })
  async googleCallback(
    @Query() query: { code?: string; state?: string; error?: string },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const redirectUrl = await this.authService.handleGoogleOAuthCallback(query, req.ip || '');
    return res.redirect(302, redirectUrl);
  }

  @Public()
  @Post('google/exchange')
  @ApiOperation({ summary: 'Exchange single-use OAuth redirect code for JWT session tokens' })
  exchangeGoogleCode(@Body() dto: ExchangeGoogleCodeDto) {
    return this.authService.exchangeGoogleOAuthCode(dto.code);
  }

  @Public()
  @Post('google/exchange-auth-code')
  @ApiOperation({
    summary:
      'Exchange Google OAuth authorization code + signed state received at http://localhost:3100',
  })
  exchangeGoogleAuthCode(@Body() dto: ExchangeGoogleAuthCodeDto, @Req() req: Request) {
    return this.authService.exchangeGoogleAuthCodeDirect(
      dto.code,
      dto.state,
      dto.deviceInfo || 'google-oauth-web',
      req.ip || '',
      dto.redirectUri,
    );
  }

  @Public()
  @Post('google/mobile/exchange')
  @ApiOperation({ summary: 'Exchange mobile PKCE Google OAuth authorization code for JWT session' })
  exchangeMobileGoogleCode(@Body() dto: ExchangeMobileGoogleCodeDto, @Req() req: Request) {
    return this.authService.exchangeMobileGoogleCode(dto, req.ip || '');
  }

  @Public()
  @Post('google/token')
  @ApiOperation({ summary: 'Continue with Google ID token or access token (Web/Android/iOS safe)' })
  googleToken(@Body() dto: GoogleIdTokenDto, @Req() req: Request) {
    return this.authService.authenticateWithGoogleToken(dto, dto.deviceInfo, req.ip || '');
  }

  @Public()
  @Post('vendor/register')
  @ApiOperation({ summary: 'Register Vendor identity account before 7-step KYC onboarding' })
  registerVendor(@Body() dto: PartnerOrVendorSignupDto) {
    return this.authService.registerPartnerOrVendorAccount(dto, UserRole.VENDOR);
  }

  @Public()
  @Post('delivery-partner/register')
  @ApiOperation({ summary: 'Register Delivery Partner identity account before onboarding' })
  registerDeliveryPartner(@Body() dto: PartnerOrVendorSignupDto) {
    return this.authService.registerPartnerOrVendorAccount(dto, UserRole.DELIVERY_PARTNER);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('internal/delivery-partner-link')
  @ApiOperation({ summary: 'Internal: bind approved deliveryPartnerId and role onto User' })
  linkDeliveryPartner(@Body() body: { userId: string; deliveryPartnerId: string }) {
    return this.authService.linkDeliveryPartnerContext(body.userId, body.deliveryPartnerId);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token with reuse detection' })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.authService.refreshTokens(dto.refreshToken, req.ip || '');
  }

  @Public()
  @Post('password/forgot')
  @ApiOperation({ summary: 'Request password reset email OTP' })
  forgotPassword(@Body() dto: RequestOtpDto) {
    return this.authService.requestEmailOtp({ email: dto.email, purpose: 'PASSWORD_RESET' });
  }

  @Public()
  @Post('password/reset')
  @ApiOperation({ summary: 'Reset password using OTP-issued reset token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @ApiBearerAuth()
  @Post('password/setup')
  @ApiOperation({ summary: 'Optional password setup for Google OAuth customers' })
  setupPassword(@CurrentUser() user: RequestUserContext, @Body() dto: SetupPasswordDto) {
    return this.authService.setupOptionalPassword(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('password/change')
  @ApiOperation({ summary: 'Change password and rotate active sessions' })
  changePassword(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    return this.authService.changePassword(
      user.userId,
      dto,
      String(req.headers['user-agent'] || 'web').slice(0, 80),
      req.ip || '',
    );
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated live user context from database' })
  me(@CurrentUser() user: RequestUserContext) {
    return this.authService.getAuthenticatedProfile(user);
  }

  @InternalOnly()
  @Post('internal/verify-session')
  @ApiOperation({ summary: 'Internal: verify live account status, role, and session revocation' })
  verifySessionInternal(
    @Body() body: { userId: string; sessionId?: string; role: string; iat?: number },
  ) {
    return this.authService.verifyActiveSessionInternal(body);
  }

  @ApiBearerAuth()
  @Get('sessions')
  @ApiOperation({ summary: 'List active user sessions' })
  sessions(@CurrentUser() user: RequestUserContext) {
    return this.authService.listSessions(user.userId);
  }

  @ApiBearerAuth()
  @Post('logout')
  @ApiOperation({ summary: 'Logout from current device session' })
  logout(@CurrentUser() user: RequestUserContext) {
    return this.authService.logoutCurrent(user.userId, user.sessionId);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @ApiOperation({ summary: 'Logout from all devices' })
  logoutAll(@CurrentUser() user: RequestUserContext) {
    return this.authService.logoutAll(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Get('account/deletion-eligibility')
  @ApiOperation({ summary: 'Check whether authenticated customer can permanently delete their account' })
  getCustomerDeletionEligibility(@CurrentUser() user: RequestUserContext) {
    return this.authService.getCustomerDeletionEligibility(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('account/delete')
  @ApiOperation({ summary: 'Permanently delete authenticated customer account with order/return checks' })
  deleteCustomerAccount(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: DeleteAccountDto,
  ) {
    return this.authService.deleteCustomerAccount(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Delete('account')
  @ApiOperation({ summary: 'Permanently delete authenticated customer account (DELETE alias)' })
  deleteCustomerAccountAlias(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: DeleteAccountDto,
  ) {
    return this.authService.deleteCustomerAccount(user, dto);
  }
}
