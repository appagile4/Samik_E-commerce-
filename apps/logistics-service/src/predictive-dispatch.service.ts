import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Types, type Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  DeliveryDutyStatus,
  DeliveryPartnerStatus,
  DeliveryStatus,
  getVehicleCapabilities,
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { readDeliveryOtp } from './delivery-otp.util';
import {
  AdminHandoverFallbackDto,
  CustomerConfirmHandoverDto,
  CustomerReportHandoverIssueDto,
  UpdateDispatchOpsConfigDto,
  UpdateOrderPackingEstimateDto,
  UpdateSellerPackingProfileDto,
} from './dto/logistics.dto';
import { RouteOptimizerService } from './route-optimizer.service';
import {
  DeliveryAssignmentOffer,
  DeliveryAssignmentOfferDocument,
  DeliveryEvent,
  DeliveryEventDocument,
  DeliveryHandoverConfirmation,
  DeliveryHandoverConfirmationDocument,
  DeliveryJob,
  DeliveryJobDocument,
  DeliveryPartner,
  DeliveryPartnerDocument,
  DeliveryPartnerLocationHistory,
  DeliveryPartnerLocationHistoryDocument,
  DispatchOpsConfig,
  DispatchOpsConfigDocument,
  SellerPackingProfile,
  SellerPackingProfileDocument,
} from './schemas/logistics.schemas';

export interface ScoredPartnerCandidate {
  partner: DeliveryPartnerDocument;
  travelMinutes: number;
  distanceToSellerKm: number;
  estimatedArrivalAt: Date;
  remainingPackingMinutes: number;
  arrivalDiffMinutes: number;
  score: number;
  scoreBreakdown: {
    arrivalMatchScore: number;
    travelTimeScore: number;
    freshnessScore: number;
    reliabilityScore: number;
    workloadScore: number;
  };
}

@Injectable()
export class PredictiveDispatchService {
  private readonly logger = new Logger(PredictiveDispatchService.name);

  constructor(
    @InjectModel(DeliveryPartner.name)
    private readonly partnerModel: Model<DeliveryPartnerDocument>,
    @InjectModel(DeliveryJob.name)
    private readonly jobModel: Model<DeliveryJobDocument>,
    private readonly routeOptimizer: RouteOptimizerService,
    private readonly redis: RedisService,
    private readonly rabbitmq: RabbitmqService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectModel(DispatchOpsConfig.name)
    private readonly opsConfigModel?: Model<DispatchOpsConfigDocument>,
    @Optional()
    @InjectModel(SellerPackingProfile.name)
    private readonly packingProfileModel?: Model<SellerPackingProfileDocument>,
    @Optional()
    @InjectModel(DeliveryAssignmentOffer.name)
    private readonly offerModel?: Model<DeliveryAssignmentOfferDocument>,
    @Optional()
    @InjectModel(DeliveryEvent.name)
    private readonly deliveryEventModel?: Model<DeliveryEventDocument>,
    @Optional()
    @InjectModel(DeliveryHandoverConfirmation.name)
    private readonly handoverModel?: Model<DeliveryHandoverConfirmationDocument>,
    @Optional()
    @InjectModel(DeliveryPartnerLocationHistory.name)
    private readonly locationHistoryModel?: Model<DeliveryPartnerLocationHistoryDocument>,
  ) {}

  private buildInternalHeaders(): Record<string, string> {
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    const ctx: RequestUserContext = {
      userId: 'logistics-service',
      email: 'logistics@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(ctx), 'utf8').toString('base64');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
      'x-internal-service-caller': 'logistics-service',
    };
  }

  async publishOrFallback(eventName: DomainEventName, payload: Record<string, unknown>) {
    const published = await this.rabbitmq
      .publish(eventName, payload, { producer: 'logistics-service' })
      .catch(() => false);
    if (published) return;

    const headers = this.buildInternalHeaders();
    const engagementUrl = this.configService.get<string>(
      'ENGAGEMENT_SERVICE_URL',
      'http://localhost:3010',
    );
    await axios
      .post(
        `${engagementUrl}/notifications/internal/dispatch`,
        { eventName, payload },
        { headers, timeout: 4000 },
      )
      .catch(() => undefined);

    if (eventName === DomainEventName.ORDER_NO_PARTNER_CANCELLED) {
      const orderUrl = this.configService.get<string>('ORDER_SERVICE_URL', 'http://localhost:3006');
      await axios
        .post(`${orderUrl}/orders/internal/no-partner-cancel`, payload, { headers, timeout: 6000 })
        .catch(() => undefined);
    }
  }

  async getOpsConfig(): Promise<DispatchOpsConfig> {
    const defaults: DispatchOpsConfig = {
      key: 'GLOBAL',
      defaultPackingMinutes: 15,
      categoryPackingMinutes: {
        clothing: 10,
        fashion: 10,
        electronics: 15,
        grocery: 8,
        furniture: 45,
        pharmacy: 10,
        books: 10,
      },
      offerCountdownSeconds: 45,
      maxAssignmentMinutes: 15,
      arrivalMatchToleranceMinutes: 5,
      gpsFreshnessMaxSeconds: 180,
      assignmentRadiusKm: 8,
      maxConcurrentDeliveriesPerPartner: 1,
      maxActiveOffersPerPartner: 1,
      pickupWaitGraceMinutes: 5,
      customerHandoverWindowMinutes: 30,
      locationUpdateIntervalSeconds: 12,
      recalculateOnPackingDelay: true,
      scoringWeights: {
        arrivalMatchWeight: 0.45,
        travelTimeWeight: 0.2,
        freshnessWeight: 0.15,
        reliabilityWeight: 0.1,
        workloadWeight: 0.1,
      },
    };
    if (!this.opsConfigModel) return defaults;

    let doc = await this.opsConfigModel.findOne({ key: 'GLOBAL' }).lean();
    if (!doc) {
      doc = await this.opsConfigModel
        .findOneAndUpdate({ key: 'GLOBAL' }, { $setOnInsert: defaults }, { upsert: true, new: true })
        .lean();
    }
    return { ...defaults, ...(doc || {}) };
  }

