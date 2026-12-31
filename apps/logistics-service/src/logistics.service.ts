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
import { randomUUID } from 'crypto';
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
import { issueDeliveryOtp, readDeliveryOtp } from './delivery-otp.util';
import {
  CompleteDeliveryOtpDto,
  RequestDispatchDto,
  ReviewPartnerDto,
  SubmitPartnerOnboardingDto,
  UpdateOrderPackingEstimateDto,
  UpdatePartnerLocationDto,
  VerifySellerPickupOtpDto,
} from './dto/logistics.dto';
import { PredictiveDispatchService } from './predictive-dispatch.service';
import { RouteOptimizerService } from './route-optimizer.service';
import {
  DeliveryJob,
  DeliveryJobDocument,
  DeliveryPartner,
  DeliveryPartnerDocument,
  Warehouse,
  WarehouseDocument,
} from './schemas/logistics.schemas';

const DELIVERY_TRANSITIONS: Partial<Record<DeliveryStatus, DeliveryStatus[]>> = {
  [DeliveryStatus.CREATED]: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CANCELLED],
  [DeliveryStatus.SEARCHING_PARTNER]: [
    DeliveryStatus.ASSIGNMENT_OFFERED,
    DeliveryStatus.OFFERED,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.OFFERED]: [
    DeliveryStatus.ACCEPTED,
    DeliveryStatus.ASSIGNED,
    DeliveryStatus.SEARCHING_PARTNER,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.ASSIGNMENT_OFFERED]: [
    DeliveryStatus.ASSIGNED,
    DeliveryStatus.ACCEPTED,
    DeliveryStatus.SEARCHING_PARTNER,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.ACCEPTED]: [
    DeliveryStatus.ARRIVING_AT_PICKUP,
    DeliveryStatus.REACHED_PICKUP,
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.ASSIGNED]: [
    DeliveryStatus.ARRIVING_AT_PICKUP,
    DeliveryStatus.REACHED_PICKUP,
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.ARRIVING_AT_PICKUP]: [
    DeliveryStatus.REACHED_PICKUP,
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.REACHED_PICKUP]: [DeliveryStatus.PICKED_UP, DeliveryStatus.CANCELLED],
  [DeliveryStatus.PICKED_UP]: [
    DeliveryStatus.OUT_FOR_DELIVERY,
    DeliveryStatus.IN_TRANSIT,
    DeliveryStatus.RETURN_TO_VENDOR,
  ],
  [DeliveryStatus.OUT_FOR_DELIVERY]: [
    DeliveryStatus.REACHED_CUSTOMER,
    DeliveryStatus.DELIVERY_FAILED,
    DeliveryStatus.FAILED,
    DeliveryStatus.RETURN_TO_VENDOR,
  ],
  [DeliveryStatus.IN_TRANSIT]: [
    DeliveryStatus.REACHED_CUSTOMER,
    DeliveryStatus.RETURN_DELIVERED,
    DeliveryStatus.DELIVERY_FAILED,
    DeliveryStatus.FAILED,
  ],
  [DeliveryStatus.REACHED_CUSTOMER]: [
    DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
    DeliveryStatus.DELIVERY_FAILED,
    DeliveryStatus.FAILED,
    DeliveryStatus.RETURN_TO_VENDOR,
  ],
  [DeliveryStatus.DELIVERY_VERIFICATION_PENDING]: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.FAILED,
    DeliveryStatus.RETURN_TO_VENDOR,
  ],
  [DeliveryStatus.DELIVERED]: [],
  [DeliveryStatus.RETURN_PICKUP_ASSIGNED]: [
    DeliveryStatus.RETURN_PICKED_UP,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.RETURN_PICKED_UP]: [
    DeliveryStatus.RETURN_IN_TRANSIT,
    DeliveryStatus.RETURN_DELIVERED,
  ],
  [DeliveryStatus.RETURN_IN_TRANSIT]: [DeliveryStatus.RETURN_DELIVERED],
  [DeliveryStatus.RETURN_DELIVERED]: [],
  [DeliveryStatus.DELIVERY_FAILED]: [DeliveryStatus.RETURN_TO_VENDOR],
  [DeliveryStatus.FAILED]: [DeliveryStatus.RETURN_TO_VENDOR],
  [DeliveryStatus.CANCELLED]: [],
  [DeliveryStatus.RETURN_TO_VENDOR]: [],
};

@Injectable()
export class LogisticsService {
  private readonly logger = new Logger(LogisticsService.name);
  private readonly GEO_KEY = 'dispatch:partners:geo';

  constructor(
    @InjectModel(DeliveryPartner.name)
    private readonly partnerModel: Model<DeliveryPartnerDocument>,
    @InjectModel(DeliveryJob.name)
    private readonly jobModel: Model<DeliveryJobDocument>,
    private readonly redis: RedisService,
    private readonly rabbitmq: RabbitmqService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectModel(Warehouse.name)
    private readonly warehouseModel?: Model<WarehouseDocument>,
    @Optional()
    private readonly routeOptimizer?: RouteOptimizerService,
    @Optional()
    private readonly predictiveDispatch?: PredictiveDispatchService,
  ) {}

  private getConfigString(key: string, fallback: string): string {
    return typeof this.configService.get === 'function'
      ? this.configService.get<string>(key, fallback)
      : fallback;
  }

  private getConfigNumber(key: string, fallback: number): number {
    return typeof this.configService.get === 'function'
      ? Number(this.configService.get<number>(key, fallback))
      : fallback;
  }

  private estimatePartnerEarning(distanceKm: number): number {
    return Math.max(40, Math.round(30 + Math.max(0, Number(distanceKm || 2)) * 12));
  }

  private getOtpSecret(): string {
    return this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
  }

  async ensurePickupOtpOnJob(job: DeliveryJobDocument, persist = true): Promise<string | null> {
    if (job.jobType === 'REVERSE' || job.pickupOtpVerifiedBySeller) {
      return null;
    }
    if (job.pickupOtpCode && job.pickupOtpHash) {
      return job.pickupOtpCode;
    }
    const pickupOtp = CryptoSecurityUtil.generateNumericOtp(6);
    const pickupOtpHash = CryptoSecurityUtil.hmacHash(
      `pickup:${job.suborderId}:${pickupOtp}`,
      this.getOtpSecret(),
    );
    job.pickupOtpCode = pickupOtp;
    job.pickupOtpHash = pickupOtpHash;
    if (persist) {
      await job.save();
    }
    return pickupOtp;
  }

  /** For the customer's "out for delivery" message only; engagement removes it for everyone else. */
  private async getCustomerDeliveryOtp(job: DeliveryJobDocument): Promise<string | undefined> {
    if (job.jobType === 'REVERSE') return undefined;
    try {
      return (await readDeliveryOtp(this.jobModel, job.id, this.getOtpSecret())) ?? undefined;
    } catch (err) {
      this.logger.warn(`Delivery code unavailable for ${job.id}: ${(err as Error).message}`);
      return undefined;
    }
  }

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

  /** Seller settlement and rider pay depend on this event, so it is kept until finance has it. */
  private async sendToFinance(
    deliveryId: string,
    event: { eventId: string; eventName: string; payload: Record<string, unknown> },
  ): Promise<boolean> {
    const financeUrl = this.getConfigString('FINANCE_SERVICE_URL', 'http://localhost:3008');
    let delivered = true;
    try {
      await axios.post(`${financeUrl}/finance/internal/delivery-events`, event, {
        headers: this.buildInternalHeaders(),
        timeout: 8000,
      });
    } catch (err) {
      delivered = false;
      this.logger.warn(
        `Finance did not take ${event.eventName} for delivery ${deliveryId}, will retry: ${(err as Error).message}`,
      );
    }
    await this.jobModel
      .updateOne({ _id: deliveryId }, { $set: { pendingFinanceEvent: delivered ? null : event } })
      .catch((err: unknown) =>
        this.logger.error(
          `Could not record finance state of delivery ${deliveryId}: ${(err as Error).message}`,
        ),
      );
    return delivered;
  }

