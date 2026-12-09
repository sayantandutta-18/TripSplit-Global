import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { RefreshToken } from '../src/models/RefreshToken.js';
import app from '../src/app.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import { registerUser } from '../src/modules/auth/service.js';
import { createAuthRouter } from '../src/modules/auth/routes.js';
import { createAuthRateLimiter, createRefreshRateLimiter } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

function extractCookieValue(res, name) {
  const setCookies = res.headers['set-cookie'] || [];
  const match = setCookies.find((c) => c.startsWith(`${name}=`));
  if (!match) return null;
  return match.split(';')[0].slice(name.length + 1);
}

describe('Auth refresh, logout, and /me routes', () => {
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

  async function registerAndLogin(email = 'user@example.com') {
    await registerUser({
      name: 'Test User',
      email,
      password: 'Password1',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      password: 'Password1',
    });

    return {
      accessToken: loginRes.body.accessToken,
      user: loginRes.body.user,
      refreshCookie: `refreshToken=${extractCookieValue(loginRes, 'refreshToken')}`,
      rawRefreshToken: extractCookieValue(loginRes, 'refreshToken'),
    };
  }

  it('POST /api/auth/refresh rotates the refresh token and returns a new accessToken and cookie', async () => {
    const { refreshCookie, rawRefreshToken } = await registerAndLogin('rotate@example.com');

    const res = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie);

    expect(res.status).toBe(200);
    expect(typeof res.body.accessToken).toBe('string');
    const newRawRefreshToken = extractCookieValue(res, 'refreshToken');
    expect(newRawRefreshToken).toBeTruthy();
    expect(newRawRefreshToken).not.toBe(rawRefreshToken);
  });

  it('POST /api/auth/refresh with no cookie returns 401 REFRESH_INVALID', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_INVALID');
  });

  it('reusing an old refresh cookie returns 401 REFRESH_REUSED and revokes the newest cookie too', async () => {
    const { refreshCookie: oldCookie } = await registerAndLogin('reuse@example.com');

    const rotateRes = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie);
    expect(rotateRes.status).toBe(200);
    const newestCookie = `refreshToken=${extractCookieValue(rotateRes, 'refreshToken')}`;

    const reuseRes = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_REUSED');

    const newestAttempt = await request(app).post('/api/auth/refresh').set('Cookie', newestCookie);
    expect(newestAttempt.status).toBe(401);
  });

  it('POST /api/auth/refresh ignores refreshToken in request body when cookie is absent', async () => {
    const { rawRefreshToken } = await registerAndLogin('body@example.com');

    const res = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: rawRefreshToken });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_INVALID');
  });

  it('POST /api/auth/logout returns 204 and clears the refreshToken cookie', async () => {
    const { refreshCookie } = await registerAndLogin('logout@example.com');

    const res = await request(app).post('/api/auth/logout').set('Cookie', refreshCookie);
    expect(res.status).toBe(204);

    const setCookies = res.headers['set-cookie'] || [];
    const cleared = setCookies.find((c) => c.startsWith('refreshToken='));
    expect(cleared).toBeDefined();
    expect(cleared).toContain('Path=/api/auth');
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);
  });

  it('POST /api/auth/logout with no cookie still returns 204', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(204);
  });

  it('GET /api/auth/me without Authorization header returns 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/auth/me with valid access token returns 200 and user without passwordHash', async () => {
    const { accessToken } = await registerAndLogin('me@example.com');

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('me@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('GET /api/auth/me with expired access token returns 401 TOKEN_EXPIRED', async () => {
    const { user } = await registerAndLogin('expired@example.com');
    const expired = signAccessToken(user, { expiresIn: '-10s' });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expired}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('GET /api/auth/me after user is deleted returns 401 UNAUTHORIZED', async () => {
    const { accessToken, user } = await registerAndLogin('deleted@example.com');
    await User.deleteOne({ _id: user._id });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rate limits /api/auth/refresh on the 31st request with 429 RATE_LIMITED', async () => {
    const isolatedApp = express();
    isolatedApp.use(express.json());
    isolatedApp.use(cookieParser());
    isolatedApp.use(
      '/api/auth',
      createAuthRouter(createAuthRateLimiter({ max: 10 }), createRefreshRateLimiter({ max: 30 })),
    );
    isolatedApp.use(errorHandler);

    for (let i = 0; i < 30; i += 1) {
      const res = await request(isolatedApp).post('/api/auth/refresh');
      expect(res.status).toBe(401);
    }

    const thirtyFirst = await request(isolatedApp).post('/api/auth/refresh');
    expect(thirtyFirst.status).toBe(429);
    expect(thirtyFirst.body.error.code).toBe('RATE_LIMITED');
  });
});
