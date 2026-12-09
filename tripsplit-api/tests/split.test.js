import { splitEqual, splitExact, splitPercent } from '../src/lib/split.js';

describe('split calculators', () => {
  describe('splitEqual', () => {
    it('splits evenly and distributes remainder +1 to first sorted userIds', () => {
      const result = splitEqual(10000, ['u3', 'u1', 'u2']);
      expect(result).toEqual([
        { userId: 'u1', shareMinor: 3334 },
        { userId: 'u2', shareMinor: 3333 },
        { userId: 'u3', shareMinor: 3333 },
      ]);
      expect(result.reduce((s, r) => s + r.shareMinor, 0)).toBe(10000);
    });

    it('rejects empty, duplicate participants, or non-positive totalMinor', () => {
      expect(() => splitEqual(100, [])).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
      expect(() => splitEqual(100, ['u1', 'u1'])).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
      expect(() => splitEqual(0, ['u1'])).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
    });
  });

  describe('splitExact', () => {
    it('validates sum matches totalMinor and returns sorted by userId', () => {
      const result = splitExact(5000, [
        { userId: 'u2', shareMinor: 3000 },
        { userId: 'u1', shareMinor: 2000 },
      ]);
      expect(result).toEqual([
        { userId: 'u1', shareMinor: 2000 },
        { userId: 'u2', shareMinor: 3000 },
      ]);
    });

    it('rejects sum mismatch or negative shares', () => {
      expect(() =>
        splitExact(5000, [
          { userId: 'u1', shareMinor: 2000 },
          { userId: 'u2', shareMinor: 2999 },
        ]),
      ).toThrow(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));

      expect(() =>
        splitExact(5000, [
          { userId: 'u1', shareMinor: -100 },
          { userId: 'u2', shareMinor: 5100 },
        ]),
      ).toThrow(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
    });
  });

  describe('splitPercent', () => {
    it('computes floor shares and distributes leftover minor units in sorted userId order', () => {
      const result = splitPercent(100, [
        { userId: 'u2', percent: '33.33' },
        { userId: 'u1', percent: '33.34' },
        { userId: 'u3', percent: '33.33' },
      ]);

      // 100 * 3334 / 10000 = 33, 100 * 3333 / 10000 = 33, 33 -> sum 99, leftover 1 -> u1 gets +1
      expect(result).toEqual([
        { userId: 'u1', shareMinor: 34 },
        { userId: 'u2', shareMinor: 33 },
        { userId: 'u3', shareMinor: 33 },
      ]);
      expect(result.reduce((s, r) => s + r.shareMinor, 0)).toBe(100);
    });

    it('rejects percents not summing to 100.00 or with >2 decimals', () => {
      expect(() =>
        splitPercent(1000, [
          { userId: 'u1', percent: '50.00' },
          { userId: 'u2', percent: '49.99' },
        ]),
      ).toThrow(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));

      expect(() =>
        splitPercent(1000, [
          { userId: 'u1', percent: '50.005' },
          { userId: 'u2', percent: '49.995' },
        ]),
      ).toThrow(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
    });
  });
});
