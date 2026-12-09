import rateLimit from 'express-rate-limit';

function buildRateLimiter({ max, windowMs = 15 * 60 * 1000, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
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

export const authRateLimiter = createAuthRateLimiter();
export const refreshRateLimiter = createRefreshRateLimiter();
