import { DeliveryFareEngine, FareRuleSnapshot } from './delivery-fare.engine';

describe('DeliveryFareEngine (Asia/Kathmandu Day/Night & Distance Slabs)', () => {
  const engine = new DeliveryFareEngine();

  const rule: FareRuleSnapshot = {
    name: 'KTM Test Rule',
    baseEarning: 40,
    minGuaranteedEarning: 50,
    pickupAllowance: 10,
    completionIncentive: 10,
    waitingPerMinRate: 2,
    multiOrderBonus: 20,
    dayStartTime: '06:00',
    dayEndTime: '21:00',
    nightStartTime: '21:00',
    nightEndTime: '06:00',
    nightBonus: 35,
    nightMultiplier: 1.25,
    weekendBonus: 20,
    holidayBonus: 40,
    peakHourBonus: 15,
    distanceSlabs: [
      { minKm: 0, maxKm: 2, perKmRate: 10, flatBonus: 0 },
      { minKm: 2, maxKm: 5, perKmRate: 15, flatBonus: 10 },
      { minKm: 5, maxKm: 10, perKmRate: 22, flatBonus: 25 },
      { minKm: 10, maxKm: 999, perKmRate: 30, flatBonus: 40 },
    ],
  };

  it('pays more for longer deliveries than short deliveries', () => {
    // Day shift in Nepal: 2026-12-07 (Monday) 12:00 NST = 06:15 UTC
    const dayDate = new Date('2026-12-07T06:15:00.000Z');
    const shortTrip = engine.calculateEarning(rule, { distanceKm: 1.5, completedAt: dayDate });
    const longTrip = engine.calculateEarning(rule, { distanceKm: 12, completedAt: dayDate });

    expect(shortTrip.isNightShift).toBe(false);
    expect(Number(longTrip.totalEarning)).toBeGreaterThan(Number(shortTrip.totalEarning));
    expect(shortTrip.appliedRuleSnapshot.name).toBe('KTM Test Rule');
  });

  it('applies Nepal night surcharge & multiplier during 21:00-06:00 Asia/Kathmandu', () => {
    // 2026-12-07 22:30 NST (+05:45) = 2026-12-07T16:45:00.000Z
    const nightDate = new Date('2026-12-07T16:45:00.000Z');
    const dayDate = new Date('2026-12-07T06:15:00.000Z');

    const dayCalc = engine.calculateEarning(rule, { distanceKm: 5, completedAt: dayDate });
    const nightCalc = engine.calculateEarning(rule, { distanceKm: 5, completedAt: nightDate });

    expect(dayCalc.isNightShift).toBe(false);
    expect(nightCalc.isNightShift).toBe(true);
    expect(Number(nightCalc.totalEarning)).toBeGreaterThan(Number(dayCalc.totalEarning));
  });

  it('applies Saturday weekend bonus in Nepal timezone', () => {
    // 2026-12-05 is Saturday in Nepal
    const saturdayDay = new Date('2026-12-05T06:15:00.000Z');
    const mondayDay = new Date('2026-12-07T06:15:00.000Z');
    const satCalc = engine.calculateEarning(rule, { distanceKm: 3, completedAt: saturdayDay });
    const monCalc = engine.calculateEarning(rule, { distanceKm: 3, completedAt: mondayDay });

    expect(satCalc.isWeekend).toBe(true);
    expect(monCalc.isWeekend).toBe(false);
    expect(Number(satCalc.bonusAmount)).toBe(Number(monCalc.bonusAmount) + 20);
  });
});
