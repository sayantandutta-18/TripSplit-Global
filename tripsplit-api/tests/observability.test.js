import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { beforeSend, sentry } from '../src/config/sentry.js';

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
});

describe('Observability: requestId, readiness, errorHandler, and Sentry', () => {
  it('sets X-Request-Id header on every response', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('echoes back a valid client-supplied X-Request-Id', async () => {
    const validId = 'client-req-12345678';
    const res = await request(app).get('/api/health').set('X-Request-Id', validId);
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe(validId);
  });

  it('replaces an invalid client-supplied X-Request-Id with a generated one', async () => {
    const invalidId = 'bad id with spaces';
    const res = await request(app).get('/api/health').set('X-Request-Id', invalidId);
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-request-id']).not.toBe(invalidId);
    expect(res.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it('GET /api/health/ready returns 200 when connected', async () => {
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready', db: 'up' });
  });

  it('GET /api/health/ready returns 503 when mongoose.connection.readyState is not 1 and leaks no DB URI', async () => {
    await mongoose.disconnect();
    try {
      expect(mongoose.connection.readyState).not.toBe(1);
      const res = await request(app).get('/api/health/ready');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ status: 'unavailable', db: 'down' });

      const serialized = JSON.stringify(res.body).toLowerCase();
      expect(serialized).not.toContain('mongodb');
      if (process.env.MONGODB_URI) {
        expect(serialized).not.toContain(process.env.MONGODB_URI.toLowerCase());
      }
    } finally {
      await mongoose.connect(mongod.getUri());
    }
  });

  it('includes requestId matching X-Request-Id and calls captureError on 500, not on 404', async () => {
    const captureSpy = jest.spyOn(sentry, 'captureError').mockImplementation(() => {});

    const notFoundRes = await request(app)
      .get('/api/does-not-exist')
      .set('X-Request-Id', 'trace-404-request-id');
    expect(notFoundRes.status).toBe(404);
    expect(captureSpy).not.toHaveBeenCalled();

    jest.spyOn(User, 'findOne').mockReturnValueOnce({
      select: jest.fn().mockRejectedValueOnce(new Error('Simulated DB crash')),
    });

    const errRes = await request(app)
      .post('/api/auth/login')
      .set('X-Request-Id', 'trace-500-request-id')
      .send({ email: 'user@example.com', password: 'Password1' });

    expect(errRes.status).toBe(500);
    expect(errRes.headers['x-request-id']).toBe('trace-500-request-id');
    expect(errRes.body.error.requestId).toBe('trace-500-request-id');
    expect(captureSpy).toHaveBeenCalledTimes(1);
    expect(captureSpy.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('beforeSend strips authorization, cookies, request.data, tokens and drops events containing password', () => {
    const eventWithSecrets = {
      message: 'test error',
      request: {
        cookies: { refreshToken: 'secret-cookie' },
        headers: { authorization: 'Bearer secret-token', host: 'localhost' },
        data: { amount: '10.00' },
      },
      extra: {
        passwordHash: 'hash123',
        refreshToken: 'rt123',
        accessToken: 'at123',
        idempotencyKey: 'idem123',
        safeField: 'keep-me',
      },
      contexts: {
        custom: {
          accessToken: 'nested-at',
          ok: true,
        },
      },
    };

    const sanitized = beforeSend(eventWithSecrets);
    expect(sanitized).not.toBeNull();
    expect(sanitized.request.cookies).toBeUndefined();
    expect(sanitized.request.data).toBeUndefined();
    expect(sanitized.request.headers.authorization).toBeUndefined();
    expect(sanitized.request.headers.host).toBe('localhost');
    expect(sanitized.extra.passwordHash).toBeUndefined();
    expect(sanitized.extra.refreshToken).toBeUndefined();
    expect(sanitized.extra.accessToken).toBeUndefined();
    expect(sanitized.extra.idempotencyKey).toBeUndefined();
    expect(sanitized.extra.safeField).toBe('keep-me');
    expect(sanitized.contexts.custom.accessToken).toBeUndefined();
    expect(sanitized.contexts.custom.ok).toBe(true);

    const eventWithPassword = {
      message: 'login error',
      request: {
        headers: { authorization: 'Bearer secret' },
      },
      extra: {
        password: 'MySecretPassword1',
      },
    };
    expect(beforeSend(eventWithPassword)).toBeNull();
  });
});
