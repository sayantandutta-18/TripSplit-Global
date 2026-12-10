const CURRENCY_DIGITS = Object.freeze({
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
  JOD: 3,
  OMR: 3,
});

const DECIMAL_REGEX = /^\d+(\.\d+)?$/;
const PERCENT_REGEX = /^\d+(\.\d{1,2})?$/;

export function currencyDigits(code) {
  if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) {
    return 2;
  }
  return Object.hasOwn(CURRENCY_DIGITS, code) ? CURRENCY_DIGITS[code] : 2;
}

function parseDecimalToBigInt(decimalStr, digits) {
  if (typeof decimalStr !== 'string' || !DECIMAL_REGEX.test(decimalStr)) {
    return null;
  }
  const [whole, frac = ''] = decimalStr.split('.');
  if (frac.length > digits) {
    return null;
  }
  const paddedFrac = frac.padEnd(digits, '0');
  const scale = 10n ** BigInt(digits);
  return BigInt(whole) * scale + (paddedFrac ? BigInt(paddedFrac) : 0n);
}

export function formatMinor(amountMinor, code) {
  const digits = currencyDigits(code);
  const value = typeof amountMinor === 'bigint' ? amountMinor : BigInt(amountMinor);
  const negative = value < 0n;
  const abs = negative ? -value : value;

  if (digits === 0) {
    return `${negative ? '-' : ''}${abs.toString()}`;
  }

  const str = abs.toString().padStart(digits + 1, '0');
  const whole = str.slice(0, -digits);
  const frac = str.slice(-digits);
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

export function computeSplitPreview({ amount, currency, splitType, participants }) {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, message: 'Currency must be 3 uppercase letters' };
  }
  if (!Array.isArray(participants) || participants.length === 0) {
    return { ok: false, message: 'Select at least one participant' };
  }

  const digits = currencyDigits(currency);
  const totalMinor = parseDecimalToBigInt(amount, digits);
  if (totalMinor === null || totalMinor <= 0n) {
    return { ok: false, message: 'Enter a valid positive amount' };
  }

  const sorted = [...participants].sort((a, b) =>
    a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0,
  );

  const seen = new Set();
  for (const p of sorted) {
    if (!p?.userId || seen.has(p.userId)) {
      return { ok: false, message: 'Participants must be unique' };
    }
    seen.add(p.userId);
  }

  if (splitType === 'equal') {
    const count = BigInt(sorted.length);
    const base = totalMinor / count;
    const remainder = totalMinor % count;
    const shares = sorted.map((p, index) => {
      const shareMinor = BigInt(index) < remainder ? base + 1n : base;
      return {
        userId: p.userId,
        shareMinor,
        formatted: formatMinor(shareMinor, currency),
      };
    });
    return { ok: true, shares };
  }

  if (splitType === 'exact') {
    let sum = 0n;
    const parsedShares = [];
    for (const p of sorted) {
      const shareMinor = parseDecimalToBigInt(p.value, digits);
      if (shareMinor === null) {
        return {
          ok: false,
          message: `Each exact share must have at most ${digits} decimal places`,
        };
      }
      sum += shareMinor;
      parsedShares.push({
        userId: p.userId,
        shareMinor,
        formatted: formatMinor(shareMinor, currency),
      });
    }
    if (sum !== totalMinor) {
      return {
        ok: false,
        message: 'Exact split amounts must equal the total amount',
      };
    }
    return { ok: true, shares: parsedShares };
  }

  if (splitType === 'percent') {
    let percentSum = 0n;
    const parsedPercents = [];
    for (const p of sorted) {
      if (typeof p.value !== 'string' || !PERCENT_REGEX.test(p.value)) {
        return {
          ok: false,
          message: 'Each percentage must be a number with up to 2 decimal places',
        };
      }
      const hundredths = parseDecimalToBigInt(p.value, 2);
      if (hundredths === null) {
        return {
          ok: false,
          message: 'Each percentage must be a number with up to 2 decimal places',
        };
      }
      percentSum += hundredths;
      parsedPercents.push({ userId: p.userId, hundredths });
    }

    if (percentSum !== 10000n) {
      return {
        ok: false,
        message: 'Percentages must sum to 100.00%',
      };
    }

    let allocated = 0n;
    const rawShares = parsedPercents.map((p) => {
      const baseShare = (totalMinor * p.hundredths) / 10000n;
      allocated += baseShare;
      return { userId: p.userId, shareMinor: baseShare };
    });

    const remainder = totalMinor - allocated;
    const shares = rawShares.map((item, index) => {
      const finalMinor = BigInt(index) < remainder ? item.shareMinor + 1n : item.shareMinor;
      return {
        userId: item.userId,
        shareMinor: finalMinor,
        formatted: formatMinor(finalMinor, currency),
      };
    });

    return { ok: true, shares };
  }

  return { ok: false, message: 'Invalid split type' };
}
