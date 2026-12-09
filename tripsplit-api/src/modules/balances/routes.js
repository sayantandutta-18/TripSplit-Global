import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { balances, suggested } from './controller.js';

const router = Router();

router.use(requireAuth);

router.get('/:groupId/balances', requireMembership(), balances);
router.get('/:groupId/settlements/suggested', requireMembership(), suggested);

export default router;
