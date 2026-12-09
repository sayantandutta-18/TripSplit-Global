import mongoose from 'mongoose';
import { AppError } from '../../lib/AppError.js';
import { User } from '../../models/User.js';
import { Group } from '../../models/Group.js';
import { Membership } from '../../models/Membership.js';
import { Expense } from '../../models/Expense.js';
import { Settlement } from '../../models/Settlement.js';
import { createGroupSchema, updateGroupSchema } from './schemas.js';

function mapZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

export async function createGroup(userId, input) {
  const parsed = createGroupSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid group input', mapZodIssues(parsed.error));
  }

  const user = await User.findById(userId).select('name').lean();
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const session = await mongoose.startSession();
  try {
    let createdGroup;
    await session.withTransaction(async () => {
      const [group] = await Group.create(
        [
          {
            ...parsed.data,
            createdBy: userId,
          },
        ],
        { session },
      );

      await Membership.create(
        [
          {
            group: group._id,
            user: userId,
            role: 'owner',
            displayName: user.name,
            joinedAt: new Date(),
          },
        ],
        { session },
      );

      createdGroup = group;
    });

    return createdGroup.toJSON();
  } finally {
    await session.endSession();
  }
}

export async function listMyGroups(userId, { limit = 20, cursor } = {}) {
  const parsedLimit = Number(limit);
  const safeLimit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(Math.trunc(parsedLimit), 1), 50)
    : 20;

  if (cursor !== undefined && cursor !== '' && !mongoose.Types.ObjectId.isValid(cursor)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cursor', [
      { field: 'cursor', message: 'Invalid cursor' },
    ]);
  }

  const memberships = await Membership.find({ user: userId }).select('group').lean();
  if (memberships.length === 0) {
    return { items: [], nextCursor: null };
  }

  const groupIds = memberships.map((m) => m.group);
  const idFilter =
    cursor && cursor !== ''
      ? { $in: groupIds, $gt: new mongoose.Types.ObjectId(cursor) }
      : { $in: groupIds };

  const docs = await Group.find({
    _id: idFilter,
    deletedAt: null,
  })
    .sort({ _id: 1 })
    .limit(safeLimit + 1);

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const nextCursor = hasMore ? String(pageDocs[pageDocs.length - 1]._id) : null;

  return {
    items: pageDocs.map((g) => g.toJSON()),
    nextCursor,
  };
}

export async function getGroupForMember(userId, groupId) {
  if (!mongoose.Types.ObjectId.isValid(groupId)) {
    throw new AppError(404, 'NOT_FOUND', 'Group not found');
  }

  const [group, membership] = await Promise.all([
    Group.findOne({ _id: groupId, deletedAt: null }),
    Membership.findOne({ group: groupId, user: userId }).lean(),
  ]);

  if (!group || !membership) {
    throw new AppError(404, 'NOT_FOUND', 'Group not found');
  }

  return { group: group.toJSON(), membership };
}

export async function updateGroup(userId, groupId, patch) {
  const { membership } = await getGroupForMember(userId, groupId);
  if (membership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only group owners can update this group');
  }

  const parsed = updateGroupSchema.safeParse(patch);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid group update', mapZodIssues(parsed.error));
  }

  const groupDoc = await Group.findOne({ _id: groupId, deletedAt: null });
  if (!groupDoc) {
    throw new AppError(404, 'NOT_FOUND', 'Group not found');
  }

  const updates = parsed.data;

  if (updates.baseCurrency && updates.baseCurrency !== groupDoc.baseCurrency) {
    const [hasExpense, hasSettlement] = await Promise.all([
      Expense.exists({ group: groupId, isDeleted: false }),
      Settlement.exists({ group: groupId }),
    ]);
    if (hasExpense || hasSettlement) {
      throw new AppError(
        409,
        'CURRENCY_LOCKED',
        'Cannot change baseCurrency when expenses or settlements exist',
      );
    }
    groupDoc.baseCurrency = updates.baseCurrency;
  }

  const mergedStart = updates.startDate !== undefined ? updates.startDate : groupDoc.startDate;
  const mergedEnd = updates.endDate !== undefined ? updates.endDate : groupDoc.endDate;
  if (mergedStart && mergedEnd && mergedEnd.getTime() < mergedStart.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid group update', [
      { field: 'endDate', message: 'endDate must be on or after startDate' },
    ]);
  }

  if (updates.name !== undefined) groupDoc.name = updates.name;
  if (updates.description !== undefined) groupDoc.description = updates.description;
  if (updates.startDate !== undefined) groupDoc.startDate = updates.startDate;
  if (updates.endDate !== undefined) groupDoc.endDate = updates.endDate;
  if (updates.isArchived !== undefined) groupDoc.isArchived = updates.isArchived;

  await groupDoc.save();
  return groupDoc.toJSON();
}
