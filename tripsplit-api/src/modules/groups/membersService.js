import mongoose from 'mongoose';
import { AppError } from '../../lib/AppError.js';
import { Group } from '../../models/Group.js';
import { Membership } from '../../models/Membership.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getGroupForMember } from './service.js';

function encodeMemberCursor(doc) {
  return Buffer.from(`${doc.joinedAt.toISOString()}|${doc._id}`).toString('base64url');
}

function decodeMemberCursor(cursor) {
  try {
    const decoded = Buffer.from(String(cursor), 'base64url').toString('utf8');
    const [iso, id] = decoded.split('|');
    const date = new Date(iso);
    if (!iso || !id || Number.isNaN(date.getTime()) || !mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    return { joinedAt: date, id: new mongoose.Types.ObjectId(id) };
  } catch {
    return null;
  }
}

export async function listMembers(userId, groupId, { limit = 50, cursor } = {}) {
  await getGroupForMember(userId, groupId);

  const parsedLimit = Number(limit);
  const safeLimit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(Math.trunc(parsedLimit), 1), 100)
    : 50;

  const filter = { group: groupId };
  if (cursor !== undefined && cursor !== '') {
    const decoded = decodeMemberCursor(cursor);
    if (!decoded) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cursor', [
        { field: 'cursor', message: 'Invalid cursor' },
      ]);
    }
    filter.$or = [
      { joinedAt: { $gt: decoded.joinedAt } },
      { joinedAt: decoded.joinedAt, _id: { $gt: decoded.id } },
    ];
  }

  const docs = await Membership.find(filter)
    .sort({ joinedAt: 1, _id: 1 })
    .limit(safeLimit + 1)
    .lean();

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const nextCursor = hasMore ? encodeMemberCursor(pageDocs[pageDocs.length - 1]) : null;

  const items = pageDocs.map((m) => ({
    userId: String(m.user),
    displayName: m.displayName,
    role: m.role,
    joinedAt: m.joinedAt,
  }));

  return { items, nextCursor };
}

export async function removeMember(actorId, groupId, targetUserId) {
  if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
    throw new AppError(404, 'NOT_FOUND', 'Member not found');
  }

  const { membership: actorMembership } = await getGroupForMember(actorId, groupId);
  if (actorMembership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only group owners can remove members');
  }

  if (String(targetUserId) === String(actorId)) {
    throw new AppError(
      409,
      'OWNER_CANNOT_BE_REMOVED',
      'Owner must transfer ownership before being removed',
    );
  }

  const target = await Membership.findOne({ group: groupId, user: targetUserId }).lean();
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Member not found');
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Membership.deleteOne({ _id: target._id }, { session });
      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'member_remove',
            entityType: 'Membership',
            entityId: target._id,
            before: {
              userId: String(target.user),
              displayName: target.displayName,
              role: target.role,
            },
            after: null,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

export async function leaveGroup(userId, groupId) {
  const { membership } = await getGroupForMember(userId, groupId);
  if (membership.role === 'owner') {
    throw new AppError(
      409,
      'OWNER_MUST_TRANSFER',
      'Owner must transfer ownership before leaving',
    );
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Membership.deleteOne({ _id: membership._id }, { session });
      await AuditLog.create(
        [
          {
            group: groupId,
            actor: userId,
            action: 'member_remove',
            entityType: 'Membership',
            entityId: membership._id,
            before: {
              userId: String(membership.user),
              displayName: membership.displayName,
              role: membership.role,
            },
            after: null,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

export async function transferOwnership(actorId, groupId, newOwnerUserId) {
  if (typeof newOwnerUserId !== 'string' || !mongoose.Types.ObjectId.isValid(newOwnerUserId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid userId', [
      { field: 'userId', message: 'Invalid ObjectId' },
    ]);
  }

  const { membership: actorMembership } = await getGroupForMember(actorId, groupId);
  if (actorMembership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only group owners can transfer ownership');
  }

  if (String(newOwnerUserId) === String(actorId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Cannot transfer ownership to yourself', [
      { field: 'userId', message: 'Target user must be another member' },
    ]);
  }

  const targetMembership = await Membership.findOne({
    group: groupId,
    user: newOwnerUserId,
  }).lean();
  if (!targetMembership) {
    throw new AppError(404, 'NOT_FOUND', 'Member not found');
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Membership.updateOne(
        { _id: actorMembership._id },
        { $set: { role: 'member' } },
        { session },
      );
      await Membership.updateOne(
        { _id: targetMembership._id },
        { $set: { role: 'owner' } },
        { session },
      );
      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'role_change',
            entityType: 'Membership',
            entityId: targetMembership._id,
            before: {
              actor: { userId: String(actorId), role: 'owner' },
              target: { userId: String(newOwnerUserId), role: targetMembership.role },
            },
            after: {
              actor: { userId: String(actorId), role: 'member' },
              target: { userId: String(newOwnerUserId), role: 'owner' },
            },
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

export async function softDeleteGroup(actorId, groupId) {
  const { group, membership } = await getGroupForMember(actorId, groupId);
  if (membership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only group owners can delete this group');
  }

  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Group.updateOne(
        { _id: groupId, deletedAt: null },
        { $set: { deletedAt: now, isArchived: true } },
        { session },
      );
      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'delete',
            entityType: 'Group',
            entityId: groupId,
            before: { isArchived: group.isArchived, deletedAt: group.deletedAt },
            after: { isArchived: true, deletedAt: now },
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}
