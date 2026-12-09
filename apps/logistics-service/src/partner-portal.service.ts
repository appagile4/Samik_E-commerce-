import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  DeliveryPartnerStatus,
  DeliveryStatus,
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import {
  CreateReversePickupDto,
  MarkDeliveryPickupDto,
  ReportFailedDeliveryDto,
  ReviewPartnerDto,
  SavePartnerApplicationStepDto,
} from './dto/logistics.dto';
import { LogisticsService } from './logistics.service';
import {
  DeliveryJob,
  DeliveryJobDocument,
  DeliveryPartner,
  DeliveryPartnerApplication,
  DeliveryPartnerApplicationDocument,
  DeliveryPartnerDocument,
} from './schemas/logistics.schemas';

@Injectable()
export class PartnerPortalService implements OnModuleInit {
  private readonly logger = new Logger(PartnerPortalService.name);

  constructor(
    @InjectModel(DeliveryPartner.name)
    private readonly partnerModel: Model<DeliveryPartnerDocument>,
    @InjectModel(DeliveryPartnerApplication.name)
    private readonly applicationModel: Model<DeliveryPartnerApplicationDocument>,
    @InjectModel(DeliveryJob.name)
    private readonly jobModel: Model<DeliveryJobDocument>,
    private readonly logisticsService: LogisticsService,
    private readonly rabbitmq: RabbitmqService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.jobModel.collection.dropIndex('suborderId_1').catch(() => undefined);
  }

  private maskSensitiveTail(raw: unknown): string {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (val.length <= 4) return '****';
    return `${'*'.repeat(Math.max(4, val.length - 4))}${val.slice(-4)}`;
  }

