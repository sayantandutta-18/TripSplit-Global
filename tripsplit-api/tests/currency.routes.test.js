import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { ExchangeRate } from '../src/models/ExchangeRate.js';
import { registerUser } from '../src/modules/auth/service.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import { requireAuth } from '../src/middleware/requireAuth.js';
import { createCurrencyRateLimiter } from '../src/middleware/rateLimit.js';
import { rate, supported } from '../src/modules/currency/controller.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import app from '../src/app.js';

describe('Currency routes', () => {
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

  async function createUserToken(email, name = 'User') {
    const user = await registerUser({ name, email, password: 'Password1' });
    return signAccessToken(user);
  }

  function buildIsolatedCurrencyApp(maxRequests = 3) {
    const isolated = express();
    isolated.use(express.json());
    const router = express.Router();
    router.use(requireAuth);
    const limiter = createCurrencyRateLimiter({ max: maxRequests });
    router.get('/rate', limiter, rate);
    router.get('/supported', limiter, supported);
    isolated.use('/api/currencies', router);
    isolated.use(errorHandler);
    return isolated;
  }

  it('GET /api/currencies/rate without token returns 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/currencies/rate?from=EUR&to=BDT&date=2026-01-15');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/currencies/rate with token and valid params returns 200 with exact keys and string rate', async () => {
    const token = await createUserToken('rate-ok@example.com');
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      text: async () => '{"date":"2026-01-15","rates":{"BDT":130.25}}',
    });

    const res = await request(app)
      .get('/api/currencies/rate?from=EUR&to=BDT&date=2026-01-15')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      ['date', 'from', 'provider', 'rate', 'rateDate', 'stale', 'to'],
    );
    expect(typeof res.body.rate).toBe('string');
    expect(res.body.rate).toBe('130.25');
  });

  it('GET /api/currencies/rate with invalid from=usd returns 400 VALIDATION_ERROR', async () => {
    const token = await createUserToken('rate-bad@example.com');

    const res = await request(app)
      .get('/api/currencies/rate?from=usd&to=BDT&date=2026-01-15')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/currencies/supported without token returns 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/currencies/supported');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rate limits same user on the 4th request with 429', async () => {
    const token = await createUserToken('limiter-single@example.com');
    const isolated = buildIsolatedCurrencyApp(3);

    for (let i = 0; i < 3; i += 1) {
      const res = await request(isolated)
        .get('/api/currencies/rate?from=EUR&to=EUR&date=2026-01-15')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
    }

    const fourth = await request(isolated)
      .get('/api/currencies/rate?from=EUR&to=EUR&date=2026-01-15')
      .set('Authorization', `Bearer ${token}`);
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe('RATE_LIMITED');
  });

  it('gives two different users separate rate-limit buckets keyed by user ID', async () => {
    const tokenA = await createUserToken('usera@example.com', 'User A');
    const tokenB = await createUserToken('userb@example.com', 'User B');
    const isolated = buildIsolatedCurrencyApp(3);

    for (let i = 0; i < 3; i += 1) {
      const resA = await request(isolated)
        .get('/api/currencies/rate?from=EUR&to=EUR&date=2026-01-15')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(resA.status).toBe(200);
    }

    const resB = await request(isolated)
      .get('/api/currencies/rate?from=EUR&to=EUR&date=2026-01-15')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(resB.status).toBe(200);
  });
});
