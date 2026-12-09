import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { create, list, get, update } from './controller.js';

const router = Router();

router.use(requireAuth);

router.post('/', create);
router.get('/', list);
router.get('/:groupId', requireMembership(), get);
router.patch('/:groupId', requireMembership({ roles: ['owner'] }), update);

export default router;
