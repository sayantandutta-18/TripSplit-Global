import rateLimit from 'express-rate-limit';

export function createAuthRateLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts, please try again later',
          details: [],
        },
      });
    },
  });
}

export const authRateLimiter = createAuthRateLimiter();
