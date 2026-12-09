import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class ApiSuccessResponse<T> {
  @ApiProperty({ example: true })
  success = true;

  @ApiProperty({ example: 200 })
  statusCode: number;

  @ApiProperty({ example: 'Request processed successfully' })
  message: string;

  @ApiPropertyOptional()
  data: T;

  @ApiProperty({ example: 'a5f9d8c7-1234-4bcd-8901-abcdef123456' })
  requestId: string;

  @ApiProperty({ example: '2026-12-05T13:00:00.000Z' })
  timestamp: string;

  constructor(data: T, message = 'OK', statusCode = 200, requestId = '') {
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    this.requestId = requestId;
    this.timestamp = new Date().toISOString();
  }
}

export interface RequestUserContext {
  userId: string;
  email: string;
  role: string;
  permissions: string[];
  vendorId?: string;
  deliveryPartnerId?: string;
  sessionId?: string;
  iat?: number;
  employeeId?: string;
  supportDepartment?: string;
  supportRole?: string;
  ticketAccessScope?: string;
  bloggerId?: string;
  bloggerRole?: string;
  username?: string;
  assignedBlogCategories?: string[];
}
