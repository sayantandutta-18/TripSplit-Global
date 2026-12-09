import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../lib/AppError.js';
import { ExchangeRate } from '../../models/ExchangeRate.js';
import { frankfurterProvider } from './providers/frankfurter.js';
import { exchangeRateApiProvider } from './providers/exchangeRateApi.js';
import { getRateQuerySchema } from './schemas.js';

function getActiveProvider(override) {
  if (override) return override;
  return config.EXCHANGE_RATE_PROVIDER === 'exchangerateapi'
    ? exchangeRateApiProvider
    : frankfurterProvider;
}

function toUtcMidnight(dateStr) {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10);
}

async function cacheRatesBulk(base, actualDate, rates, providerName) {
  const now = new Date();
  const ops = [];

  for (const [quote, rawRate] of Object.entries(rates)) {
    const rateStr = String(rawRate);
    if (quote === base || !/^[A-Z]{3}$/.test(quote) || !/^\d+(\.\d{1,10})?$/.test(rateStr)) {
      continue;
    }
    ops.push({
      updateOne: {
        filter: { base, quote, date: actualDate },
        update: {
          $setOnInsert: {
            base,
            quote,
            date: actualDate,
            rate: rateStr,
            provider: providerName,
            fetchedAt: now,
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length === 0) return;

  try {
    await ExchangeRate.bulkWrite(ops, { ordered: false });
  } catch (err) {
    const onlyDuplicateKeys =
      err?.code === 11000 ||
      (Array.isArray(err?.writeErrors) && err.writeErrors.every((e) => e.code === 11000));
    if (!onlyDuplicateKeys) {
      throw err;
    }
  }
}

export async function getRate(from, to, dateString, { provider } = {}) {
  const parsed = getRateQuerySchema.safeParse({ from, to, date: dateString });
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid currency rate query', details);
  }

  const { from: base, to: quote, date } = parsed.data;

  if (base === quote) {
    return {
      from: base,
      to: quote,
      date,
      rateDate: date,
      rate: '1',
      provider: 'identity',
      stale: false,
    };
  }

  const requestedDate = toUtcMidnight(date);
  const cached = await ExchangeRate.findOne({ base, quote, date: requestedDate }).lean();
  if (cached) {
    return {
      from: base,
      to: quote,
      date,
      rateDate: formatUtcDate(cached.date),
      rate: cached.rate,
      provider: cached.provider,
      stale: false,
    };
  }

  const activeProvider = getActiveProvider(provider);

  try {
    const result = await activeProvider.fetchRates(base, date);
    const actualDateStr = result.date;
    const actualDate = toUtcMidnight(actualDateStr);

    await cacheRatesBulk(base, actualDate, result.rates, activeProvider.name);

    const rate = result.rates[quote];
    if (rate !== undefined && /^\d+(\.\d{1,10})?$/.test(String(rate))) {
      return {
        from: base,
        to: quote,
        date,
        rateDate: actualDateStr,
        rate: String(rate),
        provider: activeProvider.name,
        stale: false,
      };
    }
  } catch (err) {
    // Fall through to stale cache lookup on provider error
    logger.warn(
      { from: base, to: quote, date, provider: activeProvider.name, error: err.message },
      'Exchange rate provider failed, checking stale cache',
    );
  }

  const fallback = await ExchangeRate.findOne({
    base,
    quote,
    date: { $lte: requestedDate },
  })
    .sort({ date: -1 })
    .lean();

  if (fallback) {
    logger.warn(
      { from: base, to: quote, date, rateDate: formatUtcDate(fallback.date) },
      'Serving stale exchange rate from cache',
    );
    return {
      from: base,
      to: quote,
      date,
      rateDate: formatUtcDate(fallback.date),
      rate: fallback.rate,
      provider: fallback.provider,
      stale: true,
    };
  }

  throw new AppError(503, 'RATE_UNAVAILABLE', 'Exchange rate unavailable');
}

export async function getSupportedCurrencies({ provider } = {}) {
  const activeProvider = getActiveProvider(provider);
  const currencies = await activeProvider.fetchSupportedCurrencies();
  return { currencies, provider: activeProvider.name };
}
