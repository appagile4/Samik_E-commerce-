import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const rawUrl = process.env.DATABASE_URL || process.env.POSTGRESQL_DATABASE_URL;
    let effectiveUrl = rawUrl;
    if (rawUrl && /^postgres(ql)?:\/\//i.test(rawUrl)) {
      const extras: string[] = [];
      if (!/[?&]connect_timeout=/i.test(rawUrl)) extras.push('connect_timeout=15');
      if (!/[?&]pool_timeout=/i.test(rawUrl)) extras.push('pool_timeout=20');
      if (!/[?&]connection_limit=/i.test(rawUrl) && process.env.NODE_ENV !== 'production') {
        extras.push('connection_limit=4');
      }
      if (extras.length > 0) {
        effectiveUrl = `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}${extras.join('&')}`;
      }
    }
    super({
      ...(effectiveUrl ? { datasources: { db: { url: effectiveUrl } } } : {}),
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL via Prisma');
    } catch (err) {
      this.logger.warn(
        `PostgreSQL unavailable at startup (${(err as Error).message}); queries will retry on demand`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect().catch(() => undefined);
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    isolationLevel: Prisma.TransactionIsolationLevel = Prisma.TransactionIsolationLevel
      .Serializable,
    maxRetries = 3,
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await this.$transaction(fn, {
          isolationLevel,
          maxWait: 5000,
          timeout: 15000,
        });
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'P2034' && attempt < maxRetries) {
          attempt += 1;
          continue;
        }
        throw err;
      }
    }
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PostgresqlModule {}
