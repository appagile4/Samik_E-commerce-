import { forwardRef, Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ReturnStatusType, SuborderStatusType } from '@prisma/client';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { OrderService } from './order.service';

@Injectable()
export class OrderEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(OrderEventsConsumer.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    @Optional()
    @Inject(forwardRef(() => OrderService))
    private readonly orderService?: OrderService,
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
          DomainEventName.ORDER_NO_PARTNER_CANCELLED,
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
    const orderId = String(payload.orderId || '');
    const returnRequestId = String(payload.returnRequestId || '');
    const deliveryPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');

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

      if (eventName === DomainEventName.ORDER_NO_PARTNER_CANCELLED && orderId) {
        await this.orderService?.cancelForNoDeliveryPartner({
          orderId,
          suborderId: suborderId || undefined,
          reason:
            typeof payload.reason === 'string'
              ? payload.reason
              : 'Automatic cancellation: no delivery partner accepted within 15 minutes',
        });
        return;
      }

      if (jobType === 'FORWARD' && suborderId) {
        if (eventName === DomainEventName.DELIVERY_PARTNER_ASSIGNED && deliveryPartnerId) {
          await this.prisma.vendorSuborder.updateMany({
            where: { id: suborderId },
            data: { deliveryPartnerId },
          });
        } else if (eventName === DomainEventName.DELIVERY_PICKED_UP) {
          await this.prisma.vendorSuborder.updateMany({
            where: {
              id: suborderId,
              status: {
                in: [
                  SuborderStatusType.READY_FOR_PICKUP,
                  SuborderStatusType.PROCESSING,
                  SuborderStatusType.ACCEPTED,
                ],
              },
            },
            data: {
              status: SuborderStatusType.DISPATCHED,
              dispatchedAt: new Date(),
              ...(deliveryPartnerId ? { deliveryPartnerId } : {}),
            },
          });
          await this.orderService?.commitSuborderStock(suborderId);
          if (payload.replacementRequestId) {
            // The rider has the new item; OrderMaintenanceService then books its stock out
            await this.prisma.replacementExchangeRequest.updateMany({
              where: { id: String(payload.replacementRequestId), status: 'APPROVED' },
              data: { status: 'DISPATCHED' },
            });
          }
        } else if (eventName === DomainEventName.DELIVERY_COMPLETED) {
          await this.prisma.vendorSuborder.updateMany({
            where: {
              id: suborderId,
              status: {
                in: [
                  SuborderStatusType.DISPATCHED,
                  SuborderStatusType.READY_FOR_PICKUP,
                  SuborderStatusType.PROCESSING,
                ],
              },
            },
            data: { status: SuborderStatusType.DELIVERED, deliveredAt: new Date() },
          });
          await this.orderService?.commitSuborderStock(suborderId);
        }
      }
    } catch (err) {
      this.logger.warn(`Order event handling error (${eventName}): ${(err as Error).message}`);
      throw err; // let the queue retry it
    }
  }
}
