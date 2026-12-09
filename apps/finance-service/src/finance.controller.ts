import { Body, Controller, Get, Headers, Ip, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PayoutCycleType } from '@prisma/client';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { Permissions, Roles } from '@app/authorization';
import { PaymentMethod, Permission, RequestUserContext, UserRole } from '@app/common';
import { CompensationAdsService } from './compensation-ads.service';
import {
  ApproveRefundDto,
  CalculateDeliveryEarningDto,
  CreateAdCampaignDto,
  CreateIncentiveCampaignDto,
  CreatePolicyVersionDto,
  InitiatePaymentDto,
  RecordCodCollectionDto,
  RequestWithdrawalDto,
  RetryPaymentDto,
  UpsertAdPricingDto,
  UpsertCommissionDto,
  UpsertCompensationRuleDto,
  UpsertFareRuleDto,
  UpsertGatewayConfigDto,
  UpsertMarketplaceChargeDto,
  VerifyPaymentDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';
import { LedgerSettlementService } from './ledger-settlement.service';
import { PolicyGovernanceService } from './policy-governance.service';

@ApiTags(
  'Payments, Refunds, Double-Entry Ledger, Settlements, Delivery Compensation, Ads & Policies',
)
@Controller()
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
    private readonly ledgerSettlement: LedgerSettlementService,
    private readonly compensationAds: CompensationAdsService,
    private readonly policyGovernance: PolicyGovernanceService,
  ) {}

  // ============================================================================
  // PAYMENTS, GATEWAYS, RETRIES & WEBHOOKS
  // ============================================================================

  @Public()
  @Get('payments/gateways/active')
  @ApiOperation({ summary: 'List active payment gateways and payment methods for checkout' })
  getActivePaymentGateways() {
    return this.ledgerSettlement.listGatewayConfigs();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('admin/finance/gateways')
  @ApiOperation({ summary: 'Super Admin: Enable/disable or configure payment gateway provider' })
  upsertGatewayConfig(
    @CurrentUser() admin: RequestUserContext,
    @Body() dto: UpsertGatewayConfigDto,
  ) {
    return this.ledgerSettlement.upsertGatewayConfig(admin, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('payments/initiate')
  @ApiOperation({
    summary: 'Initiate payment through eSewa, Khalti, Fonepay, Razorpay, Cashfree, PayU, or COD',
  })
  initiatePayment(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: InitiatePaymentDto,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.financeService.initiatePayment(user, dto, idempotencyKey);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('payments/:paymentId/retry')
  @ApiOperation({ summary: 'Retry a failed/pending payment using another payment gateway/method' })
  retryPayment(
    @CurrentUser() user: RequestUserContext,
    @Param('paymentId') paymentId: string,
    @Body() dto: RetryPaymentDto,
  ) {
    return this.ledgerSettlement.retryOrderPayment(user, paymentId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Get('payments/my')
  @ApiOperation({ summary: 'List authenticated customer payment history & refunds' })
  getMyPayments(@CurrentUser() user: RequestUserContext) {
    return this.ledgerSettlement.listCustomerPayments(user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Get('payments/:paymentId')
  @ApiOperation({ summary: 'Inspect payment attempt history and status timeline' })
  getPaymentDetail(@CurrentUser() user: RequestUserContext, @Param('paymentId') paymentId: string) {
    return this.ledgerSettlement.getPaymentDetailForCustomer(user, paymentId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Post('payments/verify')
  @ApiOperation({ summary: 'Server-side trusted payment status verification' })
  verifyPayment(@Body() dto: VerifyPaymentDto) {
    return this.financeService.verifyPayment(dto);
  }

  @Public()
  @Post('payments/webhooks/:provider')
  @ApiOperation({ summary: 'Idempotent provider webhook receiver with HMAC signature validation' })
  webhook(
    @Param('provider') provider: PaymentMethod,
    @Body() payload: Record<string, unknown>,
    @Headers('x-signature') signature?: string,
  ) {
    return this.financeService.handleWebhook(provider, payload, signature);
  }

  @ApiBearerAuth()
  @Permissions(Permission.REFUNDS_APPROVE)
  @Post('payments/refunds/approve')
  approveRefund(@CurrentUser() admin: RequestUserContext, @Body() dto: ApproveRefundDto) {
    return this.financeService.approveRefund(admin, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.REFUNDS_APPROVE)
  @Post('payments/refunds/execute')
  @ApiOperation({
    summary: 'Execute gateway-backed refund with role approval threshold enforcement',
  })
  executeRefund(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: ApproveRefundDto & { refundType?: string },
  ) {
    return this.ledgerSettlement.executeRefundWithThreshold(user, dto);
  }

  // ============================================================================
  // COMMISSIONS, CHARGES, DOUBLE-ENTRY LEDGER & SETTLEMENTS
  // ============================================================================

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Get('commissions')
  listCommissions() {
    return this.ledgerSettlement.listCommissions();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('admin/finance/refund-rules')
  upsertRefundRule(
    @CurrentUser() admin: RequestUserContext,
    @Body()
    body: {
      name: string;
      minAmount: number;
      maxAmount: number;
      requiredRole: string;
      autoApprove?: boolean;
    },
  ) {
    return this.ledgerSettlement.upsertRefundApprovalRule(admin, body);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('commissions')
  upsertCommission(@CurrentUser() admin: RequestUserContext, @Body() dto: UpsertCommissionDto) {
    return this.financeService.upsertCommission(admin, dto);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Post('commissions/resolve')
  @ApiOperation({
    summary: 'Resolve active hierarchical commission rate for product/seller/category',
  })
  resolveCommission(
    @Body() body: { vendorId: string; categoryId?: string; productId?: string; orderValue: number },
  ) {
    return this.ledgerSettlement.resolveApplicableCommission(body);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Get('admin/finance/charges')
  listMarketplaceCharges() {
    return this.ledgerSettlement.listMarketplaceCharges();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('admin/finance/charges')
  upsertMarketplaceCharge(
    @CurrentUser() admin: RequestUserContext,
    @Body() dto: UpsertMarketplaceChargeDto,
  ) {
    return this.ledgerSettlement.upsertMarketplaceCharge(admin, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Get('admin/finance/ledger')
  @ApiOperation({
    summary: 'Double-entry GL accounts, balanced transactions, batches & refund rules',
  })
  getDoubleEntryOverview() {
    return this.ledgerSettlement.getDoubleEntryOverview();
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('admin/finance/settlements/:suborderId/schedule')
  scheduleSettlement(@Param('suborderId') suborderId: string, @Body() body: { holdDays?: number }) {
    return this.ledgerSettlement.scheduleSettlementForSuborder(suborderId, body?.holdDays ?? 3);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('admin/finance/settlements/release-matured')
  releaseMaturedSettlements(@CurrentUser() admin: RequestUserContext) {
    return this.ledgerSettlement.releaseMaturedSettlements(admin.userId);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('admin/finance/payouts/batch')
  createSellerPayoutBatch(
    @CurrentUser() admin: RequestUserContext,
    @Body()
    body: { scheduleType?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'; minThreshold?: number },
  ) {
    return this.ledgerSettlement.createSellerPayoutBatch(
      admin,
      body.scheduleType ?? 'WEEKLY',
      body.minThreshold ?? 100,
    );
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('wallets/vendor/me')
  getMyVendorWallet(@CurrentUser() user: RequestUserContext) {
    return this.financeService.getVendorWallet(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('wallets/seller/summary')
  getMySellerFinanceSummary(@CurrentUser() user: RequestUserContext) {
    return this.financeService.getSellerFinanceSummary(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('wallets/seller/transactions')
  getMySellerTransactions(@CurrentUser() user: RequestUserContext) {
    return this.financeService.getSellerTransactions(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('wallets/vendor/withdrawals')
  requestVendorWithdrawal(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RequestWithdrawalDto,
  ) {
    return this.financeService.requestVendorWithdrawal(user, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('payouts/vendor/:withdrawalId/approve')
  approveVendorPayout(
    @CurrentUser() admin: RequestUserContext,
    @Param('withdrawalId') withdrawalId: string,
  ) {
    return this.financeService.approveVendorWithdrawalPayout(admin, withdrawalId);
  }

  // ============================================================================
  // DELIVERY PARTNER COMPENSATION (MODELS A-G), INCENTIVES, COD & PAYOUTS
  // ============================================================================

  @ApiBearerAuth()
  @Permissions(Permission.SETTINGS_UPDATE)
  @Put('fare-rules')
  @ApiOperation({
    summary: 'Configure Nepal delivery distance slabs and day/night/weekend rates (Asia/Kathmandu)',
  })
  upsertFareRule(@CurrentUser() admin: RequestUserContext, @Body() dto: UpsertFareRuleDto) {
    return this.financeService.upsertFareRule(admin, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SALARY_MANAGE)
  @Get('admin/finance/compensation-rules')
  listCompensationRules() {
    return this.compensationAds.listCompensationRules();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SALARY_MANAGE)
  @Put('admin/finance/compensation-rules')
  @ApiOperation({
    summary: 'Configure Delivery Compensation Models A-G (per-delivery/distance/fixed/hybrid)',
  })
  upsertCompensationRule(
    @CurrentUser() admin: RequestUserContext,
    @Body() dto: UpsertCompensationRuleDto,
  ) {
    return this.compensationAds.upsertCompensationRule(admin, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.SALARY_MANAGE)
  @Get('admin/finance/incentives')
  listIncentiveCampaigns() {
    return this.compensationAds.listIncentiveCampaigns();
  }

  @ApiBearerAuth()
  @Permissions(Permission.SALARY_MANAGE)
  @Post('admin/finance/incentives')
  createIncentiveCampaign(
    @CurrentUser() admin: RequestUserContext,
    @Body() dto: CreateIncentiveCampaignDto,
  ) {
    return this.compensationAds.createIncentiveCampaign(admin, dto);
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Post('wallets/delivery/earnings/record')
  @ApiOperation({ summary: 'Record idempotent delivery partner earning upon OTP completion' })
  recordDeliveryEarning(@Body() dto: CalculateDeliveryEarningDto) {
    return this.financeService.recordDeliveryEarning(dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('wallets/delivery/me')
  getMyDeliveryWallet(@CurrentUser() user: RequestUserContext) {
    return this.financeService.getDeliveryWallet(user.deliveryPartnerId || user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Get('wallets/delivery/incentives/me')
  getMyDeliveryIncentives(@CurrentUser() user: RequestUserContext) {
    return this.compensationAds.getDeliveryPartnerProgress(user.deliveryPartnerId || user.userId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('wallets/delivery/withdrawals')
  requestDeliveryWithdrawal(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RequestWithdrawalDto,
  ) {
    return this.compensationAds.requestDeliveryWithdrawal(
      user.deliveryPartnerId || user.userId,
      dto.amount,
      dto.idempotencyKey,
    );
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('payouts/delivery/:withdrawalId/approve')
  approveDeliveryWithdrawal(
    @CurrentUser() admin: RequestUserContext,
    @Param('withdrawalId') withdrawalId: string,
  ) {
    return this.compensationAds.approveDeliveryWithdrawalPayout(admin, withdrawalId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.DELIVERY_PARTNER)
  @Post('wallets/delivery/cod/collect')
  @ApiOperation({ summary: 'Record COD cash/UPI collection and deposit proof' })
  recordCodCollection(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: RecordCodCollectionDto,
  ) {
    return this.ledgerSettlement.recordCodCollection(user, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('admin/finance/cod/:reconciliationId/verify')
  verifyCodReconciliation(
    @CurrentUser() admin: RequestUserContext,
    @Param('reconciliationId') reconciliationId: string,
    @Body() body: { approved: boolean; note?: string },
  ) {
    return this.ledgerSettlement.verifyAndSettleCodAdmin(
      admin,
      reconciliationId,
      Boolean(body.approved),
      body.note,
    );
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYOUTS_APPROVE)
  @Post('payouts/cycles')
  createPayoutCycle(
    @Body() body: { cycleType: PayoutCycleType; periodStart: string; periodEnd: string },
  ) {
    return this.financeService.createPayoutCycle(
      body.cycleType,
      new Date(body.periodStart),
      new Date(body.periodEnd),
    );
  }

  // ============================================================================
  // SELLER ADVERTISING & BILLING ENGINE
  // ============================================================================

  @Public()
  @Get('ads/pricing')
  @ApiOperation({ summary: 'Get transparent active advertisement pricing, fees, and taxes' })
  getActiveAdPricing() {
    return this.compensationAds.getActiveAdPricing();
  }

  @ApiBearerAuth()
  @Permissions(Permission.ADS_PRICING)
  @Put('admin/ads/pricing')
  upsertAdPricing(@CurrentUser() admin: RequestUserContext, @Body() dto: UpsertAdPricingDto) {
    return this.compensationAds.upsertAdPricing(admin, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('ads/seller/overview')
  getSellerAdOverview(@CurrentUser() user: RequestUserContext) {
    return this.compensationAds.getSellerAdOverview(user);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('ads/seller/topup')
  topUpAdBalance(
    @CurrentUser() user: RequestUserContext,
    @Body() body: { amount: number; paymentRef?: string },
  ) {
    return this.compensationAds.topUpAdPrepaidBalance(user, Number(body.amount), body.paymentRef);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('ads/seller/campaigns')
  createSellerAdCampaign(
    @CurrentUser() user: RequestUserContext,
    @Body() dto: CreateAdCampaignDto,
  ) {
    return this.compensationAds.createSellerAdCampaign(user, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.ADS_MANAGE)
  @Get('admin/ads/campaigns')
  listAdminCampaigns() {
    return this.compensationAds.listAdminCampaigns();
  }

  @ApiBearerAuth()
  @Permissions(Permission.ADS_MANAGE)
  @Post('admin/ads/campaigns/:campaignId/review')
  reviewAdCampaign(
    @CurrentUser() admin: RequestUserContext,
    @Param('campaignId') campaignId: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; reason?: string },
  ) {
    return this.compensationAds.reviewAdCampaignAdmin(
      admin,
      campaignId,
      body.decision,
      body.reason,
    );
  }

  @Public()
  @Post('ads/events/track')
  @ApiOperation({ summary: 'Record impression, fraud-filtered click, or attributed conversion' })
  trackAdEvent(
    @Body()
    body: {
      campaignId: string;
      eventType: 'IMPRESSION' | 'CLICK' | 'CONVERSION';
      revenueAttributed?: number;
    },
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.compensationAds.recordAdEvent({ ...body, ip, userAgent });
  }

  // ============================================================================
  // POLICIES, TERMS, CONSENT VERSIONING & MAKER-CHECKER
  // ============================================================================

  @Public()
  @Get('policies/published')
  @ApiOperation({ summary: 'List active published policies and legal terms by type' })
  listPublishedPolicies(@Query('policyType') policyType?: string) {
    return this.policyGovernance.listPublishedPolicies(policyType);
  }

  @ApiBearerAuth()
  @Permissions(Permission.POLICIES_MANAGE)
  @Get('admin/policies')
  listAllPoliciesAdmin() {
    return this.policyGovernance.listAllPoliciesAdmin();
  }

  @ApiBearerAuth()
  @Permissions(Permission.POLICIES_MANAGE)
  @Post('admin/policies')
  createPolicyDraft(@CurrentUser() admin: RequestUserContext, @Body() dto: CreatePolicyVersionDto) {
    return this.policyGovernance.createPolicyDraft(admin, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.POLICIES_MANAGE)
  @Post('admin/policies/:policyId/publish')
  publishPolicyVersion(
    @CurrentUser() admin: RequestUserContext,
    @Param('policyId') policyId: string,
  ) {
    return this.policyGovernance.publishPolicyVersion(admin, policyId);
  }

  @ApiBearerAuth()
  @Post('policies/:policyId/consent')
  acceptPolicyConsent(
    @CurrentUser() user: RequestUserContext,
    @Param('policyId') policyId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.policyGovernance.acceptPolicyConsent(user, policyId, ip, userAgent);
  }

  @ApiBearerAuth()
  @Get('policies/consents/me')
  getMyConsents(@CurrentUser() user: RequestUserContext) {
    return this.policyGovernance.getMyConsents(user.userId);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Get('admin/maker-checker')
  listMakerCheckerRequests() {
    return this.policyGovernance.listMakerCheckerRequests();
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Post('admin/maker-checker')
  createMakerCheckerRequest(
    @CurrentUser() maker: RequestUserContext,
    @Body()
    body: {
      actionType: string;
      module: string;
      entityId: string;
      payload: Record<string, unknown>;
    },
  ) {
    return this.policyGovernance.createMakerCheckerRequest(maker, body);
  }

  @ApiBearerAuth()
  @Permissions(Permission.MAKER_CHECKER_APPROVE)
  @Post('admin/maker-checker/:requestId/review')
  reviewMakerCheckerRequest(
    @CurrentUser() checker: RequestUserContext,
    @Param('requestId') requestId: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; reason?: string },
  ) {
    return this.policyGovernance.reviewMakerCheckerRequest(
      checker,
      requestId,
      body.decision,
      body.reason,
    );
  }

  @ApiBearerAuth()
  @InternalOnly()
  @Post('finance/bank-accounts/verify')
  @ApiOperation({ summary: 'Verify seller bank account and store encrypted + masked record' })
  verifyBankAccount(
    @Body()
    body: {
      sellerId: string;
      accountHolderName: string;
      bankName: string;
      maskedAccountNumber: string;
      encryptedAccountNumber: string;
      ifscCode: string;
      branchName: string;
      accountType: string;
      cancelledChequeDocId?: string | null;
    },
  ) {
    return this.financeService.verifyBankAccount(body);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PAYMENTS_READ)
  @Get('admin/finance/overview')
  @ApiOperation({
    summary: 'Admin: Aggregate payments, wallets, withdrawals, COD dues & fare rules',
  })
  getAdminOverview() {
    return this.financeService.getAdminFinanceOverview();
  }
}
