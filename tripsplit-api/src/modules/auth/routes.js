import { Router } from 'express';
import { authRateLimiter, refreshRateLimiter } from '../../middleware/rateLimit.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { register, login, refresh, logout, me } from './controller.js';

export function createAuthRouter(limiter = authRateLimiter, refreshLimiter = refreshRateLimiter) {
  const router = Router();
  router.post('/register', limiter, register);
  router.post('/login', limiter, login);
  router.post('/refresh', refreshLimiter, refresh);
  router.post('/logout', logout);
  router.get('/me', requireAuth, me);
  return router;
}

export default createAuthRouter();
