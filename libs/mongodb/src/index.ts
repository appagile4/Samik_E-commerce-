import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Injectable()
export class MongodbHealthService implements OnModuleDestroy {
  private readonly logger = new Logger(MongodbHealthService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async isHealthy(): Promise<boolean> {
    return this.connection.readyState === 1;
  }

  async onModuleDestroy() {
    if (this.connection.readyState === 1) {
      await this.connection.close();
      this.logger.log('Disconnected from MongoDB cleanly');
    }
  }
}

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>('MONGODB_URI'),
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        maxPoolSize: 25,
        minPoolSize: 2,
        retryAttempts: 5,
        retryDelay: 2000,
        lazyConnection: process.env.SKIP_INFRA_CONNECT === 'true',
      }),
    }),
  ],
  providers: [MongodbHealthService],
  exports: [MongooseModule, MongodbHealthService],
})
export class MongodbModule {}
