import { createGroup, listMyGroups, updateGroup } from './service.js';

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
