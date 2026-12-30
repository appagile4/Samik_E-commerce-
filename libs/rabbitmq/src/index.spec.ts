import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import { EventEmitter } from 'events';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from './index';

jest.mock('amqplib', () => ({ connect: jest.fn() }));

type Handler = (msg: unknown) => Promise<void>;

function fakeBroker() {
  const consumers: Record<string, Handler> = {};
  const channel = Object.assign(new EventEmitter(), {
    assertExchange: jest.fn(async () => undefined),
    assertQueue: jest.fn(async () => undefined),
    bindQueue: jest.fn(async () => undefined),
    prefetch: jest.fn(async () => undefined),
    consume: jest.fn(async (queue: string, handler: Handler) => {
      consumers[queue] = handler;
    }),
    publish: jest.fn((..._args: unknown[]) => {
      (_args[4] as (err: Error | null) => void)(null);
      return true;
    }),
    sendToQueue: jest.fn(() => true),
    ack: jest.fn(),
    nack: jest.fn(),
    close: jest.fn(async () => undefined),
  });
  const connection = Object.assign(new EventEmitter(), {
    createConfirmChannel: jest.fn(async () => channel),
    close: jest.fn(async () => undefined),
  });
  return { channel, connection, consumers };
}

const message = (eventId: string) => ({
  content: Buffer.from(JSON.stringify({ eventId, eventName: 'x', payload: {} })),
  properties: { headers: {} },
});

describe('RabbitmqService reconnect', () => {
  const connect = amqplib.connect as unknown as jest.Mock;
  const config = {
    get: (_k: string, d: string) => d,
    getOrThrow: () => 'amqp://test',
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.useFakeTimers();
    connect.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it('re-attaches consumers after the connection drops and publishes again', async () => {
    const first = fakeBroker();
    const second = fakeBroker();
    connect.mockResolvedValueOnce(first.connection).mockResolvedValueOnce(second.connection);
    const service = new RabbitmqService(config);
    await service.connect();
    const handler = jest.fn(async () => undefined);
    await service.subscribe('q', [DomainEventName.ORDER_PAID], handler);

    first.connection.emit('close');
    expect(await service.isHealthy()).toBe(false);
    expect(await service.publish(DomainEventName.ORDER_PAID, {})).toBe(false);

    await jest.advanceTimersByTimeAsync(1_000);
    expect(await service.isHealthy()).toBe(true);
    expect(second.channel.consume).toHaveBeenCalledTimes(1);
    await second.consumers.q(message('e1'));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(second.channel.ack).toHaveBeenCalledTimes(1);
    expect(await service.publish(DomainEventName.ORDER_PAID, {})).toBe(true);
    await service.onModuleDestroy();
  });

  it('keeps retrying when the broker is down at startup, then attaches early subscribers once', async () => {
    const broker = fakeBroker();
    connect
      .mockRejectedValueOnce(new Error('refused'))
      .mockRejectedValueOnce(new Error('refused'))
      .mockResolvedValueOnce(broker.connection);
    const service = new RabbitmqService(config);
    await service.connect();
    await service.subscribe('q', [DomainEventName.ORDER_PAID], jest.fn());

    await jest.advanceTimersByTimeAsync(1_000 + 2_000);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(broker.channel.consume).toHaveBeenCalledTimes(1);
    await service.onModuleDestroy();
  });

  it('reports a failed or unanswered publish as false instead of throwing', async () => {
    const broker = fakeBroker();
    connect.mockResolvedValue(broker.connection);
    const service = new RabbitmqService(config);
    await service.connect();

    broker.channel.publish.mockImplementationOnce(() => {
      throw new Error('channel closed');
    });
    expect(await service.publish(DomainEventName.ORDER_PAID, {})).toBe(false);

    broker.channel.publish.mockImplementationOnce(() => true); // never confirms
    const pending = service.publish(DomainEventName.ORDER_PAID, {});
    await jest.advanceTimersByTimeAsync(5_000);
    expect(await pending).toBe(false);
    await service.onModuleDestroy();
  });

  it('retries a failing message, then sends it to the dead letter queue', async () => {
    const broker = fakeBroker();
    connect.mockResolvedValue(broker.connection);
    const service = new RabbitmqService(config);
    await service.connect();
    await service.subscribe('q', [], jest.fn().mockRejectedValue(new Error('boom')));

    await broker.consumers.q(message('e1'));
    expect(broker.channel.ack).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(broker.channel.sendToQueue).toHaveBeenCalledTimes(1);
    expect(broker.channel.ack).toHaveBeenCalledTimes(1);

    await broker.consumers.q({
      ...message('e1'),
      properties: { headers: { 'x-retry-count': 3 } },
    });
    expect(broker.channel.nack).toHaveBeenCalledTimes(1);
    await service.onModuleDestroy();
  });
});
