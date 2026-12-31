import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { LogisticsService } from './logistics.service';
import { PartnerPortalService } from './partner-portal.service';

@Injectable()
export class LogisticsEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(LogisticsEventsConsumer.name);

  constructor(
    private readonly logisticsService: LogisticsService,
    private readonly partnerPortal: PartnerPortalService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.rabbitmq
      .subscribe(
        'logistics.domain-events',
        [
          DomainEventName.ORDER_READY_FOR_PICKUP,
          DomainEventName.RETURN_APPROVED,
          DomainEventName.REPLACEMENT_DISPATCH_REQUESTED,
        ],
        async (event) => {
          await this.handleEvent(event.eventName, event.payload);
        },
      )
      .catch((err) =>
        this.logger.warn(`Logistics event subscriber deferred: ${(err as Error).message}`),
      );
  }

  async handleEvent(eventName: DomainEventName, payload: Record<string, unknown>) {
    try {
      if (eventName === DomainEventName.ORDER_READY_FOR_PICKUP) {
        const orderId = String(payload.orderId || '');
        const suborderId = String(payload.suborderId || '');
        const vendorId = String(payload.vendorId || '');
        const storeId = String(payload.storeId || '');
        if (!orderId || !suborderId || !vendorId || !storeId) return;
        await this.logisticsService.createAndDispatchDelivery({
          orderId,
          suborderId,
          vendorId,
          storeId,
          pickupLat: Number(payload.pickupLat || 27.7172),
          pickupLng: Number(payload.pickupLng || 85.324),
          dropLat: Number(payload.dropLat || 27.705),
          dropLng: Number(payload.dropLng || 85.318),
          distanceKm: Number(payload.distanceKm || 2),
          codAmountToCollect: String(payload.codAmountToCollect || '0.00'),
          customerId: payload.customerId ? String(payload.customerId) : undefined,
          preparationStatus: 'READY_FOR_PICKUP',
          pickupAddress: payload.pickupAddress ? String(payload.pickupAddress) : undefined,
          dropAddress: payload.dropAddress ? String(payload.dropAddress) : undefined,
          customerName: payload.customerName ? String(payload.customerName) : undefined,
          customerPhone: payload.customerPhone ? String(payload.customerPhone) : undefined,
          packageWeightKg: payload.packageWeightKg ? Number(payload.packageWeightKg) : undefined,
          isPriority: Boolean(payload.isPriority),
        });
      }

      if (eventName === DomainEventName.RETURN_APPROVED) {
        const returnRequestId = String(payload.returnRequestId || '');
        const suborderId = String(payload.suborderId || '');
        const orderId = String(payload.orderId || '');
        const vendorId = String(payload.vendorId || '');
        const storeId = String(payload.storeId || '');
        const decision = String(payload.decision || '');
        if (
          returnRequestId &&
          suborderId &&
          orderId &&
          vendorId &&
          storeId &&
          (decision === 'APPROVED' || decision === 'PICKUP_SCHEDULED')
        ) {
          await this.partnerPortal.createReversePickupJob({
            returnRequestId,
            orderId,
            suborderId,
            vendorId,
            storeId,
            pickupLat: Number(payload.pickupLat || 27.7172),
            pickupLng: Number(payload.pickupLng || 85.324),
            distanceKm: Number(payload.distanceKm || 3),
            pickupAddress: payload.pickupAddress ? String(payload.pickupAddress) : undefined,
            customerName: payload.customerName ? String(payload.customerName) : undefined,
            customerPhone: payload.customerPhone ? String(payload.customerPhone) : undefined,
          });
        }
      }

      if (eventName === DomainEventName.REPLACEMENT_DISPATCH_REQUESTED) {
        const replacementRequestId = String(payload.replacementRequestId || payload.replacementId || '');
        const orderId = String(payload.orderId || '');
        const suborderId = String(payload.suborderId || '');
        const vendorId = String(payload.vendorId || '');
        const storeId = String(payload.storeId || '');
        if (!replacementRequestId || !orderId || !suborderId || !vendorId || !storeId) return;
        await this.partnerPortal.createReplacementDeliveryJob({
          replacementRequestId,
          orderId,
          suborderId,
          vendorId,
          storeId,
          pickupLat: Number(payload.pickupLat || 27.7172),
          pickupLng: Number(payload.pickupLng || 85.324),
          dropLat: Number(payload.dropLat || 27.705),
          dropLng: Number(payload.dropLng || 85.318),
          distanceKm: Number(payload.distanceKm || 3),
          collectOldItemFirst: payload.collectOldItemFirst !== false,
          pickupAddress: payload.pickupAddress ? String(payload.pickupAddress) : undefined,
          dropAddress: payload.dropAddress ? String(payload.dropAddress) : undefined,
          customerName: payload.customerName ? String(payload.customerName) : undefined,
          customerPhone: payload.customerPhone ? String(payload.customerPhone) : undefined,
        });
      }
    } catch (err) {
      this.logger.warn(`Logistics event handling error (${eventName}): ${(err as Error).message}`);
      throw err; // let the queue retry it
    }
  }
}
