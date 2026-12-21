import { ForbiddenException } from '@nestjs/common';
import {
  DeliveryDutyStatus,
  DeliveryPartnerStatus,
  DeliveryStatus,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PredictiveDispatchService } from './predictive-dispatch.service';

describe('PredictiveDispatchService', () => {
  const buildService = (overrides?: {
    partnerModel?: Record<string, any>;
    jobModel?: Record<string, any>;
    routeOptimizer?: Record<string, any>;
    redis?: Record<string, any>;
    rabbitmq?: Record<string, any>;
    configService?: Record<string, any>;
    opsConfigModel?: Record<string, any>;
    packingProfileModel?: Record<string, any>;
    offerModel?: Record<string, any>;
    deliveryEventModel?: Record<string, any>;
    handoverModel?: Record<string, any>;
  }) => {
    const partnerModel = overrides?.partnerModel || {
      findOneAndUpdate: jest.fn(),
    };
    const jobModel = overrides?.jobModel || {
      findOne: jest.fn(),
      updateOne: jest.fn(),
      find: jest.fn(),
    };
    const routeOptimizer = overrides?.routeOptimizer || {
      haversineKm: jest.fn((lat1: number, lng1: number, lat2: number, lng2: number) => {
        const dLat = Math.abs(lat1 - lat2);
        const dLng = Math.abs(lng1 - lng2);
        return Number(((dLat + dLng) * 100).toFixed(2));
      }),
      computeRoute: jest.fn(),
    };
    const redis = overrides?.redis || {
      setNx: jest.fn().mockResolvedValue(true),
      releaseLock: jest.fn().mockResolvedValue(undefined),
      getJson: jest.fn().mockResolvedValue(null),
      setJson: jest.fn().mockResolvedValue(undefined),
    };
    const rabbitmq = overrides?.rabbitmq || {
      publish: jest.fn().mockResolvedValue(true),
    };
    const configService = overrides?.configService || {
      get: jest.fn((_k: string, d?: unknown) => d),
      getOrThrow: jest.fn(() => 'test-internal-secret'),
    };
    const opsConfigModel = overrides?.opsConfigModel || {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
      findOneAndUpdate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    const packingProfileModel = overrides?.packingProfileModel || {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    const offerModel = overrides?.offerModel || {
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    const deliveryEventModel = overrides?.deliveryEventModel || {
      create: jest.fn().mockResolvedValue({}),
    };
    const handoverModel = overrides?.handoverModel || {
      findOneAndUpdate: jest.fn().mockResolvedValue({}),
      updateOne: jest.fn().mockResolvedValue({}),
    };

    const service = new PredictiveDispatchService(
      partnerModel as any,
      jobModel as any,
      routeOptimizer as any,
      redis as any,
      rabbitmq as any,
      configService as any,
      opsConfigModel as any,
      packingProfileModel as any,
      offerModel as any,
      deliveryEventModel as any,
      handoverModel as any,
    );
    return {
      service,
      partnerModel,
      jobModel,
      routeOptimizer,
      redis,
      rabbitmq,
      handoverModel,
      deliveryEventModel,
    };
  };

  it('prefers partner whose travel time aligns closely with packing ready ETA over too-early or too-late riders', async () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const packingReadyAt = new Date(now.getTime() + 20 * 60_000);
    const computeRoute = jest.fn(async (origin: { lat: number }) => {
      if (Math.abs(origin.lat - 27.72) < 0.001) {
        return { distanceKm: 5.2, durationMin: 19, polyline: null, optimizedOrder: [], provider: 'OSRM' };
      }
      if (Math.abs(origin.lat - 27.705) < 0.001) {
        return { distanceKm: 1.5, durationMin: 6, polyline: null, optimizedOrder: [], provider: 'OSRM' };
      }
      return { distanceKm: 7.4, durationMin: 35, polyline: null, optimizedOrder: [], provider: 'OSRM' };
    });

    const { service } = buildService({
      routeOptimizer: {
        haversineKm: jest.fn().mockReturnValue(2.0),
        computeRoute,
      },
    });

    const mkPartner = (id: string, lat: number) =>
      ({
        _id: id,
        fullName: id,
        status: DeliveryPartnerStatus.APPROVED,
        isOnline: true,
        dutyStatus: DeliveryDutyStatus.ONLINE,
        securityDepositStatus: 'PAID',
        activeDeliveriesCount: 0,
        activeForwardDeliveryId: null,
        currentOfferedDeliveryId: null,
        vehicleType: 'MOTORCYCLE',
        lastLat: lat,
        lastLng: 85.32,
        lastLocationAt: now,
        ratingAvg: 4.9,
        totalDeliveriesCompleted: 50,
        rejectedPartnerIds: [],
      }) as any;

    const partnerA = mkPartner('partner-A-match-19m', 27.72);
    const partnerB = mkPartner('partner-B-early-6m', 27.705);
    const partnerD = mkPartner('partner-D-late-35m', 27.75);

    const job = {
      _id: 'job-1',
      pickupLat: 27.70,
      pickupLng: 85.32,
      distanceKm: 4.5,
      packingReadyAt,
      rejectedPartnerIds: [],
    } as any;

    const scored = await service.scoreCandidatesForJob(job, [partnerB, partnerD, partnerA], now);
    expect(scored).toHaveLength(3);
    expect(scored[0].partner._id).toBe('partner-A-match-19m');
    expect(scored[0].scoreBreakdown.arrivalMatchScore).toBeGreaterThan(
      scored[1].scoreBreakdown.arrivalMatchScore,
    );
  });

  it('excludes partners who already hold an active offer or active forward delivery', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const { service } = buildService();
    const cfg = {
      gpsFreshnessMaxSeconds: 180,
      assignmentRadiusKm: 8,
      maxConcurrentDeliveriesPerPartner: 1,
    } as any;
    const job = {
      pickupLat: 27.7,
      pickupLng: 85.32,
      distanceKm: 3,
      rejectedPartnerIds: [],
    } as any;

    const offeredRes = service.isPartnerEligible(
      {
        status: DeliveryPartnerStatus.APPROVED,
        isOnline: true,
        dutyStatus: DeliveryDutyStatus.ONLINE,
        securityDepositStatus: 'PAID',
        activeDeliveriesCount: 0,
        activeForwardDeliveryId: null,
        currentOfferedDeliveryId: 'existing-offer-99',
        lastLat: 27.701,
        lastLng: 85.321,
        lastLocationAt: now,
        vehicleType: 'MOTORCYCLE',
      } as any,
      job,
      now,
      cfg,
    );
    expect(offeredRes.eligible).toBe(false);
    expect(offeredRes.reason).toBe('PARTNER_HAS_ACTIVE_OFFER');

    const busyRes = service.isPartnerEligible(
      {
        status: DeliveryPartnerStatus.APPROVED,
        isOnline: true,
        dutyStatus: DeliveryDutyStatus.ONLINE,
        securityDepositStatus: 'PAID',
        activeDeliveriesCount: 1,
        activeForwardDeliveryId: 'active-job-1',
        currentOfferedDeliveryId: null,
        lastLat: 27.701,
        lastLng: 85.321,
        lastLocationAt: now,
        vehicleType: 'MOTORCYCLE',
      } as any,
      job,
      now,
      cfg,
    );
    expect(busyRes.eligible).toBe(false);
    expect(busyRes.reason).toBe('PARTNER_ACTIVE_DELIVERY_BUSY');
  });

  it('enforces single-offer slot lock atomically via claimPartnerOfferSlot', async () => {
    const findOneAndUpdate = jest
      .fn()
      .mockResolvedValueOnce({ _id: 'partner-1', currentOfferedDeliveryId: 'job-101' })
      .mockResolvedValueOnce(null);
    const { service } = buildService({ partnerModel: { findOneAndUpdate } });

    const first = await service.claimPartnerOfferSlot('partner-1', 'job-101', 1);
    const second = await service.claimPartnerOfferSlot('partner-1', 'job-102', 1);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: 'partner-1',
        currentOfferedDeliveryId: null,
        activeForwardDeliveryId: null,
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ currentOfferedDeliveryId: 'job-101' }),
      }),
      { new: true },
    );
  });

  it('computes seller packing estimate using busy-day buffer and category overrides', async () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const { service } = buildService({
      packingProfileModel: {
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            defaultPackingMinutes: 12,
            busyDayMode: true,
            busyDayExtraMinutes: 8,
            categoryPackingMinutes: { furniture: 45 },
            productPackingMinutes: {},
          }),
        }),
      },
    });

    const est = await service.resolvePackingEstimate('vendor-1', {
      categorySlug: 'furniture',
      now,
    });
    // 45 (category override) + 8 (busyDayExtraMinutes) = 53 min
    expect(est.packingDurationMin).toBe(53);
    expect(est.packingReadyAt.toISOString()).toBe('2026-12-20T10:53:00.000Z');
  });

  it('blocks non-owner customer from confirming handover and emits partner confirmation event on valid tap', async () => {
    const save = jest.fn().mockResolvedValue(true);
    const fakeJob = {
      _id: '507f1f77bcf86cd799439011',
      id: '507f1f77bcf86cd799439011',
      deliveryNumber: 'DLV-1001',
      orderId: 'ord-1',
      suborderId: 'sub-1',
      customerId: 'cust-owner',
      assignedPartnerId: 'partner-1',
      assignedPartnerUserId: 'partner-user-1',
      status: DeliveryStatus.DELIVERED,
      handoverStatus: 'PENDING_CUSTOMER_CONFIRMATION',
      statusHistory: [],
      save,
    };
    const { service, rabbitmq, handoverModel } = buildService({
      jobModel: { findOne: jest.fn().mockResolvedValue(fakeJob) },
    });

    await expect(
      service.customerConfirmHandover(
        {
          userId: 'other-customer',
          email: 'other@example.com',
          role: UserRole.CUSTOMER,
          permissions: [],
        },
        'sub-1',
        { confirmationMethod: 'IN_APP_BUTTON' },
      ),
    ).rejects.toThrow(ForbiddenException);

    const res = await service.customerConfirmHandover(
      {
        userId: 'cust-owner',
        email: 'owner@example.com',
        role: UserRole.CUSTOMER,
        permissions: [],
      },
      'sub-1',
      { confirmationMethod: 'IN_APP_BUTTON', note: 'Safe parcel' },
    );

    expect(res.confirmed).toBe(true);
    expect(res.handoverStatus).toBe('CUSTOMER_CONFIRMED_RECEIVED');
    expect(handoverModel.findOneAndUpdate).toHaveBeenCalled();
    expect(rabbitmq.publish).toHaveBeenCalledWith(
      DomainEventName.DELIVERY_HANDOVER_CONFIRMED,
      expect.objectContaining({
        suborderId: 'sub-1',
        partnerId: 'partner-1',
        deliveryPartnerId: 'partner-1',
        customerId: 'cust-owner',
      }),
      expect.any(Object),
    );
  });
});
