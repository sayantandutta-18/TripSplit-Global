import { jest } from '@jest/globals';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { ExchangeRate } from '../src/models/ExchangeRate.js';
import { registerUser } from '../src/modules/auth/service.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import { getRate } from '../src/modules/currency/service.js';
import { frankfurterProvider } from '../src/modules/currency/providers/frankfurter.js';
import { exchangeRateApiProvider } from '../src/modules/currency/providers/exchangeRateApi.js';
import { AppError } from '../src/lib/AppError.js';
import app from '../src/app.js';

describe('Currency service and routes', () => {
  let mongod;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await Promise.all([User.init(), ExchangeRate.init()]);
  }, 60000);

  afterEach(async () => {
    jest.restoreAllMocks();
    await Promise.all([ExchangeRate.deleteMany({}), User.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('returns identity rate "1" when from === to without calling provider', async () => {
    const mockProvider = { name: 'mock', fetchRates: jest.fn() };
    const result = await getRate('EUR', 'EUR', '2026-01-15', { provider: mockProvider });

    expect(result).toEqual({
      from: 'EUR',
      to: 'EUR',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });
    expect(mockProvider.fetchRates).not.toHaveBeenCalled();
  });

  it('rejects invalid currency codes, malformed dates, and future dates with 400 VALIDATION_ERROR', async () => {
    await expect(getRate('eur', 'USD', '2026-01-15')).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });

    await expect(getRate('EUR', 'USD', '2026-02-30')).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });

    await expect(getRate('EUR', 'USD', '2099-01-01')).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('fetches from provider, caches all quotes in bulk, and serves subsequent calls from DB cache', async () => {
    const mockProvider = {
      name: 'frankfurter',
      fetchRates: jest.fn().mockResolvedValue({
        date: '2026-01-15',
        rates: { USD: '1.0850', BDT: '130.25', EUR: '1' },
      }),
    };

    const first = await getRate('EUR', 'BDT', '2026-01-15', { provider: mockProvider });
    expect(first).toEqual({
      from: 'EUR',
      to: 'BDT',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '130.25',
      provider: 'frankfurter',
      stale: false,
    });
    expect(mockProvider.fetchRates).toHaveBeenCalledTimes(1);

    // Same-currency quote EUR->EUR must not be stored
    const selfDoc = await ExchangeRate.findOne({ base: 'EUR', quote: 'EUR' });
    expect(selfDoc).toBeNull();

    // USD quote was also cached by the single bulkWrite
    const second = await getRate('EUR', 'USD', '2026-01-15', { provider: mockProvider });
    expect(second.rate).toBe('1.0850');
    expect(second.stale).toBe(false);
    expect(mockProvider.fetchRates).toHaveBeenCalledTimes(1);
  });

  it('stores and returns the actual previous business day date on weekend requests', async () => {
    const mockProvider = {
      name: 'frankfurter',
      fetchRates: jest.fn().mockResolvedValue({
        date: '2026-01-16',
        rates: { USD: '1.0912' },
      }),
    };

    // 2026-01-17 is Saturday; provider returns Friday 2026-01-16
    const result = await getRate('EUR', 'USD', '2026-01-17', { provider: mockProvider });
    expect(result.date).toBe('2026-01-17');
    expect(result.rateDate).toBe('2026-01-16');
    expect(result.rate).toBe('1.0912');
    expect(result.stale).toBe(false);
  });

  it('falls back to the most recent cached rate with stale: true when provider fails', async () => {
    await ExchangeRate.create({
      base: 'EUR',
      quote: 'BDT',
      date: new Date('2026-01-10T00:00:00.000Z'),
      rate: '128.5',
      provider: 'frankfurter',
    });

    const failingProvider = {
      name: 'frankfurter',
      fetchRates: jest.fn().mockRejectedValue(new AppError(503, 'RATE_PROVIDER_ERROR', 'down')),
    };

    const result = await getRate('EUR', 'BDT', '2026-01-15', { provider: failingProvider });
    expect(result).toEqual({
      from: 'EUR',
      to: 'BDT',
      date: '2026-01-15',
      rateDate: '2026-01-10',
      rate: '128.5',
      provider: 'frankfurter',
      stale: true,
    });
  });

  it('throws 503 RATE_UNAVAILABLE when provider fails and no cached rate exists', async () => {
    const failingProvider = {
      name: 'frankfurter',
      fetchRates: jest.fn().mockRejectedValue(new AppError(503, 'RATE_PROVIDER_ERROR', 'down')),
    };

    await expect(
      getRate('EUR', 'BDT', '2026-01-15', { provider: failingProvider }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'RATE_UNAVAILABLE',
    });
  });

  it('frankfurterProvider retries once on network error and preserves exact decimal strings', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network reset'))
      .mockResolvedValueOnce({
        ok: true,
        text: async () => '{"date":"2026-01-15","rates":{"USD":1.0850}}',
      });

    const result = await frankfurterProvider.fetchRates('EUR', '2026-01-15');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.rates.USD).toBe('1.0850');
  });

  it('exchangeRateApiProvider throws 501 HISTORICAL_RATE_UNSUPPORTED for non-today dates', async () => {
    await expect(exchangeRateApiProvider.fetchRates('EUR', '2020-01-01')).rejects.toMatchObject({
      statusCode: 501,
      code: 'HISTORICAL_RATE_UNSUPPORTED',
    });
  });

  it('GET /api/currencies/rate requires auth and validates query params', async () => {
    const unauth = await request(app).get('/api/currencies/rate?from=EUR&to=USD&date=2026-01-15');
    expect(unauth.status).toBe(401);

    const user = await registerUser({
      name: 'Currency User',
      email: 'currency@example.com',
      password: 'Password1',
    });
    const token = signAccessToken(user);

    const bad = await request(app)
      .get('/api/currencies/rate?from=eur&to=USD&date=2026-01-15')
      .set('Authorization', `Bearer ${token}`);
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const ok = await request(app)
      .get('/api/currencies/rate?from=EUR&to=EUR&date=2026-01-15')
      .set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.rate).toBe('1');
  });

  it('GET /api/currencies/supported returns supported codes from active provider', async () => {
    const user = await registerUser({
      name: 'Supported User',
      email: 'supported@example.com',
      password: 'Password1',
    });
    const token = signAccessToken(user);

    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      text: async () => '{"USD":"US Dollar","EUR":"Euro","BDT":"Bangladeshi Taka"}',
    });

    const res = await request(app)
      .get('/api/currencies/supported')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.currencies).toEqual(['BDT', 'EUR', 'USD']);
  });
});
