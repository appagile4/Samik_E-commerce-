import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { getKathmanduTimeParts } from '@app/common';

export interface DistanceSlabRule {
  minKm: number;
  maxKm: number;
  perKmRate: number;
  flatBonus: number;
}

export interface FareRuleSnapshot {
  name: string;
  baseEarning: number;
  minGuaranteedEarning: number;
  pickupAllowance: number;
  completionIncentive: number;
  waitingPerMinRate: number;
  multiOrderBonus: number;
  dayStartTime: string;
  dayEndTime: string;
  nightStartTime: string;
  nightEndTime: string;
  nightBonus: number;
  nightMultiplier: number;
  weekendBonus: number;
  holidayBonus: number;
  peakHourBonus: number;
  distanceSlabs: DistanceSlabRule[];
}

export interface CalculatedFareBreakdown {
  baseAmount: string;
  distanceAmount: string;
  bonusAmount: string;
  totalEarning: string;
  isNightShift: boolean;
  isWeekend: boolean;
  appliedRuleSnapshot: FareRuleSnapshot;
}

@Injectable()
export class DeliveryFareEngine {
  isWithinWindow(hhmm: string, start: string, end: string): boolean {
    const toMins = (v: string) => {
      const [h, m] = v.split(':').map(Number);
      return h * 60 + m;
    };
    const current = toMins(hhmm);
    const s = toMins(start);
    const e = toMins(end);
    if (s <= e) {
      return current >= s && current < e;
    }
    // Overnight window such as 21:00 -> 06:00
    return current >= s || current < e;
  }

  calculateEarning(
    rule: FareRuleSnapshot,
    params: {
      distanceKm: number;
      waitingMinutes?: number;
      isMultiOrder?: boolean;
      isPeakHour?: boolean;
      isHoliday?: boolean;
      completedAt?: Date;
    },
  ): CalculatedFareBreakdown {
    const ktm = getKathmanduTimeParts(params.completedAt ?? new Date());
    const isNightShift = this.isWithinWindow(ktm.hhmm, rule.nightStartTime, rule.nightEndTime);
    const isWeekend = ktm.dayOfWeek === 6; // Saturday is the official weekend in Nepal

    const base = new Decimal(rule.baseEarning);

    // Progressive distance slab calculation: short deliveries earn less, long deliveries earn more
    const sortedSlabs = [...rule.distanceSlabs].sort((a, b) => a.minKm - b.minKm);
    let distancePay = new Decimal(0);
    const totalDist = new Decimal(params.distanceKm);

    for (const slab of sortedSlabs) {
      if (totalDist.lte(slab.minKm)) break;
      const upper = slab.maxKm > slab.minKm ? Decimal.min(totalDist, slab.maxKm) : totalDist;
      const kmInSlab = Decimal.max(0, upper.minus(slab.minKm));
      if (kmInSlab.gt(0)) {
        distancePay = distancePay.plus(kmInSlab.mul(slab.perKmRate)).plus(slab.flatBonus ?? 0);
      }
    }

    let bonuses = new Decimal(rule.pickupAllowance).plus(rule.completionIncentive);
    if (params.waitingMinutes && params.waitingMinutes > 0) {
      bonuses = bonuses.plus(new Decimal(params.waitingMinutes).mul(rule.waitingPerMinRate));
    }
    if (params.isMultiOrder) bonuses = bonuses.plus(rule.multiOrderBonus);
    if (params.isPeakHour) bonuses = bonuses.plus(rule.peakHourBonus);
    if (isWeekend) bonuses = bonuses.plus(rule.weekendBonus);
    if (params.isHoliday) bonuses = bonuses.plus(rule.holidayBonus);

    let coreBeforeMultiplier = base.plus(distancePay);
    if (isNightShift) {
      coreBeforeMultiplier = coreBeforeMultiplier.mul(rule.nightMultiplier);
      bonuses = bonuses.plus(rule.nightBonus);
    }

    const total = Decimal.max(
      new Decimal(rule.minGuaranteedEarning),
      coreBeforeMultiplier.plus(bonuses),
    );

    return {
      baseAmount: base.toFixed(2),
      distanceAmount: distancePay.toFixed(2),
      bonusAmount: bonuses.toFixed(2),
      totalEarning: total.toFixed(2),
      isNightShift,
      isWeekend,
      appliedRuleSnapshot: rule,
    };
  }
}
