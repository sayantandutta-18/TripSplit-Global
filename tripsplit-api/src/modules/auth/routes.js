import { Router } from 'express';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { register, login } from './controller.js';

export function createAuthRouter(limiter = authRateLimiter) {
  const router = Router();
  router.post('/register', limiter, register);
  router.post('/login', limiter, login);
  return router;
}

export default createAuthRouter();
