import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface StandardizedErrorResponse {
  success: false;
  statusCode: number;
  message: string;
  errorCode: string;
  errors: unknown[];
  requestId: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { id?: string }>();

    const headerReqId = request?.headers?.['x-request-id'];
    const requestId =
      request?.id || (Array.isArray(headerReqId) ? headerReqId[0] : headerReqId) || '';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let errors: unknown[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        errorCode = this.mapStatusToCode(statusCode);
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        message =
          typeof record.message === 'string'
            ? record.message
            : Array.isArray(record.message)
              ? 'Validation failed'
              : exception.message;
        errorCode =
          typeof record.errorCode === 'string'
            ? record.errorCode
            : this.mapStatusToCode(statusCode);
        if (Array.isArray(record.errors)) {
          errors = record.errors;
        } else if (Array.isArray(record.message)) {
          errors = record.message;
        }
      }
    } else if (this.isPrismaKnownError(exception)) {
      const code = (exception as { code: string }).code;
      if (code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        message = 'Duplicate resource conflict';
        errorCode = 'DUPLICATE_CONFLICT';
      } else if (code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        message = 'Requested resource was not found';
        errorCode = 'RESOURCE_NOT_FOUND';
      } else {
        statusCode = HttpStatus.BAD_REQUEST;
        message = 'Database constraint error';
        errorCode = 'DATABASE_ERROR';
      }
    } else if (this.isMongooseError(exception, 'CastError')) {
      // An id or value in the request that cannot exist, not a fault of ours
      statusCode = HttpStatus.BAD_REQUEST;
      message = 'The link or id in this request is not valid.';
      errorCode = 'INVALID_IDENTIFIER';
    } else if (this.isMongooseError(exception, 'ValidationError')) {
      statusCode = HttpStatus.BAD_REQUEST;
      message = 'Validation failed';
      errorCode = 'VALIDATION_ERROR';
    } else if (this.isMongoDuplicateError(exception)) {
      statusCode = HttpStatus.CONFLICT;
      message = 'Duplicate resource already exists';
      errorCode = 'DUPLICATE_CONFLICT';
    }

    if (statusCode >= 500) {
      this.logger.error(
        `Unhandled exception [${requestId}] ${request?.method} ${request?.url}: ${
          exception instanceof Error ? exception.message : String(exception)
        }`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const payload: StandardizedErrorResponse = {
      success: false,
      statusCode,
      message,
      errorCode,
      errors,
      requestId,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(payload);
  }

  private isPrismaKnownError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      typeof (err as { code: unknown }).code === 'string' &&
      (err as { code: string }).code.startsWith('P')
    );
  }

  private isMongooseError(err: unknown, name: string): boolean {
    const ctor = (err as { constructor?: { name?: string } } | null)?.constructor;
    return ctor?.name === name && (err as { name?: string }).name === name;
  }

  private isMongoDuplicateError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: unknown }).code === 11000
    );
  }

  private mapStatusToCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMIT_EXCEEDED';
      default:
        return status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'HTTP_ERROR';
    }
  }
}
