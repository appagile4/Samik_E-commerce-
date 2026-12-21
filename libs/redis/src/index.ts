import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'crypto';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public readonly client: Redis;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('REDIS_HOST', 'localhost');
    const port = this.configService.get<number>('REDIS_PORT', 6379);
    const password = this.configService.get<string>('REDIS_PASSWORD', '');
    const db = this.configService.get<number>('REDIS_DB', 0);

    this.client = new Redis({
      host,
      port,
      password: password || undefined,
      db,
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 2000,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 250, 3000),
    });

    this.client.on('error', (err) => {
      this.logger.warn(`Redis connection warning: ${err.message}`);
    });
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    try {
      await this.client.connect();
      this.logger.log('Connected to Redis');
    } catch (err) {
      this.logger.warn(
        `Redis unavailable at startup (${(err as Error).message}); continuing with retry on demand`,
      );
    }
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => this.client.disconnect());
  }

  async isHealthy(): Promise<boolean> {
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.client.status !== 'ready') return null;
    try {
      const raw = await this.client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (this.client.status !== 'ready') return;
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => undefined);
  }

  async invalidatePrefix(prefix: string): Promise<number> {
    if (this.client.status !== 'ready') return 0;
    let cursor = '0';
    let deleted = 0;
    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        `${prefix}*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        deleted += await this.client.del(...keys);
      }
    } while (cursor !== '0');
    return deleted;
  }

  async withDistributedLock<T>(lockKey: string, ttlMs: number, task: () => Promise<T>): Promise<T> {
    if (this.client.status !== 'ready') {
      return task();
    }
    const token = randomUUID();
    const acquired = await this.client.set(`lock:${lockKey}`, token, 'PX', ttlMs, 'NX');
    if (acquired !== 'OK') {
      throw new Error(`Could not acquire distributed lock for ${lockKey}`);
    }
    try {
      return await task();
    } finally {
      const releaseScript = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;
      await this.client.eval(releaseScript, 1, `lock:${lockKey}`, token).catch(() => undefined);
    }
  }

  async updateGeoLocation(groupKey: string, memberId: string, lng: number, lat: number) {
    if (this.client.status !== 'ready') return;
    await this.client.geoadd(groupKey, lng, lat, memberId).catch(() => undefined);
  }

  async findNearbyGeoMembers(
    groupKey: string,
    lng: number,
    lat: number,
    radiusKm: number,
  ): Promise<Array<{ memberId: string; distanceKm: number }>> {
    if (this.client.status !== 'ready') return [];
    try {
      const raw = (await this.client.geosearch(
        groupKey,
        'FROMLONLAT',
        lng,
        lat,
        'BYRADIUS',
        radiusKm,
        'km',
        'WITHDIST',
        'ASC',
      )) as Array<[string, string]>;
      return raw.map(([memberId, dist]) => ({
        memberId,
        distanceKm: Number(dist),
      }));
    } catch {
      return [];
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
