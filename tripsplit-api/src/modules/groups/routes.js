import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import {
  create,
  list,
  get,
  update,
  join,
  regenerateInvite,
  listMembers,
  removeMember,
  leave,
  transferOwnership,
  removeGroup,
} from './controller.js';

const router = Router();

router.use(requireAuth);

router.post('/', create);
router.get('/', list);
router.post('/join', join);

router.get('/:groupId', requireMembership(), get);
router.patch('/:groupId', requireMembership({ roles: ['owner'] }), update);
router.delete('/:groupId', requireMembership({ roles: ['owner'] }), removeGroup);
router.post('/:groupId/invites/regenerate', requireMembership({ roles: ['owner'] }), regenerateInvite);

router.get('/:groupId/members', requireMembership(), listMembers);
router.delete('/:groupId/members/:userId', requireMembership({ roles: ['owner'] }), removeMember);
router.post('/:groupId/leave', requireMembership(), leave);
router.post('/:groupId/transfer-ownership', requireMembership({ roles: ['owner'] }), transferOwnership);

export default router;