  async saveApplicationStep(user: RequestUserContext, dto: SavePartnerApplicationStepDto) {
    let app = await this.applicationModel.findOne({ userId: user.userId });
    if (!app) {
      app = new this.applicationModel({
        userId: user.userId,
        applicationId: `DPAPP-${Date.now().toString(36).toUpperCase()}`,
        status: DeliveryPartnerStatus.DRAFT,
        currentStep: dto.step,
      });
    }

    if (dto.personalInfo) app.personalInfo = { ...app.personalInfo, ...dto.personalInfo };
    if (dto.locationInfo) app.locationInfo = { ...app.locationInfo, ...dto.locationInfo };
    if (dto.vehicleInfo) app.vehicleInfo = { ...app.vehicleInfo, ...dto.vehicleInfo };
    if (dto.identityInfo) {
      const idVal = String(dto.identityInfo.idNumber || dto.identityInfo.citizenshipNumber || '');
      app.identityInfoEncrypted = {
        ...app.identityInfoEncrypted,
        idType: dto.identityInfo.idType || 'CITIZENSHIP',
        maskedIdNumber: idVal
          ? this.maskSensitiveTail(idVal)
          : app.identityInfoEncrypted?.maskedIdNumber,
        drivingLicenseNumber:
          dto.identityInfo.drivingLicenseNumber || app.identityInfoEncrypted?.drivingLicenseNumber,
        panNumber: dto.identityInfo.panNumber
          ? this.maskSensitiveTail(dto.identityInfo.panNumber)
          : app.identityInfoEncrypted?.panNumber,
      };
    }
    if (dto.bankInfo) {
      const acct = String(dto.bankInfo.accountNumber || '');
      app.bankInfoEncrypted = {
        accountHolderName: dto.bankInfo.accountHolderName || '',
        bankName: dto.bankInfo.bankName || '',
        maskedAccountNumber: acct ? this.maskSensitiveTail(acct) : '',
        ifscCode: dto.bankInfo.ifscCode || dto.bankInfo.branchCode || '',
        upiId: dto.bankInfo.upiId || null,
        verificationStatus: 'PENDING_VERIFICATION',
      };
    }
    if (dto.workPreferences) {
      app.workPreferences = { ...app.workPreferences, ...dto.workPreferences };
    }
    if (dto.documents?.length) {
      const merged = [...app.documents];
      for (const doc of dto.documents) {
        const idx = merged.findIndex((d) => d.docType === doc.docType);
        const entry = {
          docType: doc.docType,
          cloudinaryPublicId: doc.cloudinaryPublicId,
          originalFileName: doc.originalFileName,
          verified: false,
          uploadedAt: new Date().toISOString(),
        };
        if (idx >= 0) merged[idx] = entry;
        else merged.push(entry);
      }
      app.documents = merged;
    }
    if (dto.acceptedPolicies?.length) {
      app.acceptedPolicies = dto.acceptedPolicies.map((p) => ({
        policyType: p.policyType,
        version: p.version,
        acceptedAt: new Date().toISOString(),
      }));
    }

    app.currentStep = Math.max(app.currentStep, dto.step);

    if (dto.submit) {
      app.status = DeliveryPartnerStatus.SUBMITTED;
      app.submittedAt = new Date();
      const personal = app.personalInfo || {};
      const location = app.locationInfo || {};
      const vehicle = app.vehicleInfo || {};
      const identity = app.identityInfoEncrypted || {};
      const bank = app.bankInfoEncrypted || {};
      const prefs = app.workPreferences || {};

      const partner = await this.partnerModel.findOneAndUpdate(
        { userId: user.userId },
        {
          $set: {
            userId: user.userId,
            fullName: String(personal.fullName || user.email),
            phone: String(personal.mobile || personal.phone || '+9779800000000'),
            citizenshipNumber: String(identity.maskedIdNumber || 'PENDING'),
            govIdType: String(identity.idType || 'CITIZENSHIP'),
            maskedGovId: String(identity.maskedIdNumber || 'PENDING'),
            dateOfBirth: personal.dateOfBirth ? String(personal.dateOfBirth) : null,
            currentAddress: location.currentAddress ? String(location.currentAddress) : null,
            permanentAddress: location.permanentAddress ? String(location.permanentAddress) : null,
            profilePhotoUrl: personal.profilePhotoUrl ? String(personal.profilePhotoUrl) : null,
            province: String(location.province || 'Bagmati'),
            district: String(location.district || 'Kathmandu'),
            municipality: String(location.municipality || 'Kathmandu'),
            vehicleType: String(vehicle.vehicleType || 'MOTORCYCLE'),
            vehicleRegistrationNumber: vehicle.registrationNumber
              ? String(vehicle.registrationNumber)
              : null,
            drivingLicenseNumber: identity.drivingLicenseNumber
              ? String(identity.drivingLicenseNumber)
              : null,
            workType: String(prefs.workType || 'FULL_TIME'),
            preferredZones: Array.isArray(prefs.preferredZones)
              ? prefs.preferredZones.map(String)
              : [],
            maxDistanceKm: Number(prefs.maxDistanceKm || 15),
            maskedBankSummary: bank.maskedAccountNumber
              ? {
                  accountHolderName: String(bank.accountHolderName || ''),
                  bankName: String(bank.bankName || ''),
                  maskedAccountNumber: String(bank.maskedAccountNumber || ''),
                  ifscCode: String(bank.ifscCode || ''),
                  verificationStatus: 'PENDING_VERIFICATION',
                }
              : null,
            emergencyContact: {
              name: String(personal.emergencyName || 'Emergency Contact'),
              phone: String(personal.emergencyPhone || personal.mobile || '+9779800000000'),
              relation: String(personal.emergencyRelation || 'Family'),
            },
            documents: app.documents.map((d) => ({
              docType: d.docType,
              cloudinaryPublicId: d.cloudinaryPublicId,
              uploadedAt: d.uploadedAt,
            })),
            status: DeliveryPartnerStatus.SUBMITTED,
          },
        },
        { upsert: true, new: true },
      );

      await this.rabbitmq.publish(
        DomainEventName.DELIVERY_PARTNER_REGISTERED,
        {
          applicationId: app.applicationId,
          partnerId: partner.id,
          userId: user.userId,
          fullName: partner.fullName,
        },
        { producer: 'logistics-service' },
      );
    }

    await app.save();
    return app;
  }

