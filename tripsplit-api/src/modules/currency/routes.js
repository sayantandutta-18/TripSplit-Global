import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { currencyRateLimiter } from '../../middleware/rateLimit.js';
import { rate, supported } from './controller.js';

const router = Router();

router.use(requireAuth);

router.get('/rate', currencyRateLimiter, rate);
router.get('/supported', currencyRateLimiter, supported);

export default router;
