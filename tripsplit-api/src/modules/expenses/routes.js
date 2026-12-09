import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { create, list, get } from './controller.js';

const router = Router({ mergeParams: true });

router.use(requireAuth, requireMembership());

router.post('/', create);
router.get('/', list);
router.get('/:expenseId', get);

export default router;
