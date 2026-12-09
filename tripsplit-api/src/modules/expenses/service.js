import mongoose from 'mongoose';
import { AppError } from '../../lib/AppError.js';
import { toMinor, fromMinor, convertMinor } from '../../lib/money.js';
import { splitEqual, splitExact, splitPercent } from '../../lib/split.js';
import { Membership } from '../../models/Membership.js';
import { Expense } from '../../models/Expense.js';
import { ExpenseShare } from '../../models/ExpenseShare.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getGroupForMember } from '../groups/service.js';
import { getRate } from '../currency/service.js';
import {
  createExpenseSchema,
  listExpensesQuerySchema,
  updateExpenseSchema,
} from './schemas.js';

function mapZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

function encodeExpenseCursor(doc) {
  return Buffer.from(`${doc.spentOn.toISOString()}|${doc._id}`).toString('base64url');
}

function decodeExpenseCursor(cursor) {
  try {
    const decoded = Buffer.from(String(cursor), 'base64url').toString('utf8');
    const [iso, id] = decoded.split('|');
    const date = new Date(iso);
    if (!iso || !id || Number.isNaN(date.getTime()) || !mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    return { spentOn: date, id: new mongoose.Types.ObjectId(id) };
  } catch {
    return null;
  }
}

function formatExpenseSummary(doc) {
  return {
    id: String(doc._id),
    description: doc.description,
    ...(doc.category !== undefined ? { category: doc.category } : {}),
    amount: fromMinor(doc.amountMinor, doc.currency),
    currency: doc.currency,
    amountBaseMinor: doc.amountBaseMinor,
    exchangeRate: doc.exchangeRate,
    rateDate: doc.rateDate.toISOString().slice(0, 10),
    spentOn: doc.spentOn.toISOString().slice(0, 10),
    paidBy: String(doc.paidBy),
    splitType: doc.splitType,
    version: doc.version,
  };
}

/**
 * Convert each original-currency share to base currency using convertMinor and
 * reconcile any rounding remainder (+1/-1) across shares in sorted userId order
 * so the sum of shareBaseMinor equals amountBaseMinor exactly.
 */
export function convertAndReconcileShares(
  originalShares,
  fromCurrency,
  baseCurrency,
  rateString,
  amountBaseMinor,
) {
  if (!Array.isArray(originalShares) || originalShares.length === 0) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Cannot reconcile empty share list');
  }
  const baseShares = originalShares.map((s) => ({
    userId: s.userId,
    shareBaseMinor: convertMinor(s.shareMinor, fromCurrency, baseCurrency, rateString).amountMinor,
  }));

  const currentSum = baseShares.reduce((acc, s) => acc + s.shareBaseMinor, 0);
  let remaining = amountBaseMinor - currentSum;
  let idx = 0;

  while (remaining !== 0) {
    const step = remaining > 0 ? 1 : -1;
    if (step > 0 || baseShares[idx].shareBaseMinor > 0) {
      baseShares[idx].shareBaseMinor += step;
      remaining -= step;
    }
    idx = (idx + 1) % baseShares.length;
  }

  return baseShares;
}

