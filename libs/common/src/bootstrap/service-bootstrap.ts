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

  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3100')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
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

  const swaggerConfig = new DocumentBuilder()
    .setTitle(`Shopixo Nepal - ${options.serviceName}`)
    .setDescription(options.description)
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env[options.portEnvKey] || options.defaultPort);
  await app.listen(port);
  logger.log(`${options.serviceName} listening on port ${port}`);
  return port;
}
