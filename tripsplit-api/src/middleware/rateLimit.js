import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

function buildRateLimiter({ max, windowMs = 15 * 60 * 1000, message, keyGenerator }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
          details: [],
        },
      });
    },
  });
}

export function createAuthRateLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  return buildRateLimiter({
    max,
    windowMs,
    message: 'Too many authentication attempts, please try again later',
  });
}

export function createRefreshRateLimiter({ max = 30, windowMs = 15 * 60 * 1000 } = {}) {
  return buildRateLimiter({
    max,
    windowMs,
    message: 'Too many token refresh attempts, please try again later',
  });
}

export function createCurrencyRateLimiter({ max = 60, windowMs = 15 * 60 * 1000 } = {}) {
  return buildRateLimiter({
    max,
    windowMs,
    message: 'Too many currency rate requests, please try again later',
    keyGenerator: (req) => (req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip)),
  });
}

export const authRateLimiter = createAuthRateLimiter();
export const refreshRateLimiter = createRefreshRateLimiter();
export const currencyRateLimiter = createCurrencyRateLimiter();
