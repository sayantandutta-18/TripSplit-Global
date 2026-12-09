import { createGroup, listMyGroups, updateGroup } from './service.js';
import { joinGroupByInviteCode, regenerateInviteCode } from './inviteService.js';
import {
  listMembers as listGroupMembers,
  removeMember as removeGroupMember,
  leaveGroup as leaveGroupService,
  transferOwnership as transferGroupOwnership,
  softDeleteGroup,
} from './membersService.js';

export async function create(req, res, next) {
  try {
    const group = await createGroup(req.user._id, req.body ?? {});
    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    const result = await listMyGroups(req.user._id, {
      limit: req.query.limit,
      cursor: req.query.cursor,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function get(req, res) {
  res.status(200).json({ group: req.group, membership: req.membership });
}

export async function update(req, res, next) {
  try {
    const group = await updateGroup(req.user._id, req.params.groupId, req.body ?? {});
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
}

export async function join(req, res, next) {
  try {
    const { group, membership, created } = await joinGroupByInviteCode(
      req.user._id,
      req.body ?? {},
    );
    res.status(created ? 201 : 200).json({ group, membership });
  } catch (err) {
    next(err);
  }
}

export async function regenerateInvite(req, res, next) {
  try {
    const result = await regenerateInviteCode(req.user._id, req.params.groupId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listMembers(req, res, next) {
  try {
    const result = await listGroupMembers(req.user._id, req.params.groupId, {
      limit: req.query.limit,
      cursor: req.query.cursor,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function removeMember(req, res, next) {
  try {
    await removeGroupMember(req.user._id, req.params.groupId, req.params.userId);
    res.status(200).json({ removed: true });
  } catch (err) {
    next(err);
  }
}

export async function leave(req, res, next) {
  try {
    await leaveGroupService(req.user._id, req.params.groupId);
    res.status(200).json({ left: true });
  } catch (err) {
    next(err);
  }
}

export async function transferOwnership(req, res, next) {
  try {
    await transferGroupOwnership(req.user._id, req.params.groupId, req.body?.userId);
    res.status(200).json({ transferred: true });
  } catch (err) {
    next(err);
  }
}

export async function removeGroup(req, res, next) {
  try {
    await softDeleteGroup(req.user._id, req.params.groupId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
