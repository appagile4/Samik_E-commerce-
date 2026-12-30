import { allocateOrderPayable, resolveSuborderPayables } from './order-payable.util';

const sum = (xs: string[]) => xs.reduce((a, x) => a + Math.round(Number(x) * 100), 0) / 100;

describe('order payable split', () => {
  it('charges a single-seller COD order exactly the order total', () => {
    // 1000 goods + 70 fees - 100 coupon + 15 platform + 20 COD
    expect(allocateOrderPayable('1005.00', ['1070.00'])).toEqual(['1005.00']);
  });

  it('splits discounts and fees by size and always adds up to the total', () => {
    const shares = allocateOrderPayable('1000.00', ['333.33', '333.33', '400.01']);
    expect(sum(shares)).toBe(1000);
    expect(Number(shares[2])).toBeGreaterThan(Number(shares[0]));
  });

  it('leaves amounts alone when they already match, and handles zero amounts', () => {
    expect(allocateOrderPayable('30.00', ['10', '20'])).toEqual(['10.00', '20.00']);
    expect(sum(allocateOrderPayable('35.00', ['0', '0']))).toBe(35);
    expect(allocateOrderPayable('10.00', [])).toEqual([]);
  });

  it('gives a suborder the same share whatever order the rows come back in', () => {
    const subs = [
      { id: 'a', payableAmount: '33.33' },
      { id: 'b', payableAmount: '33.33' },
      { id: 'c', payableAmount: '33.33' },
    ];
    const one = resolveSuborderPayables({ finalPayableAmount: '100.00', suborders: subs });
    const two = resolveSuborderPayables({
      finalPayableAmount: '100.00',
      suborders: [...subs].reverse(),
    });
    for (const s of subs) expect(two.get(s.id)).toBe(one.get(s.id));
  });
});
