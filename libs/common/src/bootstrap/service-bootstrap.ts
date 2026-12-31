import { INestApplication, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from '@app/exception-handling';
import { createGlobalValidationPipe } from '@app/validation';
import { ResponseTransformInterceptor } from '../interceptors/response-transform.interceptor';

export interface BootstrapOptions {
  serviceName: string;
  description: string;
  portEnvKey: string;
  defaultPort: number;
  apiPrefix?: string;
}

export async function configureHttpService(
  app: INestApplication,
  options: BootstrapOptions,
): Promise<number> {
  const logger = new Logger(options.serviceName);

  app.enableShutdownHooks();

  // Behind nginx / the gateway every request comes from a private address. Trust
  // X-Forwarded-For only from those hops, so req.ip is the real visitor and cannot be spoofed.
  const http = app.getHttpAdapter().getInstance() as { set?: (key: string, value: unknown) => void };
  http.set?.(
    'trust proxy',
    (process.env.TRUSTED_PROXIES || 'loopback, linklocal, uniquelocal')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean),
  );

  if (options.apiPrefix) {
    app.setGlobalPrefix(options.apiPrefix, {
      exclude: ['health', 'health/ready', 'metrics', 'docs', 'docs-json'],
    });
  }

  app.use(helmet());
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const isProduction =
    (process.env.NODE_ENV || 'development').toLowerCase() === 'production';
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3100')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const localDevOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (
        !origin ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin) ||
        (!isProduction && localDevOriginPattern.test(origin))
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Idempotency-Key'],
  });

  app.useGlobalPipes(createGlobalValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());

  // The docs list every endpoint, so production only shows them when asked to
  if (!isProduction || process.env.ENABLE_API_DOCS === 'true') setupApiDocs(app, options);

  const port = Number(process.env[options.portEnvKey] || options.defaultPort);
  await app.listen(port);
  logger.log(`${options.serviceName} listening on port ${port}`);
  return port;
}

function setupApiDocs(app: INestApplication, options: BootstrapOptions): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle(`Shopixo Nepal - ${options.serviceName}`)
    .setDescription(options.description)
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);
}
