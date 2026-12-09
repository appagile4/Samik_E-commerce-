import {
  Controller,
  Get,
  Optional,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

export interface DependencyCheck {
  name: string;
  check: () => Promise<boolean>;
}

export function createServiceHealthController(serviceName: string) {
  @ApiTags('Health')
  @SetMetadata('isPublic', true)
  @Controller('health')
  class ServiceHealthController {
    constructor(
      @Optional()
      readonly checksProvider?: { getChecks?: () => DependencyCheck[] },
    ) {}

    @Get()
    @ApiOperation({ summary: `Liveness probe for ${serviceName}` })
    liveness() {
      return {
        service: serviceName,
        status: 'UP',
        timezone: process.env.APP_TIMEZONE || 'Asia/Kathmandu',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      };
    }

    @Get('ready')
    @ApiOperation({ summary: `Readiness probe for ${serviceName}` })
    async readiness() {
      const checks = this.checksProvider?.getChecks?.() ?? [];
      const results: Record<string, string> = {};
      let allHealthy = true;

      for (const item of checks) {
        const ok = await item.check().catch(() => false);
        results[item.name] = ok ? 'UP' : 'DOWN';
        if (!ok) allHealthy = false;
      }

      const payload = {
        service: serviceName,
        status: allHealthy ? 'READY' : 'DEGRADED',
        dependencies: results,
        timestamp: new Date().toISOString(),
      };

      if (!allHealthy) {
        throw new ServiceUnavailableException({
          message: `${serviceName} dependencies not ready`,
          errorCode: 'SERVICE_UNAVAILABLE',
          errors: [payload],
        });
      }

      return payload;
    }
  }

  return ServiceHealthController;
}