  async getMyApplicationAndProfile(user: RequestUserContext) {
    const [application, partner] = await Promise.all([
      this.applicationModel.findOne({ userId: user.userId }).lean(),
      this.partnerModel.findOne({ userId: user.userId }).lean(),
    ]);

    const partnerId = partner?._id ? String(partner._id) : null;
    const stats = partnerId
      ? {
          activeCount: await this.jobModel.countDocuments({
            assignedPartnerId: partnerId,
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
              ],
            },
          }),
          completedCount: await this.jobModel.countDocuments({
            assignedPartnerId: partnerId,
            status: { $in: [DeliveryStatus.DELIVERED, DeliveryStatus.RETURN_DELIVERED] },
          }),
          failedCount: await this.jobModel.countDocuments({
            assignedPartnerId: partnerId,
            status: { $in: [DeliveryStatus.FAILED, DeliveryStatus.DELIVERY_FAILED] },
          }),
          offeredCount: await this.jobModel.countDocuments({
            offeredPartnerId: partnerId,
            status: { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] },
          }),
        }
      : { activeCount: 0, completedCount: 0, failedCount: 0, offeredCount: 0 };

    return { application, partner, stats };
  }

  async adminReviewPartnerOrApplication(
    admin: RequestUserContext,
    targetId: string,
    dto: ReviewPartnerDto,
  ) {
    let partner = await this.partnerModel.findById(targetId);
    let application = await this.applicationModel.findOne({
      $or: [{ _id: targetId }, { userId: partner?.userId || targetId }],
    });

    if (!partner && application) {
      partner = await this.partnerModel.findOne({ userId: application.userId });
    }
    if (!partner && !application) {
      throw new NotFoundException('Delivery partner record or application not found');
    }

    const effectiveUserId = partner?.userId || application!.userId;

    if (partner) {
      partner.status = dto.status;
      partner.rejectionReason = dto.reason ?? null;
      if (dto.compensationModelType) partner.compensationModelType = dto.compensationModelType;
      if (dto.trainingCompleted !== undefined) partner.trainingCompleted = dto.trainingCompleted;
      if (dto.status === DeliveryPartnerStatus.ACTIVE) partner.trainingCompleted = true;
      await partner.save();
    }

    if (application) {
      application.status = dto.status;
      application.rejectionReason = dto.reason ?? null;
      application.reviewedBy = admin.userId;
      await application.save();
    }

    if (
      dto.status === DeliveryPartnerStatus.APPROVED ||
      dto.status === DeliveryPartnerStatus.ACTIVE
    ) {
      // Promote user role to DELIVERY_PARTNER in identity-service & bind deliveryPartnerId
      try {
        const identityUrl = this.configService.get<string>(
          'IDENTITY_SERVICE_URL',
          'http://localhost:3001',
        );
        const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
        const encoded = Buffer.from(
          JSON.stringify({
            userId: admin.userId,
            email: admin.email,
            role: UserRole.SUPER_ADMIN,
            permissions: Object.values(Permission),
          }),
          'utf8',
        ).toString('base64');
        await axios.post(
          `${identityUrl}/auth/internal/delivery-partner-link`,
          { userId: effectiveUserId, deliveryPartnerId: partner?.id || effectiveUserId },
          {
            headers: {
              'x-internal-user-context': encoded,
              'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
              'x-internal-service-caller': 'logistics-service',
            },
            timeout: 5000,
          },
        );
      } catch (err) {
        this.logger.warn(
          `Identity link deferred for ${effectiveUserId}: ${(err as Error).message}`,
        );
      }

      await this.rabbitmq.publish(
        DomainEventName.DELIVERY_PARTNER_APPROVED,
        {
          userId: effectiveUserId,
          partnerId: partner?.id || effectiveUserId,
          status: dto.status,
        },
        { producer: 'logistics-service' },
      );
    }

    return { partner, application };
  }

  async adminListApplications(query: { status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'ALL') filter.status = query.status;
    const [items, total] = await Promise.all([
      this.applicationModel
        .find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.applicationModel.countDocuments(filter),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async getPartnerTasks(user: RequestUserContext, filter: { jobType?: string; bucket?: string }) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Delivery partner profile not found');

    const query: Record<string, unknown> = {};
    if (filter.jobType && filter.jobType !== 'ALL') {
      query.jobType = filter.jobType;
    }

    if (filter.bucket === 'OFFERED') {
      query.offeredPartnerId = partner.id;
      query.status = { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] };
    } else if (filter.bucket === 'HISTORY') {
      query.assignedPartnerId = partner.id;
      query.status = {
        $in: [
          DeliveryStatus.DELIVERED,
          DeliveryStatus.RETURN_DELIVERED,
          DeliveryStatus.FAILED,
          DeliveryStatus.DELIVERY_FAILED,
          DeliveryStatus.CANCELLED,
        ],
      };
    } else {
      query.$or = [{ offeredPartnerId: partner.id }, { assignedPartnerId: partner.id }];
    }

    const jobs = await this.jobModel
      .find(query)
      .select('-deliveryOtpHash')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return { partnerId: partner.id, jobs };
  }

  async getPartnerTaskDetail(user: RequestUserContext, deliveryId: string) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const job = await this.jobModel.findById(deliveryId).select('-deliveryOtpHash').lean();
    if (!job) throw new NotFoundException('Delivery task not found');
    if (job.assignedPartnerId !== partner.id && job.offeredPartnerId !== partner.id) {
      throw new ForbiddenException('You are not authorized to view this delivery task');
    }
    return job;
  }

  async recordPickupWithProof(
    user: RequestUserContext,
    deliveryId: string,
    dto: MarkDeliveryPickupDto,
  ) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');
    if (job.assignedPartnerId !== partner.id) {
      throw new ForbiddenException('Only assigned delivery partner can confirm pickup');
    }

    const prev = job.status;
    job.status =
      job.jobType === 'REVERSE' ? DeliveryStatus.RETURN_PICKED_UP : DeliveryStatus.PICKED_UP;
    if (dto.barcodeScanned) job.barcodeScanned = dto.barcodeScanned;
    if (dto.pickupProofUrl) job.pickupProofUrl = dto.pickupProofUrl;
    if (dto.packageCount) job.packageCount = dto.packageCount;
    job.statusHistory.push({
      from: prev,
      to: job.status,
      actorId: user.userId,
      note: dto.barcodeScanned ? `Picked up (barcode ${dto.barcodeScanned})` : 'Parcel picked up',
      at: new Date().toISOString(),
    });
    await job.save();

    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_PICKED_UP,
      {
        deliveryId: job.id,
        jobType: job.jobType || 'FORWARD',
        returnRequestId: job.returnRequestId ?? null,
        orderId: job.orderId,
        suborderId: job.suborderId,
        partnerId: partner.id,
      },
      { producer: 'logistics-service' },
    );

    return job;
  }

  async reportFailedDelivery(
    user: RequestUserContext,
    deliveryId: string,
    dto: ReportFailedDeliveryDto,
  ) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const job = await this.jobModel.findById(deliveryId);
    if (!job) throw new NotFoundException('Delivery job not found');
    if (job.assignedPartnerId !== partner.id) {
      throw new ForbiddenException('Only assigned delivery partner can report delivery failure');
    }

    const prev = job.status;
    job.status = DeliveryStatus.FAILED;
    job.failureReason = `${dto.reason}${dto.note ? `: ${dto.note}` : ''}`;
    job.failedAt = new Date();
    if (dto.proofUrl) job.deliveryProofUrl = dto.proofUrl;
    job.statusHistory.push({
      from: prev,
      to: DeliveryStatus.FAILED,
      actorId: user.userId,
      note: job.failureReason,
      at: new Date().toISOString(),
    });
    await job.save();

    await this.partnerModel.updateOne(
      { _id: partner.id, activeDeliveriesCount: { $gt: 0 } },
      { $inc: { activeDeliveriesCount: -1 } },
    );

    await this.rabbitmq.publish(
      DomainEventName.DELIVERY_FAILED,
      {
        deliveryId: job.id,
        suborderId: job.suborderId,
        orderId: job.orderId,
        partnerId: partner.id,
        reason: job.failureReason,
      },
      { producer: 'logistics-service' },
    );

    return job;
  }

  async createReversePickupJob(dto: CreateReversePickupDto) {
    const existing = await this.jobModel.findOne({
      suborderId: dto.suborderId,
      jobType: 'REVERSE',
      returnRequestId: dto.returnRequestId,
    });
    if (existing) return existing;

    const deliveryOtp = CryptoSecurityUtil.generateNumericOtp(6);
    const secret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
    const deliveryOtpHash = CryptoSecurityUtil.hmacHash(`${dto.suborderId}:${deliveryOtp}`, secret);

    const job = await this.jobModel.create({
      orderId: dto.orderId,
      suborderId: dto.suborderId,
      vendorId: dto.vendorId,
      storeId: dto.storeId,
      pickupLat: dto.pickupLat,
      pickupLng: dto.pickupLng,
      dropLat: 27.7172,
      dropLng: 85.324,
      distanceKm: dto.distanceKm ?? 3,
      codAmountToCollect: '0.00',
      jobType: 'REVERSE',
      returnRequestId: dto.returnRequestId,
      status: DeliveryStatus.SEARCHING_PARTNER,
      deliveryOtpHash,
      statusHistory: [
        {
          from: null,
          to: DeliveryStatus.SEARCHING_PARTNER,
          actorId: 'SYSTEM_REVERSE',
          note: `Reverse pickup for return ${dto.returnRequestId}`,
          at: new Date().toISOString(),
        },
      ],
    });

    await this.logisticsService.offerToNextPartner(job);

    if (job.status === DeliveryStatus.ASSIGNED || job.offeredPartnerId) {
      throwIfInvalid(job);
    }

    return job;
  }
}

function throwIfInvalid(_job: DeliveryJobDocument) {
  if (!_job) throw new BadRequestException('Invalid reverse delivery job');
}
