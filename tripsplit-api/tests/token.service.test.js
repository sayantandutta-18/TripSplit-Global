import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { config } from '../src/config/env.js';
import { RefreshToken } from '../src/models/RefreshToken.js';
import { signAccessToken, verifyAccessToken } from '../src/modules/auth/tokens.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
} from '../src/modules/auth/refreshTokenService.js';

describe('Token and refresh token services', () => {
  let mongod;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await RefreshToken.init();
  }, 60000);

  afterEach(async () => {
    await RefreshToken.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('verifies a signed access token and returns userId', () => {
    const token = signAccessToken({ _id: userId });
    const decoded = jwt.decode(token);
    expect(decoded.sub).toBe(String(userId));
    expect(decoded.type).toBe('access');
    expect(decoded.email).toBeUndefined();
    expect(decoded.name).toBeUndefined();
    expect(decoded.role).toBeUndefined();

    expect(verifyAccessToken(token)).toEqual({ userId: String(userId) });
  });

  it('rejects an access token signed with a different secret with TOKEN_INVALID', () => {
    const forged = jwt.sign(
      { sub: String(userId), type: 'access' },
      'wrong-secret-at-least-32-characters-long',
      { algorithm: 'HS256', expiresIn: '15m' },
    );

    expect(() => verifyAccessToken(forged)).toThrow(
      expect.objectContaining({ statusCode: 401, code: 'TOKEN_INVALID' }),
    );
  });

  it('rejects a token with alg "none"', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: String(userId), type: 'access' }),
    ).toString('base64url');
    const unsigned = `${header}.${payload}.`;

    expect(() => verifyAccessToken(unsigned)).toThrow(
      expect.objectContaining({ statusCode: 401, code: 'TOKEN_INVALID' }),
    );
  });

  it('rejects an expired access token with TOKEN_EXPIRED', () => {
    const expired = signAccessToken({ _id: userId }, { expiresIn: '-10s' });

    expect(() => verifyAccessToken(expired)).toThrow(
      expect.objectContaining({ statusCode: 401, code: 'TOKEN_EXPIRED' }),
    );
  });

  it('stores only a hash of the refresh token in the database', async () => {
    const rawToken = await issueRefreshToken(userId);
    const docs = await RefreshToken.find({ user: userId }).lean();

    expect(docs).toHaveLength(1);
    expect(docs[0].tokenHash).toBeDefined();
    expect(docs[0].tokenHash).not.toBe(rawToken);
    expect(JSON.stringify(docs[0])).not.toContain(rawToken);
    expect(config.JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it('rotateRefreshToken issues a new token and marks the old one revoked with replacedBy', async () => {
    const firstToken = await issueRefreshToken(userId);
    const { userId: returnedUserId, refreshToken: secondToken } =
      await rotateRefreshToken(firstToken);

    expect(returnedUserId).toBe(String(userId));
    expect(secondToken).not.toBe(firstToken);

    const docs = await RefreshToken.find({ user: userId }).sort({ _id: 1 });
    expect(docs).toHaveLength(2);
    expect(docs[0].revokedAt).toBeInstanceOf(Date);
    expect(String(docs[0].replacedBy)).toBe(String(docs[1]._id));
    expect(docs[1].revokedAt).toBeNull();
  });

  it('reusing an old refresh token revokes all active tokens for that user and throws REFRESH_REUSED', async () => {
    const firstToken = await issueRefreshToken(userId);
    await rotateRefreshToken(firstToken);

    await expect(rotateRefreshToken(firstToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'REFRESH_REUSED',
    });

    const activeTokens = await RefreshToken.find({ user: userId, revokedAt: null });
    expect(activeTokens).toHaveLength(0);
  });

  it('allows only one of two concurrent rotateRefreshToken calls with the same token to succeed', async () => {
    const token = await issueRefreshToken(userId);

    const results = await Promise.allSettled([
      rotateRefreshToken(token),
      rotateRefreshToken(token),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it('revokeRefreshToken on an unknown token does not throw', async () => {
    await expect(revokeRefreshToken('non-existent-token-value')).resolves.toBeUndefined();
  });
});
