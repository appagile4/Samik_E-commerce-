import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CompensationModelType,
  LedgerDirection,
  PayoutCycleType,
  Prisma,
  WithdrawalStatusType,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { RequestUserContext } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  CreateAdCampaignDto,
  CreateIncentiveCampaignDto,
  UpsertAdPricingDto,
  UpsertCompensationRuleDto,
} from './dto/finance.dto';

@Injectable()
export class CompensationAdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  // ==========================================================================
  // DELIVERY PARTNER COMPENSATION MODELS (A-G) & INCENTIVES
  // ==========================================================================

  async upsertCompensationRule(admin: RequestUserContext, dto: UpsertCompensationRuleDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const latest = await tx.deliveryCompensationRule.findFirst({
        where: { name: dto.name.trim() },
        orderBy: { version: 'desc' },
      });
      await tx.deliveryCompensationRule.updateMany({
        where: {
          isActive: true,
          zone: dto.zone ?? null,
          vehicleType: dto.vehicleType ?? null,
        },
        data: { isActive: false, effectiveTo: new Date() },
      });
      return tx.deliveryCompensationRule.create({
        data: {
          name: dto.name.trim(),
          version: (latest?.version ?? 0) + 1,
          isActive: true,
          modelType: dto.modelType as CompensationModelType,
          baseAmount: new Prisma.Decimal(dto.baseAmount ?? 0),
          perDeliveryAmount: new Prisma.Decimal(dto.perDeliveryAmount ?? 0),
          perKmRate: new Prisma.Decimal(dto.perKmRate ?? 0),
          fixedDailyPay: new Prisma.Decimal(dto.fixedDailyPay ?? 0),
          fixedWeeklyPay: new Prisma.Decimal(dto.fixedWeeklyPay ?? 0),
          fixedMonthlyPay: new Prisma.Decimal(dto.fixedMonthlyPay ?? 0),
          waitingPerMinRate: new Prisma.Decimal(dto.waitingPerMinRate ?? 0),
          peakHourAllowance: new Prisma.Decimal(dto.peakHourAllowance ?? 0),
          attendanceBonus: new Prisma.Decimal(dto.attendanceBonus ?? 0),
          minGuaranteedAmount: new Prisma.Decimal(dto.minGuaranteedAmount ?? 0),
          maxEarningCap:
            dto.maxEarningCap !== undefined ? new Prisma.Decimal(dto.maxEarningCap) : null,
          zone: dto.zone ?? null,
          vehicleType: dto.vehicleType ?? null,
          payoutSchedule: (dto.payoutSchedule as PayoutCycleType) ?? PayoutCycleType.WEEKLY,
          createdBy: admin.userId,
        },
      });
    });
  }

  async listCompensationRules() {
    return this.prisma.deliveryCompensationRule.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createIncentiveCampaign(admin: RequestUserContext, dto: CreateIncentiveCampaignDto) {
    const campaign = await this.prisma.deliveryIncentiveCampaign.create({
      data: {
        name: dto.name.trim(),
        incentiveType: dto.incentiveType,
        targetDeliveries: dto.targetDeliveries,
        bonusAmount: new Prisma.Decimal(dto.bonusAmount),
        eligibleZone: dto.eligibleZone ?? null,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        isActive: true,
        createdBy: admin.userId,
      },
    });
    return campaign;
  }

  async listIncentiveCampaigns() {
    return this.prisma.deliveryIncentiveCampaign.findMany({
      include: { _count: { select: { progressEntries: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async recordPartnerCompensationForDelivery(params: {
    partnerId: string;
    deliveryId: string;
    suborderId: string;
    distanceKm: number;
    waitingMinutes?: number;
    isPeakHour?: boolean;
    zone?: string;
    vehicleType?: string;
  }) {
    const existing = await this.prisma.deliveryEarning.findUnique({
      where: { deliveryId: params.deliveryId },
    });
    if (existing) return existing;

    const rule =
      (await this.prisma.deliveryCompensationRule.findFirst({
        where: {
          isActive: true,
          OR: [{ zone: params.zone ?? null }, { zone: null }],
        },
        orderBy: [{ zone: 'desc' }, { createdAt: 'desc' }],
      })) ?? null;

    let baseAmount = new Decimal(30);
    let distanceAmount = new Decimal(params.distanceKm).mul(5);
    let bonusAmount = new Decimal(0);

    if (rule) {
      switch (rule.modelType) {
        case CompensationModelType.PER_DELIVERY:
          baseAmount = new Decimal(rule.perDeliveryAmount.toString());
          distanceAmount = new Decimal(0);
          break;
        case CompensationModelType.DISTANCE_BASED:
          baseAmount = new Decimal(rule.baseAmount.toString());
          distanceAmount = new Decimal(params.distanceKm).mul(rule.perKmRate.toString());
          break;
        case CompensationModelType.BASE_PLUS_DISTANCE:
          baseAmount = new Decimal(rule.baseAmount.toString()).plus(
            rule.perDeliveryAmount.toString(),
          );
          distanceAmount = new Decimal(params.distanceKm).mul(rule.perKmRate.toString());
          break;
        case CompensationModelType.FIXED_DAILY:
        case CompensationModelType.FIXED_WEEKLY:
        case CompensationModelType.FIXED_MONTHLY:
          baseAmount = new Decimal(rule.perDeliveryAmount.toString());
          distanceAmount = new Decimal(0);
          break;
        case CompensationModelType.HYBRID:
          baseAmount = new Decimal(rule.baseAmount.toString()).plus(
            rule.perDeliveryAmount.toString(),
          );
          distanceAmount = new Decimal(params.distanceKm).mul(rule.perKmRate.toString());
          break;
      }
      if (params.waitingMinutes && params.waitingMinutes > 0) {
        bonusAmount = bonusAmount.plus(
          new Decimal(params.waitingMinutes).mul(rule.waitingPerMinRate.toString()),
        );
      }
      if (params.isPeakHour) {
        bonusAmount = bonusAmount.plus(rule.peakHourAllowance.toString());
      }
    }

    let total = baseAmount.plus(distanceAmount).plus(bonusAmount);
    if (rule && Number(rule.minGuaranteedAmount) > 0) {
      total = Decimal.max(total, new Decimal(rule.minGuaranteedAmount.toString()));
    }
    if (rule?.maxEarningCap) {
      total = Decimal.min(total, new Decimal(rule.maxEarningCap.toString()));
    }

    const earning = await this.prisma.runInTransaction(async (tx) => {
      const wallet = await tx.deliveryWallet.upsert({
        where: { partnerId: params.partnerId },
        create: { partnerId: params.partnerId },
        update: {},
      });
      const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(total);
      const nextTotal = new Decimal(wallet.totalEarnings.toString()).plus(total);
      const nextBonus = new Decimal(wallet.bonusEarnings.toString()).plus(bonusAmount);

      await tx.deliveryWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
          totalEarnings: new Prisma.Decimal(nextTotal.toFixed(2)),
          bonusEarnings: new Prisma.Decimal(nextBonus.toFixed(2)),
          version: { increment: 1 },
        },
      });
      await tx.deliveryLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.CREDIT,
          amount: new Prisma.Decimal(total.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
          entryType: 'DELIVERY_EARNING',
          referenceId: params.deliveryId,
          idempotencyKey: `comp-earning:${params.deliveryId}`,
          reason: `Compensation (${rule?.modelType ?? 'DEFAULT'}) for delivery ${params.deliveryId}`,
        },
      });
      return tx.deliveryEarning.create({
        data: {
          walletId: wallet.id,
          partnerId: params.partnerId,
          deliveryId: params.deliveryId,
          suborderId: params.suborderId,
          distanceKm: new Prisma.Decimal(params.distanceKm),
          baseAmount: new Prisma.Decimal(baseAmount.toFixed(2)),
          distanceAmount: new Prisma.Decimal(distanceAmount.toFixed(2)),
          bonusAmount: new Prisma.Decimal(bonusAmount.toFixed(2)),
          totalEarning: new Prisma.Decimal(total.toFixed(2)),
          ruleSnapshotJson: (rule ?? { modelType: 'DEFAULT' }) as unknown as Prisma.InputJsonValue,
        },
      });
    });

    await this.advancePartnerIncentives(params.partnerId, params.zone);
    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_EARNING_CREATED,
      {
        partnerId: params.partnerId,
        deliveryId: params.deliveryId,
        totalEarning: total.toFixed(2),
      },
      { producer: 'finance-service' },
    );

    return earning;
  }

  private async advancePartnerIncentives(partnerId: string, zone?: string) {
    const now = new Date();
    const activeCampaigns = await this.prisma.deliveryIncentiveCampaign.findMany({
      where: {
        isActive: true,
        startDate: { lte: now },
        endDate: { gte: now },
        OR: [{ eligibleZone: zone ?? null }, { eligibleZone: null }],
      },
    });

    for (const c of activeCampaigns) {
      await this.prisma.runInTransaction(async (tx) => {
        const prog = await tx.deliveryIncentiveProgress.upsert({
          where: { campaignId_partnerId: { campaignId: c.id, partnerId } },
          create: { campaignId: c.id, partnerId, completedDeliveries: 1 },
          update: { completedDeliveries: { increment: 1 } },
        });
        if (!prog.achieved && prog.completedDeliveries >= c.targetDeliveries) {
          await tx.deliveryIncentiveProgress.update({
            where: { id: prog.id },
            data: { achieved: true, bonusAwarded: c.bonusAmount, awardedAt: new Date() },
          });
          const wallet = await tx.deliveryWallet.upsert({
            where: { partnerId },
            create: { partnerId },
            update: {},
          });
          const bonus = new Decimal(c.bonusAmount.toString());
          const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(bonus);
          await tx.deliveryWallet.update({
            where: { id: wallet.id },
            data: {
              availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
              totalEarnings: new Prisma.Decimal(
                new Decimal(wallet.totalEarnings.toString()).plus(bonus).toFixed(2),
              ),
              bonusEarnings: new Prisma.Decimal(
                new Decimal(wallet.bonusEarnings.toString()).plus(bonus).toFixed(2),
              ),
              version: { increment: 1 },
            },
          });
          await tx.deliveryLedgerEntry.create({
            data: {
              walletId: wallet.id,
              direction: LedgerDirection.CREDIT,
              amount: c.bonusAmount,
              balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
              entryType: 'BONUS',
              referenceId: c.id,
              idempotencyKey: `incentive:${c.id}:${partnerId}`,
              reason: `Achieved incentive milestone: ${c.name}`,
            },
          });
        }
      });
    }
  }

  async getDeliveryPartnerProgress(partnerId: string) {
    return this.prisma.deliveryIncentiveProgress.findMany({
      where: { partnerId },
      include: { campaign: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async requestDeliveryWithdrawal(partnerId: string, amount: number, idempotencyKey?: string) {
    const key = idempotencyKey || randomUUID();
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.deliveryWithdrawal.findUnique({ where: { idempotencyKey: key } });
      if (existing) return existing;

      const wallet = await tx.deliveryWallet.findUnique({ where: { partnerId } });
      if (!wallet) throw new NotFoundException('Delivery wallet not found');
      const avail = new Decimal(wallet.availableBalance.toString());
      const reqAmt = new Decimal(amount);
      if (reqAmt.gt(avail)) {
        throw new BadRequestException('Requested amount exceeds available wallet balance');
      }
      const nextAvail = avail.minus(reqAmt);
      await tx.deliveryWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
          version: { increment: 1 },
        },
      });
      await tx.deliveryLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.DEBIT,
          amount: new Prisma.Decimal(reqAmt.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
          entryType: 'WITHDRAWAL',
          referenceId: key,
          idempotencyKey: `dp-wd-req:${key}`,
          reason: 'Delivery partner payout withdrawal requested',
        },
      });
      return tx.deliveryWithdrawal.create({
        data: {
          walletId: wallet.id,
          partnerId,
          amount: new Prisma.Decimal(reqAmt.toFixed(2)),
          status: WithdrawalStatusType.REQUESTED,
          idempotencyKey: key,
        },
      });
    });
  }

  async approveDeliveryWithdrawalPayout(admin: RequestUserContext, withdrawalId: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const w = await tx.deliveryWithdrawal.findUnique({ where: { id: withdrawalId } });
      if (!w) throw new NotFoundException('Delivery withdrawal not found');
      if (w.status === WithdrawalStatusType.PAID) {
        throw new ConflictException('Withdrawal already paid');
      }
      const wallet = await tx.deliveryWallet.findUniqueOrThrow({ where: { id: w.walletId } });
      const amt = new Decimal(w.amount.toString());
      await tx.deliveryWallet.update({
        where: { id: wallet.id },
        data: {
          paidBalance: new Prisma.Decimal(
            new Decimal(wallet.paidBalance.toString()).plus(amt).toFixed(2),
          ),
          version: { increment: 1 },
        },
      });
      await tx.deliveryWithdrawal.update({
        where: { id: w.id },
        data: { status: WithdrawalStatusType.PAID, reviewedBy: admin.userId },
      });
      return tx.deliveryPayout.create({
        data: {
          withdrawalId: w.id,
          partnerId: w.partnerId,
          payoutRef: `DP-PAY-${randomUUID().slice(0, 8).toUpperCase()}`,
          amount: w.amount,
          netPaid: w.amount,
          status: 'PAID',
          paidAt: new Date(),
        },
      });
    });
  }

  // ==========================================================================
  // SELLER ADVERTISEMENTS & BILLING ENGINE
  // ==========================================================================

  async getActiveAdPricing() {
    const existing = await this.prisma.adPricingRule.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return existing;
    return {
      id: 'default',
      name: 'Standard Ad Rate Card 2026',
      campaignCreateFee: '50.00',
      creativeReviewFee: '0.00',
      homepageSlotDailyFee: '500.00',
      categorySlotDailyFee: '250.00',
      featuredListingFee: '300.00',
      minCpcBid: '2.00',
      minCpmBid: '50.00',
      locationSurchargePct: '0.000',
      festivalSurchargePct: '0.000',
      urgentApprovalFee: '150.00',
      taxRatePct: '13.000',
    };
  }

  async upsertAdPricing(admin: RequestUserContext, dto: UpsertAdPricingDto) {
    return this.prisma.runInTransaction(async (tx) => {
      await tx.adPricingRule.updateMany({ where: { isActive: true }, data: { isActive: false } });
      return tx.adPricingRule.create({
        data: {
          name: dto.name.trim(),
          isActive: true,
          campaignCreateFee: new Prisma.Decimal(dto.campaignCreateFee ?? 0),
          creativeReviewFee: new Prisma.Decimal(dto.creativeReviewFee ?? 0),
          homepageSlotDailyFee: new Prisma.Decimal(dto.homepageSlotDailyFee ?? 500),
          categorySlotDailyFee: new Prisma.Decimal(dto.categorySlotDailyFee ?? 250),
          featuredListingFee: new Prisma.Decimal(dto.featuredListingFee ?? 300),
          minCpcBid: new Prisma.Decimal(dto.minCpcBid ?? 2),
          minCpmBid: new Prisma.Decimal(dto.minCpmBid ?? 50),
          locationSurchargePct: new Prisma.Decimal(dto.locationSurchargePct ?? 0),
          festivalSurchargePct: new Prisma.Decimal(dto.festivalSurchargePct ?? 0),
          urgentApprovalFee: new Prisma.Decimal(dto.urgentApprovalFee ?? 0),
          taxRatePct: new Prisma.Decimal(dto.taxRatePct ?? 13),
          updatedBy: admin.userId,
        },
      });
    });
  }

  async getSellerAdOverview(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const account = await this.prisma.adAccount.upsert({
      where: { vendorId: user.vendorId },
      create: { vendorId: user.vendorId },
      update: {},
      include: {
        campaigns: { include: { products: true }, orderBy: { createdAt: 'desc' } },
        invoices: { orderBy: { createdAt: 'desc' }, take: 30 },
      },
    });
    const billingEvents = await this.prisma.adBillingEvent.findMany({
      where: { vendorId: user.vendorId },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    const pricingRule = await this.getActiveAdPricing();
    return { account, billingEvents, pricingRule };
  }

  async topUpAdPrepaidBalance(user: RequestUserContext, amount: number, paymentRef?: string) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    if (amount <= 0) throw new BadRequestException('Top-up amount must be positive');
    return this.prisma
      .runInTransaction(async (tx) => {
        const account = await tx.adAccount.upsert({
          where: { vendorId: user.vendorId! },
          create: { vendorId: user.vendorId! },
          update: {},
        });
        const nextPrepaid = new Decimal(account.prepaidBalance.toString()).plus(amount);
        return tx.adAccount.update({
          where: { id: account.id },
          data: {
            prepaidBalance: new Prisma.Decimal(nextPrepaid.toFixed(2)),
            isBillingHold: false,
            version: { increment: 1 },
          },
          include: { campaigns: true, invoices: true },
        });
      })
      .then((res) => ({ ...res, paymentRef: paymentRef || null }));
  }

  async createSellerAdCampaign(user: RequestUserContext, dto: CreateAdCampaignDto) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const pricing = await this.getActiveAdPricing();
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) throw new BadRequestException('End date must be after start date');

    const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400_000));
    let extraCharges = new Decimal(pricing.campaignCreateFee.toString()).plus(
      pricing.creativeReviewFee.toString(),
    );
    if (dto.billingModel === 'FIXED_SLOT') {
      const dailySlotFee =
        dto.placement.toUpperCase() === 'HOMEPAGE'
          ? new Decimal(pricing.homepageSlotDailyFee.toString())
          : new Decimal(pricing.categorySlotDailyFee.toString());
      extraCharges = extraCharges.plus(dailySlotFee.mul(days));
    }
    if (dto.billingModel === 'FEATURED') {
      extraCharges = extraCharges.plus(pricing.featuredListingFee.toString());
    }
    if (dto.urgentApproval) {
      extraCharges = extraCharges.plus(pricing.urgentApprovalFee.toString());
    }

    const totalCostBase = new Decimal(dto.totalBudget).plus(extraCharges);
    const taxAmount = totalCostBase.mul(pricing.taxRatePct.toString()).div(100);

    const account = await this.prisma.adAccount.upsert({
      where: { vendorId: user.vendorId },
      create: { vendorId: user.vendorId },
      update: {},
    });

    const billingMode = dto.billingMode || 'PREPAID';
    if (billingMode === 'POSTPAID' && !account.postpaidEnabled) {
      throw new ForbiddenException(
        'Postpaid advertising credit is not enabled for your seller account',
      );
    }
    if (
      billingMode === 'PREPAID' &&
      new Decimal(account.prepaidBalance.toString()).lt(extraCharges.plus(taxAmount))
    ) {
      throw new BadRequestException(
        `Insufficient prepaid Ad balance to cover campaign setup fees & tax (${extraCharges.plus(taxAmount).toFixed(2)})`,
      );
    }

    return this.prisma.runInTransaction(async (tx) => {
      const campaign = await tx.adCampaign.create({
        data: {
          adAccountId: account.id,
          vendorId: user.vendorId!,
          name: dto.name.trim(),
          adType: dto.adType,
          billingModel: dto.billingModel,
          billingMode,
          placement: dto.placement,
          categoryId: dto.categoryId ?? null,
          targetKeywords: dto.targetKeywords ?? [],
          targetLocations: dto.targetLocations ?? [],
          dailyBudget: new Prisma.Decimal(dto.dailyBudget),
          totalBudget: new Prisma.Decimal(dto.totalBudget),
          bidAmount: new Prisma.Decimal(dto.bidAmount),
          extraChargesTotal: new Prisma.Decimal(extraCharges.toFixed(2)),
          taxAmount: new Prisma.Decimal(taxAmount.toFixed(2)),
          startDate: start,
          endDate: end,
          status: 'SUBMITTED',
        },
      });

      if (dto.productIds?.length) {
        await tx.adCampaignProduct.createMany({
          data: dto.productIds.map((productId) => ({ campaignId: campaign.id, productId })),
          skipDuplicates: true,
        });
      }

      return campaign;
    });
  }

  async reviewAdCampaignAdmin(
    admin: RequestUserContext,
    campaignId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason?: string,
  ) {
    const campaign = await this.prisma.adCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (decision === 'REJECTED') {
      return this.prisma.adCampaign.update({
        where: { id: campaignId },
        data: {
          status: 'REJECTED',
          rejectionReason: reason || 'Creative policy rejected',
          reviewedBy: admin.userId,
        },
      });
    }

    const setupTotal = new Decimal(campaign.extraChargesTotal.toString());
    const result = await this.prisma.runInTransaction(async (tx) => {
      const account = await tx.adAccount.findUniqueOrThrow({ where: { id: campaign.adAccountId } });
      if (setupTotal.gt(0)) {
        if (campaign.billingMode === 'PREPAID') {
          const nextBal = Decimal.max(
            0,
            new Decimal(account.prepaidBalance.toString()).minus(setupTotal),
          );
          await tx.adAccount.update({
            where: { id: account.id },
            data: {
              prepaidBalance: new Prisma.Decimal(nextBal.toFixed(2)),
              totalSpend: new Prisma.Decimal(
                new Decimal(account.totalSpend.toString()).plus(setupTotal).toFixed(2),
              ),
              version: { increment: 1 },
            },
          });
        } else {
          await tx.adAccount.update({
            where: { id: account.id },
            data: {
              postpaidOutstanding: new Prisma.Decimal(
                new Decimal(account.postpaidOutstanding.toString()).plus(setupTotal).toFixed(2),
              ),
              totalSpend: new Prisma.Decimal(
                new Decimal(account.totalSpend.toString()).plus(setupTotal).toFixed(2),
              ),
              version: { increment: 1 },
            },
          });
        }
        await tx.adBillingEvent.create({
          data: {
            campaignId: campaign.id,
            vendorId: campaign.vendorId,
            eventType: 'CREATE_FEE',
            valid: true,
            amount: setupTotal,
            taxAmount: campaign.taxAmount,
            idempotencyKey: `ad-approve-fee:${campaign.id}`,
          },
        });
      }

      return tx.adCampaign.update({
        where: { id: campaignId },
        data: { status: 'ACTIVE', reviewedBy: admin.userId },
      });
    });

    await this.rabbitmq.publish(
      DomainEventName.AD_CAMPAIGN_APPROVED,
      { campaignId: result.id, vendorId: result.vendorId, name: result.name },
      { producer: 'finance-service' },
    );
    return result;
  }

  async recordAdEvent(params: {
    campaignId: string;
    eventType: 'IMPRESSION' | 'CLICK' | 'CONVERSION';
    ip?: string;
    userAgent?: string;
    revenueAttributed?: number;
  }) {
    const campaign = await this.prisma.adCampaign.findUnique({ where: { id: params.campaignId } });
    if (!campaign || campaign.status !== 'ACTIVE') return { recorded: false, reason: 'INACTIVE' };

    const ipHash = createHash('sha256')
      .update(params.ip || 'anon')
      .digest('hex')
      .slice(0, 24);
    const uaHash = createHash('sha256')
      .update(params.userAgent || 'ua')
      .digest('hex')
      .slice(0, 24);
    const timeWindow = Math.floor(Date.now() / 60_000);
    const dedupKey = `ad:${params.eventType}:${params.campaignId}:${ipHash}:${timeWindow}`;

    const duplicate = await this.prisma.adBillingEvent.findUnique({
      where: { idempotencyKey: dedupKey },
    });
    if (duplicate && params.eventType === 'CLICK') {
      await this.prisma.adCampaign.update({
        where: { id: campaign.id },
        data: { fraudClicksCount: { increment: 1 } },
      });
      return { recorded: false, fraudulent: true, reason: 'DUPLICATE_CLICK_WINDOW' };
    }

    let chargeAmt = new Decimal(0);
    if (params.eventType === 'CLICK' && campaign.billingModel === 'CPC') {
      chargeAmt = new Decimal(campaign.bidAmount.toString());
    } else if (params.eventType === 'IMPRESSION' && campaign.billingModel === 'CPM') {
      chargeAmt = new Decimal(campaign.bidAmount.toString()).div(1000);
    }

    const nextSpend = new Decimal(campaign.spentAmount.toString()).plus(chargeAmt);
    const nextTodaySpend = new Decimal(campaign.todaySpend.toString()).plus(chargeAmt);
    const budgetExhausted =
      nextSpend.gte(campaign.totalBudget.toString()) ||
      nextTodaySpend.gte(campaign.dailyBudget.toString());

    await this.prisma.runInTransaction(async (tx) => {
      await tx.adBillingEvent.create({
        data: {
          campaignId: campaign.id,
          vendorId: campaign.vendorId,
          eventType: params.eventType,
          valid: true,
          amount: new Prisma.Decimal(chargeAmt.toFixed(2)),
          idempotencyKey: duplicate ? `${dedupKey}:${randomUUID()}` : dedupKey,
          ipHash,
          userAgentHash: uaHash,
        },
      });
      await tx.adCampaign.update({
        where: { id: campaign.id },
        data: {
          impressionsCount: params.eventType === 'IMPRESSION' ? { increment: 1 } : undefined,
          validClicksCount: params.eventType === 'CLICK' ? { increment: 1 } : undefined,
          conversionsCount: params.eventType === 'CONVERSION' ? { increment: 1 } : undefined,
          attributedRevenue:
            params.revenueAttributed && params.eventType === 'CONVERSION'
              ? { increment: new Prisma.Decimal(params.revenueAttributed) }
              : undefined,
          spentAmount: new Prisma.Decimal(nextSpend.toFixed(2)),
          todaySpend: new Prisma.Decimal(nextTodaySpend.toFixed(2)),
          status: budgetExhausted ? 'BUDGET_EXHAUSTED' : campaign.status,
        },
      });
      if (chargeAmt.gt(0) && campaign.billingMode === 'PREPAID') {
        await tx.adAccount.update({
          where: { id: campaign.adAccountId },
          data: {
            prepaidBalance: { decrement: new Prisma.Decimal(chargeAmt.toFixed(2)) },
            totalSpend: { increment: new Prisma.Decimal(chargeAmt.toFixed(2)) },
          },
        });
      }
    });

    return { recorded: true, budgetExhausted };
  }

  async listAdminCampaigns() {
    const [campaigns, pricingRules, invoices, adAccounts] = await Promise.all([
      this.prisma.adCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.adPricingRule.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.adInvoice.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.adAccount.findMany({ orderBy: { totalSpend: 'desc' }, take: 50 }),
    ]);
    return { campaigns, pricingRules, invoices, adAccounts };
  }
}
