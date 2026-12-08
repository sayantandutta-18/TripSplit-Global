import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env.js';
import { AppError } from '../../lib/AppError.js';

const TTL_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

function parseTtlMs(ttl) {
  const match = /^(\d+)([smhd])$/.exec(String(ttl).trim());
  if (!match) {
    throw new Error(`Invalid TTL format: ${ttl}`);
  }
  return Number(match[1]) * TTL_UNITS_MS[match[2]];
}

export function signAccessToken(user, options = {}) {
  const expiresIn = options.expiresIn ?? config.ACCESS_TOKEN_TTL;
  return jwt.sign(
    { sub: String(user._id), type: 'access' },
    config.JWT_ACCESS_SECRET,
    { algorithm: 'HS256', expiresIn },
  );
}

export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    });
    if (!payload || payload.type !== 'access' || typeof payload.sub !== 'string') {
      throw new AppError(401, 'TOKEN_INVALID', 'Invalid access token');
    }
    return { userId: payload.sub };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    if (err?.name === 'TokenExpiredError') {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Access token expired');
    }
    throw new AppError(401, 'TOKEN_INVALID', 'Invalid access token');
  }
}

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateRefreshToken() {
  const token = crypto.randomBytes(64).toString('hex');
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(Date.now() + parseTtlMs(config.REFRESH_TOKEN_TTL));
  return { token, tokenHash, expiresAt };
}
