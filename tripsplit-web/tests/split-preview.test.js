import { describe, it, expect } from 'vitest';
import { computeSplitPreview } from '../src/features/expenses/splitPreview.js';

describe('computeSplitPreview', () => {
  it('assigns equal split remainder to first participants in sorted userId order', () => {
    const result = computeSplitPreview({
      amount: '10.00',
      currency: 'USD',
      splitType: 'equal',
      participants: [
        { userId: '000000000000000000000003' },
        { userId: '000000000000000000000001' },
        { userId: '000000000000000000000002' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.shares).toEqual([
      { userId: '000000000000000000000001', shareMinor: 334n, formatted: '3.34' },
      { userId: '000000000000000000000002', shareMinor: 333n, formatted: '3.33' },
      { userId: '000000000000000000000003', shareMinor: 333n, formatted: '3.33' },
    ]);
  });

  it('checks exact sum using minor units including 0-decimal JPY', () => {
    const invalidJpy = computeSplitPreview({
      amount: '1000',
      currency: 'JPY',
      splitType: 'exact',
      participants: [
        { userId: '000000000000000000000001', value: '500.5' },
        { userId: '000000000000000000000002', value: '499.5' },
      ],
    });
    expect(invalidJpy.ok).toBe(false);

    const validJpy = computeSplitPreview({
      amount: '1000',
      currency: 'JPY',
      splitType: 'exact',
      participants: [
        { userId: '000000000000000000000001', value: '600' },
        { userId: '000000000000000000000002', value: '400' },
      ],
    });
    expect(validJpy.ok).toBe(true);
    expect(validJpy.shares[0].formatted).toBe('600');
  });

  it('handles 0.1 + 0.2 = 0.3 without floating-point drift', () => {
    const result = computeSplitPreview({
      amount: '0.30',
      currency: 'USD',
      splitType: 'exact',
      participants: [
        { userId: '000000000000000000000001', value: '0.1' },
        { userId: '000000000000000000000002', value: '0.2' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.shares).toEqual([
      { userId: '000000000000000000000001', shareMinor: 10n, formatted: '0.10' },
      { userId: '000000000000000000000002', shareMinor: 20n, formatted: '0.20' },
    ]);
  });

  it('requires percent split to sum to exactly 100.00', () => {
    const bad = computeSplitPreview({
      amount: '100.00',
      currency: 'USD',
      splitType: 'percent',
      participants: [
        { userId: '000000000000000000000001', value: '50.00' },
        { userId: '000000000000000000000002', value: '49.99' },
      ],
    });
    expect(bad.ok).toBe(false);

    const good = computeSplitPreview({
      amount: '100.00',
      currency: 'USD',
      splitType: 'percent',
      participants: [
        { userId: '000000000000000000000001', value: '33.34' },
        { userId: '000000000000000000000002', value: '66.66' },
      ],
    });
    expect(good.ok).toBe(true);
    expect(good.shares.reduce((s, x) => s + x.shareMinor, 0n)).toBe(10000n);
  });
});
