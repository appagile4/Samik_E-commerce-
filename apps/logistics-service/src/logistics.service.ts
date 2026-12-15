import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  DeliveryDutyStatus,
  DeliveryPartnerStatus,
  DeliveryStatus,
  getVehicleCapabilities,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import {
  CompleteDeliveryOtpDto,
  RequestDispatchDto,
  ReviewPartnerDto,
  SubmitPartnerOnboardingDto,
  UpdatePartnerLocationDto,
} from './dto/logistics.dto';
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
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.ASSIGNED]: [
    DeliveryStatus.ARRIVING_AT_PICKUP,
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
  ) {}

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
    await partner.save();
    if (!isOnline) {
      await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);
    }
    return partner;
  }

  async updateLocation(userId: string, dto: UpdatePartnerLocationDto) {
    const partner = await this.partnerModel.findOne({ userId });
    if (!partner) throw new NotFoundException('Partner not found');
    if (
      (partner.status !== DeliveryPartnerStatus.APPROVED &&
        partner.status !== DeliveryPartnerStatus.ACTIVE) ||
      !partner.isOnline
    ) {
      throw new ForbiddenException('Partner must be approved and online to stream location');
    }
    partner.lastLat = dto.lat;
    partner.lastLng = dto.lng;
    partner.lastLocationAt = new Date();
    await partner.save();

    await this.redis
      .updateGeoLocation(this.GEO_KEY, partner.id, dto.lng, dto.lat)
      .catch(() => undefined);
    return { updated: true, lat: dto.lat, lng: dto.lng };
  }

  async createAndDispatchDelivery(dto: RequestDispatchDto) {
    const existing = await this.jobModel.findOne({
      suborderId: dto.suborderId,
      jobType: 'FORWARD',
    });
    if (existing) return { job: existing };

    const deliveryOtp = CryptoSecurityUtil.generateNumericOtp(6);
    const secret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
    const deliveryOtpHash = CryptoSecurityUtil.hmacHash(`${dto.suborderId}:${deliveryOtp}`, secret);

    let pickupLat = dto.pickupLat;
    let pickupLng = dto.pickupLng;
    let pickupAddress = dto.pickupAddress || null;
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
      }
    }

    const route = this.routeOptimizer
      ? await this.routeOptimizer
          .computeRoute(
            { lat: pickupLat, lng: pickupLng },
            { lat: dto.dropLat, lng: dto.dropLng },
          )
          .catch(() => null)
      : null;

    const packageWeightKg = dto.packageWeightKg ?? 1;
    const isHeavyOrBulk = Boolean(dto.isHeavyOrBulk || packageWeightKg > 25);

    const job = await this.jobModel.create({
      ...dto,
      pickupLat,
      pickupLng,
      pickupAddress,
      distanceKm: route?.distanceKm ?? dto.distanceKm,
      estimatedDurationMin: route?.durationMin ?? Math.max(10, Math.round((dto.distanceKm || 2) * 4)),
      routePolyline: route?.polyline ?? null,
      routeProvider: route?.provider ?? 'HAVERSINE',
      packageWeightKg,
      isHeavyOrBulk,
      taskKind: 'FORWARD',
      dispatchUniqueKey: `FORWARD:${dto.suborderId}`,
      codAmountToCollect: dto.codAmountToCollect ?? '0.00',
      status: DeliveryStatus.SEARCHING_PARTNER,
      deliveryOtpHash,
      statusHistory: [
        {
          from: null,
          to: DeliveryStatus.SEARCHING_PARTNER,
          actorId: 'SYSTEM',
          at: new Date().toISOString(),
        },
      ],
    });

    await this.offerToNextPartner(job);

    return { job, deliveryOtpForCustomerNotification: deliveryOtp };
  }

  async offerToNextPartner(job: DeliveryJobDocument): Promise<DeliveryJobDocument> {
    const searchRadiusKm = Number(this.configService.get<number>('DISPATCH_SEARCH_RADIUS_KM', 8));
    const offerTimeoutSec = Number(
      this.configService.get<number>('DISPATCH_OFFER_TIMEOUT_SEC', 45),
    );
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

    const baseFilter: Record<string, unknown> = {
      status: { $in: [DeliveryPartnerStatus.APPROVED, DeliveryPartnerStatus.ACTIVE] },
      isOnline: true,
      securityDepositStatus: { $nin: ['PENDING', 'PARTIALLY_PAID'] },
      _id: { $nin: job.rejectedPartnerIds },
      $expr: { $lt: ['$activeDeliveriesCount', '$maxConcurrentDeliveries'] },
    };
    if (job.isHeavyOrBulk || (job.packageWeightKg ?? 0) > 25) {
      baseFilter.vehicleType = { $in: ['THREE_WHEELER', 'FOUR_WHEELER', 'VAN'] };
    }
    if (job.zoneId) {
      baseFilter.$or = [{ assignedZoneId: job.zoneId }, { assignedZoneId: null }];
    }
    if (candidateIds.length > 0) {
      baseFilter._id = { $in: candidateIds, $nin: job.rejectedPartnerIds };
    }

    const candidates = await this.partnerModel
      .find(baseFilter)
      .sort({ activeDeliveriesCount: 1, acceptanceRatePct: -1 })
      .limit(15);

    const candidate = candidates.find((p) => {
      const caps = getVehicleCapabilities(p.vehicleType);
      const maxKm = Math.max(p.maxDistanceKm || caps.defaultMaxDistanceKm, caps.defaultMaxDistanceKm);
      const maxKg = Math.max(p.vehicleCapacityKg || caps.defaultMaxWeightKg, caps.defaultMaxWeightKg);
      if ((job.distanceKm || 0) > maxKm) return false;
      if ((job.packageWeightKg || 0) > maxKg) return false;
      return true;
    });

    if (!candidate) {
      job.status = DeliveryStatus.SEARCHING_PARTNER;
      job.offeredPartnerId = null;
      await job.save();
      return job;
    }

    job.offeredPartnerId = candidate.id;
    job.offerExpiresAt = new Date(Date.now() + offerTimeoutSec * 1000);
    job.status = DeliveryStatus.ASSIGNMENT_OFFERED;
    job.statusHistory.push({
      from: DeliveryStatus.SEARCHING_PARTNER,
      to: DeliveryStatus.ASSIGNMENT_OFFERED,
      actorId: 'DISPATCH_ENGINE',
      note: `Offered to partner ${candidate.id}`,
      at: new Date().toISOString(),
    });
    await job.save();

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED,
        {
          deliveryId: job.id,
          orderId: job.orderId,
          suborderId: job.suborderId,
          taskKind: job.taskKind || job.jobType || 'FORWARD',
          offeredPartnerId: candidate.id,
          userId: candidate.userId,
          distanceKm: job.distanceKm,
          estimatedDurationMin: job.estimatedDurationMin,
          codAmountToCollect: job.codAmountToCollect,
          pickupLat: job.pickupLat,
          pickupLng: job.pickupLng,
          dropLat: job.dropLat,
          dropLng: job.dropLng,
          pickupAddress: job.pickupAddress,
          dropAddress: job.dropAddress,
          offerExpiresAt: job.offerExpiresAt.toISOString(),
        },
        { producer: 'logistics-service' },
      )
      .catch(() => undefined);

    return job;
  }

  async acceptAssignment(userId: string, deliveryId: string) {
    const partner = await this.partnerModel.findOne({ userId });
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

    return this.redis.withDistributedLock(`dispatch:accept:${deliveryId}`, 5000, async () => {
      const existing = await this.jobModel.findById(deliveryId).lean();
      const targetStatus =
        existing?.jobType === 'REVERSE'
          ? DeliveryStatus.RETURN_PICKUP_ASSIGNED
          : DeliveryStatus.ASSIGNED;

      const job = await this.jobModel.findOneAndUpdate(
        {
          _id: deliveryId,
          status: DeliveryStatus.ASSIGNMENT_OFFERED,
          offeredPartnerId: partner.id,
          offerExpiresAt: { $gt: new Date() },
        },
        {
          $set: { status: targetStatus, assignedPartnerId: partner.id },
          $push: {
            statusHistory: {
              from: DeliveryStatus.ASSIGNMENT_OFFERED,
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

      if (this.routeOptimizer && partner.lastLat != null && partner.lastLng != null) {
        const route = await this.routeOptimizer
          .computeRoute(
            { lat: partner.lastLat, lng: partner.lastLng },
            { lat: job.dropLat, lng: job.dropLng },
            [{ lat: job.pickupLat, lng: job.pickupLng }],
          )
          .catch(() => null);
        if (route) {
          job.routePolyline = route.polyline;
          job.estimatedDurationMin = route.durationMin;
          job.routeProvider = route.provider;
          await job.save();
        }
      }

      await this.partnerModel.updateOne(
        { _id: partner.id },
        {
          $inc: { activeDeliveriesCount: 1 },
          $set: { dutyStatus: DeliveryDutyStatus.ORDER_ASSIGNED },
        },
      );

      await this.rabbitmq.publish(
        DomainEventName.DELIVERY_PARTNER_ASSIGNED,
        {
          deliveryId: job.id,
          jobType: job.jobType || 'FORWARD',
          returnRequestId: job.returnRequestId ?? null,
          orderId: job.orderId,
          suborderId: job.suborderId,
          deliveryPartnerId: partner.id,
          partnerId: partner.id,
          userId: partner.userId,
        },
        { producer: 'logistics-service' },
      );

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

    job.rejectedPartnerIds.push(partner.id);
    job.offeredPartnerId = null;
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
    }

    const allowed = DELIVERY_TRANSITIONS[job.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new ConflictException(`Invalid transition ${job.status} -> ${targetStatus}`);
    }

    const prev = job.status;
    job.status = targetStatus;
    const now = new Date();
    if (targetStatus === DeliveryStatus.REACHED_PICKUP) {
      job.arrivedAtPickupAt = now;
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
      if (job.assignedPartnerId) {
        await this.partnerModel.updateOne(
          { _id: job.assignedPartnerId },
          { $set: { dutyStatus: DeliveryDutyStatus.DELIVERING } },
        );
      }
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_PICKED_UP,
          {
            deliveryId: job.id,
            jobType: job.jobType || 'FORWARD',
            returnRequestId: job.returnRequestId ?? null,
            orderId: job.orderId,
            suborderId: job.suborderId,
            deliveryPartnerId: job.assignedPartnerId,
          },
          { producer: 'logistics-service' },
        )
        .catch(() => undefined);
    } else if (targetStatus === DeliveryStatus.OUT_FOR_DELIVERY) {
      await this.rabbitmq
        .publish(
          DomainEventName.ORDER_OUT_FOR_DELIVERY,
          {
            deliveryId: job.id,
            orderId: job.orderId,
            suborderId: job.suborderId,
            deliveryPartnerId: job.assignedPartnerId,
          },
          { producer: 'logistics-service' },
        )
        .catch(() => undefined);
    } else if (targetStatus === DeliveryStatus.REACHED_CUSTOMER) {
      job.arrivedAtCustomerAt = now;
    }

    job.statusHistory.push({
      from: prev,
      to: targetStatus,
      actorId: user.userId,
      at: now.toISOString(),
    });
    await job.save();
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
    job.status = finalStatus;
    job.completedAt = new Date();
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
      at: new Date().toISOString(),
    });
    await job.save();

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
          ...(nextDutyStatus ? { $set: { dutyStatus: nextDutyStatus } } : {}),
        },
      );
    }

    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_COMPLETED,
      {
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
      },
      { producer: 'logistics-service' },
    );

    return job;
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
      .select('-deliveryOtpHash')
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

    return jobs.map((j) => ({
      ...j,
      assignedPartner: j.assignedPartnerId ? (partnerMap.get(j.assignedPartnerId) ?? null) : null,
    }));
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
