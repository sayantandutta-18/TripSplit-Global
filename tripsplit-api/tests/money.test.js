import { currencyDigits, toMinor, fromMinor, convertMinor } from '../src/lib/money.js';

describe('money helpers', () => {
  describe('currencyDigits', () => {
    it('returns expected decimal places for 0, 2, and 3 decimal currencies', () => {
      expect(currencyDigits('USD')).toBe(2);
      expect(currencyDigits('EUR')).toBe(2);
      expect(currencyDigits('GBP')).toBe(2);
      expect(currencyDigits('BDT')).toBe(2);
      expect(currencyDigits('INR')).toBe(2);
      expect(currencyDigits('THB')).toBe(2);
      expect(currencyDigits('AED')).toBe(2);
      expect(currencyDigits('JPY')).toBe(0);
      expect(currencyDigits('KRW')).toBe(0);
      expect(currencyDigits('KWD')).toBe(3);
      expect(currencyDigits('BHD')).toBe(3);
      expect(currencyDigits('JOD')).toBe(3);
      expect(currencyDigits('OMR')).toBe(3);
    });

    it('throws 400 VALIDATION_ERROR for unknown currency codes', () => {
      expect(() => currencyDigits('XXX')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
      expect(() => currencyDigits('usd')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
    });
  });

  describe('toMinor', () => {
    it('parses decimal strings accurately without float drift', () => {
      expect(toMinor('45.50', 'EUR')).toBe(4550);
      expect(toMinor('19.99', 'USD')).toBe(1999);
      expect(toMinor('1200', 'JPY')).toBe(1200);
      expect(toMinor('1.250', 'KWD')).toBe(1250);
      expect(toMinor('5', 'KWD')).toBe(5000);
    });

    it('rejects inputs with more decimals than the currency allows', () => {
      expect(() => toMinor('12.5', 'JPY')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
      expect(() => toMinor('12.345', 'USD')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
      expect(() => toMinor('1.2345', 'KWD')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
    });

    it('rejects signs, spaces, commas, exponents, and values above MAX_SAFE_INTEGER', () => {
      for (const bad of ['-10.00', '+10.00', ' 10.00', '1,000.00', '1e3', '']) {
        expect(() => toMinor(bad, 'USD')).toThrow(
          expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
        );
      }

      expect(() => toMinor('90071992547410.00', 'USD')).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
      );
    });
  });

  describe('fromMinor', () => {
    it('formats minor units with exact decimal places', () => {
      expect(fromMinor(1200, 'JPY')).toBe('1200');
      expect(fromMinor(1250, 'USD')).toBe('12.50');
      expect(fromMinor(1250, 'KWD')).toBe('1.250');
      expect(fromMinor(5, 'USD')).toBe('0.05');
      expect(fromMinor(-250, 'EUR')).toBe('-2.50');
    });
  });

  describe('convertMinor', () => {
    it('returns same amount and rate "1" when fromCode === toCode', () => {
      expect(convertMinor(4550, 'EUR', 'EUR', '1.25')).toEqual({
        amountMinor: 4550,
        rate: '1',
        rateDigits: 0,
      });
    });

    it('applies banker rounding (round half to even) on exact half ties', () => {
      // 1 USD (100 minor) * 0.005 -> 0.50 minor -> rounds to even 0
      expect(convertMinor(100, 'USD', 'EUR', '0.005')).toEqual({
        amountMinor: 0,
        rate: '0.005',
        rateDigits: 3,
      });

      // 100 USD minor * 0.015 -> 1.5 -> rounds to even 2
      expect(convertMinor(100, 'USD', 'EUR', '0.015').amountMinor).toBe(2);
      // 100 USD minor * 0.025 -> 2.5 -> rounds to even 2
      expect(convertMinor(100, 'USD', 'EUR', '0.025').amountMinor).toBe(2);
      // 100 USD minor * 0.035 -> 3.5 -> rounds to even 4
      expect(convertMinor(100, 'USD', 'EUR', '0.035').amountMinor).toBe(4);
    });

    it('converts across currencies with different decimal places (USD <-> JPY <-> KWD)', () => {
      // 10.00 USD -> JPY at rate 150 -> 1500 JPY
      expect(convertMinor(1000, 'USD', 'JPY', '150')).toEqual({
        amountMinor: 1500,
        rate: '150',
        rateDigits: 0,
      });

      // 1000 JPY -> KWD at rate 0.002 -> 2.000 KWD (2000 minor)
      expect(convertMinor(1000, 'JPY', 'KWD', '0.002')).toEqual({
        amountMinor: 2000,
        rate: '0.002',
        rateDigits: 3,
      });
    });

    it('rejects invalid or zero rates', () => {
      for (const badRate of ['0', '0.00', '-1.5', 'abc', '1.12345678901']) {
        expect(() => convertMinor(1000, 'USD', 'EUR', badRate)).toThrow(
          expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
        );
      }
    });
  });
});
