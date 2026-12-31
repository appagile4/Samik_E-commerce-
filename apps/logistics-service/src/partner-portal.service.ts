import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Types, type Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  DELIVERY_REJECTION_CATEGORY_LABELS,
  DeliveryDutyStatus,
  DeliveryPartnerStatus,
  DeliveryRejectionCategory,
  DeliveryStatus,
  getVehicleCapabilities,
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { issueDeliveryOtp } from './delivery-otp.util';
import {
  CreateReplacementDeliveryDto,
  CreateReversePickupDto,
  MarkDeliveryPickupDto,
  RejectDeliveryPartnerDto,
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
  Warehouse,
  WarehouseDocument,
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
    @Optional()
    @InjectModel(Warehouse.name)
    private readonly warehouseModel?: Model<WarehouseDocument>,
    @Optional()
    private readonly redis?: RedisService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.jobModel.collection.dropIndex('suborderId_1').catch(() => undefined);
    await this.jobModel.collection.dropIndex('suborderId_1_jobType_1').catch(() => undefined);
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
        idType: dto.identityInfo.idType || app.identityInfoEncrypted?.idType || 'CITIZENSHIP',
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
      const acct = String(dto.bankInfo.accountNumber || '').trim();
      const encKey =
        this.configService.get<string>('ENCRYPTION_KEY') ||
        this.configService.get<string>('JWT_REFRESH_SECRET') ||
        'shopixo-dev-encryption-fallback-key32';
      const savedBank = (app.bankInfoEncrypted ?? {}) as Record<string, unknown>;
      // A blank field means "not changed": the form never gets the full account number back
      const details = {
        accountHolderName: dto.bankInfo.accountHolderName || savedBank.accountHolderName || '',
        bankName: dto.bankInfo.bankName || savedBank.bankName || '',
        ifscCode: dto.bankInfo.ifscCode || dto.bankInfo.branchCode || savedBank.ifscCode || '',
        upiId: dto.bankInfo.upiId || savedBank.upiId || null,
      };
      const bankChanged =
        Boolean(acct) ||
        (Object.keys(details) as Array<keyof typeof details>).some(
          (key) => (details[key] || '') !== (savedBank[key] || ''),
        );
      app.bankInfoEncrypted = {
        ...details,
        maskedAccountNumber: acct
          ? this.maskSensitiveTail(acct)
          : app.bankInfoEncrypted?.maskedAccountNumber || '',
        encryptedAccountNumber: acct
          ? CryptoSecurityUtil.encryptSensitive(acct, encKey)
          : app.bankInfoEncrypted?.encryptedAccountNumber || null,
        verificationStatus:
          !bankChanged && savedBank.verificationStatus
            ? savedBank.verificationStatus
            : 'PENDING_VERIFICATION',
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

      const vehicleType = String(vehicle.vehicleType || 'MOTORCYCLE').toUpperCase();
      const caps = getVehicleCapabilities(vehicleType);
      const existingPartner = await this.partnerModel.findOne({ userId: user.userId }).select('partnerCode').lean();
      const partnerCode =
        existingPartner?.partnerCode ||
        `SHX-DP-${Math.random().toString(36).slice(2, 6).toUpperCase()}${Date.now().toString().slice(-3)}`;

      const partner = await this.partnerModel.findOneAndUpdate(
        { userId: user.userId },
        {
          $set: {
            userId: user.userId,
            partnerCode,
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
            vehicleType,
            vehicleBrand: vehicle.brand ? String(vehicle.brand) : null,
            vehicleModel: vehicle.model ? String(vehicle.model) : null,
            fuelType: vehicle.fuelType ? String(vehicle.fuelType) : null,
            vehicleCapacityKg: Number(vehicle.capacityKg || caps.defaultMaxWeightKg),
            maxConcurrentDeliveries: caps.defaultMaxConcurrentOrders,
            vehiclePhotoUrl: vehicle.vehiclePhotoUrl ? String(vehicle.vehiclePhotoUrl) : null,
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
            maxDistanceKm: Number(prefs.maxDistanceKm || caps.defaultMaxDistanceKm),
            maskedBankSummary: bank.maskedAccountNumber
              ? {
                  accountHolderName: String(bank.accountHolderName || ''),
                  bankName: String(bank.bankName || ''),
                  maskedAccountNumber: String(bank.maskedAccountNumber || ''),
                  ifscCode: String(bank.ifscCode || ''),
                  verificationStatus: String(bank.verificationStatus || 'PENDING_VERIFICATION'),
                }
              : null,
            encryptedBankRef: bank.encryptedAccountNumber ? String(bank.encryptedAccountNumber) : null,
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

      await this.syncPartnerIdentityAndDeposit(user.userId, partner.id, vehicleType, false);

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

  async getMyApplicationAndProfile(user: RequestUserContext): Promise<{
    application: unknown;
    partner: Record<string, unknown> | null;
    stats: {
      activeCount: number;
      completedCount: number;
      failedCount: number;
      offeredCount: number;
    };
    rejectionDetails: Record<string, unknown> | null;
    depositRefundSummary: Record<string, unknown> | null;
  }> {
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
            $or: [
              {
                offeredPartnerId: partnerId,
                status: { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] },
                $or: [{ offerExpiresAt: null }, { offerExpiresAt: { $gt: new Date() } }],
              },
              ...(partner && this.isPartnerEligibleForOpenOrders(partner)
                ? [
                    {
                      assignedPartnerId: null,
                      status: { $in: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CREATED] },
                      rejectedPartnerIds: { $ne: partnerId },
                    },
                  ]
                : []),
            ],
          }),
        }
      : { activeCount: 0, completedCount: 0, failedCount: 0, offeredCount: 0 };

    const effectivePartnerId = partnerId || user.userId;
    const depositSummary = await this.fetchFinanceDepositEligibility(effectivePartnerId);
    const effectiveStatus = String(
      partner?.status || application?.status || '',
    ).toUpperCase();
    const rawCat =
      (partner as { rejectionCategory?: string | null } | null)?.rejectionCategory ||
      (application as { rejectionCategory?: string | null } | null)?.rejectionCategory ||
      null;
    const rejectionCategoryLabel = rawCat
      ? DELIVERY_REJECTION_CATEGORY_LABELS[rawCat as DeliveryRejectionCategory] || rawCat
      : null;

    const rejectionDetails =
      effectiveStatus === DeliveryPartnerStatus.REJECTED || depositSummary?.latestRejection
        ? {
            rejected: effectiveStatus === DeliveryPartnerStatus.REJECTED,
            rejectionCategory:
              rawCat ||
              ((depositSummary?.latestRejection as { rejectionCategory?: string } | null)
                ?.rejectionCategory ??
                null),
            rejectionCategoryLabel,
            rejectionReason:
              partner?.rejectionReason ||
              application?.rejectionReason ||
              ((depositSummary?.latestRejection as { rejectionReason?: string } | null)
                ?.rejectionReason ??
                null),
            rejectedAt:
              (partner as { rejectedAt?: Date | string | null } | null)?.rejectedAt ||
              (application as { rejectedAt?: Date | string | null } | null)?.rejectedAt ||
              ((depositSummary?.latestRejection as { rejectedAt?: string } | null)?.rejectedAt ??
                null),
          }
        : null;

    return {
      application,
      partner: partner
        ? {
            ...partner,
            rejectionCategoryLabel,
          }
        : null,
      stats,
      rejectionDetails,
      depositRefundSummary: depositSummary,
    };
  }

  private async resolvePartnerAndApplication(targetId: string) {
    const isObjId = Types.ObjectId.isValid(targetId);
    let partner = isObjId
      ? await this.partnerModel.findById(targetId).catch(() => null)
      : await this.partnerModel.findOne({ userId: targetId });
    if (!partner) {
      partner = await this.partnerModel.findOne({ userId: targetId });
    }

    const appOr: Record<string, unknown>[] = [{ userId: partner?.userId || targetId }, { applicationId: targetId }];
    if (isObjId) appOr.unshift({ _id: new Types.ObjectId(targetId) });
    const application = await this.applicationModel.findOne({ $or: appOr });

    if (!partner && application) {
      partner = await this.partnerModel.findOne({ userId: application.userId });
    }
    if (!partner && !application) {
      throw new NotFoundException('Delivery partner record or application not found');
    }
    return { partner, application };
  }

  async rejectDeliveryPartner(
    admin: RequestUserContext,
    targetId: string,
    dto: RejectDeliveryPartnerDto,
  ): Promise<{
    partner: unknown;
    application: unknown;
    rejectionCategoryLabel: string;
    rejectionRecord: unknown;
    refundRequest: unknown;
  }> {
    const reason = String(dto.reason || '').trim();
    if (reason.length < 5) {
      throw new BadRequestException('A detailed rejection reason (at least 5 characters) is mandatory.');
    }
    const validCategories = new Set<string>(Object.values(DeliveryRejectionCategory));
    if (!dto.rejectionCategory || !validCategories.has(dto.rejectionCategory)) {
      throw new BadRequestException('A valid rejection category is required.');
    }

    const { partner, application } = await this.resolvePartnerAndApplication(targetId);
    const effectiveUserId = partner?.userId || application!.userId;
    const effectivePartnerId = partner?.id || effectiveUserId;

    if (
      (partner && partner.status === DeliveryPartnerStatus.REJECTED) ||
      (!partner && application?.status === DeliveryPartnerStatus.REJECTED)
    ) {
      throw new ConflictException({
        message: 'Delivery rider application has already been rejected.',
        errorCode: 'PARTNER_ALREADY_REJECTED',
      });
    }

    if (partner) {
      const activeJobsCount = await this.jobModel.countDocuments({
        assignedPartnerId: partner.id,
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
      });
      if (activeJobsCount > 0 || (partner.activeDeliveriesCount || 0) > 0) {
        throw new ConflictException({
          message:
            'Rider currently has active delivery assignment(s). Reassign or complete active deliveries before rejecting.',
          errorCode: 'RIDER_HAS_ACTIVE_DELIVERY',
        });
      }

      if (partner.currentOfferedDeliveryId) {
        const offeredJob = await this.jobModel
          .findById(partner.currentOfferedDeliveryId)
          .catch(() => null);
        if (
          offeredJob &&
          offeredJob.offeredPartnerId === partner.id &&
          (offeredJob.status === DeliveryStatus.ASSIGNMENT_OFFERED ||
            offeredJob.status === DeliveryStatus.OFFERED)
        ) {
          if (!offeredJob.rejectedPartnerIds.includes(partner.id)) {
            offeredJob.rejectedPartnerIds.push(partner.id);
          }
          offeredJob.offeredPartnerId = null;
          offeredJob.offerExpiresAt = null;
          offeredJob.status = DeliveryStatus.SEARCHING_PARTNER;
          await offeredJob.save();
          await this.logisticsService?.offerToNextPartner?.(offeredJob).catch(() => undefined);
        }
      }

      if (this.redis?.client) {
        await Promise.allSettled([
          this.redis.client.zrem('dispatch:partners:geo', partner.id),
          this.redis.client.del(`dispatch:partner:heartbeat:${partner.id}`),
          this.redis.client.del(`dispatch:partner:offer:${partner.id}`),
        ]);
      }
    }

    const now = new Date();
    if (partner) {
      partner.status = DeliveryPartnerStatus.REJECTED;
      partner.rejectionCategory = dto.rejectionCategory;
      partner.rejectionReason = reason;
      partner.rejectedBy = admin.userId;
      partner.rejectedAt = now;
      partner.isOnline = false;
      partner.dutyStatus = DeliveryDutyStatus.SUSPENDED;
      partner.currentOfferedDeliveryId = null;
      if (dto.internalRemarks !== undefined) {
        partner.internalAdminRemarks = dto.internalRemarks;
      }
      partner.kycAuditTrail = [
        ...(partner.kycAuditTrail || []),
        {
          actorId: admin.userId,
          actorRole: admin.role,
          action: 'PARTNER_REJECTED',
          status: DeliveryPartnerStatus.REJECTED,
          rejectionCategory: dto.rejectionCategory,
          notes: reason,
          at: now.toISOString(),
        },
      ];
      await partner.save({ validateModifiedOnly: true });
    }

    if (application) {
      application.status = DeliveryPartnerStatus.REJECTED;
      application.rejectionCategory = dto.rejectionCategory;
      application.rejectionReason = reason;
      application.rejectedBy = admin.userId;
      application.rejectedAt = now;
      application.reviewedBy = admin.userId;
      if (dto.documentDecisions?.length) {
        application.documents = application.documents.map((doc) => {
          const decision = dto.documentDecisions?.find((d) => d.docType === doc.docType);
          return decision ? { ...doc, verified: Boolean(decision.verified) } : doc;
        });
      }
      await application.save({ validateModifiedOnly: true });
    }

    const riderName =
      partner?.fullName ||
      String((application?.personalInfo as { fullName?: string } | undefined)?.fullName || '') ||
      undefined;
    const riderPhone =
      partner?.phone ||
      String((application?.personalInfo as { phone?: string } | undefined)?.phone || '') ||
      undefined;
    const vehicleType = partner?.vehicleType || 'MOTORCYCLE';

    const rejectionDepositOutcome = await this.notifyFinanceRiderRejected({
      partnerId: effectivePartnerId,
      userId: effectiveUserId,
      applicationId: application?.applicationId || application?.id,
      riderName,
      riderPhone,
      vehicleType,
      rejectionCategory: dto.rejectionCategory,
      rejectionReason: reason,
      rejectedBy: admin.userId,
      rejectedByRole: admin.role,
      rejectedAt: now.toISOString(),
      pendingDeliveriesCount: 0,
      idempotencyKey: `rej:${effectivePartnerId}:${now.toISOString()}`,
    });

    const catLabel =
      DELIVERY_REJECTION_CATEGORY_LABELS[dto.rejectionCategory] || dto.rejectionCategory;
    await this.publishOrFallbackEngagementEvent(DomainEventName.DELIVERY_KYC_STATUS_CHANGED, {
      userId: effectiveUserId,
      partnerId: effectivePartnerId,
      status: DeliveryPartnerStatus.REJECTED,
      rejectionCategory: dto.rejectionCategory,
      rejectionCategoryLabel: catLabel,
      reason,
      rejectedAt: now.toISOString(),
      actionUrl: '/onboarding/application-status',
    });

    return {
      partner,
      application,
      rejectionCategoryLabel: catLabel,
      rejectionRecord: rejectionDepositOutcome?.rejectionRecord ?? null,
      refundRequest: rejectionDepositOutcome?.refundRequest ?? null,
    };
  }

  async getAdminPartnerRejectionDetails(partnerIdOrAppId: string): Promise<{
    partner: unknown;
    application: unknown;
    rejectionCategoryLabel: string | null;
    depositEligibility: Record<string, unknown> | null;
  }> {
    const { partner, application } = await this.resolvePartnerAndApplication(partnerIdOrAppId);
    const effectivePartnerId = partner?.id || partner?.userId || application!.userId;
    const depositEligibility = await this.fetchFinanceDepositEligibility(effectivePartnerId);
    const rawCat =
      (partner as { rejectionCategory?: string | null } | null)?.rejectionCategory ||
      (application as { rejectionCategory?: string | null } | null)?.rejectionCategory ||
      null;
    const rejectionCategoryLabel = rawCat
      ? DELIVERY_REJECTION_CATEGORY_LABELS[rawCat as DeliveryRejectionCategory] || rawCat
      : null;

    return {
      partner,
      application,
      rejectionCategoryLabel,
      depositEligibility,
    };
  }

  async adminReviewPartnerOrApplication(
    admin: RequestUserContext,
    targetId: string,
    dto: ReviewPartnerDto,
  ) {
    if (dto.status === DeliveryPartnerStatus.REJECTED) {
      return this.rejectDeliveryPartner(admin, targetId, {
        rejectionCategory: dto.rejectionCategory || DeliveryRejectionCategory.OTHER,
        reason: dto.reason || 'Application rejected during admin review',
        internalRemarks: dto.internalRemarks,
        documentDecisions: dto.documentDecisions,
      });
    }

    const { partner, application } = await this.resolvePartnerAndApplication(targetId);
    const effectiveUserId = partner?.userId || application!.userId;

    if (partner) {
      partner.status = dto.status;
      partner.rejectionReason = dto.reason ?? null;
      if (dto.status === DeliveryPartnerStatus.APPROVED || dto.status === DeliveryPartnerStatus.ACTIVE) {
        partner.rejectionCategory = null;
        partner.rejectedBy = null;
        partner.rejectedAt = null;
        // Rejecting or suspending locks duty; approving again has to unlock it
        if (partner.dutyStatus === DeliveryDutyStatus.SUSPENDED) {
          partner.dutyStatus = DeliveryDutyStatus.OFFLINE;
        }
      }
      if (dto.compensationModelType) partner.compensationModelType = dto.compensationModelType;
      if (dto.trainingCompleted !== undefined) partner.trainingCompleted = dto.trainingCompleted;
      if (dto.status === DeliveryPartnerStatus.ACTIVE) partner.trainingCompleted = true;
      if (dto.assignedZoneId !== undefined) partner.assignedZoneId = dto.assignedZoneId || null;
      if (dto.assignedZoneName !== undefined) partner.assignedZoneName = dto.assignedZoneName || null;
      if (dto.vehicleType) {
        const vt = dto.vehicleType.trim().toUpperCase();
        const caps = getVehicleCapabilities(vt);
        partner.vehicleType = vt;
        partner.vehicleCapacityKg = caps.defaultMaxWeightKg;
        partner.maxConcurrentDeliveries = 1;
        partner.maxDistanceKm = caps.defaultMaxDistanceKm;
      }
      if (dto.internalRemarks !== undefined) partner.internalAdminRemarks = dto.internalRemarks;
      if (dto.status === DeliveryPartnerStatus.SUSPENDED) {
        partner.isOnline = false;
        partner.dutyStatus = DeliveryDutyStatus.SUSPENDED;
      }
      if (!partner.partnerCode) {
        partner.partnerCode = `SHX-DP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      }
      partner.kycAuditTrail = [
        ...(partner.kycAuditTrail || []),
        {
          actorId: admin.userId,
          actorRole: admin.role,
          action: 'ADMIN_REVIEW',
          status: dto.status,
          notes: dto.reason || dto.internalRemarks || undefined,
          at: new Date().toISOString(),
        },
      ];
      await partner.save({ validateModifiedOnly: true });
    }

    if (application) {
      application.status = dto.status;
      application.rejectionReason = dto.reason ?? null;
      application.reviewedBy = admin.userId;
      if (dto.status === DeliveryPartnerStatus.APPROVED || dto.status === DeliveryPartnerStatus.ACTIVE) {
        application.rejectionCategory = null;
        application.rejectedBy = null;
        application.rejectedAt = null;
      }
      if (dto.documentDecisions?.length) {
        application.documents = application.documents.map((doc) => {
          const decision = dto.documentDecisions?.find((d) => d.docType === doc.docType);
          return decision ? { ...doc, verified: Boolean(decision.verified) } : doc;
        });
      }
      await application.save({ validateModifiedOnly: true });
    }

    await this.syncPartnerIdentityAndDeposit(
      effectiveUserId,
      partner?.id || effectiveUserId,
      partner?.vehicleType || 'MOTORCYCLE',
      dto.status === DeliveryPartnerStatus.APPROVED || dto.status === DeliveryPartnerStatus.ACTIVE,
    );

    await this.publishOrFallbackEngagementEvent(DomainEventName.DELIVERY_KYC_STATUS_CHANGED, {
      userId: effectiveUserId,
      partnerId: partner?.id || effectiveUserId,
      status: dto.status,
      reason: dto.reason || null,
    });

    if (
      dto.status === DeliveryPartnerStatus.APPROVED ||
      dto.status === DeliveryPartnerStatus.ACTIVE
    ) {
      await this.publishOrFallbackEngagementEvent(DomainEventName.DELIVERY_PARTNER_APPROVED, {
        userId: effectiveUserId,
        partnerId: partner?.id || effectiveUserId,
        status: dto.status,
      });
    }

    return { partner, application };
  }

  private buildInternalHeaders() {
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    const encoded = Buffer.from(
      JSON.stringify({
        userId: 'logistics-internal-sync',
        email: 'logistics@shopixo.internal',
        role: UserRole.SUPER_ADMIN,
        permissions: Object.values(Permission),
      }),
      'utf8',
    ).toString('base64');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
      'x-internal-service-caller': 'logistics-service',
    };
  }

  private async publishOrFallbackEngagementEvent(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const published = await this.rabbitmq
      .publish(eventName, payload, { producer: 'logistics-service' })
      .catch(() => false);
    if (published) return;

    try {
      const engagementUrl = this.configService.get<string>(
        'ENGAGEMENT_SERVICE_URL',
        'http://localhost:3007',
      );
      await axios.post(
        `${engagementUrl}/notifications/internal/dispatch`,
        { eventName, payload },
        { headers: this.buildInternalHeaders(), timeout: 4000 },
      );
    } catch (err) {
      this.logger.warn(
        `Engagement HTTP fallback for ${eventName} deferred: ${(err as Error).message}`,
      );
    }
  }

  private async fetchFinanceDepositEligibility(
    partnerId: string,
  ): Promise<Record<string, unknown> | null> {
    if (!partnerId) return null;
    try {
      const financeUrl = this.configService.get<string>(
        'FINANCE_SERVICE_URL',
        'http://localhost:3008',
      );
      const res = await axios.get<{ data?: Record<string, unknown> } & Record<string, unknown>>(
        `${financeUrl}/admin/finance/security-deposits/eligibility/${partnerId}`,
        { headers: this.buildInternalHeaders(), timeout: 10000 },
      );
      return (res.data?.data ?? res.data ?? null) as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }

  private async notifyFinanceRiderRejected(payload: {
    partnerId: string;
    userId: string;
    applicationId?: string;
    riderName?: string;
    riderPhone?: string;
    vehicleType?: string;
    rejectionCategory: DeliveryRejectionCategory;
    rejectionReason: string;
    rejectedBy: string;
    rejectedByRole?: string;
    rejectedAt: string;
    pendingDeliveriesCount: number;
    idempotencyKey: string;
  }): Promise<{ rejectionRecord?: unknown; refundRequest?: unknown } | null> {
    try {
      const identityUrl = this.configService.get<string>(
        'IDENTITY_SERVICE_URL',
        'http://localhost:3001',
      );
      const financeUrl = this.configService.get<string>(
        'FINANCE_SERVICE_URL',
        'http://localhost:3008',
      );
      const headers = this.buildInternalHeaders();

      await axios
        .post(
          `${identityUrl}/auth/internal/delivery-partner-link`,
          { userId: payload.userId, deliveryPartnerId: payload.partnerId },
          { headers, timeout: 4000 },
        )
        .catch(() => undefined);

      const res = await axios.post<{
        data?: { rejectionRecord?: unknown; refundRequest?: unknown };
        rejectionRecord?: unknown;
        refundRequest?: unknown;
      }>(`${financeUrl}/finance/internal/delivery-deposit/on-rider-rejected`, payload, {
        headers,
        timeout: 15000,
      });

      const body = (res.data?.data ?? res.data ?? {}) as {
        rejectionRecord?: unknown;
        refundRequest?: { status?: string } | null;
      };
      if (body.refundRequest?.status) {
        await this.partnerModel
          .updateOne(
            { _id: payload.partnerId },
            { $set: { securityDepositStatus: body.refundRequest.status } },
          )
          .catch(() => undefined);
      }
      return body;
    } catch (err) {
      if (axios.isAxiosError(err) && err.response && err.response.status >= 400 && err.response.status < 500) {
        throw new BadRequestException(
          (err.response.data as { message?: string } | undefined)?.message ||
            'Security deposit rejection assessment failed',
        );
      }
      this.logger.warn(
        `Finance rejection deposit check deferred for ${payload.partnerId}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  private async syncPartnerIdentityAndDeposit(
    userId: string,
    partnerId: string,
    vehicleType: string,
    notifyDepositDue: boolean,
  ) {
    try {
      const identityUrl = this.configService.get<string>(
        'IDENTITY_SERVICE_URL',
        'http://localhost:3001',
      );
      const financeUrl = this.configService.get<string>(
        'FINANCE_SERVICE_URL',
        'http://localhost:3008',
      );
      const headers = this.buildInternalHeaders();

      await axios
        .post(
          `${identityUrl}/auth/internal/delivery-partner-link`,
          { userId, deliveryPartnerId: partnerId },
          { headers, timeout: 4000 },
        )
        .catch(() => undefined);

      const depRes = await axios
        .post<{ data?: { account?: { status?: string } } }>(
          `${financeUrl}/finance/internal/delivery-deposit/sync`,
          { partnerId, vehicleType, notifyIfDue: notifyDepositDue },
          { headers, timeout: 4000 },
        )
        .catch(() => null);

      const status = depRes?.data?.data?.account?.status;
      if (status) {
        await this.partnerModel
          .updateOne({ _id: partnerId }, { $set: { securityDepositStatus: status } })
          .catch(() => undefined);
      }
    } catch (err) {
      this.logger.warn(`Partner identity/deposit sync deferred for ${userId}: ${(err as Error).message}`);
    }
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

  private isPartnerEligibleForOpenOrders(
    partner: Pick<
      DeliveryPartner,
      | 'status'
      | 'securityDepositStatus'
      | 'isOnline'
      | 'dutyStatus'
      | 'activeDeliveriesCount'
      | 'activeForwardDeliveryId'
      | 'currentOfferedDeliveryId'
    >,
  ): boolean {
    const approved =
      partner.status === DeliveryPartnerStatus.APPROVED ||
      partner.status === DeliveryPartnerStatus.ACTIVE;
    const depositBlocked =
      partner.securityDepositStatus === 'PENDING' ||
      partner.securityDepositStatus === 'PARTIALLY_PAID';
    const onDutyAvailable =
      Boolean(partner.isOnline) && partner.dutyStatus === DeliveryDutyStatus.ONLINE;
    const freeCapacity =
      (partner.activeDeliveriesCount || 0) === 0 &&
      !partner.activeForwardDeliveryId &&
      !partner.currentOfferedDeliveryId;
    return approved && !depositBlocked && onDutyAvailable && freeCapacity;
  }

  private enrichTaskForApp(job: Record<string, unknown>, viewerPartnerId?: string) {
    const idStr = String(job._id || job.id || '');
    const distanceKm = Number(job.distanceKm || 2);
    const estEarning = Math.max(40, Math.round(30 + Math.max(0, distanceKm) * 12));
    const rawHistory = Array.isArray(job.statusHistory) ? job.statusHistory : [];
    const normalizedHistory = rawHistory.map((entry) => {
      const h = (entry || {}) as Record<string, unknown>;
      return {
        ...h,
        status: (h.status as string) || (h.to as string) || 'UPDATED',
        timestamp: (h.timestamp as string) || (h.at as string) || '',
      };
    });
    const revealPickupOtp = Boolean(
      viewerPartnerId &&
        job.assignedPartnerId === viewerPartnerId &&
        job.jobType !== 'REVERSE' &&
        job.status === DeliveryStatus.REACHED_PICKUP &&
        !job.pickupOtpVerifiedBySeller,
    );
    const {
      pickupOtpCode,
      pickupOtpHash: _ignoredPickupHash,
      deliveryOtpHash: _ignoredDeliveryHash,
      ...safeJob
    } = job;
    return {
      ...safeJob,
      pickupOtp: revealPickupOtp && typeof pickupOtpCode === 'string' ? pickupOtpCode : null,
      pickupOtpVerifiedBySeller: Boolean(job.pickupOtpVerifiedBySeller),
      deliveryNumber: job.deliveryNumber || `DLV-${idStr.slice(-6).toUpperCase()}`,
      sellerName: job.sellerName || 'Shopixo Seller',
      pickupAddress: job.pickupAddress || 'Seller Pickup Point',
      dropAddress: job.dropAddress || 'Customer Delivery Address',
      payoutAmount:
        typeof job.payoutAmount === 'number' ? job.payoutAmount : estEarning,
      estimatedEarning:
        typeof job.estimatedEarning === 'number' ? job.estimatedEarning : estEarning,
      codAmountToCollect: Number(job.codAmountToCollect || 0),
      codCollectedAmount: Number(job.codCollectedAmount || 0),
      statusHistory: normalizedHistory,
    };
  }

  async getPartnerTasks(user: RequestUserContext, filter: { jobType?: string; bucket?: string }) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) return { partnerId: null, jobs: [] };

    const eligibleForOpen = this.isPartnerEligibleForOpenOrders(partner);
    const baseTypeFilter: Record<string, unknown> = {};
    if (filter.jobType && filter.jobType !== 'ALL') {
      baseTypeFilter.jobType = filter.jobType;
    }

    const openPoolClause = {
      assignedPartnerId: null,
      status: { $in: [DeliveryStatus.SEARCHING_PARTNER, DeliveryStatus.CREATED] },
      rejectedPartnerIds: { $ne: partner.id },
    };

    const query: Record<string, unknown> = { ...baseTypeFilter };
    const bucket = (filter.bucket || 'ALL').toUpperCase();
    if (bucket === 'OFFERED' || bucket === 'AVAILABLE') {
      const now = new Date();
      const offeredClause = {
        offeredPartnerId: partner.id,
        status: { $in: [DeliveryStatus.ASSIGNMENT_OFFERED, DeliveryStatus.OFFERED] },
        $or: [{ offerExpiresAt: null }, { offerExpiresAt: { $gt: now } }],
      };
      if (eligibleForOpen) {
        query.$or = [offeredClause, openPoolClause];
      } else {
        Object.assign(query, offeredClause);
      }
    } else if (bucket === 'ASSIGNED') {
      query.assignedPartnerId = partner.id;
      query.status = {
        $in: [
          DeliveryStatus.ASSIGNED,
          DeliveryStatus.ACCEPTED,
          DeliveryStatus.ARRIVING_AT_PICKUP,
          DeliveryStatus.REACHED_PICKUP,
          DeliveryStatus.RETURN_PICKUP_ASSIGNED,
        ],
      };
    } else if (bucket === 'ACTIVE') {
      query.assignedPartnerId = partner.id;
      query.status = {
        $in: [
          DeliveryStatus.PICKED_UP,
          DeliveryStatus.IN_TRANSIT,
          DeliveryStatus.OUT_FOR_DELIVERY,
          DeliveryStatus.REACHED_CUSTOMER,
          DeliveryStatus.DELIVERY_VERIFICATION_PENDING,
          DeliveryStatus.RETURN_PICKED_UP,
          DeliveryStatus.RETURN_IN_TRANSIT,
        ],
      };
    } else if (bucket === 'COMPLETED') {
      query.assignedPartnerId = partner.id;
      query.status = { $in: [DeliveryStatus.DELIVERED, DeliveryStatus.RETURN_DELIVERED] };
    } else if (bucket === 'FAILED') {
      query.assignedPartnerId = partner.id;
      query.status = { $in: [DeliveryStatus.FAILED, DeliveryStatus.DELIVERY_FAILED] };
    } else if (bucket === 'RETURNS') {
      query.$or = [{ offeredPartnerId: partner.id }, { assignedPartnerId: partner.id }];
      query.jobType = 'REVERSE';
      query.taskKind = { $in: ['RETURN_PICKUP', null] };
    } else if (bucket === 'REPLACEMENTS') {
      query.$or = [{ offeredPartnerId: partner.id }, { assignedPartnerId: partner.id }];
      query.taskKind = { $in: ['REPLACEMENT_COLLECT_AND_DELIVER', 'REPLACEMENT_DELIVERY'] };
    } else if (bucket === 'HISTORY') {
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
      query.$or = [
        { offeredPartnerId: partner.id },
        { assignedPartnerId: partner.id },
        ...(eligibleForOpen ? [openPoolClause] : []),
      ];
    }

    const jobs = await this.jobModel
      .find(query)
      .select('-deliveryOtpHash -pickupOtpHash')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    for (const rawJob of jobs) {
      if (
        rawJob.assignedPartnerId === partner.id &&
        rawJob.jobType !== 'REVERSE' &&
        rawJob.status === DeliveryStatus.REACHED_PICKUP &&
        !rawJob.pickupOtpVerifiedBySeller &&
        !rawJob.pickupOtpCode
      ) {
        const doc = await this.jobModel.findById(rawJob._id);
        if (doc) {
          const generated = await this.logisticsService.ensurePickupOtpOnJob(doc);
          rawJob.pickupOtpCode = generated;
        }
      }
    }

    return {
      partnerId: partner.id,
      jobs: jobs.map((job) =>
        this.enrichTaskForApp(job as unknown as Record<string, unknown>, partner.id),
      ),
    };
  }

  async getPartnerTaskDetail(user: RequestUserContext, deliveryId: string) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const job = await this.jobModel
      .findById(deliveryId)
      .select('-deliveryOtpHash -pickupOtpHash')
      .lean();
    if (!job) throw new NotFoundException('Delivery task not found');
    const isUnclaimedOpen =
      !job.assignedPartnerId &&
      (job.status === DeliveryStatus.SEARCHING_PARTNER || job.status === DeliveryStatus.CREATED) &&
      this.isPartnerEligibleForOpenOrders(partner);
    if (
      job.assignedPartnerId !== partner.id &&
      job.offeredPartnerId !== partner.id &&
      !isUnclaimedOpen
    ) {
      throw new ForbiddenException('You are not authorized to view this delivery task');
    }
    if (
      job.assignedPartnerId === partner.id &&
      job.jobType !== 'REVERSE' &&
      job.status === DeliveryStatus.REACHED_PICKUP &&
      !job.pickupOtpVerifiedBySeller &&
      !job.pickupOtpCode
    ) {
      const doc = await this.jobModel.findById(job._id);
      if (doc) {
        job.pickupOtpCode = await this.logisticsService.ensurePickupOtpOnJob(doc);
      }
    }
    return this.enrichTaskForApp(job as unknown as Record<string, unknown>, partner.id);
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

    if (dto.barcodeScanned) job.barcodeScanned = dto.barcodeScanned;
    if (dto.pickupProofUrl) job.pickupProofUrl = dto.pickupProofUrl;
    if (dto.packageCount) job.packageCount = dto.packageCount;

    if (job.jobType !== 'REVERSE' && !job.pickupOtpVerifiedBySeller) {
      if (dto.saveProofOnly) {
        await job.save();
        return {
          ...this.enrichTaskForApp(job.toObject() as unknown as Record<string, unknown>, partner.id),
          proofSaved: true,
        };
      }
      throw new BadRequestException({
        message:
          'Show your 6-digit Pickup OTP to the Seller at handover. Order moves Out for Delivery once Seller verifies the OTP.',
        errorCode: 'SELLER_PICKUP_OTP_REQUIRED',
      });
    }

    const prev = job.status;
    job.status =
      job.jobType === 'REVERSE' ? DeliveryStatus.RETURN_PICKED_UP : DeliveryStatus.OUT_FOR_DELIVERY;
    if (!job.pickedUpAt) job.pickedUpAt = new Date();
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
      { _id: partner.id },
      {
        $inc: { activeDeliveriesCount: partner.activeDeliveriesCount > 0 ? -1 : 0, failedDeliveriesCount: 1 },
        $set: {
          ...(partner.activeForwardDeliveryId === job.id || job.jobType !== 'REVERSE'
            ? { activeForwardDeliveryId: null }
            : {}),
          ...(partner.activeDeliveriesCount <= 1
            ? { dutyStatus: partner.isOnline ? DeliveryDutyStatus.ONLINE : DeliveryDutyStatus.OFFLINE }
            : {}),
        },
      },
    );

    await this.logisticsService.publishOrFallbackEvent(DomainEventName.DELIVERY_FAILED, {
      deliveryId: job.id,
      suborderId: job.suborderId,
      orderId: job.orderId,
      partnerId: partner.id,
      deliveryPartnerId: partner.id,
      zone: job.zoneName || job.zoneId || null,
      reason: job.failureReason,
    });

    return job;
  }

  async markOldItemCollectedForReplacement(
    user: RequestUserContext,
    deliveryId: string,
    body: { proofUrl?: string; notes?: string },
  ) {
    const partner = await this.partnerModel.findOne({ userId: user.userId });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const job = await this.jobModel.findById(deliveryId);
    if (!job || job.assignedPartnerId !== partner.id) {
      throw new ForbiddenException('Not authorized for this replacement delivery');
    }
    job.oldItemCollected = true;
    if (body.proofUrl) job.oldItemProofUrl = body.proofUrl;
    job.statusHistory.push({
      from: job.status,
      to: job.status,
      actorId: user.userId,
      note: `OLD_ITEM_COLLECTED${body.notes ? `: ${body.notes}` : ''}`,
      at: new Date().toISOString(),
    });
    await job.save();
    return job;
  }

  async createReversePickupJob(dto: CreateReversePickupDto) {
    const existing = await this.jobModel.findOne({
      suborderId: dto.suborderId,
      jobType: 'REVERSE',
      returnRequestId: dto.returnRequestId,
    });
    if (existing) return existing;

    const deliveryOtp = issueDeliveryOtp(
      dto.suborderId,
      this.configService.getOrThrow<string>('OTP_HMAC_SECRET'),
    );

    let dropLat = dto.dropLat ?? 27.7172;
    let dropLng = dto.dropLng ?? 85.324;
    let dropAddress = dto.dropAddress || null;
    if (this.warehouseModel && dto.vendorId) {
      const wh = await this.warehouseModel
        .findOne({ $or: [{ vendorId: dto.vendorId }, { sellerId: dto.vendorId }], isPrimary: true })
        .lean()
        .catch(() => null);
      if (wh) {
        if (typeof wh.lat === 'number' && typeof wh.lng === 'number') {
          dropLat = wh.lat;
          dropLng = wh.lng;
        }
        if (!dropAddress) {
          dropAddress = `${wh.warehouseName}, ${wh.address}, ${wh.city}`;
        }
      }
    }

    const job = await this.jobModel.create({
      orderId: dto.orderId,
      suborderId: dto.suborderId,
      vendorId: dto.vendorId,
      storeId: dto.storeId,
      pickupLat: dto.pickupLat,
      pickupLng: dto.pickupLng,
      dropLat,
      dropLng,
      pickupAddress: dto.pickupAddress || null,
      dropAddress,
      customerName: dto.customerName || null,
      customerPhone: dto.customerPhone || null,
      distanceKm: dto.distanceKm ?? 3,
      codAmountToCollect: '0.00',
      jobType: 'REVERSE',
      taskKind: 'RETURN_PICKUP',
      returnRequestId: dto.returnRequestId,
      dispatchUniqueKey: `REVERSE:${dto.returnRequestId}`,
      status: DeliveryStatus.SEARCHING_PARTNER,
      ...deliveryOtp.fields,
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

    if (!job) {
      throw new BadRequestException('Invalid reverse delivery job');
    }

    return job;
  }

  async createReplacementDeliveryJob(dto: CreateReplacementDeliveryDto) {
    const existing = await this.jobModel.findOne({
      replacementRequestId: dto.replacementRequestId,
    });
    if (existing) return existing;

    const deliveryOtp = issueDeliveryOtp(
      dto.suborderId,
      this.configService.getOrThrow<string>('OTP_HMAC_SECRET'),
    );

    const job = await this.jobModel.create({
      orderId: dto.orderId,
      suborderId: dto.suborderId,
      vendorId: dto.vendorId,
      storeId: dto.storeId,
      pickupLat: dto.pickupLat,
      pickupLng: dto.pickupLng,
      dropLat: dto.dropLat,
      dropLng: dto.dropLng,
      pickupAddress: dto.pickupAddress || null,
      dropAddress: dto.dropAddress || null,
      customerName: dto.customerName || null,
      customerPhone: dto.customerPhone || null,
      distanceKm: dto.distanceKm ?? 3,
      codAmountToCollect: '0.00',
      jobType: 'FORWARD',
      taskKind: dto.collectOldItemFirst !== false
        ? 'REPLACEMENT_COLLECT_AND_DELIVER'
        : 'REPLACEMENT_DELIVERY',
      replacementRequestId: dto.replacementRequestId,
      dispatchUniqueKey: `REPLACEMENT:${dto.replacementRequestId}`,
      status: DeliveryStatus.SEARCHING_PARTNER,
      ...deliveryOtp.fields,
      statusHistory: [
        {
          from: null,
          to: DeliveryStatus.SEARCHING_PARTNER,
          actorId: 'SYSTEM_REPLACEMENT',
          note: `Replacement dispatch for request ${dto.replacementRequestId}`,
          at: new Date().toISOString(),
        },
      ],
    });

    await this.logisticsService.offerToNextPartner(job);
    return job;
  }
}