  async updateOpsConfig(dto: UpdateDispatchOpsConfigDto) {
    if (!this.opsConfigModel) return this.getOpsConfig();
    const current = await this.getOpsConfig();
    const mergedWeights = {
      ...current.scoringWeights,
      ...(dto.scoringWeights || {}),
    };
    const mergedCategoryMap = {
      ...current.categoryPackingMinutes,
      ...(dto.categoryPackingMinutes || {}),
    };

    return this.opsConfigModel
      .findOneAndUpdate(
        { key: 'GLOBAL' },
        {
          $set: {
            ...dto,
            categoryPackingMinutes: mergedCategoryMap,
            scoringWeights: mergedWeights,
          },
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  async getSellerPackingProfile(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller context required');
    const opsCfg = await this.getOpsConfig();
    const existing = this.packingProfileModel
      ? await this.packingProfileModel.findOne({ vendorId: user.vendorId }).lean()
      : null;
    if (existing) return existing;
    return {
      vendorId: user.vendorId,
      ownerUserId: user.userId,
      defaultPackingMinutes: opsCfg.defaultPackingMinutes,
      busyDayMode: false,
      busyDayExtraMinutes: 10,
      categoryPackingMinutes: opsCfg.categoryPackingMinutes,
      productPackingMinutes: {},
    };
  }

  async updateSellerPackingProfile(
    user: RequestUserContext,
    dto: UpdateSellerPackingProfileDto,
  ) {
    if (!user.vendorId) throw new ForbiddenException('Seller context required');
    if (!this.packingProfileModel) {
      return { vendorId: user.vendorId, ...dto };
    }
    const existing = await this.packingProfileModel.findOne({ vendorId: user.vendorId }).lean();
    return this.packingProfileModel
      .findOneAndUpdate(
        { vendorId: user.vendorId },
        {
          $set: {
            vendorId: user.vendorId,
            ownerUserId: user.userId,
            ...(dto.defaultPackingMinutes !== undefined
              ? { defaultPackingMinutes: dto.defaultPackingMinutes }
              : {}),
            ...(dto.busyDayMode !== undefined ? { busyDayMode: dto.busyDayMode } : {}),
            ...(dto.busyDayExtraMinutes !== undefined
              ? { busyDayExtraMinutes: dto.busyDayExtraMinutes }
              : {}),
            ...(dto.categoryPackingMinutes !== undefined
              ? {
                  categoryPackingMinutes: {
                    ...(existing?.categoryPackingMinutes || {}),
                    ...dto.categoryPackingMinutes,
                  },
                }
              : {}),
            ...(dto.productPackingMinutes !== undefined
              ? {
                  productPackingMinutes: {
                    ...(existing?.productPackingMinutes || {}),
                    ...dto.productPackingMinutes,
                  },
                }
              : {}),
          },
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  async resolvePackingEstimate(
    vendorId: string,
    opts?: {
      customMinutes?: number;
      categorySlug?: string;
      productIds?: string[];
      now?: Date;
    },
  ): Promise<{ packingDurationMin: number; packingReadyAt: Date }> {
    const now = opts?.now || new Date();
    const opsCfg = await this.getOpsConfig();
    const sellerProfile = this.packingProfileModel
      ? await this.packingProfileModel.findOne({ vendorId }).lean()
      : null;

    let minutes: number | null =
      typeof opts?.customMinutes === 'number' && opts.customMinutes >= 0
        ? opts.customMinutes
        : null;

    if (minutes === null && opts?.productIds?.length && sellerProfile?.productPackingMinutes) {
      const prodTimes = opts.productIds
        .map((pid) => sellerProfile.productPackingMinutes[pid])
        .filter((v): v is number => typeof v === 'number' && v >= 0);
      if (prodTimes.length > 0) {
        minutes = Math.max(...prodTimes);
      }
    }

    if (minutes === null && opts?.categorySlug) {
      const key = opts.categorySlug.trim().toLowerCase();
      const sellerCat = sellerProfile?.categoryPackingMinutes?.[key];
      const globalCat = opsCfg.categoryPackingMinutes?.[key];
      if (typeof sellerCat === 'number' && sellerCat >= 0) minutes = sellerCat;
      else if (typeof globalCat === 'number' && globalCat >= 0) minutes = globalCat;
    }

    if (minutes === null) {
      minutes = sellerProfile?.defaultPackingMinutes ?? opsCfg.defaultPackingMinutes ?? 15;
    }

    if (sellerProfile?.busyDayMode && typeof sellerProfile.busyDayExtraMinutes === 'number') {
      minutes += Math.max(0, sellerProfile.busyDayExtraMinutes);
    }

    const packingReadyAt = new Date(now.getTime() + minutes * 60_000);
    return { packingDurationMin: minutes, packingReadyAt };
  }

  isPartnerEligible(
    partner: DeliveryPartnerDocument,
    job: Pick<
      DeliveryJobDocument,
      'pickupLat' | 'pickupLng' | 'distanceKm' | 'packageWeightKg' | 'isHeavyOrBulk' | 'zoneId' | 'rejectedPartnerIds'
    >,
    now: Date,
    cfg: DispatchOpsConfig,
  ): { eligible: boolean; reason?: string; straightLineKm: number; freshnessSec: number } {
    if (
      partner.status !== DeliveryPartnerStatus.APPROVED &&
      partner.status !== DeliveryPartnerStatus.ACTIVE
    ) {
      return { eligible: false, reason: 'PARTNER_NOT_APPROVED', straightLineKm: 999, freshnessSec: 9999 };
    }
    if (!partner.isOnline || partner.dutyStatus !== DeliveryDutyStatus.ONLINE) {
      return { eligible: false, reason: 'PARTNER_NOT_ONLINE_OR_BUSY', straightLineKm: 999, freshnessSec: 9999 };
    }
    if (
      partner.securityDepositStatus === 'PENDING' ||
      partner.securityDepositStatus === 'PARTIALLY_PAID'
    ) {
      return { eligible: false, reason: 'SECURITY_DEPOSIT_PENDING', straightLineKm: 999, freshnessSec: 9999 };
    }
    const maxConc = Math.max(1, cfg.maxConcurrentDeliveriesPerPartner || 1);
    if ((partner.activeDeliveriesCount || 0) >= maxConc || partner.activeForwardDeliveryId) {
      return { eligible: false, reason: 'PARTNER_ACTIVE_DELIVERY_BUSY', straightLineKm: 999, freshnessSec: 9999 };
    }
    if (partner.currentOfferedDeliveryId) {
      return { eligible: false, reason: 'PARTNER_HAS_ACTIVE_OFFER', straightLineKm: 999, freshnessSec: 9999 };
    }
    if (Array.isArray(job.rejectedPartnerIds) && job.rejectedPartnerIds.includes(String(partner._id))) {
      return { eligible: false, reason: 'PARTNER_ALREADY_REJECTED', straightLineKm: 999, freshnessSec: 9999 };
    }
    if (partner.lastLat == null || partner.lastLng == null) {
      return { eligible: false, reason: 'GPS_COORDINATES_MISSING', straightLineKm: 999, freshnessSec: 9999 };
    }
    const lastGps = partner.lastLocationAt || partner.lastHeartbeatAt || null;
    if (!lastGps) {
      return { eligible: false, reason: 'GPS_FRESHNESS_UNKNOWN', straightLineKm: 999, freshnessSec: 9999 };
    }
    const freshnessSec = Math.max(0, Math.round((now.getTime() - new Date(lastGps).getTime()) / 1000));
    if (freshnessSec > cfg.gpsFreshnessMaxSeconds) {
      return { eligible: false, reason: 'GPS_STALE', straightLineKm: 999, freshnessSec };
    }
    if (job.zoneId && partner.assignedZoneId && partner.assignedZoneId !== job.zoneId) {
      return { eligible: false, reason: 'ZONE_MISMATCH', straightLineKm: 999, freshnessSec };
    }

    const straightLineKm = this.routeOptimizer.haversineKm(
      partner.lastLat,
      partner.lastLng,
      job.pickupLat,
      job.pickupLng,
    );
    const radiusLimit = Math.min(cfg.assignmentRadiusKm, partner.maxDistanceKm || cfg.assignmentRadiusKm);
    if (straightLineKm > radiusLimit) {
      return { eligible: false, reason: 'OUTSIDE_RADIUS', straightLineKm, freshnessSec };
    }

    const caps = getVehicleCapabilities(partner.vehicleType);
    const maxVehicleDistKm = Math.max(
      partner.maxDistanceKm || caps.defaultMaxDistanceKm,
      caps.defaultMaxDistanceKm,
    );
    const maxVehicleWeightKg = Math.max(
      partner.vehicleCapacityKg || caps.defaultMaxWeightKg,
      caps.defaultMaxWeightKg,
    );
    if ((job.distanceKm || 0) > maxVehicleDistKm) {
      return { eligible: false, reason: 'EXCEEDS_VEHICLE_RANGE', straightLineKm, freshnessSec };
    }
    if ((job.packageWeightKg || 0) > maxVehicleWeightKg) {
      return { eligible: false, reason: 'EXCEEDS_VEHICLE_WEIGHT', straightLineKm, freshnessSec };
    }
    if (
      (job.isHeavyOrBulk || (job.packageWeightKg ?? 0) > 25) &&
      !caps.eligibleForHeavyPackages &&
      !caps.eligibleForBulkOrders
    ) {
      return { eligible: false, reason: 'VEHICLE_CAPACITY_INSUFFICIENT', straightLineKm, freshnessSec };
    }

    return { eligible: true, straightLineKm, freshnessSec };
  }

  async scoreCandidatesForJob(
    job: DeliveryJobDocument,
    candidates: DeliveryPartnerDocument[],
    now = new Date(),
  ): Promise<ScoredPartnerCandidate[]> {
    const cfg = await this.getOpsConfig();
    const eligibleEntries = candidates
      .map((partner) => ({
        partner,
        check: this.isPartnerEligible(partner, job, now, cfg),
      }))
      .filter((e) => e.check.eligible)
      .sort((a, b) => a.check.straightLineKm - b.check.straightLineKm)
      .slice(0, 12);

    if (eligibleEntries.length === 0) return [];

    const packingReadyMs = job.packingReadyAt
      ? new Date(job.packingReadyAt).getTime()
      : now.getTime();
    const remainingPackingMinutes = Math.max(0, (packingReadyMs - now.getTime()) / 60_000);
    const tolerance = Math.max(1, cfg.arrivalMatchToleranceMinutes || 5);
    const weights = cfg.scoringWeights;

    const scored = await Promise.all(
      eligibleEntries.map(async ({ partner, check }) => {
        const route = await this.routeOptimizer
          .computeRoute(
            { lat: partner.lastLat!, lng: partner.lastLng! },
            { lat: job.pickupLat, lng: job.pickupLng },
          )
          .catch(() => null);

        const distanceToSellerKm = route?.distanceKm ?? Number((check.straightLineKm * 1.25).toFixed(2));
        const travelMinutes =
          route?.durationMin ?? Math.max(2, Math.round((distanceToSellerKm / 22) * 60));
        const estimatedArrivalAt = new Date(now.getTime() + travelMinutes * 60_000);

        // diff < 0 => arrives earlier than packing finishes; diff > 0 => arrives after packing ready
        const arrivalDiffMinutes = Number((travelMinutes - remainingPackingMinutes).toFixed(2));

        let arrivalMatchScore: number;
        if (arrivalDiffMinutes >= -2 && arrivalDiffMinutes <= 3) {
          arrivalMatchScore = 100 - Math.abs(arrivalDiffMinutes) * 2;
        } else if (arrivalDiffMinutes < -2) {
          // Arriving too early wastes rider waiting time
          const tooEarlyMin = Math.abs(arrivalDiffMinutes + 2);
          arrivalMatchScore = Math.max(5, Math.round(92 - tooEarlyMin * (tooEarlyMin > tolerance ? 8 : 6)));
        } else {
          // Arriving too late delays dispatch
          const tooLateMin = arrivalDiffMinutes - 3;
          arrivalMatchScore = Math.max(0, Math.round(92 - tooLateMin * (tooLateMin > tolerance ? 9 : 6)));
        }

        const travelTimeScore = Math.max(5, Math.round(100 - travelMinutes * 2.2));
        const freshnessScore = Math.max(
          20,
          Math.round(100 - (check.freshnessSec / Math.max(30, cfg.gpsFreshnessMaxSeconds)) * 60),
        );
        // Gentle reliability signal (80..100 scale so declining an offer never harshly blacklists a partner)
        const acceptancePct = Math.max(50, Math.min(100, partner.acceptanceRatePct ?? 100));
        const reliabilityScore = Math.round(80 + ((acceptancePct - 50) / 50) * 20);
        const workloadScore = (partner.activeDeliveriesCount || 0) === 0 ? 100 : 40;

        const score = Number(
          (
            arrivalMatchScore * weights.arrivalMatchWeight +
            travelTimeScore * weights.travelTimeWeight +
            freshnessScore * weights.freshnessWeight +
            reliabilityScore * weights.reliabilityWeight +
            workloadScore * weights.workloadWeight
          ).toFixed(2),
        );

        return {
          partner,
          travelMinutes,
          distanceToSellerKm,
          estimatedArrivalAt,
          remainingPackingMinutes: Number(remainingPackingMinutes.toFixed(2)),
          arrivalDiffMinutes,
          score,
          scoreBreakdown: {
            arrivalMatchScore,
            travelTimeScore,
            freshnessScore,
            reliabilityScore,
            workloadScore,
          },
        } satisfies ScoredPartnerCandidate;
      }),
    );

    return scored.sort((a, b) => b.score - a.score);
  }

  async claimPartnerOfferSlot(
    partnerId: string,
    deliveryId: string,
    maxConcurrent = 1,
  ): Promise<boolean> {
    const claimed = await this.partnerModel.findOneAndUpdate(
      {
        _id: partnerId,
        isOnline: true,
        dutyStatus: DeliveryDutyStatus.ONLINE,
        currentOfferedDeliveryId: null,
        activeForwardDeliveryId: null,
        activeDeliveriesCount: { $lt: maxConcurrent },
      },
      { $set: { currentOfferedDeliveryId: deliveryId } },
      { new: true },
    );
    return Boolean(claimed);
  }

  async releasePartnerOfferSlot(partnerId?: string | null, deliveryId?: string) {
    if (!partnerId) return;
    const filter: Record<string, unknown> = { _id: partnerId };
    if (deliveryId) filter.currentOfferedDeliveryId = deliveryId;
    await this.partnerModel
      .updateOne(filter, { $set: { currentOfferedDeliveryId: null } })
      .catch(() => undefined);
  }

  async recordOfferCreated(params: {
    job: DeliveryJobDocument;
    scored: ScoredPartnerCandidate;
    expiresAt: Date;
  }) {
    if (!this.offerModel) return;
    await this.offerModel.create({
      deliveryId: params.job.id,
      suborderId: params.job.suborderId,
      orderId: params.job.orderId,
      vendorId: params.job.vendorId,
      partnerId: String(params.scored.partner._id),
      offerStatus: 'SENT',
      sentAt: new Date(),
      expiresAt: params.expiresAt,
      estimatedTravelMinutes: params.scored.travelMinutes,
      estimatedArrivalAt: params.scored.estimatedArrivalAt,
      packingReadyAt: params.job.packingReadyAt || null,
      score: params.scored.score,
      scoreBreakdown: params.scored.scoreBreakdown,
    });
  }

  async markOfferStatus(
    deliveryId: string,
    partnerId: string | null | undefined,
    nextStatus: 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED',
  ) {
    if (!this.offerModel || !partnerId) return;
    await this.offerModel
      .findOneAndUpdate(
        { deliveryId, partnerId, offerStatus: 'SENT' },
        { $set: { offerStatus: nextStatus, respondedAt: new Date() } },
        { sort: { sentAt: -1 } },
      )
      .catch(() => undefined);
  }

  async logDeliveryEvent(params: {
    deliveryId: string;
    orderId: string;
    suborderId: string;
    partnerId?: string | null;
    eventType: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    actorId?: string | null;
    actorRole?: string | null;
    note?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    if (!this.deliveryEventModel) return;
    await this.deliveryEventModel
      .create({
        deliveryId: params.deliveryId,
        orderId: params.orderId,
        suborderId: params.suborderId,
        partnerId: params.partnerId ?? null,
        eventType: params.eventType,
        fromStatus: params.fromStatus ?? null,
        toStatus: params.toStatus ?? null,
        actorId: params.actorId ?? null,
        actorRole: params.actorRole ?? null,
        note: params.note ?? null,
        metadata: params.metadata || {},
        occurredAt: new Date(),
      })
      .catch(() => undefined);
  }

  async recordPartnerLocation(params: {
    partnerId: string;
    deliveryId?: string | null;
    lat: number;
    lng: number;
    heading?: number;
    speedKmh?: number;
  }) {
    if (!this.locationHistoryModel) return;
    await this.locationHistoryModel
      .create({
        partnerId: params.partnerId,
        deliveryId: params.deliveryId ?? null,
        lat: params.lat,
        lng: params.lng,
        heading: params.heading ?? null,
        speedKmh: params.speedKmh ?? null,
        recordedAt: new Date(),
      })
      .catch(() => undefined);
  }

  async updateOrderPackingEstimate(
    user: RequestUserContext,
    suborderId: string,
    dto: UpdateOrderPackingEstimateDto,
  ) {
    if (!user.vendorId && user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.STAFF_ADMIN) {
      throw new ForbiddenException('Only owning seller or admin can update packing time');
    }
    const filter: Record<string, unknown> = { suborderId, jobType: { $ne: 'REVERSE' } };
    if (user.vendorId && user.role === UserRole.VENDOR) {
      filter.vendorId = user.vendorId;
    }

    const job = await this.jobModel.findOne(filter);
    if (!job) {
      throw new NotFoundException('Delivery dispatch record not found for this suborder');
    }

    const now = new Date();
    const prevReadyAt = job.packingReadyAt ? new Date(job.packingReadyAt) : now;
    const nextReadyAt = new Date(now.getTime() + Math.max(0, dto.packingDurationMin) * 60_000);
    const deltaMinutes = Math.round((nextReadyAt.getTime() - prevReadyAt.getTime()) / 60_000);

    job.packingDurationMin = dto.packingDurationMin;
    job.packingReadyAt = nextReadyAt;
    if (dto.preparationStatus) {
      job.preparationStatus = dto.preparationStatus;
    } else if (deltaMinutes > 0) {
      job.preparationStatus = 'DELAYED';
    }
    if (dto.reason?.trim()) {
      job.packingDelayReason = dto.reason.trim();
    }
    await job.save();

    await this.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId || job.offeredPartnerId,
      eventType: 'ORDER_PACKING_ESTIMATE_UPDATED',
      fromStatus: job.status,
      toStatus: job.status,
      actorId: user.userId,
      actorRole: user.role,
      note: dto.reason || `Packing estimate updated to ${dto.packingDurationMin} min`,
      metadata: {
        packingDurationMin: job.packingDurationMin,
        packingReadyAt: nextReadyAt.toISOString(),
        deltaMinutes,
      },
    });

    await this.publishOrFallback(DomainEventName.ORDER_PACKING_ESTIMATE_UPDATED, {
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      customerId: job.customerId ?? null,
      deliveryPartnerId: job.assignedPartnerId || job.offeredPartnerId || null,
      packingDurationMin: job.packingDurationMin,
      packingReadyAt: nextReadyAt.toISOString(),
      preparationStatus: job.preparationStatus,
      reason: job.packingDelayReason,
    });

    if (dto.preparationStatus === 'READY_FOR_PICKUP' && job.assignedPartnerId) {
      await this.publishOrFallback(DomainEventName.DELIVERY_PICKUP_READY, {
        deliveryId: job.id,
        orderId: job.orderId,
        suborderId: job.suborderId,
        vendorId: job.vendorId,
        deliveryPartnerId: job.assignedPartnerId,
        pickupAddress: job.pickupAddress,
        sellerName: job.sellerName,
      });
    }

    return {
      updated: true,
      deliveryId: job.id,
      suborderId: job.suborderId,
      packingDurationMin: job.packingDurationMin,
      packingReadyAt: job.packingReadyAt,
      preparationStatus: job.preparationStatus,
      shouldRecalculateOffer: !job.assignedPartnerId && Math.abs(deltaMinutes) >= 3,
      deltaMinutes,
      job,
    };
  }

  async ensureHandoverRecord(job: DeliveryJobDocument, customerId?: string | null) {
    if (!this.handoverModel) return null;
    const resolvedCustomerId = customerId || job.customerId || '';
    if (!resolvedCustomerId) return null;
    const cfg = await this.getOpsConfig();
    const expiresAt =
      job.handoverWindowExpiresAt ||
      new Date(Date.now() + cfg.customerHandoverWindowMinutes * 60_000);
    return this.handoverModel
      .findOneAndUpdate(
        { suborderId: job.suborderId },
        {
          $setOnInsert: {
            deliveryId: job.id,
            orderId: job.orderId,
            suborderId: job.suborderId,
            customerId: resolvedCustomerId,
            partnerId: job.assignedPartnerId ?? null,
            vendorId: job.vendorId,
            confirmationStatus: 'AWAITING_CUSTOMER_CONFIRMATION',
            expiresAt,
          },
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  async resolveOrderCustomerId(orderId: string): Promise<string | null> {
    const existing = await this.jobModel
      .findOne({ orderId, customerId: { $ne: null } })
      .select('customerId')
      .lean();
    if (existing?.customerId) return existing.customerId;

    const orderUrl = this.configService.get<string>('ORDER_SERVICE_URL', 'http://localhost:3006');
    try {
      const res = await axios.get<{ data?: { customerId?: string } }>(
        `${orderUrl}/orders/internal/${orderId}/owner`,
        { headers: this.buildInternalHeaders(), timeout: 3000 },
      );
      return res.data?.data?.customerId || null;
    } catch {
      return null;
    }
  }

  async customerConfirmHandover(
    user: RequestUserContext,
    suborderIdOrDeliveryId: string,
    dto: CustomerConfirmHandoverDto,
  ) {
    const lookup: Record<string, unknown>[] = [{ suborderId: suborderIdOrDeliveryId }];
    if (Types.ObjectId.isValid(suborderIdOrDeliveryId)) {
      lookup.push({ _id: new Types.ObjectId(suborderIdOrDeliveryId) });
    }
    const job = await this.jobModel.findOne({ $or: lookup, jobType: { $ne: 'REVERSE' } });
    if (!job) throw new NotFoundException('Delivery shipment not found');

    const ownerCustomerId = job.customerId || (await this.resolveOrderCustomerId(job.orderId));
    if (ownerCustomerId && ownerCustomerId !== user.userId) {
      throw new ForbiddenException('Only the ordering customer can confirm product receipt');
    }
    if (!job.assignedPartnerId) {
      throw new ConflictException('No delivery partner is assigned to this order');
    }
    const validHandoverStages = [
      DeliveryStatus.OUT_FOR_DELIVERY,
      DeliveryStatus.REACHED_CUSTOMER,
      DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
      DeliveryStatus.DELIVERED,
    ];
    if (!validHandoverStages.includes(job.status)) {
      throw new ConflictException(
        `Order handover cannot be confirmed while delivery status is ${job.status}`,
      );
    }

    const now = new Date();
    const method = dto.confirmationMethod || 'IN_APP_BUTTON';
    job.handoverStatus = 'CUSTOMER_CONFIRMED_RECEIVED';
    job.customerConfirmedAt = now;
    job.customerConfirmationMethod = method;
    if (!job.customerId) job.customerId = user.userId;
    job.statusHistory.push({
      from: job.status,
      to: job.status,
      actorId: user.userId,
      note: `CUSTOMER_CONFIRMED_RECEIVED: ${dto.note || 'Customer confirmed safe package receipt'}`,
      at: now.toISOString(),
    });
    await job.save();

    const confirmation = this.handoverModel
      ? await this.handoverModel.findOneAndUpdate(
          { suborderId: job.suborderId },
          {
            $set: {
              deliveryId: job.id,
              orderId: job.orderId,
              suborderId: job.suborderId,
              customerId: user.userId,
              partnerId: job.assignedPartnerId,
              vendorId: job.vendorId,
              confirmationStatus: 'CUSTOMER_CONFIRMED_RECEIVED',
              confirmedAt: now,
              confirmationMethod: method,
            },
          },
          { upsert: true, new: true },
        )
      : null;

    await this.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: 'CUSTOMER_CONFIRMED_RECEIVED',
      fromStatus: job.status,
      toStatus: job.status,
      actorId: user.userId,
      actorRole: user.role,
      note: `Confirmed via ${method}`,
    });

    await this.publishOrFallback(DomainEventName.DELIVERY_HANDOVER_CONFIRMED, {
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      customerId: user.userId,
      deliveryPartnerId: job.assignedPartnerId,
      partnerId: job.assignedPartnerId,
      confirmedAt: now.toISOString(),
      confirmationMethod: method,
    });

    return {
      confirmed: true,
      deliveryId: job.id,
      suborderId: job.suborderId,
      handoverStatus: 'CUSTOMER_CONFIRMED_RECEIVED',
      confirmedAt: now.toISOString(),
      confirmationMethod: method,
      deliveryStatus: job.status,
      confirmation,
    };
  }

  async customerReportHandoverIssue(
    user: RequestUserContext,
    suborderIdOrDeliveryId: string,
    dto: CustomerReportHandoverIssueDto,
    authorizationHeader?: string,
  ) {
    const lookup: Record<string, unknown>[] = [{ suborderId: suborderIdOrDeliveryId }];
    if (Types.ObjectId.isValid(suborderIdOrDeliveryId)) {
      lookup.push({ _id: new Types.ObjectId(suborderIdOrDeliveryId) });
    }
    const job = await this.jobModel.findOne({ $or: lookup, jobType: { $ne: 'REVERSE' } });
    if (!job) throw new NotFoundException('Delivery shipment not found');

    const ownerCustomerId = job.customerId || (await this.resolveOrderCustomerId(job.orderId));
    if (ownerCustomerId && ownerCustomerId !== user.userId) {
      throw new ForbiddenException('Only the ordering customer can report a handover issue');
    }

    const now = new Date();
    job.handoverStatus = 'ISSUE_REPORTED';
    job.statusHistory.push({
      from: job.status,
      to: job.status,
      actorId: user.userId,
      note: `ISSUE_REPORTED (${dto.reason}): ${dto.description}`,
      at: now.toISOString(),
    });
    await job.save();

    let supportTicketId: string | null = null;
    if (authorizationHeader) {
      const engagementUrl = this.configService.get<string>(
        'ENGAGEMENT_SERVICE_URL',
        'http://localhost:3010',
      );
      try {
        const ticketRes = await axios.post<{ data?: { _id?: string; id?: string } }>(
          `${engagementUrl}/support/tickets`,
          {
            subject: `Delivery Handover Issue: ${dto.reason}`,
            category: 'DELIVERY',
            orderId: job.orderId,
            suborderId: job.suborderId,
            message: dto.description,
          },
          { headers: { Authorization: authorizationHeader }, timeout: 4000 },
        );
        supportTicketId = ticketRes.data?.data?._id || ticketRes.data?.data?.id || null;
      } catch {
        // Non-blocking support ticket creation fallback handled below
      }
    }

    if (this.handoverModel) {
      await this.handoverModel.findOneAndUpdate(
        { suborderId: job.suborderId },
        {
          $set: {
            deliveryId: job.id,
            orderId: job.orderId,
            suborderId: job.suborderId,
            customerId: user.userId,
            partnerId: job.assignedPartnerId ?? null,
            vendorId: job.vendorId,
            confirmationStatus: 'ISSUE_REPORTED',
            issueReason: dto.reason,
            issueDescription: dto.description,
            supportTicketId,
          },
        },
        { upsert: true, new: true },
      );
    }

    await this.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: 'DELIVERY_HANDOVER_ISSUE_REPORTED',
      fromStatus: job.status,
      toStatus: 'ISSUE_REPORTED',
      actorId: user.userId,
      actorRole: user.role,
      note: `${dto.reason}: ${dto.description}`,
      metadata: { supportTicketId },
    });

    await this.publishOrFallback(DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED, {
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      customerId: user.userId,
      deliveryPartnerId: job.assignedPartnerId ?? null,
      reason: dto.reason,
      description: dto.description,
      supportTicketId,
    });

    return {
      reported: true,
      handoverStatus: 'ISSUE_REPORTED',
      supportTicketId,
      deliveryId: job.id,
      suborderId: job.suborderId,
    };
  }

  async adminFallbackVerifyHandover(
    adminUser: RequestUserContext,
    deliveryId: string,
    dto: AdminHandoverFallbackDto,
  ) {
    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');
    if (job.handoverStatus === 'CUSTOMER_CONFIRMED_RECEIVED') {
      throw new ConflictException('Customer already confirmed product receipt');
    }

    const now = new Date();
    job.handoverStatus = 'ADMIN_FALLBACK_VERIFIED';
    job.statusHistory.push({
      from: job.status,
      to: job.status,
      actorId: adminUser.userId,
      note: `ADMIN_FALLBACK_VERIFIED: ${dto.reason}`,
      at: now.toISOString(),
    });
    await job.save();

    if (this.handoverModel) {
      await this.handoverModel.findOneAndUpdate(
        { suborderId: job.suborderId },
        {
          $set: {
            deliveryId: job.id,
            orderId: job.orderId,
            suborderId: job.suborderId,
            customerId: job.customerId || '',
            partnerId: job.assignedPartnerId ?? null,
            vendorId: job.vendorId,
            confirmationStatus: 'ADMIN_FALLBACK_VERIFIED',
            fallbackReason: dto.reason,
            fallbackActorId: adminUser.userId,
          },
        },
        { upsert: true, new: true },
      );
    }

    await this.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: 'ADMIN_FALLBACK_HANDOVER_VERIFIED',
      actorId: adminUser.userId,
      actorRole: adminUser.role,
      note: dto.reason,
    });

    return { verified: true, handoverStatus: 'ADMIN_FALLBACK_VERIFIED', deliveryId: job.id };
  }

  async getCustomerOrderTracking(user: RequestUserContext, orderId: string) {
    const jobs = await this.jobModel
      .find({ orderId, jobType: { $ne: 'REVERSE' } })
      .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
      .lean();
    if (!jobs.length) return { orderId, shipments: [] };

    const customerOwner = jobs.find((j) => j.customerId)?.customerId || (await this.resolveOrderCustomerId(orderId));
    if (customerOwner && customerOwner !== user.userId) {
      throw new ForbiddenException('You can only track your own orders');
    }

    const partnerIds = Array.from(
      new Set(jobs.map((j) => j.assignedPartnerId).filter(Boolean) as string[]),
    );
    const partners = partnerIds.length
      ? await this.partnerModel
          .find({ _id: { $in: partnerIds } })
          .select('fullName vehicleType lastLat lastLng lastLocationAt')
          .lean()
      : [];
    const partnerMap = new Map(partners.map((p) => [String(p._id), p]));

    const shipments = await Promise.all(
      jobs.map(async (job) => {
        const partner = job.assignedPartnerId ? partnerMap.get(job.assignedPartnerId) : null;
        const shareLiveGps = [
          DeliveryStatus.OUT_FOR_DELIVERY,
          DeliveryStatus.IN_TRANSIT,
          DeliveryStatus.REACHED_CUSTOMER,
        ].includes(job.status);
        const events = this.deliveryEventModel
          ? await this.deliveryEventModel
              .find({ deliveryId: String(job._id) })
              .sort({ occurredAt: 1 })
              .limit(40)
              .lean()
          : [];

        // Shown once the parcel is on its way and until it is handed over
        const showDeliveryOtp = [
          DeliveryStatus.PICKED_UP,
          DeliveryStatus.OUT_FOR_DELIVERY,
          DeliveryStatus.IN_TRANSIT,
          DeliveryStatus.REACHED_CUSTOMER,
          DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
        ].includes(job.status);
        const deliveryOtp = showDeliveryOtp
          ? await readDeliveryOtp(
              this.jobModel,
              String(job._id),
              this.configService.getOrThrow<string>('OTP_HMAC_SECRET'),
            ).catch(() => null)
          : null;

        return {
          deliveryId: String(job._id),
          suborderId: job.suborderId,
          status: job.status,
          deliveryOtp,
          preparationStatus: job.preparationStatus || 'READY_FOR_PICKUP',
          packingDurationMin: job.packingDurationMin ?? 15,
          packingReadyAt: job.packingReadyAt ?? null,
          packingDelayReason: job.packingDelayReason ?? null,
          partnerAssigned: Boolean(partner),
          partnerDisplayName: partner?.fullName ? partner.fullName.split(' ')[0] : null,
          partnerVehicleType: partner?.vehicleType || null,
          partnerEstimatedArrivalAt: job.partnerEstimatedArrivalAt ?? null,
          partnerTravelMinutes: job.partnerTravelMinutes ?? null,
          estimatedDeliveryMinutes: job.estimatedDurationMin ?? null,
          waitingAtSellerMinutes: job.waitingAtSellerMinutes ?? 0,
          liveLocation:
            shareLiveGps && partner?.lastLat != null && partner?.lastLng != null
              ? {
                  lat: partner.lastLat,
                  lng: partner.lastLng,
                  updatedAt: partner.lastLocationAt ?? null,
                }
              : null,
          dropLat: job.dropLat,
          dropLng: job.dropLng,
          routePolyline: shareLiveGps ? job.routePolyline : null,
          handoverStatus:
            job.handoverStatus ||
            (job.status === DeliveryStatus.DELIVERED ? 'AWAITING_CUSTOMER_CONFIRMATION' : null),
          customerConfirmedAt: job.customerConfirmedAt ?? null,
          canConfirmHandover:
            [
              DeliveryStatus.OUT_FOR_DELIVERY,
              DeliveryStatus.REACHED_CUSTOMER,
              DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
              DeliveryStatus.DELIVERED,
            ].includes(job.status) &&
            job.handoverStatus !== 'CUSTOMER_CONFIRMED_RECEIVED',
          events,
        };
      }),
    );

    return { orderId, shipments };
  }

  async getAdminPredictiveDashboard() {
    const cfg = await this.getOpsConfig();
    const [
      awaitingAssignment,
      activeOffers,
      availablePartners,
      busyPartners,
      delayedPickups,
      pendingConfirmations,
      completedHandovers,
      recentOffers,
      recentHandovers,
    ] = await Promise.all([
      this.jobModel
        .find({
          status: { $in: [DeliveryStatus.CREATED, DeliveryStatus.SEARCHING_PARTNER] },
          jobType: { $ne: 'REVERSE' },
        })
        .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
        .sort({ createdAt: 1 })
        .limit(40)
        .lean(),
      this.jobModel
        .find({
          status: { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] },
        })
        .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
        .sort({ offerExpiresAt: 1 })
        .limit(40)
        .lean(),
      this.partnerModel
        .find({
          status: { $in: [DeliveryPartnerStatus.APPROVED, DeliveryPartnerStatus.ACTIVE] },
          isOnline: true,
          dutyStatus: DeliveryDutyStatus.ONLINE,
          currentOfferedDeliveryId: null,
          activeDeliveriesCount: 0,
        })
        .select('fullName phone vehicleType vehicleCategory lastLat lastLng lastLocationAt')
        .limit(60)
        .lean(),
      this.partnerModel
        .find({
          $or: [
            { activeDeliveriesCount: { $gt: 0 } },
            { currentOfferedDeliveryId: { $ne: null } },
            { dutyStatus: { $in: [DeliveryDutyStatus.ORDER_ASSIGNED, DeliveryDutyStatus.DELIVERING] } },
          ],
        })
        .select('fullName phone vehicleType dutyStatus activeDeliveriesCount currentOfferedDeliveryId')
        .limit(60)
        .lean(),
      this.jobModel
        .find({
          $or: [{ preparationStatus: 'DELAYED' }, { pickupWaitMinutes: { $gt: cfg.pickupWaitGraceMinutes } }],
        })
        .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
        .sort({ updatedAt: -1 })
        .limit(25)
        .lean(),
      this.handoverModel
        ? this.handoverModel
            .find({ confirmationStatus: { $in: ['AWAITING_CUSTOMER_CONFIRMATION', 'ISSUE_REPORTED'] } })
            .sort({ createdAt: -1 })
            .limit(40)
            .lean()
        : Promise.resolve([]),
      this.handoverModel
        ? this.handoverModel
            .find({ confirmationStatus: { $in: ['CUSTOMER_CONFIRMED_RECEIVED', 'ADMIN_FALLBACK_VERIFIED'] } })
            .sort({ updatedAt: -1 })
            .limit(40)
            .lean()
        : Promise.resolve([]),
      this.offerModel ? this.offerModel.find().sort({ sentAt: -1 }).limit(40).lean() : Promise.resolve([]),
      this.handoverModel ? this.handoverModel.find().sort({ updatedAt: -1 }).limit(40).lean() : Promise.resolve([]),
    ]);

    return {
      config: cfg,
      summary: {
        awaitingAssignmentCount: awaitingAssignment.length,
        activeOffersCount: activeOffers.length,
        availablePartnersCount: availablePartners.length,
        busyPartnersCount: busyPartners.length,
        delayedPickupsCount: delayedPickups.length,
        pendingConfirmationsCount: pendingConfirmations.length,
        completedHandoversCount: completedHandovers.length,
      },
      awaitingAssignment,
      activeOffers,
      availablePartners,
      busyPartners,
      delayedPickups,
      pendingConfirmations,
      completedHandovers,
      recentOffers,
      recentHandovers,
    };
  }
}
