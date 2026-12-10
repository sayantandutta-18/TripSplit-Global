import { AppError } from '../../../lib/AppError.js';

const BASE_URL = 'https://api.frankfurter.app';
const TIMEOUT_MS = 5000;

// Node 20 lacks JSON.parse reviver context.source access, so numeric rate values would lose
// trailing zeros (e.g. 1.0850 -> "1.085") if parsed as numbers first. Quote bare numeric values
// inside the "rates" object before JSON.parse so trailing zeros are preserved as strings.
function parseJsonDecimalSafe(text) {
  const quotedRatesText = text.replace(
    /("rates"\s*:\s*\{)([^}]*)(\})/,
    (_match, open, body, close) => {
      const quotedBody = body.replace(
        /:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
        ': "$1"',
      );
      return `${open}${quotedBody}${close}`;
    },
  );
  return JSON.parse(quotedRatesText);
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
