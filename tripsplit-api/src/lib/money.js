/**
 * Pure integer-minor-unit money helpers.
 *
 * BigInt is used for all scaling and currency conversion arithmetic to eliminate
 * IEEE-754 floating-point drift. Banker's rounding (round half to even) is used
 * on currency conversion so rounding ties do not introduce a systematic upward
 * bias across many expenses.
 */
import { AppError } from './AppError.js';

const CURRENCY_DIGITS = Object.freeze({
  USD: 2,
  EUR: 2,
  GBP: 2,
  BDT: 2,
  INR: 2,
  THB: 2,
  AED: 2,
  CAD: 2,
  AUD: 2,
  SGD: 2,
  CHF: 2,
  CNY: 2,
  HKD: 2,
  NZD: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  MYR: 2,
  IDR: 2,
  PHP: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
  JOD: 3,
  OMR: 3,
});

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export function currencyDigits(code) {
  if (typeof code !== 'string' || !Object.hasOwn(CURRENCY_DIGITS, code)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported currency code: ${code}`);
  }
  return CURRENCY_DIGITS[code];
}

export function toMinor(decimalString, code) {
  const digits = currencyDigits(code);

  if (typeof decimalString !== 'string' || !/^\d+(\.\d+)?$/.test(decimalString)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Amount must be a valid non-negative decimal string');
  }

  const [whole, frac = ''] = decimalString.split('.');
  if (frac.length > digits) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Currency ${code} allows at most ${digits} decimal places`,
    );
  }

  const paddedFrac = frac.padEnd(digits, '0');
  const scale = 10n ** BigInt(digits);
  const minor = BigInt(whole) * scale + (paddedFrac ? BigInt(paddedFrac) : 0n);

  if (minor > MAX_SAFE_BIGINT) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Amount exceeds maximum safe integer');
  }

  return Number(minor);
}

export function fromMinor(amountMinor, code) {
  const digits = currencyDigits(code);
  if (!Number.isSafeInteger(amountMinor)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Amount minor must be a safe integer');
  }

  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);

  if (digits === 0) {
    return `${sign}${abs}`;
  }

  const str = String(abs).padStart(digits + 1, '0');
  const splitIdx = str.length - digits;
  return `${sign}${str.slice(0, splitIdx)}.${str.slice(splitIdx)}`;
}

function roundHalfToEven(numerator, denominator) {
  const q = numerator / denominator;
  const r = numerator % denominator;
  const twiceR = r * 2n;

  if (twiceR > denominator) return q + 1n;
  if (twiceR < denominator) return q;
  // Exact half: round to even
  return q % 2n !== 0n ? q + 1n : q;
}

export function convertMinor(amountMinor, fromCode, toCode, rateString) {
  const fromDigits = currencyDigits(fromCode);
  const toDigits = currencyDigits(toCode);

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Amount minor must be a non-negative safe integer');
  }

  if (
    typeof rateString !== 'string' ||
    !/^\d+(\.\d{1,10})?$/.test(rateString) ||
    /^0+(\.0+)?$/.test(rateString)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Exchange rate must be a positive decimal string');
  }

  if (fromCode === toCode) {
    return { amountMinor, rate: '1', rateDigits: 0 };
  }

  const [whole, frac = ''] = rateString.split('.');
  const rateDigits = frac.length;
  const scaledRate = BigInt(`${whole}${frac}`);

  const numerator = BigInt(amountMinor) * scaledRate * 10n ** BigInt(toDigits);
  const denominator = 10n ** BigInt(fromDigits + rateDigits);

  const converted = roundHalfToEven(numerator, denominator);
  if (converted > MAX_SAFE_BIGINT) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Converted amount exceeds maximum safe integer');
  }

  return {
    amountMinor: Number(converted),
    rate: rateString,
    rateDigits,
  };
}
