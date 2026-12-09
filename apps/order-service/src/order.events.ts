import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ReturnStatusType, SuborderStatusType } from '@prisma/client';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';

@Injectable()
export class OrderEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(OrderEventsConsumer.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.rabbitmq
      .subscribe(
        'order.domain-events',
        [
          DomainEventName.DELIVERY_COMPLETED,
          DomainEventName.DELIVERY_PICKED_UP,
          DomainEventName.DELIVERY_PARTNER_ASSIGNED,
        ],
        async (event) => {
          await this.handleEvent(event.eventName, event.payload);
        },
      )
      .catch((err) =>
        this.logger.warn(`Order event subscriber deferred: ${(err as Error).message}`),
      );
  }

  async handleEvent(eventName: DomainEventName, payload: Record<string, unknown>) {
    const jobType = String(payload.jobType || 'FORWARD');
    const suborderId = String(payload.suborderId || '');
    const returnRequestId = String(payload.returnRequestId || '');

    try {
      if (jobType === 'REVERSE' && returnRequestId) {
        if (eventName === DomainEventName.DELIVERY_PARTNER_ASSIGNED) {
          await this.prisma.returnRequest.updateMany({
            where: { id: returnRequestId },
            data: { status: ReturnStatusType.PICKUP_ASSIGNED },
          });
        } else if (eventName === DomainEventName.DELIVERY_PICKED_UP) {
          await this.prisma.returnRequest.updateMany({
            where: { id: returnRequestId },
            data: { status: ReturnStatusType.PICKED_UP },
          });
        } else if (eventName === DomainEventName.DELIVERY_COMPLETED) {
          await this.prisma.returnRequest.updateMany({
            where: { id: returnRequestId },
            data: { status: ReturnStatusType.INSPECTION_PENDING },
          });
        }
        return;
      }

      if (jobType === 'FORWARD' && suborderId) {
        if (eventName === DomainEventName.DELIVERY_PICKED_UP) {
          await this.prisma.vendorSuborder.updateMany({
            where: {
              id: suborderId,
              status: { in: [SuborderStatusType.READY_FOR_PICKUP, SuborderStatusType.PROCESSING] },
            },
            data: { status: SuborderStatusType.DISPATCHED, dispatchedAt: new Date() },
          });
        } else if (eventName === DomainEventName.DELIVERY_COMPLETED) {
          await this.prisma.vendorSuborder.updateMany({
            where: {
              id: suborderId,
              status: {
                in: [SuborderStatusType.DISPATCHED, SuborderStatusType.READY_FOR_PICKUP],
              },
            },
            data: { status: SuborderStatusType.DELIVERED, deliveredAt: new Date() },
          });
        }
      }
    } catch (err) {
      this.logger.warn(`Order event handling error (${eventName}): ${(err as Error).message}`);
    }
  }
}
