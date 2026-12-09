import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { create, list, remove } from './controller.js';

const router = Router();

router.use(requireAuth);

router.post('/:groupId/settlements', requireMembership(), create);
router.get('/:groupId/settlements', requireMembership(), list);
router.delete('/:groupId/settlements/:settlementId', requireMembership({ roles: ['owner'] }), remove);

export default router;
