import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CompensationModelType,
  DeliveryCompensationRule,
  LedgerDirection,
  PayoutCycleType,
  Prisma,
  WithdrawalStatusType,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { getKathmanduTimeParts, RequestUserContext } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { DeliveryFareEngine } from './delivery-fare.engine';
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
    @Optional()
    private readonly fareEngine: DeliveryFareEngine = new DeliveryFareEngine(),
  ) {}

  // ==========================================================================
  // DELIVERY PARTNER COMPENSATION MODELS (A-G) & INCENTIVES
  // ==========================================================================

  async upsertCompensationRule(admin: RequestUserContext, dto: UpsertCompensationRuleDto) {
    const normalizedZone = dto.zone?.trim() || null;
    const normalizedVehicle = dto.vehicleType?.trim().toUpperCase() || null;
    return this.prisma.runInTransaction(async (tx) => {
      const latest = await tx.deliveryCompensationRule.findFirst({
        where: { name: dto.name.trim() },
        orderBy: { version: 'desc' },
      });
      await tx.deliveryCompensationRule.updateMany({
        where: {
          isActive: true,
          zone: normalizedZone,
          vehicleType: normalizedVehicle,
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
          nightBonus: new Prisma.Decimal(dto.nightBonus ?? 0),
          nightMultiplier: new Prisma.Decimal(dto.nightMultiplier ?? 1),
          nightStartTime: dto.nightStartTime?.trim() || '21:00',
          nightEndTime: dto.nightEndTime?.trim() || '06:00',
          weekendBonus: new Prisma.Decimal(dto.weekendBonus ?? 0),
          loadingAllowance: new Prisma.Decimal(dto.loadingAllowance ?? 0),
          priorityBonus: new Prisma.Decimal(dto.priorityBonus ?? 0),
          codHandlingBonus: new Prisma.Decimal(dto.codHandlingBonus ?? 0),
          baseDistanceKm: new Prisma.Decimal(dto.baseDistanceKm ?? 2),
          minGuaranteedAmount: new Prisma.Decimal(dto.minGuaranteedAmount ?? 0),
          maxEarningCap:
            dto.maxEarningCap !== undefined ? new Prisma.Decimal(dto.maxEarningCap) : null,
          zone: normalizedZone,
          vehicleType: normalizedVehicle,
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

  async listActiveCompensationRulesForPartner(zone?: string, vehicleType?: string) {
    const activeRules = await this.prisma.deliveryCompensationRule.findMany({
      where: { isActive: true },
      orderBy: [{ createdAt: 'desc' }],
    });
    const best = this.selectBestCompensationRule(activeRules, zone, vehicleType);
    return {
      applicableRule: best,
      allActiveRules: activeRules,
    };
  }

  private selectBestCompensationRule(
    rules: DeliveryCompensationRule[],
    zone?: string | null,
    vehicleType?: string | null,
  ): DeliveryCompensationRule | null {
    if (!rules.length) return null;
    const z = zone?.trim().toLowerCase() || null;
    const v = vehicleType?.trim().toUpperCase() || null;
    const scored = rules
      .filter((r) => {
        const rz = r.zone?.trim().toLowerCase() || null;
        const rv = r.vehicleType?.trim().toUpperCase() || null;
        if (rz && z && rz !== z) return false;
        if (rz && !z) return false;
        if (rv && v && rv !== v) return false;
        if (rv && !v) return false;
        return true;
      })
      .map((r) => {
        const zScore = r.zone ? 2 : 0;
        const vScore = r.vehicleType ? 4 : 0;
        return { rule: r, score: zScore + vScore };
      })
      .sort((a, b) => b.score - a.score);
    return scored[0]?.rule ?? null;
  }

  async createIncentiveCampaign(admin: RequestUserContext, dto: CreateIncentiveCampaignDto) {
    const campaign = await this.prisma.deliveryIncentiveCampaign.create({
      data: {
        name: dto.name.trim(),
        incentiveType: dto.incentiveType,
        targetDeliveries: dto.targetDeliveries,
        targetHours: dto.targetHours ?? 0,
        bonusAmount: new Prisma.Decimal(dto.bonusAmount),
        maxBonusCap: dto.maxBonusCap !== undefined ? new Prisma.Decimal(dto.maxBonusCap) : null,
        minQualityRating: new Prisma.Decimal(dto.minQualityRating ?? 0),
        maxFailuresAllowed: dto.maxFailuresAllowed ?? 5,
        eligibleZone: dto.eligibleZone?.trim() || null,
        exclusionRulesNote: dto.exclusionRulesNote?.trim() || null,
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
    isPriority?: boolean;
    isCod?: boolean;
    packageWeightKg?: number;
    taskKind?: string;
    zone?: string;
    vehicleType?: string;
    partnerRating?: number;
    completedAt?: Date;
  }) {
    const existing = await this.prisma.deliveryEarning.findUnique({
      where: { deliveryId: params.deliveryId },
    });
    if (existing) return existing;

    const ruleDelegate = this.prisma.deliveryCompensationRule as unknown as {
      findMany?: (args: unknown) => Promise<DeliveryCompensationRule[]>;
      findFirst?: (args: unknown) => Promise<DeliveryCompensationRule | null>;
    };
    const activeRules =
      typeof ruleDelegate?.findMany === 'function'
        ? await ruleDelegate.findMany({
            where: { isActive: true },
            orderBy: { createdAt: 'desc' },
          })
        : typeof ruleDelegate?.findFirst === 'function'
          ? [await ruleDelegate.findFirst({ where: { isActive: true } })].filter(
              (r): r is DeliveryCompensationRule => Boolean(r),
            )
          : [];
    const rule = this.selectBestCompensationRule(activeRules, params.zone, params.vehicleType);

    const ktm = getKathmanduTimeParts(params.completedAt ?? new Date());
    const isWeekend = ktm.dayOfWeek === 6;
    const isNightShift = rule
      ? this.fareEngine.isWithinWindow(
          ktm.hhmm,
          rule.nightStartTime || '21:00',
          rule.nightEndTime || '06:00',
        )
      : this.fareEngine.isWithinWindow(ktm.hhmm, '21:00', '06:00');

    let baseAmount = new Decimal(30);
    let distanceAmount = new Decimal(params.distanceKm).mul(5);
    let waitingAmount = new Decimal(0);
    let nightAllowance = new Decimal(0);
    let bonusAmount = new Decimal(0);

    if (rule) {
      const baseDist = new Decimal(rule.baseDistanceKm?.toString() || '0');
      const billableKm = Decimal.max(new Decimal(0), new Decimal(params.distanceKm).minus(baseDist));

      switch (rule.modelType) {
        case CompensationModelType.PER_DELIVERY:
          baseAmount = new Decimal(rule.perDeliveryAmount.toString());
          distanceAmount = new Decimal(0);
          break;
        case CompensationModelType.DISTANCE_BASED:
          baseAmount = new Decimal(rule.baseAmount.toString());
          distanceAmount = billableKm.mul(rule.perKmRate.toString());
          break;
        case CompensationModelType.BASE_PLUS_DISTANCE:
          baseAmount = new Decimal(rule.baseAmount.toString()).plus(
            rule.perDeliveryAmount.toString(),
          );
          distanceAmount = billableKm.mul(rule.perKmRate.toString());
          break;
        case CompensationModelType.FIXED_DAILY:
        case CompensationModelType.FIXED_WEEKLY:
        case CompensationModelType.FIXED_MONTHLY:
          // Fixed salary settled by payroll runner; per-delivery add-on allowed via perDeliveryAmount
          baseAmount = new Decimal(rule.perDeliveryAmount.toString());
          distanceAmount = new Decimal(0);
          break;
        case CompensationModelType.HYBRID:
          baseAmount = new Decimal(rule.baseAmount.toString()).plus(
            rule.perDeliveryAmount.toString(),
          );
          distanceAmount = billableKm.mul(rule.perKmRate.toString());
          break;
      }

      if (params.waitingMinutes && params.waitingMinutes > 0 && rule.waitingPerMinRate) {
        waitingAmount = new Decimal(params.waitingMinutes).mul(rule.waitingPerMinRate.toString());
        bonusAmount = bonusAmount.plus(waitingAmount);
      }
      if (params.isPeakHour && rule.peakHourAllowance) {
        bonusAmount = bonusAmount.plus(rule.peakHourAllowance.toString());
      }
      if (isWeekend && Number(rule.weekendBonus || 0) > 0) {
        bonusAmount = bonusAmount.plus(rule.weekendBonus.toString());
      }
      if (params.isPriority && Number(rule.priorityBonus || 0) > 0) {
        bonusAmount = bonusAmount.plus(rule.priorityBonus.toString());
      }
      if (params.isCod && Number(rule.codHandlingBonus || 0) > 0) {
        bonusAmount = bonusAmount.plus(rule.codHandlingBonus.toString());
      }
      const isHeavyVehicle =
        params.vehicleType === 'THREE_WHEELER' ||
        params.vehicleType === 'FOUR_WHEELER' ||
        params.vehicleType === 'VAN';
      if (
        (isHeavyVehicle || (params.packageWeightKg ?? 0) >= 15) &&
        Number(rule.loadingAllowance || 0) > 0
      ) {
        bonusAmount = bonusAmount.plus(rule.loadingAllowance.toString());
      }
      if (isNightShift && (Number(rule.nightBonus || 0) > 0 || Number(rule.nightMultiplier || 1) > 1)) {
        const mult = new Decimal(rule.nightMultiplier?.toString() || '1');
        const multDelta = mult.gt(1) ? baseAmount.plus(distanceAmount).mul(mult.minus(1)) : new Decimal(0);
        nightAllowance = multDelta.plus(rule.nightBonus?.toString() || '0');
      }
    }

    let total = baseAmount
      .plus(distanceAmount)
      .plus(nightAllowance)
      .plus(bonusAmount);

    if (rule && Number(rule.minGuaranteedAmount) > 0) {
      total = Decimal.max(total, new Decimal(rule.minGuaranteedAmount.toString()));
    }
    if (rule?.maxEarningCap) {
      total = Decimal.min(total, new Decimal(rule.maxEarningCap.toString()));
    }

    const totalBonusForWallet = bonusAmount.plus(nightAllowance).plus(waitingAmount);

    const earning = await this.prisma.runInTransaction(async (tx) => {
      const wallet = await tx.deliveryWallet.upsert({
        where: { partnerId: params.partnerId },
        create: { partnerId: params.partnerId },
        update: {},
      });
      const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(total);
      const nextTotal = new Decimal(wallet.totalEarnings.toString()).plus(total);
      const nextBonus = new Decimal(wallet.bonusEarnings.toString()).plus(totalBonusForWallet);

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
          reason: `Compensation (${rule?.modelType ?? 'DEFAULT'}${isNightShift ? ', Night' : ''}) for ${params.taskKind || 'DELIVERY'} ${params.deliveryId}`,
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
          nightAllowance: new Prisma.Decimal(nightAllowance.toFixed(2)),
          waitingAmount: new Prisma.Decimal(waitingAmount.toFixed(2)),
          totalEarning: new Prisma.Decimal(total.toFixed(2)),
          isNightShift,
          vehicleType: params.vehicleType || null,
          taskKind: params.taskKind || 'FORWARD',
          ruleSnapshotJson: (rule ?? {
            modelType: 'DEFAULT',
            isNightShift,
            isWeekend,
          }) as unknown as Prisma.InputJsonValue,
        },
      });
    });

    await this.advancePartnerIncentives(params.partnerId, params.zone, params.partnerRating);
    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_EARNING_CREATED,
      {
        partnerId: params.partnerId,
        deliveryId: params.deliveryId,
        totalEarning: total.toFixed(2),
        isNightShift,
      },
      { producer: 'finance-service' },
    );

    return earning;
  }

  async recordPartnerFailureForIncentives(partnerId: string, zone?: string) {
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
      await this.prisma.deliveryIncentiveProgress.upsert({
        where: { campaignId_partnerId: { campaignId: c.id, partnerId } },
        create: { campaignId: c.id, partnerId, completedDeliveries: 0, failedDeliveries: 1 },
        update: { failedDeliveries: { increment: 1 } },
      });
    }
  }

  private async advancePartnerIncentives(
    partnerId: string,
    zone?: string,
    partnerRating?: number,
  ) {
    const now = new Date();
    const activeCampaigns = await this.prisma.deliveryIncentiveCampaign.findMany({
      where: {
        isActive: true,
        startDate: { lte: now },
        endDate: { gte: now },
        OR: [{ eligibleZone: zone ?? null }, { eligibleZone: null }],
      },
    });

    const achievedCampaigns: Array<{ campaignId: string; name: string; bonusAmount: string }> = [];

    for (const c of activeCampaigns) {
      await this.prisma.runInTransaction(async (tx) => {
        const prog = await tx.deliveryIncentiveProgress.upsert({
          where: { campaignId_partnerId: { campaignId: c.id, partnerId } },
          create: { campaignId: c.id, partnerId, completedDeliveries: 1 },
          update: { completedDeliveries: { increment: 1 } },
        });
        const exceedsFailures = prog.failedDeliveries > c.maxFailuresAllowed;
        const failsRating =
          typeof partnerRating === 'number' &&
          Number(c.minQualityRating) > 0 &&
          partnerRating < Number(c.minQualityRating);

        if (!prog.achieved && !exceedsFailures && !failsRating && prog.completedDeliveries >= c.targetDeliveries) {
          let bonus = new Decimal(c.bonusAmount.toString());
          if (c.maxBonusCap && Number(c.maxBonusCap) > 0) {
            bonus = Decimal.min(bonus, new Decimal(c.maxBonusCap.toString()));
          }
          await tx.deliveryIncentiveProgress.update({
            where: { id: prog.id },
            data: {
              achieved: true,
              bonusAwarded: new Prisma.Decimal(bonus.toFixed(2)),
              awardedAt: new Date(),
            },
          });
          const wallet = await tx.deliveryWallet.upsert({
            where: { partnerId },
            create: { partnerId },
            update: {},
          });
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
              amount: new Prisma.Decimal(bonus.toFixed(2)),
              balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
              entryType: 'BONUS',
              referenceId: c.id,
              idempotencyKey: `incentive:${c.id}:${partnerId}`,
              reason: `Achieved incentive milestone: ${c.name}`,
            },
          });
          achievedCampaigns.push({
            campaignId: c.id,
            name: c.name,
            bonusAmount: bonus.toFixed(2),
          });
        }
      });
    }

    for (const ac of achievedCampaigns) {
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_INCENTIVE_ACHIEVED,
          { partnerId, campaignId: ac.campaignId, name: ac.name, bonusAmount: ac.bonusAmount },
          { producer: 'finance-service' },
        )
        .catch(() => undefined);
    }
  }

  async getDeliveryPartnerProgress(partnerId: string) {
    const now = new Date();
    const [progress, campaigns] = await Promise.all([
      this.prisma.deliveryIncentiveProgress.findMany({
        where: { partnerId },
        include: { campaign: true },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.deliveryIncentiveCampaign.findMany({
        where: { isActive: true, endDate: { gte: now } },
        orderBy: { startDate: 'desc' },
      }),
    ]);

    const progressMap = new Map(progress.map((p) => [p.campaignId, p]));
    const unified = campaigns.map((c) => {
      const p = progressMap.get(c.id);
      return {
        campaign: c,
        completedDeliveries: p?.completedDeliveries ?? 0,
        failedDeliveries: p?.failedDeliveries ?? 0,
        achieved: Boolean(p?.achieved),
        bonusAwarded: p?.bonusAwarded?.toString() ?? '0.00',
        awardedAt: p?.awardedAt ?? null,
      };
    });
    return {
      progress,
      campaigns: unified,
    };
  }

  async getPartnerEarningsSummary(partnerId: string) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [wallet, todayAgg, weekAgg, monthAgg, lifetimeCount, upcomingCycle, codPendingAgg] =
      await Promise.all([
        this.prisma.deliveryWallet.upsert({
          where: { partnerId },
          create: { partnerId },
          update: {},
        }),
        this.prisma.deliveryEarning.aggregate({
          where: { partnerId, createdAt: { gte: startOfToday } },
          _sum: { totalEarning: true, bonusAmount: true, nightAllowance: true },
          _count: true,
        }),
        this.prisma.deliveryEarning.aggregate({
          where: { partnerId, createdAt: { gte: startOfWeek } },
          _sum: { totalEarning: true },
          _count: true,
        }),
        this.prisma.deliveryEarning.aggregate({
          where: { partnerId, createdAt: { gte: startOfMonth } },
          _sum: { totalEarning: true },
          _count: true,
        }),
        this.prisma.deliveryEarning.count({ where: { partnerId } }),
        this.prisma.payoutCycle.findFirst({
          where: { status: { in: ['OPEN', 'PROCESSING'] }, scheduledDate: { gte: startOfToday } },
          orderBy: { scheduledDate: 'asc' },
        }),
        this.prisma.codReconciliation.aggregate({
          where: { partnerId, status: { in: ['PENDING', 'COLLECTED', 'DISPUTED'] } },
          _sum: { collectedAmount: true, expectedAmount: true },
          _count: true,
        }),
      ]);

    return {
      currency: wallet.currency,
      todayEarnings: Number(todayAgg._sum.totalEarning || 0).toFixed(2),
      todayDeliveries: todayAgg._count,
      weekEarnings: Number(weekAgg._sum.totalEarning || 0).toFixed(2),
      weekDeliveries: weekAgg._count,
      monthEarnings: Number(monthAgg._sum.totalEarning || 0).toFixed(2),
      monthDeliveries: monthAgg._count,
      totalEarnings: wallet.totalEarnings.toString(),
      availableBalance: wallet.availableBalance.toString(),
      pendingEarnings: wallet.pendingEarnings.toString(),
      paidBalance: wallet.paidBalance.toString(),
      bonusEarnings: wallet.bonusEarnings.toString(),
      completedDeliveries: lifetimeCount,
      codOutstanding: Number(codPendingAgg._sum.collectedAmount || 0).toFixed(2),
      codPendingCount: codPendingAgg._count,
      upcomingPayoutDate: upcomingCycle?.scheduledDate ?? null,
    };
  }

  async listPartnerEarningsHistory(
    partnerId: string,
    page = 1,
    limit = 20,
    period?: 'TODAY' | 'WEEK' | 'MONTH' | 'ALL',
  ) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.DeliveryEarningWhereInput = { partnerId };
    const now = new Date();
    if (period === 'TODAY') {
      where.createdAt = { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) };
    } else if (period === 'WEEK') {
      const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
      where.createdAt = { gte: startOfWeek };
    } else if (period === 'MONTH') {
      where.createdAt = { gte: new Date(now.getFullYear(), now.getMonth(), 1) };
    }
    const [items, total] = await Promise.all([
      this.prisma.deliveryEarning.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryEarning.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listPartnerWalletTransactions(
    partnerId: string,
    page = 1,
    limit = 25,
    entryType?: string,
  ) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const wallet = await this.prisma.deliveryWallet.upsert({
      where: { partnerId },
      create: { partnerId },
      update: {},
    });
    const where: Prisma.DeliveryLedgerEntryWhereInput = { walletId: wallet.id };
    if (entryType && entryType !== 'ALL') {
      where.entryType = entryType;
    }
    const [items, total] = await Promise.all([
      this.prisma.deliveryLedgerEntry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryLedgerEntry.count({ where }),
    ]);
    return {
      wallet,
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listPartnerPayouts(partnerId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const [payouts, totalPayouts, withdrawals] = await Promise.all([
      this.prisma.deliveryPayout.findMany({
        where: { partnerId },
        include: { payoutCycle: true, withdrawal: true },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryPayout.count({ where: { partnerId } }),
      this.prisma.deliveryWithdrawal.findMany({
        where: { partnerId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);
    return {
      items: payouts,
      withdrawals,
      meta: {
        page: safePage,
        limit: safeLimit,
        total: totalPayouts,
        totalPages: Math.max(1, Math.ceil(totalPayouts / safeLimit)),
      },
    };
  }

  async listPartnerCodSummary(partnerId: string, page = 1, limit = 20, status?: string) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.CodReconciliationWhereInput = { partnerId };
    if (status && status !== 'ALL') where.status = status;

    const [items, total, pendingAgg, settledAgg] = await Promise.all([
      this.prisma.codReconciliation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.codReconciliation.count({ where }),
      this.prisma.codReconciliation.aggregate({
        where: { partnerId, status: { in: ['PENDING', 'COLLECTED', 'DISPUTED'] } },
        _sum: { collectedAmount: true, expectedAmount: true },
        _count: true,
      }),
      this.prisma.codReconciliation.aggregate({
        where: { partnerId, status: 'SETTLED' },
        _sum: { settledAmount: true },
        _count: true,
      }),
    ]);

    return {
      summary: {
        pendingCashInHand: Number(pendingAgg._sum.collectedAmount || 0).toFixed(2),
        pendingCount: pendingAgg._count,
        settledTotal: Number(settledAgg._sum.settledAmount || 0).toFixed(2),
        settledCount: settledAgg._count,
      },
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async runDeliverySalaryPayroll(
    admin: RequestUserContext,
    body: {
      cycleType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
      periodStart: string;
      periodEnd: string;
      partnerTargets: Array<{ partnerId: string; vehicleType?: string; zone?: string }>;
    },
  ) {
    const start = new Date(body.periodStart);
    const end = new Date(body.periodEnd);
    const cycle = await this.prisma.payoutCycle.upsert({
      where: {
        cycleType_periodStart_periodEnd: {
          cycleType: body.cycleType as PayoutCycleType,
          periodStart: start,
          periodEnd: end,
        },
      },
      create: {
        cycleType: body.cycleType as PayoutCycleType,
        periodStart: start,
        periodEnd: end,
        scheduledDate: end,
        status: 'PROCESSING',
      },
      update: { status: 'PROCESSING' },
    });

    const rules = await this.prisma.deliveryCompensationRule.findMany({ where: { isActive: true } });
    const payoutsCreated = [];

    for (const target of body.partnerTargets) {
      const rule = this.selectBestCompensationRule(rules, target.zone, target.vehicleType);
      if (!rule) continue;
      const salaryNum =
        body.cycleType === 'DAILY'
          ? Number(rule.fixedDailyPay)
          : body.cycleType === 'WEEKLY'
            ? Number(rule.fixedWeeklyPay)
            : Number(rule.fixedMonthlyPay);
      const attendanceBonus = Number(rule.attendanceBonus || 0);
      const totalSalary = new Decimal(salaryNum).plus(attendanceBonus);
      if (totalSalary.lte(0)) continue;

      const idempKey = `salary:${cycle.id}:${target.partnerId}`;
      const existingLedger = await this.prisma.deliveryLedgerEntry.findUnique({
        where: { idempotencyKey: idempKey },
      });
      if (existingLedger) continue;

      const payout = await this.prisma.runInTransaction(async (tx) => {
        const wallet = await tx.deliveryWallet.upsert({
          where: { partnerId: target.partnerId },
          create: { partnerId: target.partnerId },
          update: {},
        });
        const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(totalSalary);
        const nextTotal = new Decimal(wallet.totalEarnings.toString()).plus(totalSalary);
        await tx.deliveryWallet.update({
          where: { id: wallet.id },
          data: {
            availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
            totalEarnings: new Prisma.Decimal(nextTotal.toFixed(2)),
            version: { increment: 1 },
          },
        });
        await tx.deliveryLedgerEntry.create({
          data: {
            walletId: wallet.id,
            direction: LedgerDirection.CREDIT,
            amount: new Prisma.Decimal(totalSalary.toFixed(2)),
            balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
            entryType: 'BONUS',
            referenceId: cycle.id,
            idempotencyKey: idempKey,
            reason: `${body.cycleType} fixed/hybrid salary payroll (${rule.name})`,
          },
        });
        return tx.deliveryPayout.create({
          data: {
            payoutCycleId: cycle.id,
            partnerId: target.partnerId,
            payoutRef: `SAL-${randomUUID().slice(0, 8).toUpperCase()}`,
            payoutType: 'SALARY',
            amount: new Prisma.Decimal(totalSalary.toFixed(2)),
            salaryAmount: new Prisma.Decimal(salaryNum.toFixed(2)),
            incentiveAmount: new Prisma.Decimal(attendanceBonus.toFixed(2)),
            netPaid: new Prisma.Decimal(totalSalary.toFixed(2)),
            status: 'PAID',
            paidAt: new Date(),
            notes: `Payroll run by ${admin.userId}`,
          },
        });
      });

      payoutsCreated.push(payout);
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_PAYOUT_COMPLETED,
          { partnerId: target.partnerId, payoutRef: payout.payoutRef, amount: payout.netPaid.toString() },
          { producer: 'finance-service' },
        )
        .catch(() => undefined);
    }

    await this.prisma.payoutCycle.update({
      where: { id: cycle.id },
      data: { status: 'COMPLETED' },
    });

    return { cycle, payoutsCreatedCount: payoutsCreated.length, payoutsCreated };
  }

  async requestDeliveryWithdrawal(partnerId: string, amount: number, idempotencyKey?: string) {
    const key = idempotencyKey || randomUUID();
    const created = await this.prisma.runInTransaction(async (tx) => {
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

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_WITHDRAWAL_REQUESTED,
        { partnerId, withdrawalId: created.id, amount: created.amount.toString() },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);
    return created;
  }

  async approveDeliveryWithdrawalPayout(admin: RequestUserContext, withdrawalId: string) {
    const payout = await this.prisma.runInTransaction(async (tx) => {
      const w = await tx.deliveryWithdrawal.findUnique({ where: { id: withdrawalId } });
      if (!w) throw new NotFoundException('Delivery withdrawal not found');
      if (w.status === WithdrawalStatusType.PAID) {
        throw new ConflictException('Withdrawal already paid');
      }
      if (w.status === WithdrawalStatusType.REJECTED) {
        throw new ConflictException('Withdrawal was already rejected');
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
          payoutType: 'EARNINGS',
          amount: w.amount,
          netPaid: w.amount,
          status: 'PAID',
          paidAt: new Date(),
        },
      });
    });

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_PAYOUT_COMPLETED,
        { partnerId: payout.partnerId, payoutRef: payout.payoutRef, amount: payout.netPaid.toString() },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);
    return payout;
  }

  async rejectDeliveryWithdrawalPayout(
    admin: RequestUserContext,
    withdrawalId: string,
    reason: string,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const w = await tx.deliveryWithdrawal.findUnique({ where: { id: withdrawalId } });
      if (!w) throw new NotFoundException('Delivery withdrawal not found');
      if (w.status === WithdrawalStatusType.PAID || w.status === WithdrawalStatusType.REJECTED) {
        throw new ConflictException(`Withdrawal already closed with status ${w.status}`);
      }
      const wallet = await tx.deliveryWallet.findUniqueOrThrow({ where: { id: w.walletId } });
      const amt = new Decimal(w.amount.toString());
      const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(amt);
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
          direction: LedgerDirection.CREDIT,
          amount: w.amount,
          balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
          entryType: 'ADJUSTMENT',
          referenceId: w.id,
          idempotencyKey: `dp-wd-rej:${w.id}`,
          reason: `Withdrawal rejected and balance refunded: ${reason.trim()}`,
        },
      });
      return tx.deliveryWithdrawal.update({
        where: { id: w.id },
        data: {
          status: WithdrawalStatusType.REJECTED,
          reviewedBy: admin.userId,
          rejectionReason: reason.trim(),
        },
      });
    });

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_WITHDRAWAL_REJECTED,
        {
          partnerId: updated.partnerId,
          withdrawalId: updated.id,
          amount: updated.amount.toString(),
          reason: reason.trim(),
        },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);
    return updated;
  }

  async listAdminDeliveryWithdrawals(status?: string, page = 1, limit = 30) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.DeliveryWithdrawalWhereInput =
      status && status !== 'ALL' ? { status: status as WithdrawalStatusType } : {};
    const [items, total] = await Promise.all([
      this.prisma.deliveryWithdrawal.findMany({
        where,
        include: { payout: true },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryWithdrawal.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listAdminCodReconciliations(status?: string, page = 1, limit = 30) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.CodReconciliationWhereInput =
      status && status !== 'ALL' ? { status } : {};
    const [items, total] = await Promise.all([
      this.prisma.codReconciliation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.codReconciliation.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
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
