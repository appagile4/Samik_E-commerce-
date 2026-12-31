import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import Decimal from 'decimal.js';
import { haversineDistanceKm } from '@app/common';

export interface CodRulesConfig {
  globalEnabled: boolean;
  temporarySuspended: boolean;
  maxDistanceKm: number;
  maxOrderAmount: number;
  maxItemPrice: number;
  restrictedVendorIds: string[];
  restrictedCategoryIds: string[];
  restrictedCustomerIds: string[];
  allowedZones: string[];
}

export interface ShipmentCodInput {
  vendorId: string;
  storeId: string;
  storeLat: number;
  storeLng: number;
  /** Already measured by the caller, so the route is not looked up twice. */
  distance?: { distanceKm: number; source: 'OSRM_ROAD' | 'GEODESIC_FALLBACK' };
  items: Array<{
    categoryId: string;
    unitSellingPrice: number;
  }>;
}

export interface CodEvaluationResult {
  codEligible: boolean;
  userMessage: string | null;
  reasons: string[];
  shipmentDistances: Array<{
    vendorId: string;
    storeId: string;
    distanceKm: number;
    distanceSource: 'OSRM_ROAD' | 'GEODESIC_FALLBACK';
  }>;
}

@Injectable()
export class CodEligibilityService {
  private readonly logger = new Logger(CodEligibilityService.name);

  constructor(private readonly configService: ConfigService) {}

  async calculateRoadDistanceKm(
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number,
  ): Promise<{ distanceKm: number; source: 'OSRM_ROAD' | 'GEODESIC_FALLBACK' }> {
    const osrmBase = this.configService.get<string>('ROUTING_OSRM_BASE_URL', '');
    if (osrmBase && process.env.SKIP_INFRA_CONNECT !== 'true') {
      try {
        const url = `${osrmBase}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false`;
        const res = await axios.get<{ routes?: Array<{ distance: number }> }>(url, {
          timeout: 2500,
        });
        const meters = res.data?.routes?.[0]?.distance;
        if (typeof meters === 'number' && meters >= 0) {
          return {
            distanceKm: Number((meters / 1000).toFixed(3)),
            source: 'OSRM_ROAD',
          };
        }
      } catch (err) {
        this.logger.debug(`OSRM routing fallback triggered: ${(err as Error).message}`);
      }
    }

    // Safe road-adjusted fallback (1.25x urban Nepal tortuosity multiplier)
    const straight = haversineDistanceKm(fromLat, fromLng, toLat, toLng);
    return {
      distanceKm: Number((straight * 1.25).toFixed(3)),
      source: 'GEODESIC_FALLBACK',
    };
  }

  async evaluateCartCodEligibility(params: {
    customerId: string;
    customerLat: number;
    customerLng: number;
    deliveryZone?: string;
    totalPayableWithoutCodFee: Decimal;
    shipments: ShipmentCodInput[];
    rules: CodRulesConfig;
  }): Promise<CodEvaluationResult> {
    const {
      customerId,
      customerLat,
      customerLng,
      deliveryZone,
      totalPayableWithoutCodFee,
      shipments,
      rules,
    } = params;

    const reasons: string[] = [];
    const shipmentDistances: CodEvaluationResult['shipmentDistances'] = [];

    if (!rules.globalEnabled || rules.temporarySuspended) {
      reasons.push('Cash on Delivery is currently disabled by platform policy.');
    }

    if (rules.restrictedCustomerIds.includes(customerId)) {
      reasons.push('Cash on Delivery is restricted for this customer account.');
    }

    if (
      rules.allowedZones.length > 0 &&
      !rules.allowedZones
        .map((z) => z.trim().toLowerCase())
        .includes((deliveryZone ?? '').trim().toLowerCase())
    ) {
      reasons.push(
        deliveryZone
          ? `Cash on Delivery is not available in delivery zone "${deliveryZone}".`
          : 'Cash on Delivery needs a delivery district. Please choose your delivery address.',
      );
    }

    if (totalPayableWithoutCodFee.gt(new Decimal(rules.maxOrderAmount))) {
      reasons.push(
        `Order total (NPR ${totalPayableWithoutCodFee.toFixed(2)}) exceeds maximum COD limit of NPR ${rules.maxOrderAmount}.`,
      );
    }

    for (const shipment of shipments) {
      const dist =
        shipment.distance ??
        (await this.calculateRoadDistanceKm(
          shipment.storeLat,
          shipment.storeLng,
          customerLat,
          customerLng,
        ));
      shipmentDistances.push({
        vendorId: shipment.vendorId,
        storeId: shipment.storeId,
        distanceKm: dist.distanceKm,
        distanceSource: dist.source,
      });

      if (dist.distanceKm > rules.maxDistanceKm) {
        reasons.push(
          `Store ${shipment.storeId} is ${dist.distanceKm} km away, exceeding the ${rules.maxDistanceKm} km COD limit.`,
        );
      }

      if (rules.restrictedVendorIds.includes(shipment.vendorId)) {
        reasons.push(`Vendor ${shipment.vendorId} does not support Cash on Delivery.`);
      }

      for (const item of shipment.items) {
        if (rules.restrictedCategoryIds.includes(item.categoryId)) {
          reasons.push(`Category ${item.categoryId} is prepaid-only (COD disabled).`);
        }
        if (new Decimal(item.unitSellingPrice).gt(new Decimal(rules.maxItemPrice))) {
          reasons.push(
            `Item priced at NPR ${item.unitSellingPrice} exceeds single-item COD limit of NPR ${rules.maxItemPrice}.`,
          );
        }
      }
    }

    const codEligible = reasons.length === 0;
    return {
      codEligible,
      userMessage: codEligible
        ? null
        : 'Cash on Delivery is not available for this order. Please select an online payment method.',
      reasons: Array.from(new Set(reasons)),
      shipmentDistances,
    };
  }
}
