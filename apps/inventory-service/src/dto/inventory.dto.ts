import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class UpsertInventoryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  stockQty!: number;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;
}

export class ReserveStockItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class ReserveStockDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @ApiProperty({ type: [ReserveStockItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReserveStockItemDto)
  items!: ReserveStockItemDto[];

  @ApiPropertyOptional({ default: 900 })
  @IsOptional()
  @IsInt()
  @Min(60)
  ttlSeconds?: number;
}

export class AdjustStockDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  newStockQty!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class BulkAdjustStockDto {
  @ApiProperty({ type: [AdjustStockDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdjustStockDto)
  items!: AdjustStockDto[];
}

export class ReservationItemRefDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  variantId!: string;
}

export class SettleReservationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({
    type: [ReservationItemRefDto],
    description: 'Limit to these items; leave out for the whole order',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReservationItemRefDto)
  items?: ReservationItemRefDto[];
}
