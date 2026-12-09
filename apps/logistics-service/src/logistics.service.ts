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
import { DeliveryPartnerStatus, DeliveryStatus, RequestUserContext, UserRole } from '@app/common';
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

    const job = await this.jobModel.create({
      ...dto,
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

    // Note: in production, the plaintext deliveryOtp is dispatched via Notification Service to the customer ONLY
    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED,
      {
        deliveryId: job.id,
        orderId: dto.orderId,
        suborderId: dto.suborderId,
        offeredPartnerId: job.offeredPartnerId,
      },
      { producer: 'logistics-service' },
    );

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
      _id: { $nin: job.rejectedPartnerIds },
      $expr: { $lt: ['$activeDeliveriesCount', '$maxConcurrentDeliveries'] },
    };
    if (candidateIds.length > 0) {
      baseFilter._id = { $in: candidateIds, $nin: job.rejectedPartnerIds };
    }

    const candidate = await this.partnerModel
      .findOne(baseFilter)
      .sort({ activeDeliveriesCount: 1, acceptanceRatePct: -1 });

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

    return this.redis.withDistributedLock(`dispatch:accept:${deliveryId}`, 5000, async () => {
      const job = await this.jobModel.findOneAndUpdate(
        {
          _id: deliveryId,
          status: DeliveryStatus.ASSIGNMENT_OFFERED,
          offeredPartnerId: partner.id,
          offerExpiresAt: { $gt: new Date() },
        },
        {
          $set: { status: DeliveryStatus.ASSIGNED, assignedPartnerId: partner.id },
          $push: {
            statusHistory: {
              from: DeliveryStatus.ASSIGNMENT_OFFERED,
              to: DeliveryStatus.ASSIGNED,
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

      await this.partnerModel.updateOne(
        { _id: partner.id },
        { $inc: { activeDeliveriesCount: 1 } },
      );

      await this.rabbitmq.publish(
        DomainEventName.DELIVERY_PARTNER_ASSIGNED,
        {
          deliveryId: job.id,
          orderId: job.orderId,
          suborderId: job.suborderId,
          partnerId: partner.id,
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
    job.statusHistory.push({
      from: prev,
      to: targetStatus,
      actorId: user.userId,
      at: new Date().toISOString(),
    });
    await job.save();
    return job;
  }

  async completeWithOtp(user: RequestUserContext, deliveryId: string, dto: CompleteDeliveryOtpDto) {
    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');

    if (dto.adminExceptionOverride) {
      if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.DELIVERY_OPS_ADMIN) {
        throw new ForbiddenException('Only Ops/Superadmin can execute OTP exception override');
      }
      if (!dto.exceptionReason?.trim()) {
        throw new BadRequestException('Exception override requires an audited reason');
      }
    } else {
      const partner = await this.partnerModel.findOne({ userId: user.userId });
      if (!partner || job.assignedPartnerId !== partner.id) {
        throw new ForbiddenException('Only the assigned delivery partner can complete delivery');
      }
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

    const prev = job.status;
    job.status = DeliveryStatus.DELIVERED;
    job.completedAt = new Date();
    if (dto.deliveryProofUrl) job.deliveryProofUrl = dto.deliveryProofUrl;
    if (dto.gpsLat !== undefined && dto.gpsLng !== undefined) {
      job.gpsAtDelivery = { lat: dto.gpsLat, lng: dto.gpsLng };
    }
    job.statusHistory.push({
      from: prev,
      to: DeliveryStatus.DELIVERED,
      actorId: user.userId,
      note: dto.adminExceptionOverride
        ? `EXCEPTION_OVERRIDE: ${dto.exceptionReason}`
        : 'OTP_VERIFIED',
      at: new Date().toISOString(),
    });
    await job.save();

    if (job.assignedPartnerId) {
      await this.partnerModel.updateOne(
        { _id: job.assignedPartnerId, activeDeliveriesCount: { $gt: 0 } },
        { $inc: { activeDeliveriesCount: -1 } },
      );
    }

    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_COMPLETED,
      {
        deliveryId: job.id,
        jobType: job.jobType || 'FORWARD',
        returnRequestId: job.returnRequestId ?? null,
        orderId: job.orderId,
        suborderId: job.suborderId,
        vendorId: job.vendorId,
        deliveryPartnerId: job.assignedPartnerId,
        distanceKm: job.distanceKm,
        completedAt: job.completedAt.toISOString(),
        codCollectedAmount: job.codAmountToCollect,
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
