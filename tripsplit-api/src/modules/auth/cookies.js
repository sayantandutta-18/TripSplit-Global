import { config } from '../../config/env.js';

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

export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: parseTtlMs(config.REFRESH_TOKEN_TTL),
  };
}

export function setRefreshCookie(res, token) {
  res.cookie('refreshToken', token, getRefreshCookieOptions());
}

export function clearRefreshCookie(res) {
  const { maxAge: _ignored, ...clearOptions } = getRefreshCookieOptions();
  res.clearCookie('refreshToken', clearOptions);
}
