import { config } from '../../../config/env.js';
import { AppError } from '../../../lib/AppError.js';

const BASE_URL = 'https://v6.exchangerate-api.com/v6';
const TIMEOUT_MS = 5000;

function todayUtcString() {
  return new Date().toISOString().slice(0, 10);
}

// Preserve exact decimal string representations via JSON.parse reviver context.source.
function parseJsonDecimalSafe(text) {
  return JSON.parse(text, (_key, value, context) => {
    if (typeof value === 'number' && context && typeof context.source === 'string') {
      return context.source;
    }
    return typeof value === 'number' ? String(value) : value;
  });
}

async function fetchWithTimeoutAndRetry(url) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new AppError(
          503,
          'RATE_PROVIDER_ERROR',
          `Exchange rate provider returned HTTP ${response.status}`,
        );
      }
      return await response.text();
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (attempt === 2) {
        throw new AppError(503, 'RATE_PROVIDER_ERROR', 'Exchange rate provider request failed');
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

export const exchangeRateApiProvider = {
  name: 'exchangerateapi',

  async fetchRates(base, date) {
    const today = todayUtcString();
    if (date !== today) {
      throw new AppError(
        501,
        'HISTORICAL_RATE_UNSUPPORTED',
        'Historical rates are not supported on the free tier of ExchangeRate-API',
      );
    }

    const url = `${BASE_URL}/${config.EXCHANGE_RATE_API_KEY}/latest/${base}`;
    const text = await fetchWithTimeoutAndRetry(url);
    const data = parseJsonDecimalSafe(text);

    if (!data || data.result !== 'success' || typeof data.conversion_rates !== 'object') {
      throw new AppError(503, 'RATE_PROVIDER_ERROR', 'Invalid response from exchange rate provider');
    }

    return {
      date: today,
      rates: data.conversion_rates,
    };
  },

  async fetchSupportedCurrencies() {
    const url = `${BASE_URL}/${config.EXCHANGE_RATE_API_KEY}/codes`;
    const text = await fetchWithTimeoutAndRetry(url);
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.supported_codes)) {
      throw new AppError(503, 'RATE_PROVIDER_ERROR', 'Invalid response from exchange rate provider');
    }
    return data.supported_codes.map(([code]) => code).sort();
  },
};