export async function createExpense(actorId, groupId, input) {
  const { group } = await getGroupForMember(actorId, groupId);

  const parsed = createExpenseSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid expense input', mapZodIssues(parsed.error));
  }

  const data = parsed.data;
  const userIdsToVerify = Array.from(
    new Set([data.paidBy, ...data.participants.map((p) => p.userId)]),
  );

  const memberships = await Membership.find({
    group: groupId,
    user: { $in: userIdsToVerify },
  })
    .select('user')
    .lean();

  const memberSet = new Set(memberships.map((m) => String(m.user)));
  const nonMembers = userIdsToVerify.filter((id) => !memberSet.has(id));
  if (nonMembers.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'All payers and participants must be group members',
      nonMembers.map((userId) => ({ field: 'participants', userId, message: 'Not a group member' })),
    );
  }

  const amountMinor = toMinor(data.amount, data.currency);
  const rateInfo = await getRate(data.currency, group.baseCurrency, data.spentOn);
  const amountBaseMinor = convertMinor(
    amountMinor,
    data.currency,
    group.baseCurrency,
    rateInfo.rate,
  ).amountMinor;

  let originalShares;
  if (data.splitType === 'equal') {
    originalShares = splitEqual(
      amountMinor,
      data.participants.map((p) => p.userId),
    );
  } else if (data.splitType === 'exact') {
    originalShares = splitExact(
      amountMinor,
      data.participants.map((p) => ({
        userId: p.userId,
        shareMinor: toMinor(p.value, data.currency),
      })),
    );
  } else {
    originalShares = splitPercent(
      amountMinor,
      data.participants.map((p) => ({
        userId: p.userId,
        percent: p.value,
      })),
    );
  }

  const baseShares = convertAndReconcileShares(
    originalShares,
    data.currency,
    group.baseCurrency,
    rateInfo.rate,
    amountBaseMinor,
  );

  const verifiedSum = baseShares.reduce((acc, s) => acc + s.shareBaseMinor, 0);
  if (verifiedSum !== amountBaseMinor) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Expense share sum invariant failed');
  }

  const spentOnDate = new Date(`${data.spentOn}T00:00:00.000Z`);
  const rateDate = new Date(`${rateInfo.rateDate}T00:00:00.000Z`);

  const session = await mongoose.startSession();
  try {
    let createdExpense;
    let createdShares;

    await session.withTransaction(async () => {
      const [expenseDoc] = await Expense.create(
        [
          {
            group: groupId,
            description: data.description,
            ...(data.category !== undefined ? { category: data.category } : {}),
            amountMinor,
            currency: data.currency,
            exchangeRate: rateInfo.rate,
            rateDate,
            rateProvider: rateInfo.provider,
            amountBaseMinor,
            paidBy: data.paidBy,
            splitType: data.splitType,
            spentOn: spentOnDate,
            isDeleted: false,
            createdBy: actorId,
            updatedBy: actorId,
            version: 0,
          },
        ],
        { session },
      );

      createdShares = await ExpenseShare.insertMany(
        baseShares.map((s) => ({
          expense: expenseDoc._id,
          group: groupId,
          user: s.userId,
          shareBaseMinor: s.shareBaseMinor,
        })),
        { session },
      );

      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'create',
            entityType: 'Expense',
            entityId: expenseDoc._id,
            before: null,
            after: {
              description: expenseDoc.description,
              amountMinor: expenseDoc.amountMinor,
              currency: expenseDoc.currency,
              amountBaseMinor: expenseDoc.amountBaseMinor,
              paidBy: String(expenseDoc.paidBy),
              splitType: expenseDoc.splitType,
            },
          },
        ],
        { session },
      );

      createdExpense = expenseDoc;
    });

    return {
      ...formatExpenseSummary(createdExpense),
      shares: createdShares.map((s) => ({
        userId: String(s.user),
        shareBaseMinor: s.shareBaseMinor,
      })),
    };
  } finally {
    await session.endSession();
  }
}

