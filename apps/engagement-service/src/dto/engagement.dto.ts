import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { MediaVisibility } from '@app/cloudinary';

export class RegisterDevicePushTokenDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  token!: string;

  @ApiPropertyOptional({ enum: ['EXPO', 'FCM', 'APNS', 'WEB_PUSH'] })
  @IsOptional()
  @IsEnum(['EXPO', 'FCM', 'APNS', 'WEB_PUSH'])
  tokenType?: 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH';

  @ApiProperty({ enum: ['android', 'ios', 'web'] })
  @IsEnum(['android', 'ios', 'web'])
  platform!: 'android' | 'ios' | 'web';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  deviceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  appVersion?: string;

  @ApiPropertyOptional({ example: 'Chrome 134' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  browserName?: string;

  @ApiPropertyOptional({ example: 'Windows 11' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  osName?: string;

  @ApiPropertyOptional({ example: 'Desktop Browser' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  userAgent?: string;

  @ApiPropertyOptional({ description: 'Browser PushSubscription JSON object for legacy WEB_PUSH' })
  @IsOptional()
  @IsObject()
  subscription?: Record<string, unknown>;
}

export class RefreshDevicePushTokenDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  oldToken?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  newToken!: string;

  @ApiPropertyOptional({ enum: ['EXPO', 'FCM', 'APNS', 'WEB_PUSH'] })
  @IsOptional()
  @IsEnum(['EXPO', 'FCM', 'APNS', 'WEB_PUSH'])
  tokenType?: 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  deviceId?: string;

  @ApiPropertyOptional({ enum: ['android', 'ios', 'web'] })
  @IsOptional()
  @IsEnum(['android', 'ios', 'web'])
  platform?: 'android' | 'ios' | 'web';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  browserName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  osName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  userAgent?: string;
}

export class UnregisterDevicePushTokenDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  token?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  deviceId?: string;
}

export class SendTestNotificationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  body?: string;

  @ApiPropertyOptional({ description: 'Optional target userId (SuperAdmin only)' })
  @IsOptional()
  @IsString()
  userId?: string;
}

export class CreateSupportTicketDto {
  @ApiProperty({ example: 'ORDER_NOT_RECEIVED' })
  @IsString()
  @IsNotEmpty()
  category!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  subject!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderId?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'EMERGENCY'], default: 'MEDIUM' })
  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'EMERGENCY'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY';

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachments?: string[];
}

export class TicketReplyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  body!: string;
}

export class CreateReviewDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderId?: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  comment!: string;

  @ApiPropertyOptional({ type: [String], description: 'Uploaded review photo URLs (max 6)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  imageUrls?: string[];
}

export class SignedMediaRequestDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  subFolder!: string;

  @ApiProperty({ enum: ['PUBLIC', 'PRIVATE_KYC'] })
  @IsEnum(['PUBLIC', 'PRIVATE_KYC'])
  visibility!: MediaVisibility;

  @ApiProperty({ example: 'image/webp' })
  @IsString()
  mimeType!: string;

  @ApiProperty({ example: 524288 })
  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

export class ReplyReviewDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reply!: string;
}

export class CreateQuestionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  vendorId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  question!: string;
}

export class AnswerQuestionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  answer!: string;
}
