import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { create, list, get, update, remove } from './controller.js';

const router = Router({ mergeParams: true });

router.use(requireAuth, requireMembership());

router.post('/', create);
router.get('/', list);
router.get('/:expenseId', get);
router.patch('/:expenseId', update);
router.delete('/:expenseId', remove);

export default router;
