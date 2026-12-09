import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiSuccessResponse } from '../dto/api-response.dto';

interface ExpressRequestWithId {
  id?: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface ExpressResponseWithStatus {
  statusCode?: number;
}

@Injectable()
export class ResponseTransformInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T>> {
    const http = context.switchToHttp();
    const req = http.getRequest<ExpressRequestWithId>();
    const res = http.getResponse<ExpressResponseWithStatus>();
    const headerId = req?.headers?.['x-request-id'];
    const requestId = req?.id || (Array.isArray(headerId) ? headerId[0] : headerId) || '';

    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && 'success' in (data as Record<string, unknown>)) {
          return data as unknown as ApiSuccessResponse<T>;
        }
        return new ApiSuccessResponse<T>(data, 'OK', res?.statusCode ?? 200, requestId);
      }),
    );
  }
}
