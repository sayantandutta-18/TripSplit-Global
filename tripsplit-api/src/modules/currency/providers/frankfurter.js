import { AppError } from '../../../lib/AppError.js';

const BASE_URL = 'https://api.frankfurter.app';
const TIMEOUT_MS = 5000;

// Use JSON.parse reviver's context.source (ES2024 / Node 20+) to preserve exact decimal
// string representations from the wire without float-to-string rounding or toFixed.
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

export const frankfurterProvider = {
  name: 'frankfurter',

  async fetchRates(base, date) {
    const text = await fetchWithTimeoutAndRetry(`${BASE_URL}/${date}?from=${base}`);
    const data = parseJsonDecimalSafe(text);
    if (!data || typeof data.date !== 'string' || typeof data.rates !== 'object') {
      throw new AppError(503, 'RATE_PROVIDER_ERROR', 'Invalid response from exchange rate provider');
    }
    return {
      date: data.date,
      rates: data.rates,
    };
  },

  async fetchSupportedCurrencies() {
    const text = await fetchWithTimeoutAndRetry(`${BASE_URL}/currencies`);
    const data = JSON.parse(text);
    return Object.keys(data).sort();
  },
};