  /** Called by the watchdog. */
  async retryPendingFinanceEvents(): Promise<void> {
    const jobs = await this.jobModel
      .find({ 'pendingFinanceEvent.eventId': { $exists: true } })
      .select('pendingFinanceEvent')
      .sort({ updatedAt: 1 })
      .limit(20)
      .lean();
    for (const job of jobs) {
      if (job.pendingFinanceEvent) {
        await this.sendToFinance(String(job._id), job.pendingFinanceEvent);
      }
    }
  }

  async publishOrFallbackEvent(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    // Same id on both routes, so a message that arrives twice is counted once
    const eventId = randomUUID();
    const published = await this.rabbitmq
      .publish(eventName, payload, { producer: 'logistics-service', eventId })
      .catch(() => false);
    if (published) return;

    if (
      eventName === DomainEventName.DELIVERY_COMPLETED ||
      eventName === DomainEventName.DELIVERY_FAILED
    ) {
      await this.sendToFinance(String(payload.deliveryId), { eventId, eventName, payload });
    }

    const engagementEvents = new Set<DomainEventName>([
      DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED,
      DomainEventName.DELIVERY_OFFER_EXPIRED,
      DomainEventName.DELIVERY_PARTNER_ASSIGNED,
      DomainEventName.DELIVERY_BATCH_ASSIGNED,
      DomainEventName.DELIVERY_DUTY_CHANGED,
      DomainEventName.ORDER_OUT_FOR_DELIVERY,
      DomainEventName.ORDER_PACKING_ESTIMATE_UPDATED,
      DomainEventName.DELIVERY_PICKUP_READY,
      DomainEventName.DELIVERY_HANDOVER_CONFIRMED,
      DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED,
      DomainEventName.ORDER_NO_PARTNER_CANCELLED,
    ]);
    const orderEvents = new Set<DomainEventName>([
      DomainEventName.DELIVERY_PICKED_UP,
      DomainEventName.DELIVERY_COMPLETED,
      DomainEventName.DELIVERY_PARTNER_ASSIGNED,
      DomainEventName.ORDER_NO_PARTNER_CANCELLED,
    ]);

    const headers = this.buildInternalHeaders();
    if (engagementEvents.has(eventName)) {
      const engagementUrl = this.getConfigString('ENGAGEMENT_SERVICE_URL', 'http://localhost:3010');
      await axios
        .post(`${engagementUrl}/notifications/internal/dispatch`, { eventName, payload }, { headers, timeout: 4000 })
        .catch((err: unknown) => {
          this.logger.debug(
            `Engagement fallback skipped (${eventName}): ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }
    if (orderEvents.has(eventName)) {
      const orderUrl = this.getConfigString('ORDER_SERVICE_URL', 'http://localhost:3006');
      await axios
        .post(`${orderUrl}/orders/internal/delivery-sync`, { eventName, payload }, { headers, timeout: 4000 })
        .catch((err: unknown) => {
          this.logger.debug(
            `Order sync fallback skipped (${eventName}): ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }
  }

  async submitOnboarding(userId: string, dto: SubmitPartnerOnboardingDto) {
    return this.partnerModel.findOneAndUpdate(
      { userId },
      { $set: { ...dto, userId, status: DeliveryPartnerStatus.SUBMITTED } },
      { upsert: true, new: true },
    );
  }

  async reviewPartner(partnerId: string, dto: ReviewPartnerDto) {
    const updated = await this.partnerModel.findByIdAndUpdate(
      partnerId,
      { $set: { status: dto.status, rejectionReason: dto.reason ?? null } },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Delivery partner not found');
    return updated;
  }

  async setOnlineStatus(userId: string, isOnline: boolean) {
    const partner = await this.partnerModel.findOne({ userId });
    if (!partner) throw new NotFoundException('Delivery partner profile not found');
    if (partner.status === DeliveryPartnerStatus.REJECTED) {
      throw new ForbiddenException({
        message:
          partner.rejectionReason ||
          'Your delivery rider application has been rejected. Open Application Status for details.',
        errorCode: 'PARTNER_APPLICATION_REJECTED',
      });
    }
    if (
      partner.status !== DeliveryPartnerStatus.APPROVED &&
      partner.status !== DeliveryPartnerStatus.ACTIVE
    ) {
      throw new ForbiddenException({
        message: 'Only approved/active delivery partners can go online',
        errorCode: 'PARTNER_NOT_APPROVED',
      });
    }
    partner.isOnline = isOnline;
    if (isOnline) {
      partner.dutyStatus =
        partner.activeDeliveriesCount > 0 ? DeliveryDutyStatus.DELIVERING : DeliveryDutyStatus.ONLINE;
      partner.lastHeartbeatAt = new Date();
    } else {
      partner.dutyStatus =
        partner.activeDeliveriesCount > 0 ? DeliveryDutyStatus.DELIVERING : DeliveryDutyStatus.OFFLINE;
    }
    await partner.save();
    if (!isOnline) {
      await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);
      if (partner.currentOfferedDeliveryId) {
        const offeredJob = await this.jobModel.findById(partner.currentOfferedDeliveryId);
        await this.predictiveDispatch?.releasePartnerOfferSlot(partner.id, partner.currentOfferedDeliveryId);
        if (offeredJob && offeredJob.offeredPartnerId === partner.id && offeredJob.status === DeliveryStatus.ASSIGNMENT_OFFERED) {
          await this.predictiveDispatch?.markOfferStatus(offeredJob.id, partner.id, 'EXPIRED');
          if (!offeredJob.rejectedPartnerIds.includes(partner.id)) {
            offeredJob.rejectedPartnerIds.push(partner.id);
          }
          offeredJob.offeredPartnerId = null;
          offeredJob.status = DeliveryStatus.SEARCHING_PARTNER;
          await offeredJob.save();
          await this.offerToNextPartner(offeredJob).catch(() => undefined);
        }
      }
    }
    return partner;
  }

  async updateLocation(userId: string, dto: UpdatePartnerLocationDto) {
    const partner = await this.partnerModel.findOne({ userId });
    if (!partner) throw new NotFoundException('Partner not found');
    const hasActiveJob = (partner.activeDeliveriesCount || 0) > 0;
    if (
      (partner.status !== DeliveryPartnerStatus.APPROVED &&
        partner.status !== DeliveryPartnerStatus.ACTIVE) ||
      (!partner.isOnline && !hasActiveJob)
    ) {
      throw new ForbiddenException('Partner must be approved and online to stream location');
    }
    partner.lastLat = dto.lat;
    partner.lastLng = dto.lng;
    partner.lastLocationAt = new Date();
    partner.lastHeartbeatAt = new Date();
    await partner.save();

    await this.redis
      .updateGeoLocation(this.GEO_KEY, partner.id, dto.lng, dto.lat)
      .catch(() => undefined);
    await this.predictiveDispatch?.recordPartnerLocation({
      partnerId: partner.id,
      deliveryId: partner.activeForwardDeliveryId || null,
      lat: dto.lat,
      lng: dto.lng,
      heading: dto.heading,
      speedKmh: dto.speedKmh,
    });
    return { updated: true, lat: dto.lat, lng: dto.lng };
  }

  async createAndDispatchDelivery(dto: RequestDispatchDto) {
    const existing = await this.jobModel.findOne({
      suborderId: dto.suborderId,
      jobType: 'FORWARD',
    });
    if (existing) {
      if (dto.preparationStatus === 'READY_FOR_PICKUP' && existing.preparationStatus !== 'READY_FOR_PICKUP') {
        const now = new Date();
        existing.preparationStatus = 'READY_FOR_PICKUP';
        existing.packingReadyAt = now;
        await existing.save();
        await this.predictiveDispatch?.logDeliveryEvent({
          deliveryId: existing.id,
          orderId: existing.orderId,
          suborderId: existing.suborderId,
          partnerId: existing.assignedPartnerId,
          eventType: 'SELLER_MARKED_READY_FOR_PICKUP',
          actorId: existing.vendorId,
          actorRole: UserRole.VENDOR,
          note: 'Seller marked package READY_FOR_PICKUP',
        });
        if (existing.assignedPartnerId) {
          const partner = await this.partnerModel.findById(existing.assignedPartnerId).lean().catch(() => null);
          if (partner?.userId) {
            await this.publishOrFallbackEvent(DomainEventName.DELIVERY_PICKUP_READY, {
              deliveryId: existing.id,
              orderId: existing.orderId,
              suborderId: existing.suborderId,
              vendorId: existing.vendorId,
              sellerName: existing.sellerName,
              pickupAddress: existing.pickupAddress,
              partnerId: existing.assignedPartnerId,
              userId: partner.userId,
              readyAt: now.toISOString(),
            });
          }
        }
      }
      return { job: existing };
    }

    const secret = this.getOtpSecret();
    const deliveryOtp = issueDeliveryOtp(dto.suborderId, secret);
    const pickupOtp = CryptoSecurityUtil.generateNumericOtp(6);
    const pickupOtpHash = CryptoSecurityUtil.hmacHash(`pickup:${dto.suborderId}:${pickupOtp}`, secret);

    let pickupLat = dto.pickupLat;
    let pickupLng = dto.pickupLng;
    let pickupAddress = dto.pickupAddress || null;
    let sellerName = dto.sellerName || null;
    if (this.warehouseModel && dto.vendorId) {
      const wh = await this.warehouseModel
        .findOne({ $or: [{ vendorId: dto.vendorId }, { sellerId: dto.vendorId }], isPrimary: true })
        .lean()
        .catch(() => null);
      if (wh) {
        if (typeof wh.lat === 'number' && typeof wh.lng === 'number') {
          pickupLat = wh.lat;
          pickupLng = wh.lng;
        }
        if (!pickupAddress) {
          pickupAddress = `${wh.warehouseName}, ${wh.address}, ${wh.city}`;
        }
        if (!sellerName) sellerName = wh.warehouseName;
      }
    }

    if ((!pickupAddress || !sellerName || (pickupLat === 27.7172 && pickupLng === 85.324)) && this.jobModel.db) {
      const storeQuery = Types.ObjectId.isValid(dto.storeId)
        ? { $or: [{ _id: new Types.ObjectId(dto.storeId) }, { vendorId: dto.vendorId }] }
        : { vendorId: dto.vendorId };
      const store = await this.jobModel.db
        .collection('vendor_stores')
        .findOne(storeQuery)
        .catch(() => null);
      if (store) {
        if (typeof store.latitude === 'number' && typeof store.longitude === 'number') {
          pickupLat = store.latitude;
          pickupLng = store.longitude;
        }
        if (!sellerName && typeof store.shopName === 'string') {
          sellerName = store.shopName;
        }
        if (!pickupAddress) {
          pickupAddress = [store.shopName, store.street, store.municipality, store.district]
            .filter((part) => typeof part === 'string' && part.trim().length > 0)
            .join(', ');
        }
      }
    }

    const resolvedPickupAddress = pickupAddress || sellerName || `Store ${dto.storeId.slice(-6)}`;
    const resolvedDropAddress = dto.dropAddress || 'Customer Delivery Address';

    const route = this.routeOptimizer
      ? await this.routeOptimizer
          .computeRoute(
            { lat: pickupLat, lng: pickupLng },
            { lat: dto.dropLat, lng: dto.dropLng },
          )
          .catch(() => null)
      : null;

    const now = new Date();
    const opsCfg = this.predictiveDispatch ? await this.predictiveDispatch.getOpsConfig().catch(() => null) : null;
    const maxAssignmentMinutes = Math.max(1, opsCfg?.maxAssignmentMinutes ?? 15);
    const packingEst = this.predictiveDispatch
      ? await this.predictiveDispatch.resolvePackingEstimate(dto.vendorId, {
          customMinutes: dto.packingDurationMin,
          categorySlug: dto.categorySlug,
          productIds: dto.productIds,
          now,
        })
      : {
          packingDurationMin: typeof dto.packingDurationMin === 'number' ? dto.packingDurationMin : 15,
          packingReadyAt: new Date(
            now.getTime() + (typeof dto.packingDurationMin === 'number' ? dto.packingDurationMin : 15) * 60_000,
          ),
        };
    const isAlreadyReady = dto.preparationStatus === 'READY_FOR_PICKUP';
    const effectivePackingReadyAt = isAlreadyReady ? now : packingEst.packingReadyAt;
    const resolvedCustomerId =
      dto.customerId ||
      (this.predictiveDispatch ? await this.predictiveDispatch.resolveOrderCustomerId(dto.orderId) : null);

    const packageWeightKg = dto.packageWeightKg ?? 1;
    const isHeavyOrBulk = Boolean(dto.isHeavyOrBulk || packageWeightKg > 25);

    const job = await this.jobModel.create({
      ...dto,
      customerId: resolvedCustomerId,
      pickupLat,
      pickupLng,
      pickupAddress: resolvedPickupAddress,
      dropAddress: resolvedDropAddress,
      sellerName: sellerName || 'Shopixo Seller Hub',
      distanceKm: route?.distanceKm ?? dto.distanceKm,
      estimatedDurationMin: route?.durationMin ?? Math.max(10, Math.round((dto.distanceKm || 2) * 4)),
      routePolyline: route?.polyline ?? null,
      routeProvider: route?.provider ?? 'HAVERSINE',
      packageWeightKg,
      isHeavyOrBulk,
      taskKind: 'FORWARD',
      dispatchUniqueKey: `FORWARD:${dto.suborderId}`,
      codAmountToCollect: dto.codAmountToCollect ?? '0.00',
      packingDurationMin: isAlreadyReady ? 0 : packingEst.packingDurationMin,
      packingReadyAt: effectivePackingReadyAt,
      preparationStatus: dto.preparationStatus || 'PACKING',
      assignmentDeadlineAt: new Date(now.getTime() + maxAssignmentMinutes * 60_000),
      handoverStatus: 'PENDING',
      status: DeliveryStatus.SEARCHING_PARTNER,
      ...deliveryOtp.fields,
      pickupOtpHash,
      pickupOtpCode: pickupOtp,
      pickupOtpVerifiedBySeller: false,
      statusHistory: [
        {
          from: null,
          to: DeliveryStatus.SEARCHING_PARTNER,
          actorId: 'SYSTEM',
          at: now.toISOString(),
        },
      ],
    });

    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      eventType: 'DELIVERY_JOB_CREATED',
      toStatus: DeliveryStatus.SEARCHING_PARTNER,
      actorId: dto.vendorId,
      actorRole: UserRole.VENDOR,
      metadata: {
        packingDurationMin: job.packingDurationMin,
        packingReadyAt: job.packingReadyAt?.toISOString(),
        assignmentDeadlineAt: job.assignmentDeadlineAt?.toISOString(),
      },
    });

    await this.offerToNextPartner(job);

    return { job };
  }

  async cancelJobForNoPartnerTimeout(job: DeliveryJobDocument): Promise<DeliveryJobDocument> {
    if (
      job.assignedPartnerId ||
      job.status === DeliveryStatus.CANCELLED ||
      job.status === DeliveryStatus.DELIVERED ||
      job.status === DeliveryStatus.RETURN_DELIVERED
    ) {
      return job;
    }

    const now = new Date();
    const prevStatus = job.status;
    const prevOfferedPartner = job.offeredPartnerId;
    if (prevOfferedPartner) {
      await this.predictiveDispatch?.markOfferStatus(job.id, prevOfferedPartner, 'CANCELLED');
      await this.predictiveDispatch?.releasePartnerOfferSlot(prevOfferedPartner, job.id);
    }

    job.offeredPartnerId = null;
    job.offerExpiresAt = null;
    job.status = DeliveryStatus.CANCELLED;
    job.statusHistory.push({
      from: prevStatus,
      to: DeliveryStatus.CANCELLED,
      actorId: 'DISPATCH_TIMEOUT_WATCHDOG',
      note: 'NO_DELIVERY_PARTNER_AVAILABLE_15M_TIMEOUT',
      at: now.toISOString(),
    });
    await job.save();

    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: prevOfferedPartner,
      eventType: 'ORDER_NO_PARTNER_CANCELLED',
      fromStatus: prevStatus,
      toStatus: DeliveryStatus.CANCELLED,
      actorId: 'SYSTEM',
      actorRole: 'SYSTEM',
      note: 'Cancelled automatically: no delivery partner accepted within maximum assignment window',
    });

