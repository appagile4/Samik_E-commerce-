import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import { randomUUID } from 'crypto';
import { DOMAIN_EXCHANGE, DomainEventEnvelope, DomainEventName } from '@app/event-contracts';

export type DomainEventHandler<T = Record<string, unknown>> = (
  event: DomainEventEnvelope<T>,
) => Promise<void>;

/**
 * Prefix of outbox rows written by code that marks them published. The outbox relay only looks at
 * these, so the backlog of old rows (already announced directly) is never sent out again.
 */
export const OUTBOX_EVENT_ID_PREFIX = 'ob-';

export function createOutboxEventId(): string {
  return `${OUTBOX_EVENT_ID_PREFIX}${randomUUID()}`;
}

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const PUBLISH_CONFIRM_TIMEOUT_MS = 5_000;

type Consumer = (channel: amqplib.ConfirmChannel) => Promise<void>;

@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitmqService.name);
  private connection: amqplib.ChannelModel | null = null;
  private channel: amqplib.ConfirmChannel | null = null;
  private readonly exchange: string;
  private readonly processedEventIds = new Set<string>();
  /** Every consumer of this service, so they can be re-attached after a reconnect. */
  private readonly consumers: Consumer[] = [];
  private connecting: Promise<void> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private shuttingDown = false;

  constructor(private readonly configService: ConfigService) {
    this.exchange = this.configService.get<string>('RABBITMQ_EXCHANGE', DOMAIN_EXCHANGE);
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.connect();
  }

  async onModuleDestroy() {
    this.shuttingDown = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
    this.channel = null;
    this.connection = null;
  }

  async connect(): Promise<void> {
    if (this.channel || this.shuttingDown) return;
    this.connecting ??= this.openConnection().finally(() => {
      this.connecting = null;
    });
    await this.connecting;
  }

  private async openConnection(): Promise<void> {
    const url = this.configService.getOrThrow<string>('RABBITMQ_URL');
    let connection: amqplib.ChannelModel | null = null;
    try {
      connection = await amqplib.connect(url);
      const opened = connection;
      opened.on('error', (err: Error) => {
        this.logger.warn(`RabbitMQ connection error: ${err.message}`);
      });
      opened.on('close', () => this.handleDisconnect(opened));

      const channel = await opened.createConfirmChannel();
      channel.on('error', (err: Error) => {
        this.logger.warn(`RabbitMQ channel error: ${err.message}`);
      });
      // A channel can die while its connection lives on; start again from a clean connection
      channel.on('close', () => {
        this.handleDisconnect(opened);
        opened.close().catch(() => undefined);
      });
      await channel.assertExchange(this.exchange, 'topic', { durable: true });
      await channel.assertExchange(`${this.exchange}.dlx`, 'topic', { durable: true });

      // Taken before attaching, so a consumer registered meanwhile attaches itself exactly once
      const toAttach = [...this.consumers];
      this.connection = opened;
      this.channel = channel;
      for (const attach of toAttach) {
        await attach(channel);
      }
      this.reconnectAttempts = 0;
      this.logger.log(`Connected to RabbitMQ exchange ${this.exchange}`);
    } catch (err) {
      this.logger.warn(
        `RabbitMQ unavailable (${(err as Error).message}); will keep retrying, events wait in outbox`,
      );
      this.channel = null;
      this.connection = null;
      await connection?.close().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  private handleDisconnect(connection: amqplib.ChannelModel): void {
    // Ignore late events from a connection that has already been replaced
    if (this.shuttingDown || this.connection !== connection) return;
    this.channel = null;
    this.connection = null;
    this.logger.warn('RabbitMQ connection lost; reconnecting');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.shuttingDown || this.reconnectTimer) return;
    const delay = Math.min(
      RECONNECT_MAX_MS,
      RECONNECT_BASE_MS * Math.pow(2, Math.min(this.reconnectAttempts, 10)),
    );
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  /** Remember the consumer for reconnects and attach it now if we are connected. */
  private async registerConsumer(attach: Consumer): Promise<boolean> {
    this.consumers.push(attach);
    const channel = this.channel;
    if (!channel) return false;
    await attach(channel);
    return true;
  }

  async isHealthy(): Promise<boolean> {
    return this.channel !== null;
  }

  /** Resolves false (never throws) when the broker did not take the event. */
  async publish<TPayload>(
    eventName: DomainEventName,
    payload: TPayload,
    options?: { correlationId?: string; producer?: string; eventId?: string },
  ): Promise<boolean> {
    const envelope: DomainEventEnvelope<TPayload> = {
      eventId: options?.eventId || randomUUID(),
      eventName,
      version: 1,
      occurredAt: new Date().toISOString(),
      correlationId: options?.correlationId || randomUUID(),
      producer: options?.producer || 'shopixo-service',
      payload,
    };

    const channel = this.channel;
    if (!channel) {
      this.logger.debug(`RabbitMQ offline; event ${eventName} (${envelope.eventId}) deferred`);
      return false;
    }

    return new Promise<boolean>((resolve) => {
      const fail = (reason: string) => {
        clearTimeout(timer);
        this.logger.warn(`Event ${eventName} (${envelope.eventId}) not published: ${reason}`);
        resolve(false);
      };
      const timer = setTimeout(() => fail('no broker confirmation'), PUBLISH_CONFIRM_TIMEOUT_MS);
      timer.unref?.();
      try {
        channel.publish(
          this.exchange,
          eventName,
          Buffer.from(JSON.stringify(envelope)),
          {
            persistent: true,
            contentType: 'application/json',
            messageId: envelope.eventId,
            correlationId: envelope.correlationId,
          },
          (err) => {
            if (err) return fail((err as Error).message);
            clearTimeout(timer);
            resolve(true);
          },
        );
      } catch (err) {
        fail((err as Error).message);
      }
    });
  }

  async subscribe<TPayload = Record<string, unknown>>(
    queueName: string,
    routingKeys: DomainEventName[],
    handler: DomainEventHandler<TPayload>,
    idempotencyCheck?: (eventId: string) => Promise<boolean>,
  ): Promise<void> {
    await this.registerConsumer(async (channel) => {
      await this.assertQueueWithDlq(channel, queueName);
      for (const key of routingKeys) {
        await channel.bindQueue(queueName, this.exchange, key);
      }

      await channel.prefetch(10);
      await channel.consume(queueName, async (msg) => {
        if (!msg) return;
        try {
          const envelope = JSON.parse(
            msg.content.toString('utf8'),
          ) as DomainEventEnvelope<TPayload>;
          const alreadyProcessed = idempotencyCheck
            ? await idempotencyCheck(envelope.eventId)
            : this.processedEventIds.has(envelope.eventId);

          if (!alreadyProcessed) {
            await handler(envelope);
            this.processedEventIds.add(envelope.eventId);
            if (this.processedEventIds.size > 10000) {
              this.processedEventIds.clear();
            }
          }
          this.settle(() => channel.ack(msg));
        } catch (err) {
          this.logger.error(`Consumer error on queue ${queueName}: ${(err as Error).message}`);
          this.retryOrDeadLetter(channel, queueName, msg, 3, (n) =>
            Math.min(30_000, 1000 * Math.pow(3, n)),
          );
        }
      });
    });
  }

  private async assertQueueWithDlq(
    channel: amqplib.ConfirmChannel,
    queueName: string,
  ): Promise<void> {
    const dlqName = `${queueName}.dlq`;
    await channel.assertQueue(dlqName, { durable: true });
    await channel.bindQueue(dlqName, `${this.exchange}.dlx`, queueName);
    await channel.assertQueue(queueName, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': `${this.exchange}.dlx`,
        'x-dead-letter-routing-key': queueName,
      },
    });
  }

  /**
   * Messages must be settled on the channel they arrived on. If that channel is gone the broker
   * redelivers the message, so there is nothing left to do.
   */
  private settle(action: () => void): void {
    try {
      action();
    } catch (err) {
      this.logger.debug(`Message will be redelivered: ${(err as Error).message}`);
    }
  }

  private retryOrDeadLetter(
    channel: amqplib.ConfirmChannel,
    queueName: string,
    msg: amqplib.ConsumeMessage,
    maxRetries: number,
    backoff: (retryCount: number) => number,
  ): void {
    const retryCount = Number(msg.properties.headers?.['x-retry-count'] ?? 0);
    if (retryCount >= maxRetries) {
      this.settle(() => channel.nack(msg, false, false)); // routes to DLQ
      return;
    }
    const headers = { ...msg.properties.headers, 'x-retry-count': retryCount + 1 };
    // Acked only after the retry copy is queued; a crash during the wait means redelivery, not loss
    const timer = setTimeout(() => {
      this.settle(() => {
        channel.sendToQueue(queueName, msg.content, { persistent: true, headers });
        channel.ack(msg);
      });
    }, backoff(retryCount));
    timer.unref?.();
  }

  /**
   * Durable work-queue helper (used for large notification broadcast batching).
   */
  async assertWorkQueue(queueName: string): Promise<boolean> {
    if (!this.channel) return false;
    await this.assertQueueWithDlq(this.channel, queueName);
    return true;
  }

  async enqueueWork<T>(queueName: string, data: T): Promise<boolean> {
    const channel = this.channel;
    if (!channel) return false;
    await this.assertQueueWithDlq(channel, queueName);
    // A false return only means the write buffer is full; the message is still sent
    channel.sendToQueue(queueName, Buffer.from(JSON.stringify(data)), {
      persistent: true,
      contentType: 'application/json',
    });
    return true;
  }

  /** Returns false when offline; the consumer then attaches by itself once connected. */
  async consumeWork<T>(
    queueName: string,
    handler: (data: T) => Promise<void>,
    options?: { maxRetries?: number; prefetch?: number },
  ): Promise<boolean> {
    const maxRetries = options?.maxRetries ?? 4;
    return this.registerConsumer(async (channel) => {
      await this.assertQueueWithDlq(channel, queueName);
      await channel.prefetch(options?.prefetch ?? 5);
      await channel.consume(queueName, async (msg) => {
        if (!msg) return;
        try {
          await handler(JSON.parse(msg.content.toString('utf8')) as T);
          this.settle(() => channel.ack(msg));
        } catch (err) {
          this.logger.error(`Work queue error on ${queueName}: ${(err as Error).message}`);
          this.retryOrDeadLetter(channel, queueName, msg, maxRetries, (n) =>
            Math.min(60_000, 1500 * Math.pow(2, n)),
          );
        }
      });
    });
  }
}

@Global()
@Module({
  providers: [RabbitmqService],
  exports: [RabbitmqService],
})
export class RabbitmqModule {}
