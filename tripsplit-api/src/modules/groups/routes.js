import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { create, list, get, update, join, regenerateInvite } from './controller.js';

const router = Router();

router.use(requireAuth);

router.post('/', create);
router.get('/', list);
router.post('/join', join);
router.get('/:groupId', requireMembership(), get);
router.patch('/:groupId', requireMembership({ roles: ['owner'] }), update);
router.post('/:groupId/invites/regenerate', requireMembership({ roles: ['owner'] }), regenerateInvite);

export default router;
