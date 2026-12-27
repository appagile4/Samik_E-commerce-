import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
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
  @MaxLength(80)
  appName?: string;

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
  appName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  appVersion?: string;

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

export class CreateSupportTicketDto {
  @ApiProperty({ example: 'ORDER_NOT_RECEIVED' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Ticket category must be text.' })
  @IsNotEmpty({ message: 'Please select a ticket category.' })
  @MaxLength(60, { message: 'Category cannot exceed 60 characters.' })
  category!: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Ticket subject must be text.' })
  @MinLength(4, { message: 'Subject must be at least 4 characters long.' })
  @MaxLength(160, { message: 'Subject cannot exceed 160 characters.' })
  subject!: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Ticket description must be text.' })
  @MinLength(5, { message: 'Description must be at least 5 characters long.' })
  @MaxLength(4000, { message: 'Description cannot exceed 4000 characters.' })
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined,
  )
  @IsString({ message: 'Order reference must be text.' })
  @MaxLength(80, { message: 'Order reference cannot exceed 80 characters.' })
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

export class SubscribeNewsletterDto {
  @ApiProperty({ example: 'customer@example.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  @IsNotEmpty({ message: 'Email address is required.' })
  @MaxLength(180)
  email!: string;

  @ApiPropertyOptional({ example: 'website_footer' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;
}
