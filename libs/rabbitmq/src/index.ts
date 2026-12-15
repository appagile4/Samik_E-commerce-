import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import { randomUUID } from 'crypto';
import { DOMAIN_EXCHANGE, DomainEventEnvelope, DomainEventName } from '@app/event-contracts';

export type DomainEventHandler<T = Record<string, unknown>> = (
  event: DomainEventEnvelope<T>,
) => Promise<void>;

@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitmqService.name);
  private connection: amqplib.ChannelModel | null = null;
  private channel: amqplib.ConfirmChannel | null = null;
  private readonly exchange: string;
  private readonly processedEventIds = new Set<string>();

  constructor(private readonly configService: ConfigService) {
    this.exchange = this.configService.get<string>('RABBITMQ_EXCHANGE', DOMAIN_EXCHANGE);
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.connect();
  }

  async onModuleDestroy() {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  async connect(): Promise<void> {
    if (this.channel) return;
    const url = this.configService.getOrThrow<string>('RABBITMQ_URL');
    try {
      this.connection = await amqplib.connect(url);
      this.connection.on('error', (err: Error) => {
        this.logger.warn(`RabbitMQ connection error: ${err.message}`);
        this.channel = null;
      });
      this.channel = await this.connection.createConfirmChannel();
      await this.channel.assertExchange(this.exchange, 'topic', { durable: true });
      await this.channel.assertExchange(`${this.exchange}.dlx`, 'topic', { durable: true });
      this.logger.log(`Connected to RabbitMQ exchange ${this.exchange}`);
    } catch (err) {
      this.logger.warn(
        `RabbitMQ unavailable at startup (${(err as Error).message}); events will buffer in outbox`,
      );
    }
  }

  async isHealthy(): Promise<boolean> {
    return this.channel !== null;
  }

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

    if (!this.channel) {
      this.logger.debug(`RabbitMQ offline; event ${eventName} (${envelope.eventId}) deferred`);
      return false;
    }

    return new Promise<boolean>((resolve, reject) => {
      this.channel!.publish(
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
          if (err) return reject(err);
          resolve(true);
        },
      );
    });
  }

  async subscribe<TPayload = Record<string, unknown>>(
    queueName: string,
    routingKeys: DomainEventName[],
    handler: DomainEventHandler<TPayload>,
    idempotencyCheck?: (eventId: string) => Promise<boolean>,
  ): Promise<void> {
    if (!this.channel) return;

    const dlqName = `${queueName}.dlq`;
    await this.channel.assertQueue(dlqName, { durable: true });
    await this.channel.bindQueue(dlqName, `${this.exchange}.dlx`, queueName);

    await this.channel.assertQueue(queueName, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': `${this.exchange}.dlx`,
        'x-dead-letter-routing-key': queueName,
      },
    });

    for (const key of routingKeys) {
      await this.channel.bindQueue(queueName, this.exchange, key);
    }

    await this.channel.prefetch(10);
    await this.channel.consume(queueName, async (msg) => {
      if (!msg || !this.channel) return;
      try {
        const envelope = JSON.parse(msg.content.toString('utf8')) as DomainEventEnvelope<TPayload>;
        const alreadyProcessed = idempotencyCheck
          ? await idempotencyCheck(envelope.eventId)
          : this.processedEventIds.has(envelope.eventId);

        if (alreadyProcessed) {
          this.channel.ack(msg);
          return;
        }

        await handler(envelope);
        this.processedEventIds.add(envelope.eventId);
        if (this.processedEventIds.size > 10000) {
          this.processedEventIds.clear();
        }
        this.channel.ack(msg);
      } catch (err) {
        this.logger.error(`Consumer error on queue ${queueName}: ${(err as Error).message}`);
        const retryCount = Number(msg.properties.headers?.['x-retry-count'] ?? 0);
        if (retryCount < 3) {
          this.channel.ack(msg);
          const backoffMs = Math.min(30_000, 1000 * Math.pow(3, retryCount));
          const ch = this.channel;
          const payload = msg.content;
          const headers = { ...msg.properties.headers, 'x-retry-count': retryCount + 1 };
          const timer = setTimeout(() => {
            try {
              ch.sendToQueue(queueName, payload, { persistent: true, headers });
            } catch {
              // ignore if channel closed during shutdown
            }
          }, backoffMs);
          timer.unref?.();
        } else {
          this.channel.nack(msg, false, false); // routes to DLQ
        }
      }
    });
  }

  /**
   * Durable work-queue helper (used for large notification broadcast batching).
   */
  async assertWorkQueue(queueName: string): Promise<boolean> {
    if (!this.channel) return false;
    const dlqName = `${queueName}.dlq`;
    await this.channel.assertQueue(dlqName, { durable: true });
    await this.channel.bindQueue(dlqName, `${this.exchange}.dlx`, queueName);
    await this.channel.assertQueue(queueName, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': `${this.exchange}.dlx`,
        'x-dead-letter-routing-key': queueName,
      },
    });
    return true;
  }

  async enqueueWork<T>(queueName: string, data: T): Promise<boolean> {
    if (!this.channel) return false;
    await this.assertWorkQueue(queueName);
    return this.channel.sendToQueue(queueName, Buffer.from(JSON.stringify(data)), {
      persistent: true,
      contentType: 'application/json',
    });
  }

  async consumeWork<T>(
    queueName: string,
    handler: (data: T) => Promise<void>,
    options?: { maxRetries?: number; prefetch?: number },
  ): Promise<boolean> {
    if (!this.channel) return false;
    await this.assertWorkQueue(queueName);
    const maxRetries = options?.maxRetries ?? 4;
    await this.channel.prefetch(options?.prefetch ?? 5);
    await this.channel.consume(queueName, async (msg) => {
      if (!msg || !this.channel) return;
      try {
        const parsed = JSON.parse(msg.content.toString('utf8')) as T;
        await handler(parsed);
        this.channel.ack(msg);
      } catch (err) {
        this.logger.error(`Work queue error on ${queueName}: ${(err as Error).message}`);
        const retryCount = Number(msg.properties.headers?.['x-retry-count'] ?? 0);
        if (retryCount < maxRetries) {
          this.channel.ack(msg);
          const backoffMs = Math.min(60_000, 1500 * Math.pow(2, retryCount));
          const ch = this.channel;
          const payload = msg.content;
          const headers = { ...msg.properties.headers, 'x-retry-count': retryCount + 1 };
          const timer = setTimeout(() => {
            try {
              ch.sendToQueue(queueName, payload, { persistent: true, headers });
            } catch {
              // shutdown safe
            }
          }, backoffMs);
          timer.unref?.();
        } else {
          this.channel.nack(msg, false, false); // routes to DLQ
        }
      }
    });
    return true;
  }
}

@Global()
@Module({
  providers: [RabbitmqService],
  exports: [RabbitmqService],
})
export class RabbitmqModule {}
