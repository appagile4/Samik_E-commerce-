import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import { CloudinaryService } from '@app/cloudinary';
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
import {
  AdminCreateBatchDto,
  AdminManualAssignDto,
  PartnerDutyToggleDto,
  SignedPartnerDocUploadDto,
  UpdatePartnerLocationDto,
  UpsertDeliveryZoneDto,
} from './dto/logistics.dto';
import { LogisticsService } from './logistics.service';
import { PredictiveDispatchService } from './predictive-dispatch.service';
import { RouteOptimizerService } from './route-optimizer.service';
import {
  DeliveryAttendanceLog,
  DeliveryAttendanceLogDocument,
  DeliveryBatch,
  DeliveryBatchDocument,
  DeliveryJob,
  DeliveryJobDocument,
  DeliveryPartner,
  DeliveryPartnerApplication,
  DeliveryPartnerApplicationDocument,
  DeliveryPartnerDocument,
  DeliveryZone,
  DeliveryZoneDocument,
} from './schemas/logistics.schemas';

@Injectable()
export class LogisticsOperationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LogisticsOperationsService.name);
  private readonly GEO_KEY = 'dispatch:partners:geo';
  private watchdogTimer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectModel(DeliveryPartner.name)
    private readonly partnerModel: Model<DeliveryPartnerDocument>,
    @InjectModel(DeliveryPartnerApplication.name)
    private readonly applicationModel: Model<DeliveryPartnerApplicationDocument>,
    @InjectModel(DeliveryJob.name)
    private readonly jobModel: Model<DeliveryJobDocument>,
    @InjectModel(DeliveryZone.name)
    private readonly zoneModel: Model<DeliveryZoneDocument>,
    @InjectModel(DeliveryBatch.name)
    private readonly batchModel: Model<DeliveryBatchDocument>,
    @InjectModel(DeliveryAttendanceLog.name)
    private readonly attendanceModel: Model<DeliveryAttendanceLogDocument>,
    private readonly redis: RedisService,
    private readonly rabbitmq: RabbitmqService,
    private readonly configService: ConfigService,
    private readonly cloudinary: CloudinaryService,
    private readonly routeOptimizer: RouteOptimizerService,
    private readonly logisticsService: LogisticsService,
    @Optional()
    private readonly predictiveDispatch?: PredictiveDispatchService,
  ) {}

  onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true' || process.env.NODE_ENV === 'test') {
      return;
    }
    this.watchdogTimer = setInterval(() => {
      void this.runDispatchAndHeartbeatWatchdog();
    }, 15_000);
    if (typeof this.watchdogTimer.unref === 'function') {
      this.watchdogTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = undefined;
    }
  }

  private async runDispatchAndHeartbeatWatchdog() {
    try {
      const now = new Date();
      await this.logisticsService
        .retryPendingFinanceEvents()
        .catch((err: unknown) =>
          this.logger.warn(`Finance retry skipped: ${(err as Error).message}`),
        );
      // 0. Cancel jobs that exceeded the configured 15-minute maximum assignment deadline
      const timedOutJobs = await this.jobModel
        .find({
          assignedPartnerId: null,
          assignmentDeadlineAt: { $lte: now },
          status: {
            $in: [
              DeliveryStatus.CREATED,
              DeliveryStatus.SEARCHING_PARTNER,
              DeliveryStatus.ASSIGNMENT_OFFERED,
              DeliveryStatus.OFFERED,
            ],
          },
        })
        .limit(25);
      for (const timedOut of timedOutJobs) {
        await this.logisticsService.cancelJobForNoPartnerTimeout(timedOut).catch(() => undefined);
      }

      // 1. Auto-reassign expired delivery offers
      const expiredOffers = await this.jobModel
        .find({
          status: DeliveryStatus.ASSIGNMENT_OFFERED,
          offerExpiresAt: { $lte: now },
        })
        .limit(25);

      for (const job of expiredOffers) {
        const prevPartner = job.offeredPartnerId;
        if (prevPartner) {
          await this.predictiveDispatch?.markOfferStatus(job.id, prevPartner, 'EXPIRED');
          await this.predictiveDispatch?.releasePartnerOfferSlot(prevPartner, job.id);
          if (!job.rejectedPartnerIds.includes(prevPartner)) {
            job.rejectedPartnerIds.push(prevPartner);
          }
        }
        job.offeredPartnerId = null;
        job.offerExpiresAt = null;
        job.status = DeliveryStatus.SEARCHING_PARTNER;
        job.statusHistory.push({
          from: DeliveryStatus.ASSIGNMENT_OFFERED,
          to: DeliveryStatus.SEARCHING_PARTNER,
          actorId: 'WATCHDOG',
          note: `Offer timed out for partner ${prevPartner || 'unknown'}`,
          at: now.toISOString(),
        });
        await job.save();
        await this.rabbitmq
          .publish(
            DomainEventName.DELIVERY_OFFER_EXPIRED,
            { deliveryId: job.id, orderId: job.orderId, expiredPartnerId: prevPartner },
            { producer: 'logistics-service' },
          )
          .catch(() => undefined);
        await this.logisticsService.offerToNextPartner(job);
      }

      // 1b. Offer any unassigned waiting jobs to online partners
      const waitingJobs = await this.jobModel
        .find({
          assignedPartnerId: null,
          offeredPartnerId: null,
          status: { $in: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CREATED] },
        })
        .sort({ createdAt: 1 })
        .limit(10);
      for (const waitingJob of waitingJobs) {
        await this.logisticsService.offerToNextPartner(waitingJob).catch(() => undefined);
      }

      // 2. Reconcile stale delivery partner connections based on configurable timeout
      const opsCfg = this.predictiveDispatch ? await this.predictiveDispatch.getOpsConfig().catch(() => null) : null;
      const timeoutSec = Math.max(
        Number(this.configService.get<number>('PARTNER_HEARTBEAT_TIMEOUT_SEC', 180)),
        opsCfg?.gpsFreshnessMaxSeconds ?? 180,
      );
      const cutoff = new Date(Date.now() - timeoutSec * 1000);
      const staleCandidates = await this.partnerModel
        .find({
          isOnline: true,
          $or: [{ lastHeartbeatAt: { $lt: cutoff } }, { lastHeartbeatAt: null }],
        })
        .limit(50);

      for (const partner of staleCandidates) {
        const alive = await this.redis.client
          .get(`dispatch:partner:heartbeat:${partner.id}`)
          .catch(() => null);
        if (alive) continue;

        const staleOfferedId = partner.currentOfferedDeliveryId;
        partner.isOnline = false;
        partner.currentOfferedDeliveryId = null;
        partner.dutyStatus =
          partner.activeDeliveriesCount > 0
            ? DeliveryDutyStatus.DELIVERING
            : DeliveryDutyStatus.OFFLINE;
        await partner.save();
        await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);

        if (staleOfferedId) {
          const offeredJob = await this.jobModel.findById(staleOfferedId);
          if (
            offeredJob &&
            offeredJob.offeredPartnerId === partner.id &&
            offeredJob.status === DeliveryStatus.ASSIGNMENT_OFFERED
          ) {
            await this.predictiveDispatch?.markOfferStatus(offeredJob.id, partner.id, 'EXPIRED');
            if (!offeredJob.rejectedPartnerIds.includes(partner.id)) {
              offeredJob.rejectedPartnerIds.push(partner.id);
            }
            offeredJob.offeredPartnerId = null;
            offeredJob.offerExpiresAt = null;
            offeredJob.status = DeliveryStatus.SEARCHING_PARTNER;
            await offeredJob.save();
            await this.logisticsService.offerToNextPartner(offeredJob).catch(() => undefined);
          }
        }

        await this.closeActiveAttendanceLog(partner.id, 'HEARTBEAT_TIMEOUT');
        await this.rabbitmq
          .publish(
            DomainEventName.DELIVERY_DUTY_CHANGED,
            {
              partnerId: partner.id,
              userId: partner.userId,
              isOnline: false,
              dutyStatus: partner.dutyStatus,
              reason: 'HEARTBEAT_TIMEOUT',
            },
            { producer: 'logistics-service' },
          )
          .catch(() => undefined);
      }
    } catch (err) {
      this.logger.warn(`Dispatch/heartbeat watchdog cycle deferred: ${(err as Error).message}`);
    }
  }

  // =========================================================================
  // CLOUDINARY PRIVATE SIGNED KYC DOCUMENT UPLOAD & ADMIN SECURE PREVIEW
  // =========================================================================

  createPartnerDocumentSignedUpload(user: RequestUserContext, dto: SignedPartnerDocUploadDto) {
    const isProfileAvatar = dto.docType.toUpperCase() === 'PROFILE_PHOTO';
    const visibility = isProfileAvatar ? 'PUBLIC' : 'PRIVATE_KYC';
    if (dto.mimeType && dto.sizeBytes) {
      this.cloudinary.validateUploadRequest(dto.mimeType, dto.sizeBytes, visibility);
    }
    const folder = isProfileAvatar
      ? `delivery-avatars/${user.userId}`
      : `delivery-kyc/${user.userId}/${dto.docType.toUpperCase()}`;
    return {
      ...this.cloudinary.createSignedUploadParams(folder, visibility),
      docType: dto.docType.toUpperCase(),
      visibility,
    };
  }

  getAdminSignedDocumentUrl(publicId: string) {
    if (!publicId?.trim()) throw new BadRequestException('publicId is required');
    return {
      publicId,
      signedUrl: this.cloudinary.createSignedPrivateDownloadUrl(publicId.trim(), 600),
      expiresInSeconds: 600,
    };
  }

  // =========================================================================
  // DELIVERY ZONES & GEOFENCE MANAGEMENT
  // =========================================================================

  async listZones(activeOnly = false) {
    const filter = activeOnly ? { isActive: true } : {};
    return this.zoneModel.find(filter).sort({ name: 1 }).lean();
  }

  async upsertZone(admin: RequestUserContext, dto: UpsertDeliveryZoneDto, zoneId?: string) {
    const code = dto.code.trim().toUpperCase();
    const payload = {
      name: dto.name.trim(),
      code,
      city: dto.city.trim(),
      province: dto.province.trim(),
      centerLat: dto.centerLat,
      centerLng: dto.centerLng,
      radiusKm: dto.radiusKm ?? 10,
      polygonCoords: dto.polygonCoords ?? [],
      isActive: dto.isActive ?? true,
      surgeMultiplier: dto.surgeMultiplier ?? 1.0,
      allowedVehicleTypes: dto.allowedVehicleTypes ?? [],
      createdBy: admin.userId,
    };

    if (zoneId) {
      const updated = await this.zoneModel.findByIdAndUpdate(
        zoneId,
        { $set: payload },
        { new: true },
      );
      if (!updated) throw new NotFoundException('Delivery zone not found');
      return updated;
    }

    return this.zoneModel.findOneAndUpdate(
      { code },
      { $set: payload },
      { upsert: true, new: true },
    );
  }

  async deleteZone(zoneId: string) {
    const deleted = await this.zoneModel.findByIdAndDelete(zoneId);
    if (!deleted) throw new NotFoundException('Delivery zone not found');
    return { deleted: true, id: zoneId };
  }

  // =========================================================================
  // DUTY STATUS, SHIFT ATTENDANCE, HEARTBEAT & LOCATION STREAMING
  // =========================================================================

  async toggleDuty(user: RequestUserContext, dto: PartnerDutyToggleDto) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) {
      throw new NotFoundException({
        message: 'Complete onboarding application before changing duty status',
        errorCode: 'PARTNER_PROFILE_NOT_FOUND',
      });
    }

    if (partner.status === DeliveryPartnerStatus.REJECTED) {
      throw new ForbiddenException({
        message:
          partner.rejectionReason ||
          'Your delivery rider application has been rejected. Check refund & rejection details in Application Status.',
        errorCode: 'PARTNER_APPLICATION_REJECTED',
      });
    }

    if (
      partner.status === DeliveryPartnerStatus.SUSPENDED ||
      partner.status === DeliveryPartnerStatus.DEACTIVATED ||
      partner.dutyStatus === DeliveryDutyStatus.SUSPENDED
    ) {
      throw new ForbiddenException({
        message: partner.rejectionReason || 'Your delivery partner account is suspended',
        errorCode: 'PARTNER_SUSPENDED',
      });
    }

    if (dto.action === 'GO_ONLINE' || dto.action === 'END_BREAK') {
      if (
        partner.status !== DeliveryPartnerStatus.APPROVED &&
        partner.status !== DeliveryPartnerStatus.ACTIVE
      ) {
        throw new ForbiddenException({
          message: 'Your account must be approved by Super Admin before going ON DUTY',
          errorCode: 'PARTNER_NOT_APPROVED',
        });
      }

      const depositState = await this.syncSecurityDepositStatusFromFinance(
        partner.id,
        partner.vehicleType,
        partner.securityDepositStatus,
      );
      if (depositState === 'PENDING' || depositState === 'PARTIALLY_PAID') {
        partner.securityDepositStatus = depositState;
        await partner.save();
        throw new ForbiddenException({
          message:
            'Your security deposit is pending. Please complete the payment to activate your delivery account.',
          errorCode: 'SECURITY_DEPOSIT_PENDING',
        });
      }
      partner.securityDepositStatus = depositState;

      if (dto.lat !== undefined && dto.lng !== undefined) {
        const zoneCheck = await this.checkServiceableZone(partner, dto.lat, dto.lng);
        if (!zoneCheck.allowed) {
          throw new ForbiddenException({
            message: zoneCheck.reason || 'Current GPS location is outside your assigned zone',
            errorCode: 'OUTSIDE_DELIVERY_ZONE',
          });
        }
        partner.lastLat = dto.lat;
        partner.lastLng = dto.lng;
        partner.lastLocationAt = new Date();
      }

      partner.isOnline = true;
      partner.dutyStatus =
        partner.activeDeliveriesCount > 0
          ? DeliveryDutyStatus.DELIVERING
          : DeliveryDutyStatus.ONLINE;
      partner.lastHeartbeatAt = new Date();
      await partner.save();

      await this.refreshPartnerRedisPresence(partner);
      await this.openOrResumeAttendanceLog(partner);

      const waitingJobs = await this.jobModel
        .find({
          assignedPartnerId: null,
          offeredPartnerId: null,
          status: { $in: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CREATED] },
          rejectedPartnerIds: { $ne: partner.id },
        })
        .sort({ createdAt: 1 })
        .limit(5);
      for (const waitingJob of waitingJobs) {
        await this.logisticsService.offerToNextPartner(waitingJob).catch(() => undefined);
      }
    } else if (dto.action === 'START_BREAK') {
      if (partner.activeDeliveriesCount > 0) {
        throw new ConflictException({
          message: 'Finish active deliveries before switching to ON BREAK',
          errorCode: 'ACTIVE_DELIVERY_IN_PROGRESS',
        });
      }
      const offeredToRelease = partner.currentOfferedDeliveryId;
      partner.isOnline = false;
      partner.currentOfferedDeliveryId = null;
      partner.dutyStatus = DeliveryDutyStatus.ON_BREAK;
      await partner.save();
      await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);
      if (offeredToRelease) {
        const offeredJob = await this.jobModel.findById(offeredToRelease);
        if (offeredJob && offeredJob.offeredPartnerId === partner.id && offeredJob.status === DeliveryStatus.ASSIGNMENT_OFFERED) {
          await this.predictiveDispatch?.markOfferStatus(offeredJob.id, partner.id, 'EXPIRED');
          if (!offeredJob.rejectedPartnerIds.includes(partner.id)) offeredJob.rejectedPartnerIds.push(partner.id);
          offeredJob.offeredPartnerId = null;
          offeredJob.offerExpiresAt = null;
          offeredJob.status = DeliveryStatus.SEARCHING_PARTNER;
          await offeredJob.save();
          await this.logisticsService.offerToNextPartner(offeredJob).catch(() => undefined);
        }
      }
      await this.attendanceModel.updateMany(
        { partnerId: partner.id, isActive: true },
        { $set: { dutyStatus: DeliveryDutyStatus.ON_BREAK, breakStartedAt: new Date() } },
      );
    } else if (dto.action === 'GO_OFFLINE') {
      if (partner.activeDeliveriesCount > 0) {
        throw new ConflictException({
          message:
            'You have active orders in progress. Complete or hand them over before going OFF DUTY.',
          errorCode: 'ACTIVE_DELIVERY_IN_PROGRESS',
        });
      }
      const offeredToRelease = partner.currentOfferedDeliveryId;
      partner.isOnline = false;
      partner.currentOfferedDeliveryId = null;
      partner.dutyStatus = DeliveryDutyStatus.OFFLINE;
      await partner.save();
      await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);
      await this.redis.client.del(`dispatch:partner:heartbeat:${partner.id}`).catch(() => undefined);
      await this.closeActiveAttendanceLog(partner.id, 'MANUAL_OFF_DUTY');
      if (offeredToRelease) {
        const offeredJob = await this.jobModel.findById(offeredToRelease);
        if (offeredJob && offeredJob.offeredPartnerId === partner.id && offeredJob.status === DeliveryStatus.ASSIGNMENT_OFFERED) {
          await this.predictiveDispatch?.markOfferStatus(offeredJob.id, partner.id, 'EXPIRED');
          if (!offeredJob.rejectedPartnerIds.includes(partner.id)) offeredJob.rejectedPartnerIds.push(partner.id);
          offeredJob.offeredPartnerId = null;
          offeredJob.offerExpiresAt = null;
          offeredJob.status = DeliveryStatus.SEARCHING_PARTNER;
          await offeredJob.save();
          await this.logisticsService.offerToNextPartner(offeredJob).catch(() => undefined);
        }
      }
    }

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_DUTY_CHANGED,
        {
          partnerId: partner.id,
          userId: partner.userId,
          isOnline: partner.isOnline,
          dutyStatus: partner.dutyStatus,
          lat: partner.lastLat,
          lng: partner.lastLng,
        },
        { producer: 'logistics-service' },
      )
      .catch(() => undefined);

    return {
      partnerId: partner.id,
      isOnline: partner.isOnline,
      dutyStatus: partner.dutyStatus,
      securityDepositStatus: partner.securityDepositStatus,
      lastHeartbeatAt: partner.lastHeartbeatAt,
    };
  }

  async recordHeartbeatAndLocation(
    user: RequestUserContext,
    dto: UpdatePartnerLocationDto,
  ) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Delivery partner profile not found');

    const hasActiveJob = partner.activeDeliveriesCount > 0;
    if (!partner.isOnline && !hasActiveJob) {
      throw new ForbiddenException({
        message: 'Switch ON DUTY to stream live operational location',
        errorCode: 'PARTNER_OFFLINE',
      });
    }

    partner.lastLat = dto.lat;
    partner.lastLng = dto.lng;
    partner.lastLocationAt = new Date();
    partner.lastHeartbeatAt = new Date();
    await partner.save();

    await this.refreshPartnerRedisPresence(partner, dto.heading, dto.speedKmh, dto.batteryPct);
    await this.predictiveDispatch?.recordPartnerLocation({
      partnerId: partner.id,
      deliveryId: partner.activeForwardDeliveryId || null,
      lat: dto.lat,
      lng: dto.lng,
      heading: dto.heading,
      speedKmh: dto.speedKmh,
    });

    // Throttled broadcast every 5 seconds to RabbitMQ -> Engagement -> Admin Live Fleet Map
    const throttleKey = `dispatch:partner:loc-emit:${partner.id}`;
    const shouldEmit = await this.redis.client
      .set(throttleKey, '1', 'EX', 5, 'NX')
      .catch(() => 'OK');
    if (shouldEmit === 'OK') {
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_LOCATION_UPDATED,
          {
            partnerId: partner.id,
            fullName: partner.fullName,
            vehicleType: partner.vehicleType,
            dutyStatus: partner.dutyStatus,
            lat: dto.lat,
            lng: dto.lng,
            heading: dto.heading ?? null,
            speedKmh: dto.speedKmh ?? null,
            updatedAt: new Date().toISOString(),
          },
          { producer: 'logistics-service' },
        )
        .catch(() => undefined);
    }

    return {
      updated: true,
      lat: dto.lat,
      lng: dto.lng,
      dutyStatus: partner.dutyStatus,
      heartbeatAt: partner.lastHeartbeatAt.toISOString(),
    };
  }

  // =========================================================================
  // MULTI-ORDER ROUTE BATCHING, MANUAL ASSIGN & PARTNER ANALYTICS
  // =========================================================================

  async createOrOptimizeBatch(
    actor: RequestUserContext,
    dto: AdminCreateBatchDto,
  ) {
    if (!dto.deliveryIds?.length) {
      throw new BadRequestException('At least one deliveryId is required to create a batch');
    }
    const jobs = await this.jobModel.find({
      _id: { $in: dto.deliveryIds },
      status: {
        $in: [
          DeliveryStatus.CREATED,
          DeliveryStatus.SEARCHING_PARTNER,
          DeliveryStatus.ASSIGNMENT_OFFERED,
          DeliveryStatus.ASSIGNED,
          DeliveryStatus.ACCEPTED,
        ],
      },
    });
    if (jobs.length === 0) {
      throw new NotFoundException('No eligible active delivery jobs found');
    }

    let partner: DeliveryPartnerDocument | null = null;
    if (dto.partnerId) {
      partner = await this.partnerModel.findById(dto.partnerId);
      if (!partner) throw new NotFoundException('Target delivery partner not found');
      const caps = getVehicleCapabilities(partner.vehicleType);
      if (jobs.length > caps.defaultMaxConcurrentOrders) {
        throw new BadRequestException(
          `Vehicle ${partner.vehicleType} supports maximum ${caps.defaultMaxConcurrentOrders} concurrent orders`,
        );
      }
    }

    const origin = partner?.lastLat && partner?.lastLng
      ? { lat: partner.lastLat, lng: partner.lastLng, label: partner.fullName }
      : { lat: jobs[0].pickupLat, lng: jobs[0].pickupLng, label: 'Start Pickup' };

    const stops: Array<{
      stopOrder: number;
      stopType: 'PICKUP' | 'DROP' | 'RETURN_PICKUP' | 'RETURN_DROP';
      deliveryId: string;
      orderId: string;
      label: string;
      address?: string | null;
      lat: number;
      lng: number;
      status: string;
    }> = [];

    for (const j of jobs) {
      stops.push({
        stopOrder: 0,
        stopType: j.jobType === 'REVERSE' ? 'RETURN_PICKUP' : 'PICKUP',
        deliveryId: j.id,
        orderId: j.orderId,
        label: j.sellerName || `Pickup ${j.orderId.slice(-6)}`,
        address: j.pickupAddress,
        lat: j.pickupLat,
        lng: j.pickupLng,
        status: j.status,
      });
    }
    for (const j of jobs) {
      stops.push({
        stopOrder: 0,
        stopType: j.jobType === 'REVERSE' ? 'RETURN_DROP' : 'DROP',
        deliveryId: j.id,
        orderId: j.orderId,
        label: j.customerName || `Drop ${j.orderId.slice(-6)}`,
        address: j.dropAddress,
        lat: j.dropLat,
        lng: j.dropLng,
        status: j.status,
      });
    }

    const lastStop = stops[stops.length - 1];
    const intermediates = stops.slice(0, -1).map((s) => ({ lat: s.lat, lng: s.lng, label: s.label }));
    const route = await this.routeOptimizer.computeRoute(
      origin,
      { lat: lastStop.lat, lng: lastStop.lng, label: lastStop.label },
      intermediates,
    );

    const orderedIntermediates = route.optimizedOrder.map((idx) => stops[idx]).filter(Boolean);
    const orderedStops = [...orderedIntermediates, lastStop].map((s, idx) => ({
      ...s,
      stopOrder: idx + 1,
    }));

    const batch = await this.batchModel.create({
      batchCode: `BAT-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`,
      partnerId: partner?.id ?? null,
      deliveryIds: jobs.map((j) => j.id),
      zoneId: jobs[0].zoneId ?? partner?.assignedZoneId ?? null,
      vehicleType: partner?.vehicleType ?? null,
      stopsJson: orderedStops,
      totalDistanceKm: route.distanceKm,
      estimatedDurationMin: route.durationMin,
      routePolyline: route.polyline,
      status: partner ? 'ASSIGNED' : 'OPEN',
      createdBy: actor.userId,
    });

    for (const j of jobs) {
      const stop = orderedStops.find((s) => s.deliveryId === j.id && (s.stopType === 'DROP' || s.stopType === 'RETURN_DROP'));
      j.batchId = batch.id;
      j.routeStopOrder = stop?.stopOrder ?? 1;
      j.routePolyline = route.polyline;
      j.routeProvider = route.provider;
      j.estimatedDurationMin = route.durationMin;
      if (partner && j.status !== DeliveryStatus.PICKED_UP && j.status !== DeliveryStatus.OUT_FOR_DELIVERY) {
        j.assignedPartnerId = partner.id;
        j.offeredPartnerId = partner.id;
        j.status = DeliveryStatus.ASSIGNED;
        j.statusHistory.push({
          from: j.status,
          to: DeliveryStatus.ASSIGNED,
          actorId: actor.userId,
          note: `Batch assigned (${batch.batchCode})`,
          at: new Date().toISOString(),
        });
      }
      await j.save();
    }

    if (partner) {
      await this.partnerModel.updateOne(
        { _id: partner.id },
        {
          $inc: { activeDeliveriesCount: jobs.length },
          $set: { dutyStatus: DeliveryDutyStatus.ORDER_ASSIGNED },
        },
      );
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_BATCH_ASSIGNED,
          {
            batchId: batch.id,
            batchCode: batch.batchCode,
            partnerId: partner.id,
            userId: partner.userId,
            deliveryCount: jobs.length,
            totalDistanceKm: route.distanceKm,
          },
          { producer: 'logistics-service' },
        )
        .catch(() => undefined);
    }

    return batch;
  }

  async adminAssignOrReassign(
    admin: RequestUserContext,
    deliveryId: string,
    dto: AdminManualAssignDto,
  ) {
    const [job, partner] = await Promise.all([
      this.jobModel.findById(deliveryId),
      this.partnerModel.findById(dto.partnerId),
    ]);
    if (!job) throw new NotFoundException('Delivery job not found');
    if (!partner) throw new NotFoundException('Target delivery partner not found');

    const prevPartnerId = job.assignedPartnerId;
    if (prevPartnerId && prevPartnerId !== partner.id) {
      await this.partnerModel
        .updateOne(
          { _id: prevPartnerId, activeDeliveriesCount: { $gt: 0 } },
          {
            $inc: { activeDeliveriesCount: -1 },
            $set: { activeForwardDeliveryId: null, currentOfferedDeliveryId: null },
          },
        )
        .catch(() => undefined);
    }

    const prevStatus = job.status;
    job.assignedPartnerId = partner.id;
    job.offeredPartnerId = partner.id;
    job.assignedAt = new Date();
    job.status = DeliveryStatus.ASSIGNED;
    job.statusHistory.push({
      from: prevStatus,
      to: DeliveryStatus.ASSIGNED,
      actorId: admin.userId,
      note: dto.reason?.trim() || `Manually assigned by Admin ${admin.userId}`,
      at: new Date().toISOString(),
    });
    await job.save();

    if (prevPartnerId !== partner.id) {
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
    }

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_PARTNER_ASSIGNED,
        {
          deliveryId: job.id,
          orderId: job.orderId,
          suborderId: job.suborderId,
          deliveryPartnerId: partner.id,
          userId: partner.userId,
          manualAssign: true,
        },
        { producer: 'logistics-service' },
      )
      .catch(() => undefined);

    return job;
  }

  async getPartnerBatches(user: RequestUserContext) {
    const partner = await this.partnerModel.findOne({ userId: user.userId }).lean();
    if (!partner) return [];
    return this.batchModel
      .find({ partnerId: partner._id ? String(partner._id) : partner.userId })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
  }

  async getPartnerBatchDetail(user: RequestUserContext, batchId: string) {
    const batch = await this.batchModel.findById(batchId).lean();
    if (!batch) throw new NotFoundException('Delivery batch not found');
    if (user.role === UserRole.DELIVERY_PARTNER) {
      const partner = await this.partnerModel.findOne({ userId: user.userId }).lean();
      if (!partner || String(partner._id) !== batch.partnerId) {
        throw new ForbiddenException('Access denied to batch');
      }
    }
    const jobs = await this.jobModel
      .find({ _id: { $in: batch.deliveryIds } })
      .select('-deliveryOtpHash -pickupOtpHash -pickupOtpCode')
      .lean();
    return { batch, jobs };
  }

  async adminListBatches() {
    return this.batchModel.find({}).sort({ createdAt: -1 }).limit(50).lean();
  }

  // =========================================================================
  // ADMIN OPERATIONS OVERVIEW, LIVE MAP, PERFORMANCE & INTERNAL CHECKS
  // =========================================================================

  async getAdminOperationsOverview() {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [
      partners,
      activeJobs,
      deliveredToday,
      failedToday,
      returnsActive,
      zonesCount,
      batchesActive,
      pendingAppsCount,
    ] = await Promise.all([
      this.partnerModel
        .find({})
        .select(
          'fullName phone vehicleType status isOnline dutyStatus lastLat lastLng lastHeartbeatAt assignedZoneId assignedZoneName activeDeliveriesCount securityDepositStatus customerRating partnerCode',
        )
        .lean(),
      this.jobModel
        .find({
          status: {
            $nin: [
              DeliveryStatus.DELIVERED,
              DeliveryStatus.RETURN_DELIVERED,
              DeliveryStatus.CANCELLED,
            ],
          },
        })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      this.jobModel.countDocuments({
        status: { $in: [DeliveryStatus.DELIVERED, DeliveryStatus.RETURN_DELIVERED] },
        completedAt: { $gte: startOfToday },
      }),
      this.jobModel.countDocuments({
        status: { $in: [DeliveryStatus.FAILED, DeliveryStatus.DELIVERY_FAILED] },
        failedAt: { $gte: startOfToday },
      }),
      this.jobModel.countDocuments({
        jobType: 'REVERSE',
        status: { $nin: [DeliveryStatus.RETURN_DELIVERED, DeliveryStatus.CANCELLED] },
      }),
      this.zoneModel.countDocuments({ isActive: true }),
      this.batchModel.countDocuments({ status: { $in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] } }),
      this.applicationModel.countDocuments({
        status: { $in: [DeliveryPartnerStatus.SUBMITTED, DeliveryPartnerStatus.UNDER_REVIEW] },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const p of partners) {
      const k = p.dutyStatus || (p.isOnline ? DeliveryDutyStatus.ONLINE : DeliveryDutyStatus.OFFLINE);
      statusCounts[k] = (statusCounts[k] || 0) + 1;
    }

    return {
      summary: {
        totalPartners: partners.length,
        onlinePartners: partners.filter((p) => p.isOnline).length,
        deliveringPartners: statusCounts[DeliveryDutyStatus.DELIVERING] || 0,
        onBreakPartners: statusCounts[DeliveryDutyStatus.ON_BREAK] || 0,
        activeDeliveriesCount: activeJobs.length,
        deliveredToday,
        failedToday,
        returnsActive,
        zonesCount,
        batchesActive,
        pendingApplicationsCount: pendingAppsCount,
      },
      liveFleetLocations: partners.filter((p) => p.lastLat != null && p.lastLng != null),
      activeJobs,
    };
  }

  async getPartnerPerformance(user: RequestUserContext) {
    const partner = await this.partnerModel.findOne({ userId: user.userId }).lean();
    if (!partner) {
      return {
        acceptanceRatePct: 100,
        customerRating: 5.0,
        completedDeliveriesCount: 0,
        failedDeliveriesCount: 0,
        onTimeDeliveriesCount: 0,
        onTimeRatePct: 100,
        avgDeliveryMinutes: 0,
        totalOnlineMinutesToday: 0,
      };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayLogs = await this.attendanceModel
      .find({ partnerId: String(partner._id), shiftStartedAt: { $gte: startOfToday } })
      .lean();
    const totalOnlineMinutesToday = todayLogs.reduce((acc, log) => {
      if (log.isActive) {
        return acc + Math.round((Date.now() - new Date(log.shiftStartedAt).getTime()) / 60_000);
      }
      return acc + (log.totalOnlineMinutes || 0);
    }, 0);

    const totalCompleted = partner.completedDeliveriesCount || 0;
    const onTimeRatePct =
      totalCompleted > 0
        ? Math.round(((partner.onTimeDeliveriesCount || totalCompleted) / totalCompleted) * 100)
        : 100;

    return {
      partnerCode: partner.partnerCode,
      acceptanceRatePct: partner.acceptanceRatePct ?? 100,
      customerRating: partner.customerRating ?? 5.0,
      completedDeliveriesCount: totalCompleted,
      failedDeliveriesCount: partner.failedDeliveriesCount ?? 0,
      onTimeDeliveriesCount: partner.onTimeDeliveriesCount ?? 0,
      onTimeRatePct,
      avgDeliveryMinutes: partner.avgDeliveryMinutes ?? 0,
      totalOnlineMinutesToday,
    };
  }

  async internalPartnerCheck(partnerIdOrUserId: string) {
    const query = /^[a-f\d]{24}$/i.test(partnerIdOrUserId)
      ? { $or: [{ _id: partnerIdOrUserId }, { userId: partnerIdOrUserId }] }
      : { userId: partnerIdOrUserId };
    const partner = await this.partnerModel.findOne(query).lean();
    const pid = partner?._id ? String(partner._id) : partnerIdOrUserId;
    const pendingDeliveriesCount = await this.jobModel.countDocuments({
      assignedPartnerId: pid,
      status: {
        $in: [
          DeliveryStatus.ASSIGNED,
          DeliveryStatus.ACCEPTED,
          DeliveryStatus.ARRIVING_AT_PICKUP,
          DeliveryStatus.REACHED_PICKUP,
          DeliveryStatus.PICKED_UP,
          DeliveryStatus.OUT_FOR_DELIVERY,
          DeliveryStatus.REACHED_CUSTOMER,
          DeliveryStatus.RETURN_PICKUP_ASSIGNED,
          DeliveryStatus.RETURN_PICKED_UP,
          DeliveryStatus.RETURN_IN_TRANSIT,
        ],
      },
    });
    return {
      partnerId: pid,
      vehicleType: partner?.vehicleType || 'MOTORCYCLE',
      pendingDeliveriesCount,
    };
  }

  async internalDepositSync(body: { partnerId: string; depositStatus: string }) {
    await this.partnerModel.updateOne(
      { _id: body.partnerId },
      { $set: { securityDepositStatus: body.depositStatus } },
    );
    return { synced: true };
  }

  async getPartnerDeletionEligibilityInternal(userId: string) {
    const [partner, application] = await Promise.all([
      this.partnerModel.findOne({ userId }).lean(),
      this.applicationModel.findOne({ userId }).lean(),
    ]);
    const partnerId = partner?._id ? String(partner._id) : null;
    const targetIds = [userId, ...(partnerId ? [partnerId] : [])];

    const activeStatuses = [
      DeliveryStatus.ASSIGNMENT_OFFERED,
      DeliveryStatus.ASSIGNED,
      DeliveryStatus.ACCEPTED,
      DeliveryStatus.ARRIVING_AT_PICKUP,
      DeliveryStatus.REACHED_PICKUP,
      DeliveryStatus.PICKED_UP,
      DeliveryStatus.OUT_FOR_DELIVERY,
      DeliveryStatus.REACHED_CUSTOMER,
      DeliveryStatus.RETURN_PICKUP_ASSIGNED,
      DeliveryStatus.RETURN_PICKED_UP,
      DeliveryStatus.RETURN_IN_TRANSIT,
    ];

    const activeJobsCount = await this.jobModel.countDocuments({
      $or: [
        { assignedPartnerId: { $in: targetIds }, status: { $in: activeStatuses } },
        { offeredPartnerId: { $in: targetIds }, status: DeliveryStatus.ASSIGNMENT_OFFERED },
      ],
    });

    const isOnline = Boolean(
      partner?.isOnline ||
        (partner?.dutyStatus && partner.dutyStatus !== DeliveryDutyStatus.OFFLINE),
    );
    const hasActiveOffer = Boolean(partner?.currentOfferedDeliveryId);

    const blockers: string[] = [];
    if (isOnline) {
      blockers.push('Please go OFFLINE from duty before deleting your delivery partner account.');
    }
    if (activeJobsCount > 0 || hasActiveOffer) {
      blockers.push(
        `You currently have ${Math.max(activeJobsCount, hasActiveOffer ? 1 : 0)} active or offered delivery job(s). Complete them before deleting your account.`,
      );
    }

    return {
      userId,
      partnerId,
      hasPartnerProfile: Boolean(partner),
      hasApplication: Boolean(application),
      isOnline,
      activeJobsCount,
      eligible: blockers.length === 0,
      blockers,
    };
  }

  async markPartnerDeletedInternal(userId: string) {
    const partner = await this.partnerModel.findOne({ userId });
    if (partner) {
      await this.redis.client.zrem(this.GEO_KEY, partner.id).catch(() => undefined);
      await this.redis.client
        .del(`dispatch:partner:heartbeat:${partner.id}`)
        .catch(() => undefined);
      await this.closeActiveAttendanceLog(partner.id, 'ACCOUNT_DELETED');

      partner.fullName = 'Deleted Delivery Partner';
      partner.phone = 'DELETED';
      partner.citizenshipNumber = 'DELETED';
      partner.drivingLicenseNumber = null;
      partner.vehicleRegistrationNumber = null;
      partner.vehiclePhotoUrl = null;
      partner.emergencyContact = { name: 'Deleted', phone: '0000000000', relation: 'Deleted' };
      partner.documents = [];
      partner.govIdType = null;
      partner.maskedGovId = null;
      partner.maskedBankSummary = null;
      partner.encryptedBankRef = null;
      partner.isOnline = false;
      partner.dutyStatus = DeliveryDutyStatus.OFFLINE;
      partner.currentOfferedDeliveryId = null;
      partner.status = DeliveryPartnerStatus.DEACTIVATED;
      await partner.save();
    }

    await this.applicationModel.updateOne(
      { userId },
      {
        $set: {
          status: DeliveryPartnerStatus.DEACTIVATED,
          personalInfo: {},
          locationInfo: {},
          vehicleInfo: {},
          identityInfoEncrypted: {},
          bankInfoEncrypted: {},
          documents: [],
        },
      },
    );

    return {
      deleted: true,
      userId,
      partnerId: partner ? partner.id : null,
    };
  }

  // =========================================================================
  // PRIVATE HELPERS
  // =========================================================================

  private async refreshPartnerRedisPresence(
    partner: DeliveryPartnerDocument,
    heading?: number,
    speedKmh?: number,
    batteryPct?: number,
  ) {
    const timeoutSec = Number(this.configService.get<number>('PARTNER_HEARTBEAT_TIMEOUT_SEC', 180));
    await this.redis
      .setJson(
        `dispatch:partner:heartbeat:${partner.id}`,
        {
          partnerId: partner.id,
          userId: partner.userId,
          vehicleType: partner.vehicleType,
          dutyStatus: partner.dutyStatus,
          assignedZoneId: partner.assignedZoneId,
          lat: partner.lastLat,
          lng: partner.lastLng,
          heading: heading ?? null,
          speedKmh: speedKmh ?? null,
          batteryPct: batteryPct ?? null,
          seenAt: new Date().toISOString(),
        },
        timeoutSec,
      )
      .catch(() => undefined);

    if (partner.isOnline && partner.lastLat != null && partner.lastLng != null) {
      await this.redis
        .updateGeoLocation(this.GEO_KEY, partner.id, partner.lastLng, partner.lastLat)
        .catch(() => undefined);
    }
  }

  private async openOrResumeAttendanceLog(partner: DeliveryPartnerDocument) {
    const active = await this.attendanceModel.findOne({ partnerId: partner.id, isActive: true });
    if (active) {
      let extraBreak = 0;
      if (active.breakStartedAt) {
        extraBreak = Math.max(
          0,
          Math.round((Date.now() - active.breakStartedAt.getTime()) / 60_000),
        );
      }
      active.breakStartedAt = null;
      active.breakMinutesTotal = (active.breakMinutesTotal || 0) + extraBreak;
      active.dutyStatus = partner.dutyStatus;
      await active.save();
      return;
    }
    await this.attendanceModel.create({
      partnerId: partner.id,
      userId: partner.userId,
      dutyStatus: partner.dutyStatus,
      shiftStartedAt: new Date(),
      isActive: true,
    });
  }

  private async closeActiveAttendanceLog(partnerId: string, reason: string) {
    const active = await this.attendanceModel.findOne({ partnerId, isActive: true });
    if (!active) return;
    const now = new Date();
    const totalMins = Math.max(
      0,
      Math.round((now.getTime() - active.shiftStartedAt.getTime()) / 60_000) -
        (active.breakMinutesTotal || 0),
    );
    active.shiftEndedAt = now;
    active.totalOnlineMinutes = totalMins;
    active.dutyStatus = DeliveryDutyStatus.OFFLINE;
    active.disconnectReason = reason;
    active.isActive = false;
    await active.save();
  }

  private async checkServiceableZone(
    partner: DeliveryPartnerDocument,
    lat: number,
    lng: number,
  ): Promise<{ allowed: boolean; reason?: string }> {
    const activeZones = await this.zoneModel.find({ isActive: true }).lean();
    if (activeZones.length === 0) return { allowed: true };

    if (partner.assignedZoneId) {
      const assigned = activeZones.find((z) => String(z._id) === partner.assignedZoneId || z.code === partner.assignedZoneId);
      if (assigned) {
        const inside = this.routeOptimizer.isPointInZone(lat, lng, assigned);
        if (!inside) {
          return {
            allowed: false,
            reason: `Location is outside your assigned delivery zone (${assigned.name})`,
          };
        }
        return { allowed: true };
      }
    }

    const matchedAny = activeZones.some((z) => this.routeOptimizer.isPointInZone(lat, lng, z));
    if (!matchedAny) {
      return {
        allowed: false,
        reason: 'Your location is currently outside active Shopixo delivery zones',
      };
    }
    return { allowed: true };
  }

  private async syncSecurityDepositStatusFromFinance(
    partnerId: string,
    vehicleType: string,
    lastKnownStatus?: string,
  ): Promise<string> {
    try {
      const financeUrl = this.configService.get<string>(
        'FINANCE_SERVICE_URL',
        'http://localhost:3008',
      );
      const res = await axios.post<{ data?: { account?: { status?: string } } }>(
        `${financeUrl}/finance/internal/delivery-deposit/sync`,
        { partnerId, vehicleType },
        { headers: this.buildInternalHeaders(), timeout: 3000 },
      );
      return res.data?.data?.account?.status || 'NOT_REQUIRED';
    } catch {
      // Finance is unreachable: keep what we last knew instead of waiving the deposit
      return lastKnownStatus || 'NOT_REQUIRED';
    }
  }

  private buildInternalHeaders(): Record<string, string> {
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    const ctx: RequestUserContext = {
      userId: 'logistics-operations',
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
}
