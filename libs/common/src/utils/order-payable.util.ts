import Decimal from 'decimal.js';

type MoneyInput = string | number | { toString(): string };

/**
 * Splits what the customer really pays for an order (after coupon, platform fee and COD fee)
 * across its suborders, in proportion to each suborder's own amount.
 * The shares always add up to the order total; the last suborder absorbs the rounding paisa.
 * If the suborder amounts already add up to the total they are returned unchanged.
 */
export function allocateOrderPayable(
  finalPayableAmount: MoneyInput,
  suborderAmounts: MoneyInput[],
): string[] {
  if (suborderAmounts.length === 0) return [];
  const total = Decimal.max(0, new Decimal(finalPayableAmount.toString()));
  const amounts = suborderAmounts.map((a) => new Decimal(a.toString()));
  const sum = amounts.reduce((acc, a) => acc.plus(a), new Decimal(0));
  if (sum.eq(total)) return amounts.map((a) => a.toFixed(2));

  let assigned = new Decimal(0);
  return amounts.map((amount, idx) => {
    if (idx === amounts.length - 1) return total.minus(assigned).toFixed(2);
    const ratio = sum.gt(0) ? amount.div(sum) : new Decimal(1).div(amounts.length);
    const share = total.mul(ratio).toDecimalPlaces(2, Decimal.ROUND_DOWN);
    assigned = assigned.plus(share);
    return share.toFixed(2);
  });
}

/** Payable share per suborder id, for orders loaded with all of their suborders. */
export function resolveSuborderPayables(order: {
  finalPayableAmount: MoneyInput;
  suborders: Array<{ id: string; payableAmount: MoneyInput }>;
}): Map<string, string> {
  // Fixed order, so rounding lands on the same suborder every time
  const subs = [...order.suborders].sort((a, b) => a.id.localeCompare(b.id));
  const shares = allocateOrderPayable(
    order.finalPayableAmount,
    subs.map((s) => s.payableAmount),
  );
  return new Map(subs.map((s, i) => [s.id, shares[i]]));
}
