import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';

export function createStructuredLoggerModule(serviceName: string) {
  @Global()
  @Module({
    imports: [
      LoggerModule.forRoot({
        pinoHttp: {
          level: process.env.LOG_LEVEL || 'info',
          base: { service: serviceName, env: process.env.NODE_ENV || 'development' },
          genReqId: (req: IncomingMessage, res: ServerResponse) => {
            const incoming = req.headers['x-request-id'];
            const id = Array.isArray(incoming) ? incoming[0] : incoming || randomUUID();
            res.setHeader('x-request-id', id);
            return id;
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.password',
              'req.body.currentPassword',
              'req.body.newPassword',
              'req.body.refreshToken',
              'req.body.otp',
              'req.body.secretKey',
            ],
            censor: '[REDACTED]',
          },
          transport:
            process.env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { colorize: true, singleLine: true } }
              : undefined,
        },
      }),
    ],
    exports: [LoggerModule],
  })
  class AppLoggerModule {}

  return AppLoggerModule;
}