    const customerId =
      job.customerId ||
      (this.predictiveDispatch ? await this.predictiveDispatch.resolveOrderCustomerId(job.orderId) : null);

    await this.publishOrFallbackEvent(DomainEventName.ORDER_NO_PARTNER_CANCELLED, {
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      customerId,
      userId: customerId,
      sellerName: job.sellerName,
      reason: 'NO_DELIVERY_PARTNER_AVAILABLE',
      cancelledAt: now.toISOString(),
    });

    return job;
  }

  async offerToNextPartner(job: DeliveryJobDocument): Promise<DeliveryJobDocument> {
    if (
      job.assignedPartnerId ||
      job.status === DeliveryStatus.CANCELLED ||
      job.status === DeliveryStatus.DELIVERED ||
      job.status === DeliveryStatus.RETURN_DELIVERED
    ) {
      return job;
    }

    if (job.assignmentDeadlineAt && new Date(job.assignmentDeadlineAt).getTime() <= Date.now()) {
      return this.cancelJobForNoPartnerTimeout(job);
    }

    const opsCfg = this.predictiveDispatch ? await this.predictiveDispatch.getOpsConfig().catch(() => null) : null;
    const searchRadiusKm = opsCfg?.assignmentRadiusKm ?? this.getConfigNumber('DISPATCH_SEARCH_RADIUS_KM', 8);
    const offerTimeoutSec =
      opsCfg?.offerCountdownSeconds ?? this.getConfigNumber('DISPATCH_OFFER_TIMEOUT_SEC', 45);
    const maxConcurrent = Math.max(1, opsCfg?.maxConcurrentDeliveriesPerPartner ?? 1);

    let candidateIds: string[] = [];
    try {
      const nearby = await this.redis.findNearbyGeoMembers(
        this.GEO_KEY,
        job.pickupLng,
        job.pickupLat,
        searchRadiusKm,
      );
      candidateIds = nearby.map((m) => m.memberId);
    } catch {
      candidateIds = [];
    }

    const buildFilter = (geoIds: string[]) => {
      const filter: Record<string, unknown> = {
        status: { $in: [DeliveryPartnerStatus.APPROVED, DeliveryPartnerStatus.ACTIVE] },
        isOnline: true,
        dutyStatus: DeliveryDutyStatus.ONLINE,
        securityDepositStatus: { $nin: ['PENDING', 'PARTIALLY_PAID'] },
        currentOfferedDeliveryId: null,
        activeForwardDeliveryId: null,
        _id: { $nin: job.rejectedPartnerIds },
        $expr: { $lt: ['$activeDeliveriesCount', maxConcurrent] },
      };
      if (job.isHeavyOrBulk || (job.packageWeightKg ?? 0) > 25) {
        filter.vehicleType = { $in: ['THREE_WHEELER', 'FOUR_WHEELER', 'VAN'] };
      }
      if (job.zoneId) {
        filter.$or = [{ assignedZoneId: job.zoneId }, { assignedZoneId: null }];
      }
      if (geoIds.length > 0) {
        filter._id = { $in: geoIds, $nin: job.rejectedPartnerIds };
      }
      return filter;
    };

    const pickFallbackCandidate = (list: DeliveryPartnerDocument[]) =>
      list.find((p) => {
        const caps = getVehicleCapabilities(p.vehicleType);
        const maxKm = Math.max(p.maxDistanceKm || caps.defaultMaxDistanceKm, caps.defaultMaxDistanceKm);
        const maxKg = Math.max(p.vehicleCapacityKg || caps.defaultMaxWeightKg, caps.defaultMaxWeightKg);
        if ((job.distanceKm || 0) > maxKm) return false;
        if ((job.packageWeightKg || 0) > maxKg) return false;
        return true;
      });

    let candidates = await this.partnerModel
      .find(buildFilter(candidateIds))
      .sort({ activeDeliveriesCount: 1, acceptanceRatePct: -1 })
      .limit(25);

    if (candidates.length === 0 && candidateIds.length > 0) {
      // Query online partners whose Mongo GPS is within radius (Redis geo might not be populated yet in dev)
      candidates = await this.partnerModel
        .find(buildFilter([]))
        .sort({ activeDeliveriesCount: 1, acceptanceRatePct: -1 })
        .limit(25);
    }

    let chosenCandidate: DeliveryPartnerDocument | undefined;
    let chosenTravelMinutes: number | null = null;
    let chosenEstimatedArrivalAt: Date | null = null;
    let chosenDistanceToSellerKm: number | null = null;
    let chosenScore: number | null = null;
    let chosenBreakdown: Record<string, number> | null = null;

    if (this.predictiveDispatch) {
      const scoredList = await this.predictiveDispatch.scoreCandidatesForJob(job, candidates);
      for (const entry of scoredList) {
        const claimed = await this.predictiveDispatch.claimPartnerOfferSlot(
          String(entry.partner._id),
          job.id,
          maxConcurrent,
        );
        if (!claimed) continue;
        chosenCandidate = entry.partner;
        chosenTravelMinutes = entry.travelMinutes;
        chosenEstimatedArrivalAt = entry.estimatedArrivalAt;
        chosenDistanceToSellerKm = entry.distanceToSellerKm;
        chosenScore = entry.score;
        chosenBreakdown = {
          ...entry.scoreBreakdown,
          arrivalDiffMinutes: entry.arrivalDiffMinutes,
          remainingPackingMinutes: entry.remainingPackingMinutes,
        };
        break;
      }
    } else {
      chosenCandidate = pickFallbackCandidate(candidates);
    }

    if (!chosenCandidate) {
      job.status = DeliveryStatus.SEARCHING_PARTNER;
      job.offeredPartnerId = null;
      await job.save();
      return job;
    }

    const offerExpiresAt = new Date(Date.now() + offerTimeoutSec * 1000);
    job.offeredPartnerId = chosenCandidate.id;
    job.offerExpiresAt = offerExpiresAt;
    job.status = DeliveryStatus.ASSIGNMENT_OFFERED;
    if (chosenTravelMinutes !== null) job.partnerTravelMinutes = chosenTravelMinutes;
    if (chosenEstimatedArrivalAt) job.partnerEstimatedArrivalAt = chosenEstimatedArrivalAt;
    if (chosenScore !== null) job.selectionScore = chosenScore;
    if (chosenBreakdown) job.selectionBreakdown = chosenBreakdown;
    job.statusHistory.push({
      from: DeliveryStatus.SEARCHING_PARTNER,
      to: DeliveryStatus.ASSIGNMENT_OFFERED,
      actorId: 'DISPATCH_ENGINE',
      note: `Predictively offered to partner ${chosenCandidate.id}${chosenScore !== null ? ` (score ${chosenScore})` : ''}`,
      at: new Date().toISOString(),
    });
    await job.save();

    if (this.predictiveDispatch && chosenEstimatedArrivalAt && chosenTravelMinutes !== null) {
      await this.predictiveDispatch.recordOfferCreated({
        job,
        expiresAt: offerExpiresAt,
        scored: {
          partner: chosenCandidate,
          travelMinutes: chosenTravelMinutes,
          distanceToSellerKm: chosenDistanceToSellerKm ?? 0,
          estimatedArrivalAt: chosenEstimatedArrivalAt,
          remainingPackingMinutes: Number(chosenBreakdown?.remainingPackingMinutes ?? 0),
          arrivalDiffMinutes: Number(chosenBreakdown?.arrivalDiffMinutes ?? 0),
          score: chosenScore ?? 0,
          scoreBreakdown: {
            arrivalMatchScore: Number(chosenBreakdown?.arrivalMatchScore ?? 0),
            travelTimeScore: Number(chosenBreakdown?.travelTimeScore ?? 0),
            freshnessScore: Number(chosenBreakdown?.freshnessScore ?? 0),
            reliabilityScore: Number(chosenBreakdown?.reliabilityScore ?? 0),
            workloadScore: Number(chosenBreakdown?.workloadScore ?? 0),
          },
        },
      });
      await this.predictiveDispatch.logDeliveryEvent({
        deliveryId: job.id,
        orderId: job.orderId,
        suborderId: job.suborderId,
        partnerId: chosenCandidate.id,
        eventType: 'DELIVERY_OFFER_SENT',
        fromStatus: DeliveryStatus.SEARCHING_PARTNER,
        toStatus: DeliveryStatus.ASSIGNMENT_OFFERED,
        actorId: 'DISPATCH_ENGINE',
        actorRole: 'SYSTEM',
        metadata: {
          score: chosenScore,
          travelMinutes: chosenTravelMinutes,
          estimatedArrivalAt: chosenEstimatedArrivalAt.toISOString(),
          packingReadyAt: job.packingReadyAt?.toISOString() ?? null,
        },
      });
    }

    const estEarning = this.estimatePartnerEarning(job.distanceKm);
    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED, {
      _id: job.id,
      id: job.id,
      deliveryId: job.id,
      deliveryNumber: `DLV-${job.id.slice(-6).toUpperCase()}`,
      orderId: job.orderId,
      suborderId: job.suborderId,
      jobType: job.jobType || 'FORWARD',
      taskKind: job.taskKind || job.jobType || 'FORWARD',
      status: job.status,
      offeredPartnerId: chosenCandidate.id,
      userId: chosenCandidate.userId,
      distanceKm: job.distanceKm,
      distanceToSellerKm: chosenDistanceToSellerKm,
      estimatedDurationMin: job.estimatedDurationMin,
      travelMinutesToSeller: chosenTravelMinutes,
      partnerTravelMinutes: chosenTravelMinutes,
      partnerEstimatedArrivalAt: chosenEstimatedArrivalAt?.toISOString() ?? null,
      packingDurationMin: job.packingDurationMin ?? 15,
      packingReadyAt: job.packingReadyAt ? new Date(job.packingReadyAt).toISOString() : null,
      preparationStatus: job.preparationStatus || 'PACKING',
      selectionScore: chosenScore,
      offerTimeoutSec,
      assignmentDeadlineAt: job.assignmentDeadlineAt
        ? new Date(job.assignmentDeadlineAt).toISOString()
        : null,
      payoutAmount: estEarning,
      estimatedEarning: estEarning,
      codAmountToCollect: Number(job.codAmountToCollect || 0),
      pickupLat: job.pickupLat,
      pickupLng: job.pickupLng,
      dropLat: job.dropLat,
      dropLng: job.dropLng,
      sellerName: job.sellerName || 'Shopixo Seller',
      customerName: job.customerName || 'Customer',
      pickupAddress: job.pickupAddress || 'Seller Pickup Point',
      dropAddress: job.dropAddress || 'Customer Delivery Address',
      offerExpiresAt: job.offerExpiresAt.toISOString(),
    });

    return job;
  }

  async acceptAssignment(userId: string, deliveryId: string) {
    const partner = await this.partnerModel.findOne({ userId });
    if (partner?.status === DeliveryPartnerStatus.REJECTED) {
      throw new ForbiddenException({
        message:
          partner.rejectionReason ||
          'Your delivery rider application has been rejected and cannot accept deliveries.',
        errorCode: 'PARTNER_APPLICATION_REJECTED',
      });
    }
    if (
      !partner ||
      (partner.status !== DeliveryPartnerStatus.APPROVED &&
        partner.status !== DeliveryPartnerStatus.ACTIVE)
    ) {
      throw new ForbiddenException('Only approved delivery partners can accept assignments');
    }
    if (
      partner.securityDepositStatus === 'PENDING' ||
      partner.securityDepositStatus === 'PARTIALLY_PAID'
    ) {
      throw new ForbiddenException({
        message: 'Complete your security deposit before accepting deliveries',
        errorCode: 'SECURITY_DEPOSIT_PENDING',
      });
    }

    const opsCfg = this.predictiveDispatch ? await this.predictiveDispatch.getOpsConfig().catch(() => null) : null;
    const maxConc = Math.max(1, opsCfg?.maxConcurrentDeliveriesPerPartner ?? 1);
    if ((partner.activeDeliveriesCount || 0) >= maxConc || (partner.activeForwardDeliveryId && partner.activeForwardDeliveryId !== deliveryId)) {
      throw new ConflictException({
        message: 'You already have an active delivery in progress. Complete it before accepting another offer.',
        errorCode: 'PARTNER_ALREADY_ON_DELIVERY',
      });
    }

    return this.redis.withDistributedLock(`dispatch:accept:${deliveryId}`, 5000, async () => {
      const existing = await this.jobModel.findById(deliveryId).lean();
      if (!existing) {
        throw new NotFoundException('Delivery job not found');
      }
      if (
        existing.offeredPartnerId === partner.id &&
        existing.offerExpiresAt &&
        new Date(existing.offerExpiresAt).getTime() < Date.now()
      ) {
        await this.predictiveDispatch?.markOfferStatus(deliveryId, partner.id, 'EXPIRED');
        await this.predictiveDispatch?.releasePartnerOfferSlot(partner.id, deliveryId);
        throw new ConflictException({
          message: 'This delivery offer has expired',
          errorCode: 'OFFER_EXPIRED',
        });
      }
      const targetStatus =
        existing?.jobType === 'REVERSE'
          ? DeliveryStatus.RETURN_PICKUP_ASSIGNED
          : DeliveryStatus.ASSIGNED;

      const job = await this.jobModel.findOneAndUpdate(
        {
          _id: deliveryId,
          $or: [
            {
              offeredPartnerId: partner.id,
              status: { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] },
            },
            {
              assignedPartnerId: null,
              status: { $in: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CREATED] },
              rejectedPartnerIds: { $ne: partner.id },
            },
          ],
        },
        {
          $set: {
            status: targetStatus,
            assignedPartnerId: partner.id,
            offeredPartnerId: partner.id,
            assignedAt: new Date(),
          },
          $push: {
            statusHistory: {
              from: existing?.status || DeliveryStatus.ASSIGNMENT_OFFERED,
              to: targetStatus,
              actorId: partner.id,
              at: new Date().toISOString(),
            },
          },
        },
        { new: true },
      );

      if (!job) {
        throw new ConflictException({
          message: 'Delivery offer expired, already claimed, or not offered to you',
          errorCode: 'ASSIGNMENT_UNAVAILABLE',
        });
      }

      await this.ensurePickupOtpOnJob(job);

      if (this.routeOptimizer && partner.lastLat != null && partner.lastLng != null) {
        const [pickupLeg, fullRoute] = await Promise.all([
          this.routeOptimizer
            .computeRoute(
              { lat: partner.lastLat, lng: partner.lastLng },
              { lat: job.pickupLat, lng: job.pickupLng },
            )
            .catch(() => null),
          this.routeOptimizer
            .computeRoute(
              { lat: partner.lastLat, lng: partner.lastLng },
              { lat: job.dropLat, lng: job.dropLng },
              [{ lat: job.pickupLat, lng: job.pickupLng }],
            )
            .catch(() => null),
        ]);
        if (pickupLeg) {
          job.partnerTravelMinutes = pickupLeg.durationMin;
          job.partnerEstimatedArrivalAt = new Date(Date.now() + pickupLeg.durationMin * 60_000);
        }
        if (fullRoute) {
          job.routePolyline = fullRoute.polyline;
          job.estimatedDurationMin = fullRoute.durationMin;
          job.routeProvider = fullRoute.provider;
        }
        await job.save();
      }

      await this.partnerModel.updateOne(
        { _id: partner.id },
        {
          $inc: { activeDeliveriesCount: 1 },
          $set: {
            dutyStatus: DeliveryDutyStatus.ORDER_ASSIGNED,
            currentOfferedDeliveryId: null,
            ...(job.jobType !== 'REVERSE' ? { activeForwardDeliveryId: job.id } : {}),
          },
        },
      );

      await this.predictiveDispatch?.markOfferStatus(job.id, partner.id, 'ACCEPTED');
      await this.predictiveDispatch?.logDeliveryEvent({
        deliveryId: job.id,
        orderId: job.orderId,
        suborderId: job.suborderId,
        partnerId: partner.id,
        eventType: 'DELIVERY_OFFER_ACCEPTED',
        fromStatus: existing?.status || DeliveryStatus.ASSIGNMENT_OFFERED,
        toStatus: targetStatus,
        actorId: userId,
        actorRole: UserRole.DELIVERY_PARTNER,
        metadata: {
          partnerTravelMinutes: job.partnerTravelMinutes ?? null,
          partnerEstimatedArrivalAt: job.partnerEstimatedArrivalAt?.toISOString() ?? null,
        },
      });

      await this.publishOrFallbackEvent(DomainEventName.DELIVERY_PARTNER_ASSIGNED, {
        deliveryId: job.id,
        jobType: job.jobType || 'FORWARD',
        returnRequestId: job.returnRequestId ?? null,
        orderId: job.orderId,
        suborderId: job.suborderId,
        vendorId: job.vendorId,
        deliveryPartnerId: partner.id,
        partnerId: partner.id,
        userId: partner.userId,
        partnerName: partner.fullName,
        partnerPhone: partner.phone,
        vehicleType: partner.vehicleType,
        partnerTravelMinutes: job.partnerTravelMinutes ?? null,
        partnerEstimatedArrivalAt: job.partnerEstimatedArrivalAt
          ? new Date(job.partnerEstimatedArrivalAt).toISOString()
          : null,
        packingReadyAt: job.packingReadyAt ? new Date(job.packingReadyAt).toISOString() : null,
      });

      return job;
    });
  }

  async rejectAssignment(userId: string, deliveryId: string) {
    const partner = await this.partnerModel.findOne({ userId });
    if (!partner) throw new NotFoundException('Partner not found');

    const job = await this.jobModel.findById(deliveryId);
    if (!job || job.offeredPartnerId !== partner.id) {
      throw new NotFoundException('No active offer for this partner');
    }

    await this.predictiveDispatch?.markOfferStatus(deliveryId, partner.id, 'REJECTED');
    await this.predictiveDispatch?.releasePartnerOfferSlot(partner.id, deliveryId);
    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: partner.id,
      eventType: 'DELIVERY_OFFER_REJECTED',
      fromStatus: job.status,
      toStatus: DeliveryStatus.SEARCHING_PARTNER,
      actorId: userId,
      actorRole: UserRole.DELIVERY_PARTNER,
    });

    if (!job.rejectedPartnerIds.includes(partner.id)) {
      job.rejectedPartnerIds.push(partner.id);
    }
    job.offeredPartnerId = null;
    job.offerExpiresAt = null;
    job.status = DeliveryStatus.SEARCHING_PARTNER;
    await job.save();
    return this.offerToNextPartner(job);
  }

  async transitionDeliveryStatus(
    user: RequestUserContext,
    deliveryId: string,
    targetStatus: DeliveryStatus,
  ) {
    if (targetStatus === DeliveryStatus.DELIVERED) {
      throw new BadRequestException({
        message: 'Delivery cannot be marked DELIVERED without OTP verification endpoint',
        errorCode: 'OTP_VERIFICATION_REQUIRED',
      });
    }

    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');

    if (user.role === UserRole.DELIVERY_PARTNER) {
      const partner = await this.partnerModel.findOne({ userId: user.userId });
      if (!partner || job.assignedPartnerId !== partner.id) {
        throw new ForbiddenException('You are not assigned to this delivery');
      }
      if (
        job.jobType !== 'REVERSE' &&
        (targetStatus === DeliveryStatus.PICKED_UP ||
          targetStatus === DeliveryStatus.OUT_FOR_DELIVERY) &&
        !job.pickupOtpVerifiedBySeller
      ) {
        throw new BadRequestException({
          message:
            'Show your 6-digit Pickup OTP to the Seller at handover. This order automatically becomes Out for Delivery once the Seller verifies your OTP.',
          errorCode: 'PICKUP_OTP_REQUIRED',
        });
      }
    }

    const allowed = DELIVERY_TRANSITIONS[job.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new ConflictException(`Invalid transition ${job.status} -> ${targetStatus}`);
    }

    const prev = job.status;
    job.status = targetStatus;
    const now = new Date();
    if (targetStatus === DeliveryStatus.ARRIVING_AT_PICKUP) {
      await this.ensurePickupOtpOnJob(job, false);
    } else if (targetStatus === DeliveryStatus.REACHED_PICKUP) {
      job.arrivedAtPickupAt = now;
      if (!job.packingReadyAt || now.getTime() <= new Date(job.packingReadyAt).getTime()) {
        job.waitingAtSellerStartedAt = now;
      } else if (!job.waitingAtSellerStartedAt) {
        job.waitingAtSellerStartedAt = now;
      }
      await this.ensurePickupOtpOnJob(job, false);
    } else if (
      targetStatus === DeliveryStatus.PICKED_UP ||
      targetStatus === DeliveryStatus.RETURN_PICKED_UP
    ) {
      job.pickedUpAt = now;
      if (job.arrivedAtPickupAt) {
        job.pickupWaitMinutes = Math.max(
          0,
          Math.round((now.getTime() - job.arrivedAtPickupAt.getTime()) / 60_000),
        );
      }
      if (job.waitingAtSellerStartedAt) {
        job.waitingAtSellerMinutes = Math.max(
          0,
          Math.round((now.getTime() - new Date(job.waitingAtSellerStartedAt).getTime()) / 60_000),
        );
      }
      if (job.assignedPartnerId) {
        await this.partnerModel.updateOne(
          { _id: job.assignedPartnerId },
          { $set: { dutyStatus: DeliveryDutyStatus.DELIVERING } },
        );
      }
      await this.publishOrFallbackEvent(DomainEventName.DELIVERY_PICKED_UP, {
        deliveryId: job.id,
        jobType: job.jobType || 'FORWARD',
        replacementRequestId: job.replacementRequestId ?? null,
        returnRequestId: job.returnRequestId ?? null,
        orderId: job.orderId,
        suborderId: job.suborderId,
        deliveryPartnerId: job.assignedPartnerId,
      });
    } else if (targetStatus === DeliveryStatus.OUT_FOR_DELIVERY) {
      await this.publishOrFallbackEvent(DomainEventName.ORDER_OUT_FOR_DELIVERY, {
        deliveryId: job.id,
        orderId: job.orderId,
        suborderId: job.suborderId,
        deliveryPartnerId: job.assignedPartnerId,
        deliveryOtp: await this.getCustomerDeliveryOtp(job),
      });
    } else if (targetStatus === DeliveryStatus.REACHED_CUSTOMER) {
      job.arrivedAtCustomerAt = now;
      job.handoverStatus = 'AWAITING_CUSTOMER_CONFIRMATION';
    }

    job.statusHistory.push({
      from: prev,
      to: targetStatus,
      actorId: user.userId,
      at: now.toISOString(),
    });
    await job.save();
    if (targetStatus === DeliveryStatus.REACHED_CUSTOMER) {
      await this.predictiveDispatch?.ensureHandoverRecord(job, job.customerId);
    }
    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: `STATUS_${targetStatus}`,
      fromStatus: prev,
      toStatus: targetStatus,
      actorId: user.userId,
      actorRole: user.role,
    });
    return job;
  }

  async completeWithOtp(user: RequestUserContext, deliveryId: string, dto: CompleteDeliveryOtpDto) {
    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');

    let completedPartner: DeliveryPartnerDocument | null = null;
    if (dto.adminExceptionOverride) {
      if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.DELIVERY_OPS_ADMIN) {
        throw new ForbiddenException('Only Ops/Superadmin can execute OTP exception override');
      }
      if (!dto.exceptionReason?.trim()) {
        throw new BadRequestException('Exception override requires an audited reason');
      }
      if (job.assignedPartnerId) {
        completedPartner = await this.partnerModel.findById(job.assignedPartnerId);
      }
    } else {
      const partner = await this.partnerModel.findOne({ userId: user.userId });
      if (!partner || job.assignedPartnerId !== partner.id) {
        throw new ForbiddenException('Only the assigned delivery partner can complete delivery');
      }
      completedPartner = partner;
      const secret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
      const ok = CryptoSecurityUtil.verifyHmacHash(
        `${job.suborderId}:${dto.otp}`,
        secret,
        job.deliveryOtpHash,
      );
      if (!ok) {
        throw new BadRequestException({
          message: 'Invalid delivery completion OTP',
          errorCode: 'INVALID_DELIVERY_OTP',
        });
      }
    }

    const codExpected = Number(job.codAmountToCollect || 0);
    if (codExpected > 0 && dto.codCollectedAmount !== undefined) {
      job.codCollectedAmount = Number(dto.codCollectedAmount).toFixed(2);
      job.codCollectionMethod = dto.codCollectionMethod || 'CASH';
    } else if (codExpected > 0) {
      job.codCollectedAmount = codExpected.toFixed(2);
      job.codCollectionMethod = dto.codCollectionMethod || 'CASH';
    }

    const prev = job.status;
    const finalStatus =
      job.jobType === 'REVERSE' ? DeliveryStatus.RETURN_DELIVERED : DeliveryStatus.DELIVERED;
    const now = new Date();
    job.status = finalStatus;
    job.completedAt = now;
    if (job.jobType !== 'REVERSE') {
      const opsCfg = this.predictiveDispatch ? await this.predictiveDispatch.getOpsConfig().catch(() => null) : null;
      const handoverMinutes = Math.max(5, opsCfg?.customerHandoverWindowMinutes ?? 60 * 24);
      if (job.handoverStatus !== 'CUSTOMER_CONFIRMED_RECEIVED') {
        job.handoverStatus = 'AWAITING_CUSTOMER_CONFIRMATION';
      }
      if (!job.handoverWindowExpiresAt) {
        job.handoverWindowExpiresAt = new Date(now.getTime() + handoverMinutes * 60_000);
      }
    }
    if (dto.deliveryProofUrl) job.deliveryProofUrl = dto.deliveryProofUrl;
    if (dto.gpsLat !== undefined && dto.gpsLng !== undefined) {
      job.gpsAtDelivery = { lat: dto.gpsLat, lng: dto.gpsLng };
    }
    job.statusHistory.push({
      from: prev,
      to: finalStatus,
      actorId: user.userId,
      note: dto.adminExceptionOverride
        ? `EXCEPTION_OVERRIDE: ${dto.exceptionReason}`
        : 'OTP_VERIFIED',
      at: now.toISOString(),
    });
    await job.save();

    if (job.jobType !== 'REVERSE') {
      await this.predictiveDispatch?.ensureHandoverRecord(job, job.customerId);
    }

    if (job.assignedPartnerId) {
      const nextActiveCount = Math.max(0, (completedPartner?.activeDeliveriesCount ?? 1) - 1);
      const nextDutyStatus =
        nextActiveCount <= 0
          ? completedPartner?.isOnline
            ? DeliveryDutyStatus.ONLINE
            : DeliveryDutyStatus.OFFLINE
          : undefined;
      await this.partnerModel.updateOne(
        { _id: job.assignedPartnerId },
        {
          ...(completedPartner && completedPartner.activeDeliveriesCount > 0
            ? { $inc: { activeDeliveriesCount: -1, completedDeliveriesCount: 1, onTimeDeliveriesCount: 1 } }
            : { $inc: { completedDeliveriesCount: 1, onTimeDeliveriesCount: 1 } }),
          $set: {
            ...(nextDutyStatus ? { dutyStatus: nextDutyStatus } : {}),
            ...(completedPartner?.activeForwardDeliveryId === job.id || job.jobType !== 'REVERSE'
              ? { activeForwardDeliveryId: null }
              : {}),
            ...(completedPartner?.currentOfferedDeliveryId === job.id
              ? { currentOfferedDeliveryId: null }
              : {}),
          },
        },
      );
    }

    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: 'DELIVERY_COMPLETED',
      fromStatus: prev,
      toStatus: finalStatus,
      actorId: user.userId,
      actorRole: user.role,
    });

    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_COMPLETED, {
      deliveryId: job.id,
      jobType: job.jobType || 'FORWARD',
      taskKind: job.taskKind || job.jobType || 'FORWARD',
      returnRequestId: job.returnRequestId ?? null,
      replacementRequestId: job.replacementRequestId ?? null,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      deliveryPartnerId: job.assignedPartnerId,
      userId: completedPartner?.userId ?? null,
      vehicleType: completedPartner?.vehicleType ?? null,
      zone: job.zoneName ?? job.zoneId ?? null,
      packageWeightKg: job.packageWeightKg ?? 1,
      isPriority: Boolean(job.isPriority),
      waitingMinutes: job.pickupWaitMinutes ?? 0,
      partnerRating: completedPartner?.customerRating ?? 5,
      distanceKm: job.distanceKm,
      completedAt: job.completedAt.toISOString(),
      codCollectedAmount: job.codCollectedAmount || job.codAmountToCollect,
    });

    return job;
  }

  async verifySellerPickupOtp(
    user: RequestUserContext,
    suborderIdOrDeliveryId: string,
    dto: VerifySellerPickupOtpDto,
  ) {
    if (!user.vendorId) {
      throw new ForbiddenException('Seller identity required to verify pickup handover OTP');
    }

    const normalizedRef = String(suborderIdOrDeliveryId || '').trim();
    const lookupOr: Record<string, unknown>[] = [{ suborderId: normalizedRef }];
    if (Types.ObjectId.isValid(normalizedRef)) {
      lookupOr.push({ _id: new Types.ObjectId(normalizedRef) });
    }

    const job = await this.jobModel.findOne({
      $or: lookupOr,
      vendorId: user.vendorId,
      jobType: { $ne: 'REVERSE' },
    });
    if (!job) {
      throw new NotFoundException('Forward delivery shipment not found for this seller order');
    }

    if (
      job.pickupOtpVerifiedBySeller ||
      [
        DeliveryStatus.OUT_FOR_DELIVERY,
        DeliveryStatus.IN_TRANSIT,
        DeliveryStatus.REACHED_CUSTOMER,
        DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
        DeliveryStatus.DELIVERED,
      ].includes(job.status)
    ) {
      throw new ConflictException('Pickup handover OTP has already been verified for this order');
    }

    if (!job.assignedPartnerId) {
      throw new BadRequestException({
        message: 'Waiting for a Delivery Partner to accept this order before pickup handover.',
        errorCode: 'DELIVERY_PARTNER_NOT_ASSIGNED',
      });
    }

    if (!job.pickupOtpHash) {
      throw new BadRequestException({
        message:
          'Pickup OTP is not active yet. Ask the Delivery Partner to tap Reached Seller Pickup Location first.',
        errorCode: 'PICKUP_OTP_NOT_READY',
      });
    }

    const secret = this.getOtpSecret();
    const submittedOtp = String(dto.otp || '').trim();
    const validOtp = CryptoSecurityUtil.verifyHmacHash(
      `pickup:${job.suborderId}:${submittedOtp}`,
      secret,
      job.pickupOtpHash,
    );
    if (!validOtp) {
      throw new BadRequestException({
        message:
          'Incorrect 6-digit Pickup OTP. Please ask the Delivery Partner to read out the OTP from their app.',
        errorCode: 'INVALID_PICKUP_OTP',
      });
    }

    const now = new Date();
    const prev = job.status;
    if (!job.arrivedAtPickupAt) {
      job.arrivedAtPickupAt = now;
    }
    job.pickedUpAt = now;
    job.pickupOtpVerifiedBySeller = true;
    job.pickupOtpVerifiedAt = now;
    job.pickupOtpCode = null;
    job.preparationStatus = 'HANDED_OVER';
    job.status = DeliveryStatus.OUT_FOR_DELIVERY;
    job.pickupWaitMinutes = Math.max(
      0,
      Math.round((now.getTime() - job.arrivedAtPickupAt.getTime()) / 60_000),
    );
    if (job.waitingAtSellerStartedAt) {
      job.waitingAtSellerMinutes = Math.max(
        0,
        Math.round((now.getTime() - new Date(job.waitingAtSellerStartedAt).getTime()) / 60_000),
      );
    } else {
      job.waitingAtSellerMinutes = job.pickupWaitMinutes;
    }
    job.statusHistory.push({
      from: prev,
      to: DeliveryStatus.OUT_FOR_DELIVERY,
      actorId: user.userId,
      note: dto.note?.trim()
        ? `SELLER_PICKUP_OTP_VERIFIED: ${dto.note.trim()}`
        : 'SELLER_PICKUP_OTP_VERIFIED',
      at: now.toISOString(),
    });
    await job.save();
    await this.predictiveDispatch?.logDeliveryEvent({
      deliveryId: job.id,
      orderId: job.orderId,
      suborderId: job.suborderId,
      partnerId: job.assignedPartnerId,
      eventType: 'SELLER_PICKUP_OTP_VERIFIED',
      fromStatus: prev,
      toStatus: DeliveryStatus.OUT_FOR_DELIVERY,
      actorId: user.userId,
      actorRole: user.role,
      metadata: {
        pickupWaitMinutes: job.pickupWaitMinutes,
        waitingAtSellerMinutes: job.waitingAtSellerMinutes,
      },
    });

    const partner = await this.partnerModel.findByIdAndUpdate(
      job.assignedPartnerId,
      { $set: { dutyStatus: DeliveryDutyStatus.DELIVERING } },
      { new: true },
    );

    const eventPayload = {
      deliveryId: job.id,
      deliveryNumber: `DLV-${job.id.slice(-6).toUpperCase()}`,
      jobType: job.jobType || 'FORWARD',
      replacementRequestId: job.replacementRequestId ?? null,
      orderId: job.orderId,
      suborderId: job.suborderId,
      vendorId: job.vendorId,
      deliveryPartnerId: job.assignedPartnerId,
      partnerId: job.assignedPartnerId,
      userId: partner?.userId ?? null,
      status: DeliveryStatus.OUT_FOR_DELIVERY,
      pickedUpAt: now.toISOString(),
    };

    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_PICKED_UP, eventPayload);
    await this.publishOrFallbackEvent(DomainEventName.ORDER_OUT_FOR_DELIVERY, {
      ...eventPayload,
      deliveryOtp: await this.getCustomerDeliveryOtp(job),
    });

    return {
      verified: true,
      deliveryId: job.id,
      suborderId: job.suborderId,
      status: job.status,
      pickedUpAt: job.pickedUpAt,
      pickupOtpVerifiedBySeller: true,
    };
  }

  async saveWarehouse(
    user: RequestUserContext,
    body: {
      sellerId: string;
      ownerUserId?: string;
      vendorId?: string;
      warehouseName: string;
      contactPerson: string;
      mobileNumber: string;
      address: string;
      country: string;
      state: string;
      city: string;
      pinCode: string;
      landmark?: string;
      warehouseType: string;
      lat?: number;
      lng?: number;
    },
  ) {
    if (!this.warehouseModel) return null;
    const ownerUserId = body.ownerUserId || user.userId;
    return this.warehouseModel.findOneAndUpdate(
      { sellerId: body.sellerId, isPrimary: true },
      {
        $set: {
          sellerId: body.sellerId,
          ownerUserId,
          vendorId: body.vendorId || user.vendorId || null,
          warehouseName: body.warehouseName,
          contactPerson: body.contactPerson,
          mobileNumber: body.mobileNumber,
          address: body.address,
          country: body.country,
          state: body.state,
          city: body.city,
          pinCode: body.pinCode,
          landmark: body.landmark || null,
          warehouseType: body.warehouseType,
          lat: body.lat ?? null,
          lng: body.lng ?? null,
          isPrimary: true,
        },
      },
      { upsert: true, new: true },
    );
  }

  async adminListDeliveries(query: { status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'ALL') {
      filter.status = query.status;
    }
    const [items, total, buckets] = await Promise.all([
      this.jobModel
        .find(filter)
        .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.jobModel.countDocuments(filter),
      this.jobModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);
    const countsByStatus: Record<string, number> = {};
    for (const b of buckets as Array<{ _id: string; count: number }>) {
      countsByStatus[b._id] = b.count;
    }
    return {
      items,
      countsByStatus,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async adminListDeliveryPartners(query: { status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'ALL') {
      filter.status = query.status;
    }
    const [items, total] = await Promise.all([
      this.partnerModel
        .find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.partnerModel.countDocuments(filter),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async listSellerDeliveries(
    user: RequestUserContext,
    status?: string,
  ): Promise<Array<Record<string, unknown>>> {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const filter: Record<string, unknown> = { vendorId: user.vendorId };
    if (status && status !== 'ALL') {
      filter.status = status;
    }
    const jobs = await this.jobModel
      .find(filter)
      .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const partnerIds = Array.from(
      new Set(jobs.map((j) => j.assignedPartnerId).filter(Boolean) as string[]),
    );
    const partners = partnerIds.length
      ? await this.partnerModel
          .find({ _id: { $in: partnerIds } })
          .select('fullName phone vehicleType vehicleRegistrationNumber')
          .lean()
      : [];
    const partnerMap = new Map(partners.map((p) => [String(p._id), p]));

    // For returns the seller is the receiver, so the seller holds the handover code
    const awaitingReturn: DeliveryStatus[] = [
      DeliveryStatus.RETURN_PICKED_UP,
      DeliveryStatus.RETURN_IN_TRANSIT,
    ];
    return Promise.all(
      jobs.map(async (j) => ({
        ...j,
        returnHandoverOtp:
          j.jobType === 'REVERSE' && awaitingReturn.includes(j.status)
            ? await readDeliveryOtp(this.jobModel, String(j._id), this.getOtpSecret()).catch(
                () => null,
              )
            : null,
        assignedPartner: j.assignedPartnerId
          ? (partnerMap.get(j.assignedPartnerId) ?? null)
          : null,
      })),
    );
  }

  async listSellerWarehouses(user: RequestUserContext) {
    if (!this.warehouseModel) return [];
    const orClauses: Record<string, unknown>[] = [{ ownerUserId: user.userId }];
    if (user.vendorId) {
      orClauses.push({ vendorId: user.vendorId });
    }
    return this.warehouseModel
      .find({ $or: orClauses })
      .sort({ isPrimary: -1, updatedAt: -1 })
      .lean();
  }

  async updateSellerWarehouse(
    user: RequestUserContext,
    warehouseId: string,
    body: Partial<{
      warehouseName: string;
      contactPerson: string;
      mobileNumber: string;
      address: string;
      state: string;
      city: string;
      pinCode: string;
      landmark: string;
      warehouseType: string;
      lat: number;
      lng: number;
    }>,
  ) {
    if (!this.warehouseModel) throw new NotFoundException('Warehouse storage unavailable');
    const warehouse = await this.warehouseModel.findById(warehouseId);
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    const ownsWarehouse =
      warehouse.ownerUserId === user.userId ||
      (user.vendorId && warehouse.vendorId === user.vendorId);
    if (!ownsWarehouse) {
      throw new ForbiddenException('You cannot modify another seller warehouse');
    }
    Object.assign(warehouse, body);
    return warehouse.save();
  }

  async updateSellerOrderPackingEstimate(
    user: RequestUserContext,
    suborderId: string,
    dto: UpdateOrderPackingEstimateDto,
  ) {
    if (!this.predictiveDispatch) {
      throw new NotFoundException('Predictive dispatch engine unavailable');
    }
    const result = await this.predictiveDispatch.updateOrderPackingEstimate(user, suborderId, dto);
    if (result.shouldRecalculateOffer && result.job) {
      const job = result.job;
      if (job.status === DeliveryStatus.ASSIGNMENT_OFFERED && job.offeredPartnerId) {
        await this.predictiveDispatch.markOfferStatus(job.id, job.offeredPartnerId, 'CANCELLED');
        await this.predictiveDispatch.releasePartnerOfferSlot(job.offeredPartnerId, job.id);
        job.offeredPartnerId = null;
        job.offerExpiresAt = null;
        job.status = DeliveryStatus.SEARCHING_PARTNER;
        await job.save();
      }
      await this.offerToNextPartner(job);
    }
    const { job: _ignoredJob, ...rest } = result;
    return rest;
  }

  async adminListWarehouses(query: { page?: number; limit?: number }) {
    if (!this.warehouseModel) {
      return { items: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } };
    }
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const [items, total] = await Promise.all([
      this.warehouseModel
        .find()
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.warehouseModel.countDocuments(),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
}
