import mongoose from 'mongoose';
import { AppError } from '../../lib/AppError.js';
import { Group } from '../../models/Group.js';
import { Membership } from '../../models/Membership.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getGroupForMember } from './service.js';
import { joinGroupSchema } from './schemas.js';

const MAX_REGENERATE_ATTEMPTS = 5;

function maskInviteCode(code) {
  return `****${String(code).slice(-4)}`;
}

export async function joinGroupByInviteCode(userId, input) {
  const parsed = joinGroupSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid join input', details);
  }

  const group = await Group.findOne({
    inviteCode: parsed.data.inviteCode,
    deletedAt: null,
    isArchived: false,
  });

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Group not found');
  }

  const existing = await Membership.findOne({ group: group._id, user: userId }).lean();
  if (existing) {
    return { group: group.toJSON(), membership: existing, created: false };
  }

  try {
    const membership = await Membership.create({
      group: group._id,
      user: userId,
      role: 'member',
      displayName: parsed.data.displayName,
      joinedAt: new Date(),
    });
    return { group: group.toJSON(), membership: membership.toObject(), created: true };
  } catch (err) {
    if (err?.code === 11000) {
      const raced = await Membership.findOne({ group: group._id, user: userId }).lean();
      if (raced) {
        return { group: group.toJSON(), membership: raced, created: false };
      }
    }
    throw err;
  }
}

export async function regenerateInviteCode(userId, groupId) {
  const { group, membership } = await getGroupForMember(userId, groupId);
  if (membership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only group owners can regenerate invite codes');
  }

  for (let attempt = 1; attempt <= MAX_REGENERATE_ATTEMPTS; attempt += 1) {
    const newCode = Group.generateInviteCode();
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const updated = await Group.findOneAndUpdate(
          { _id: groupId, deletedAt: null },
          { $set: { inviteCode: newCode } },
          { returnDocument: 'after', session },
        );
        if (!updated) {
          throw new AppError(404, 'NOT_FOUND', 'Group not found');
        }

        await AuditLog.create(
          [
            {
              group: groupId,
              actor: userId,
              action: 'invite_regenerate',
              entityType: 'Group',
              entityId: groupId,
              before: { inviteCode: maskInviteCode(group.inviteCode) },
              after: { inviteCode: maskInviteCode(newCode) },
            },
          ],
          { session },
        );
      });

      return { inviteCode: newCode };
    } catch (err) {
      if (err?.code === 11000 && attempt < MAX_REGENERATE_ATTEMPTS) {
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw new AppError(500, 'INTERNAL_ERROR', 'Failed to generate unique invite code');
}
