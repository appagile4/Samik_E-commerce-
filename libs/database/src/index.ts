import { Module } from '@nestjs/common';
import { MongodbModule } from '@app/mongodb';
import { PostgresqlModule } from '@app/postgresql';

@Module({
  imports: [MongodbModule, PostgresqlModule],
  exports: [MongodbModule, PostgresqlModule],
})
export class HybridDatabaseModule {}
