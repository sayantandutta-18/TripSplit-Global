import { AppError } from './AppError.js';

function assertPositiveSafeInt(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} must be a positive safe integer`);
  }
}

function assertUniqueUserIds(userIds) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At least one participant is required');
  }
  const seen = new Set();
  for (const id of userIds) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Participant userId must be a non-empty string');
    }
    if (seen.has(id)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Duplicate participant userId');
    }
    seen.add(id);
  }
}

export function splitEqual(totalMinor, participantIds) {
  assertPositiveSafeInt(totalMinor, 'totalMinor');
  assertUniqueUserIds(participantIds);

  const sorted = [...participantIds].sort();
  const n = BigInt(sorted.length);
  const total = BigInt(totalMinor);
  const base = Number(total / n);
  const remainder = Number(total % n);

  return sorted.map((userId, index) => ({
    userId,
    shareMinor: index < remainder ? base + 1 : base,
  }));
}

export function splitExact(totalMinor, shares) {
  assertPositiveSafeInt(totalMinor, 'totalMinor');
  if (!Array.isArray(shares) || shares.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At least one share is required');
  }

  assertUniqueUserIds(shares.map((s) => s?.userId));

  let sum = 0;
  for (const share of shares) {
    if (!Number.isSafeInteger(share.shareMinor) || share.shareMinor < 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Each shareMinor must be a non-negative safe integer');
    }
    sum += share.shareMinor;
    if (!Number.isSafeInteger(sum)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Share sum exceeds safe integer');
    }
  }

  if (sum !== totalMinor) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Exact shares must sum to totalMinor');
  }

  return [...shares]
    .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
    .map((s) => ({ userId: s.userId, shareMinor: s.shareMinor }));
}

function parsePercentHundredths(percent) {
  if (typeof percent !== 'string' || !/^\d+(\.\d{1,2})?$/.test(percent)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Percent must be a non-negative decimal string with up to 2 decimals',
    );
  }
  const [whole, frac = ''] = percent.split('.');
  const hundredths = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(hundredths) || hundredths < 0 || hundredths > 10000) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Percent must be between 0 and 100.00');
  }
  return hundredths;
}

export function splitPercent(totalMinor, shares) {
  assertPositiveSafeInt(totalMinor, 'totalMinor');
  if (!Array.isArray(shares) || shares.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At least one share is required');
  }

  assertUniqueUserIds(shares.map((s) => s?.userId));

  const parsed = shares.map((s) => ({
    userId: s.userId,
    hundredths: parsePercentHundredths(s.percent),
  }));

  const totalHundredths = parsed.reduce((acc, s) => acc + s.hundredths, 0);
  if (totalHundredths !== 10000) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Percentages must sum to 100.00');
  }

  parsed.sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));

  const totalBig = BigInt(totalMinor);
  let allocated = 0;
  const preliminary = parsed.map((item) => {
    const base = Number((totalBig * BigInt(item.hundredths)) / 10000n);
    allocated += base;
    return { userId: item.userId, shareMinor: base };
  });

  const leftover = totalMinor - allocated;
  return preliminary.map((item, index) => ({
    userId: item.userId,
    shareMinor: index < leftover ? item.shareMinor + 1 : item.shareMinor,
  }));
}
