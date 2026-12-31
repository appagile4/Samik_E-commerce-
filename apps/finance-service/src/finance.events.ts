import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PaymentMethodType, Prisma, SuborderStatusType } from '@prisma/client';
import { resolveSuborderPayables } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { CompensationAdsService } from './compensation-ads.service';
import type { InternalDeliveryEventDto } from './dto/finance.dto';
import { LedgerSettlementService } from './ledger-settlement.service';

@Injectable()
export class FinanceEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(FinanceEventsConsumer.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly ledgerSettlement: LedgerSettlementService,
    private readonly compensationAds: CompensationAdsService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.rabbitmq
      .subscribe(
        'finance.domain-events',
        [
          DomainEventName.PAYMENT_SUCCESS,
          DomainEventName.ORDER_PAID,
          DomainEventName.DELIVERY_COMPLETED,
          DomainEventName.DELIVERY_FAILED,
        ],
        async (event) => {
          await this.handleDomainEvent(event.eventId, event.eventName, event.payload);
        },
        (eventId) => this.isAlreadyHandled(eventId),
      )
      .catch((err) =>
        this.logger.warn(`Finance event subscriber deferred: ${(err as Error).message}`),
      );
  }

  private async isAlreadyHandled(eventId: string): Promise<boolean> {
    const exists = await this.prisma.auditRecord.findFirst({
      where: {
        service: 'finance-service',
        action: 'RABBIT_EVENT_CONSUMED',
        entityId: eventId,
      },
    });
    return Boolean(exists);
  }

  /** Delivery events sent directly by logistics-service while RabbitMQ is down. */
  async handleDeliveryEventDirect(dto: InternalDeliveryEventDto) {
    if (await this.isAlreadyHandled(dto.eventId)) return { duplicate: true };
    await this.handleDomainEvent(dto.eventId, dto.eventName, dto.payload);
    return { processed: true };
  }

  async handleDomainEvent(
    eventId: string,
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ) {
    // One failing part must not stop the others; the event is then retried, and every part
    // skips what it already recorded
    const problems: string[] = [];
    try {
      if (
        eventName === DomainEventName.PAYMENT_SUCCESS ||
        eventName === DomainEventName.ORDER_PAID
      ) {
        const orderId = String(payload.orderId || '');
        const paymentId = String(payload.paymentId || '');
        const amount = String(payload.amount || '0.00');
        if (orderId && paymentId && Number(amount) > 0) {
          await this.ledgerSettlement.recordDoubleEntry({
            eventType: 'ORDER_PAYMENT_RECEIVED',
            referenceId: paymentId,
            orderId,
            idempotencyKey: `gl-payment:${paymentId}`,
            description: `Customer online payment capture for order ${orderId}`,
            lines: [
              {
                accountCode: 'ASSET_PAYMENT_GATEWAY_RECEIVABLE',
                accountName: 'Payment Gateway Clearing Receivable',
                accountType: 'ASSET',
                debitAmount: Number(amount).toFixed(2),
                creditAmount: '0.00',
                description: 'Customer paid amount receivable from gateway',
              },
              {
                accountCode: 'ASSET_PLATFORM_CLEARING',
                accountName: 'Marketplace Payment Clearing',
                accountType: 'ASSET',
                debitAmount: '0.00',
                creditAmount: Number(amount).toFixed(2),
                description: 'Customer payment escrow allocated to clearing',
              },
            ],
          });
        }
      }

      if (eventName === DomainEventName.DELIVERY_COMPLETED) {
        const deliveryId = String(payload.deliveryId || '');
        const suborderId = String(payload.suborderId || '');
        const partnerId = String(payload.deliveryPartnerId || '');
        const distanceKm = Number(payload.distanceKm || 1);
        const codCollectedAmount = Number(payload.codCollectedAmount || 0);
        const jobType = String(payload.jobType || 'FORWARD');

        if (jobType === 'FORWARD' && suborderId) {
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

          await this.ledgerSettlement
            .scheduleSettlementForSuborder(suborderId, 3)
            .catch((e) => problems.push(`settlement: ${(e as Error).message}`));
        }

        if (partnerId && deliveryId && suborderId) {
          await this.compensationAds
            .recordPartnerCompensationForDelivery({
              partnerId,
              deliveryId,
              suborderId,
              distanceKm: Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 1,
              waitingMinutes: Number(payload.waitingMinutes || 0),
              isPeakHour: Boolean(payload.isPeakHour),
              isPriority: Boolean(payload.isPriority),
              isCod: codCollectedAmount > 0,
              packageWeightKg: payload.packageWeightKg ? Number(payload.packageWeightKg) : undefined,
              taskKind: String(payload.taskKind || jobType || 'FORWARD'),
              zone: payload.zone ? String(payload.zone) : undefined,
              vehicleType: payload.vehicleType ? String(payload.vehicleType) : undefined,
              partnerRating: payload.partnerRating ? Number(payload.partnerRating) : undefined,
              completedAt: payload.completedAt ? new Date(String(payload.completedAt)) : new Date(),
            })
            .catch((e) => problems.push(`rider pay: ${(e as Error).message}`));
        }

        if (jobType === 'FORWARD' && suborderId && codCollectedAmount > 0 && partnerId) {
          const suborder = await this.prisma.vendorSuborder.findUnique({
            where: { id: suborderId },
            include: {
              order: {
                select: {
                  paymentMethod: true,
                  finalPayableAmount: true,
                  suborders: { select: { id: true, payableAmount: true } },
                },
              },
            },
          });
          if (suborder?.order.paymentMethod === PaymentMethodType.COD) {
            const expected = resolveSuborderPayables(suborder.order).get(suborder.id) ?? '0.00';
            await this.prisma.codReconciliation.upsert({
              where: { suborderId },
              create: {
                suborderId,
                partnerId,
                expectedAmount: new Prisma.Decimal(expected),
                collectedAmount: new Prisma.Decimal(codCollectedAmount.toFixed(2)),
                discrepancyAmount: new Prisma.Decimal(
                  (Number(expected) - codCollectedAmount).toFixed(2),
                ),
                collectionMethod: 'CASH',
                status: 'COLLECTED',
                collectedAt: new Date(),
              },
              update: {},
            });
          }
        }
      }

      if (eventName === DomainEventName.DELIVERY_FAILED) {
        const partnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
        const zone = payload.zone ? String(payload.zone) : undefined;
        if (partnerId) {
          await this.compensationAds.recordPartnerFailureForIncentives(partnerId, zone);
        }
      }

      if (problems.length > 0) throw new Error(problems.join('; '));

      await this.prisma.auditRecord.create({
        data: {
          service: 'finance-service',
          actorId: 'system:finance-events',
          actorRole: 'SYSTEM',
          action: 'RABBIT_EVENT_CONSUMED',
          entityType: 'DomainEvent',
          entityId: eventId,
          afterJson: { eventName, payload } as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed processing event ${eventName} (${eventId}): ${(err as Error).message}`,
      );
      throw err;
    }
  }
}
