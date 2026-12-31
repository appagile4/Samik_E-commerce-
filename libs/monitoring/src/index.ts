import {
  Controller,
  Get,
  Global,
  Injectable,
  Module,
  NotFoundException,
  OnModuleInit,
  Req,
  Res,
  SetMetadata,
} from '@nestjs/common';
import * as Sentry from '@sentry/node';
import * as client from 'prom-client';
import type { Request, Response } from 'express';

@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly registry = new client.Registry();
  private readonly httpRequestsTotal: client.Counter<string>;
  private readonly httpRequestDuration: client.Histogram<string>;

  constructor() {
    this.httpRequestsTotal = new client.Counter({
      name: 'shopixo_http_requests_total',
      help: 'Total HTTP requests processed by service',
      labelNames: ['service', 'method', 'route', 'status'],
      registers: [this.registry],
    });
    this.httpRequestDuration = new client.Histogram({
      name: 'shopixo_http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['service', 'method', 'route', 'status'],
      buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
      registers: [this.registry],
    });
  }

  onModuleInit() {
    client.collectDefaultMetrics({ register: this.registry });
    if (process.env.SENTRY_DSN) {
      Sentry.init({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.NODE_ENV || 'development',
        tracesSampleRate: 0.1,
      });
    }
  }

  recordHttp(service: string, method: string, route: string, status: number, seconds: number) {
    this.httpRequestsTotal.inc({ service, method, route, status: String(status) });
    this.httpRequestDuration.observe({ service, method, route, status: String(status) }, seconds);
  }

  captureException(err: unknown) {
    if (process.env.SENTRY_DSN) {
      Sentry.captureException(err);
    }
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}

@Controller()
export class MonitoringController {
  constructor(private readonly metricsService: MetricsService) {}

  @SetMetadata('isPublic', true)
  @Get('metrics')
  async metrics(@Req() req: Request, @Res() res: Response) {
    // Prometheus calls the service directly; anything that came through nginx needs the token
    const token = process.env.METRICS_TOKEN;
    const allowed =
      !req.headers['x-forwarded-for'] ||
      Boolean(token && req.headers.authorization === `Bearer ${token}`);
    if (process.env.NODE_ENV === 'production' && !allowed) throw new NotFoundException();
    res.setHeader('Content-Type', this.metricsService.getContentType());
    res.send(await this.metricsService.getMetrics());
  }
}

@Global()
@Module({
  controllers: [MonitoringController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class MonitoringModule {}