export async function listExpenses(actorId, groupId, query) {
  await getGroupForMember(actorId, groupId);

  const parsed = listExpensesQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', mapZodIssues(parsed.error));
  }

  const { limit, cursor, from, to, paidBy, currency } = parsed.data;
  const filter = { group: groupId, isDeleted: false };

  if (from || to) {
    filter.spentOn = {};
    if (from) filter.spentOn.$gte = new Date(`${from}T00:00:00.000Z`);
    if (to) filter.spentOn.$lte = new Date(`${to}T00:00:00.000Z`);
  }
  if (paidBy) filter.paidBy = paidBy;
  if (currency) filter.currency = currency;

  if (cursor) {
    const decoded = decodeExpenseCursor(cursor);
    if (!decoded) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cursor', [
        { field: 'cursor', message: 'Invalid cursor' },
      ]);
    }
    filter.$or = [
      { spentOn: { $lt: decoded.spentOn } },
      { spentOn: decoded.spentOn, _id: { $lt: decoded.id } },
    ];
  }

  const docs = await Expense.find(filter)
    .sort({ spentOn: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = docs.length > limit;
  const pageDocs = hasMore ? docs.slice(0, limit) : docs;
  const nextCursor = hasMore ? encodeExpenseCursor(pageDocs[pageDocs.length - 1]) : null;

  return {
    items: pageDocs.map(formatExpenseSummary),
    nextCursor,
  };
}

export async function getExpense(actorId, groupId, expenseId) {
  await getGroupForMember(actorId, groupId);

  if (!mongoose.Types.ObjectId.isValid(expenseId)) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const expense = await Expense.findOne({
    _id: expenseId,
    group: groupId,
    isDeleted: false,
  }).lean();

  if (!expense) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const shares = await ExpenseShare.find({ expense: expense._id }).lean();

  return {
    ...formatExpenseSummary(expense),
    shares: shares.map((s) => ({
      userId: String(s.user),
      shareBaseMinor: s.shareBaseMinor,
    })),
  };
}

export async function updateExpense(actorId, groupId, expenseId, input) {
  const { membership } = await getGroupForMember(actorId, groupId);

  if (!mongoose.Types.ObjectId.isValid(expenseId)) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const parsed = updateExpenseSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid expense update', mapZodIssues(parsed.error));
  }

  const existing = await Expense.findOne({
    _id: expenseId,
    group: groupId,
    isDeleted: false,
  }).lean();

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const isCreator = String(existing.createdBy) === String(actorId);
  const isOwner = membership.role === 'owner';
  if (!isCreator && !isOwner) {
    throw new AppError(403, 'FORBIDDEN', 'Only the expense creator or group owner can update it');
  }

  const { version, description, category, spentOn } = parsed.data;
  const setFields = { updatedBy: actorId };
  const unsetFields = {};
  const before = {};
  const after = {};

  if (description !== undefined) {
    setFields.description = description;
    before.description = existing.description;
    after.description = description;
  }
  if (category !== undefined) {
    before.category = existing.category ?? null;
    after.category = category;
    if (category === null) {
      unsetFields.category = 1;
    } else {
      setFields.category = category;
    }
  }
  if (spentOn !== undefined) {
    const newSpentOn = new Date(`${spentOn}T00:00:00.000Z`);
    setFields.spentOn = newSpentOn;
    before.spentOn = existing.spentOn.toISOString().slice(0, 10);
    after.spentOn = spentOn;
  }

  const updateOps = {
    $set: setFields,
    $inc: { version: 1 },
    ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
  };

  const session = await mongoose.startSession();
  try {
    let updatedDoc;
    await session.withTransaction(async () => {
      updatedDoc = await Expense.findOneAndUpdate(
        { _id: expenseId, group: groupId, isDeleted: false, version },
        updateOps,
        { returnDocument: 'after', session },
      );

      if (!updatedDoc) {
        const current = await Expense.findOne({
          _id: expenseId,
          group: groupId,
          isDeleted: false,
        })
          .select('version')
          .session(session)
          .lean();

        if (!current) {
          throw new AppError(404, 'NOT_FOUND', 'Expense not found');
        }
        throw new AppError(409, 'VERSION_CONFLICT', 'Expense was modified by another request', [
          { currentVersion: current.version },
        ]);
      }

      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'update',
            entityType: 'Expense',
            entityId: updatedDoc._id,
            before,
            after,
          },
        ],
        { session },
      );
    });

    const shares = await ExpenseShare.find({ expense: updatedDoc._id }).lean();
    return {
      ...formatExpenseSummary(updatedDoc),
      shares: shares.map((s) => ({
        userId: String(s.user),
        shareBaseMinor: s.shareBaseMinor,
      })),
    };
  } finally {
    await session.endSession();
  }
}

export async function deleteExpense(actorId, groupId, expenseId, version) {
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid expense delete', [
      { field: 'version', message: 'version is required' },
    ]);
  }

  const { membership } = await getGroupForMember(actorId, groupId);

  if (!mongoose.Types.ObjectId.isValid(expenseId)) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const existing = await Expense.findOne({
    _id: expenseId,
    group: groupId,
    isDeleted: false,
  }).lean();

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  const isCreator = String(existing.createdBy) === String(actorId);
  const isOwner = membership.role === 'owner';
  if (!isCreator && !isOwner) {
    throw new AppError(403, 'FORBIDDEN', 'Only the expense creator or group owner can delete it');
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const updated = await Expense.findOneAndUpdate(
        { _id: expenseId, group: groupId, isDeleted: false, version },
        { $set: { isDeleted: true, updatedBy: actorId }, $inc: { version: 1 } },
        { returnDocument: 'after', session },
      );

      if (!updated) {
        const current = await Expense.findOne({
          _id: expenseId,
          group: groupId,
          isDeleted: false,
        })
          .select('version')
          .session(session)
          .lean();

        if (!current) {
          throw new AppError(404, 'NOT_FOUND', 'Expense not found');
        }
        throw new AppError(409, 'VERSION_CONFLICT', 'Expense was modified by another request', [
          { currentVersion: current.version },
        ]);
      }

      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'delete',
            entityType: 'Expense',
            entityId: existing._id,
            before: {
              description: existing.description,
              amountMinor: existing.amountMinor,
              currency: existing.currency,
              amountBaseMinor: existing.amountBaseMinor,
              paidBy: String(existing.paidBy),
              splitType: existing.splitType,
            },
            after: { isDeleted: true },
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}
