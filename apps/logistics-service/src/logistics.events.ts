import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { LogisticsService } from './logistics.service';

@Injectable()
export class LogisticsEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(LogisticsEventsConsumer.name);

  constructor(
    private readonly logisticsService: LogisticsService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.rabbitmq
      .subscribe(
        'logistics.domain-events',
        [DomainEventName.ORDER_READY_FOR_PICKUP, DomainEventName.RETURN_APPROVED],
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
        });
      }
    } catch (err) {
      this.logger.warn(`Logistics event handling error (${eventName}): ${(err as Error).message}`);
    }
  }
}
