import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly } from '@app/authentication';
import { Roles } from '@app/authorization';
import { RequestUserContext, UserRole } from '@app/common';
import {
  AdjustStockDto,
  BulkAdjustStockDto,
  ReserveStockDto,
  SettleReservationDto,
  UpsertInventoryDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory & Atomic Stock Reservations')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Roles(UserRole.VENDOR)
  @Get('vendor')
  @ApiOperation({ summary: 'List authenticated seller inventory with available & reserved counts' })
  listVendorInventory(@CurrentUser() user: RequestUserContext) {
    return this.inventoryService.getVendorInventory(user);
  }

  @Roles(UserRole.VENDOR)
  @Get('vendor/history')
  @ApiOperation({ summary: 'List auditable inventory movements & stock adjustments' })
  listVendorHistory(@CurrentUser() user: RequestUserContext) {
    return this.inventoryService.getVendorInventoryHistory(user);
  }

  @Roles(UserRole.VENDOR)
  @Post('upsert')
  @ApiOperation({ summary: 'Initialize or update store variant stock' })
  upsert(@CurrentUser() user: RequestUserContext, @Body() dto: UpsertInventoryDto) {
    return this.inventoryService.upsertInventory(user, dto);
  }

  @Roles(UserRole.VENDOR)
  @Patch('adjust')
  @ApiOperation({ summary: 'Manual stock adjustment with auditable movement ledger' })
  adjust(@CurrentUser() user: RequestUserContext, @Body() dto: AdjustStockDto) {
    return this.inventoryService.adjustStock(user, dto);
  }

  @Roles(UserRole.VENDOR)
  @Post('bulk-adjust')
  @ApiOperation({ summary: 'Bulk stock update across multiple SKUs in one transaction' })
  bulkAdjust(@CurrentUser() user: RequestUserContext, @Body() dto: BulkAdjustStockDto) {
    return this.inventoryService.bulkAdjustStock(user, dto);
  }

  @InternalOnly()
  @Post('reserve')
  @ApiOperation({ summary: 'Atomically reserve inventory for checkout (prevents overselling)' })
  reserve(@Body() dto: ReserveStockDto) {
    return this.inventoryService.reserveStock(dto);
  }

  @InternalOnly()
  @Post('reservations/:orderId/commit')
  @ApiOperation({ summary: 'Commit reserved inventory once items have shipped' })
  commit(@Param('orderId') orderId: string, @Body() body: SettleReservationDto) {
    return this.inventoryService.commitReservation(orderId, body?.items);
  }

  @InternalOnly()
  @Post('reservations/:orderId/release')
  @ApiOperation({ summary: 'Release reserved inventory on payment failure or cancellation' })
  release(@Param('orderId') orderId: string, @Body() body: SettleReservationDto) {
    return this.inventoryService.releaseReservation(orderId, body?.reason, body?.items);
  }
}
