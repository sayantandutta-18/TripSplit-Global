import express from 'express';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { RefreshToken } from '../src/models/RefreshToken.js';
import app from '../src/app.js';
import { createAuthRouter } from '../src/modules/auth/routes.js';
import { createAuthRateLimiter } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

describe('Auth routes (register & login)', () => {
  let mongod;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await Promise.all([User.init(), RefreshToken.init()]);
  }, 60000);

  afterEach(async () => {
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('POST /api/auth/register creates a user and returns 201 without passwordHash or refreshToken', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe('alice@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.refreshToken).toBeUndefined();
  });

  it('POST /api/auth/register returns 409 EMAIL_TAKEN for duplicate email', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1',
    });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Alice Two',
      email: 'ALICE@EXAMPLE.COM',
      password: 'Password2',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('POST /api/auth/register returns 400 VALIDATION_ERROR for weak password', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'weak',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/auth/login returns 200 with accessToken and HttpOnly refreshToken cookie, never in JSON body', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Charlie',
      email: 'charlie@example.com',
      password: 'Password1',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'charlie@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.accessToken).toBe('string');
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.refreshToken).toBeUndefined();

    const setCookies = res.headers['set-cookie'] || [];
    const refreshCookie = setCookies.find((c) => c.startsWith('refreshToken='));
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('SameSite=Strict');
    expect(refreshCookie).toContain('Path=/api/auth');

    const cookieValue = refreshCookie.split(';')[0].split('=')[1];
    expect(JSON.stringify(res.body)).not.toContain(cookieValue);
  });

  it('POST /api/auth/login returns 401 INVALID_CREDENTIALS with the same message for wrong password and unknown email', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Dana',
      email: 'dana@example.com',
      password: 'Password1',
    });

    const wrongPassRes = await request(app).post('/api/auth/login').send({
      email: 'dana@example.com',
      password: 'WrongPassword1',
    });

    const unknownEmailRes = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password1',
    });

    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmailRes.status).toBe(401);
    expect(unknownEmailRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassRes.body.error.message).toBe(unknownEmailRes.body.error.message);
  });

  it('rate limits /api/auth/login on the 11th request with 429 RATE_LIMITED', async () => {
    const isolatedApp = express();
    isolatedApp.use(express.json());
    isolatedApp.use('/api/auth', createAuthRouter(createAuthRateLimiter({ max: 10 })));
    isolatedApp.use(errorHandler);

    for (let i = 0; i < 10; i += 1) {
      const res = await request(isolatedApp).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'Password1',
      });
      expect(res.status).toBe(401);
    }

    const eleventh = await request(isolatedApp).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password1',
    });

    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('RATE_LIMITED');
  });
});
