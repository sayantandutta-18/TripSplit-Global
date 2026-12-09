import mongoose from 'mongoose';
import { AppError } from '../../lib/AppError.js';
import { toMinor, convertMinor } from '../../lib/money.js';
import { Membership } from '../../models/Membership.js';
import { Settlement } from '../../models/Settlement.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getGroupForMember } from '../groups/service.js';
import { getRate } from '../currency/service.js';
import { createSettlementSchema, listSettlementsQuerySchema } from './schemas.js';

const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

function encodeCursor(id) {
  return Buffer.from(String(id), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  try {
    const decoded = Buffer.from(String(cursor), 'base64url').toString('utf8');
    if (!mongoose.Types.ObjectId.isValid(decoded) || encodeCursor(decoded) !== cursor) {
      return null;
    }
    return new mongoose.Types.ObjectId(decoded);
  } catch {
    return null;
  }
}

function formatSettlement(doc) {
  return {
    id: String(doc._id),
    groupId: String(doc.group),
    fromUserId: String(doc.fromUser),
    toUserId: String(doc.toUser),
    amountBaseMinor: doc.amountBaseMinor,
    ...(doc.note !== undefined ? { note: doc.note } : {}),
    spentOn: doc.spentOn.toISOString().slice(0, 10),
    createdBy: String(doc.createdBy),
    voided: Boolean(doc.voided),
    createdAt: doc.createdAt,
  };
}

async function computeAmountBaseMinor(amount, currency, baseCurrency, spentOn) {
  const amountMinor = toMinor(amount, currency);
  if (currency === baseCurrency) {
    return amountMinor;
  }
  const rateInfo = await getRate(currency, baseCurrency, spentOn);
  const converted = convertMinor(amountMinor, currency, baseCurrency, rateInfo.rate);
  return converted.amountMinor;
}

function matchesFingerprint(existing, { fromUserId, toUserId, spentOn, amountBaseMinor }) {
  return (
    String(existing.fromUser) === String(fromUserId) &&
    String(existing.toUser) === String(toUserId) &&
    existing.spentOn.toISOString().slice(0, 10) === spentOn &&
    existing.amountBaseMinor === amountBaseMinor
  );
}

export async function createSettlement(actorId, groupId, input, idempotencyKey) {
  if (typeof idempotencyKey !== 'string' || !uuidV4Regex.test(idempotencyKey)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid UUID v4 idempotencyKey is required', [
      { field: 'idempotencyKey', message: 'Must be a valid UUID v4' },
    ]);
  }

  const parsed = createSettlementSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid settlement input', mapZodIssues(parsed.error));
  }

  const { fromUserId, toUserId, amount, currency, spentOn, note } = parsed.data;
  const { group, membership } = await getGroupForMember(actorId, groupId);

  if (String(actorId) !== String(fromUserId) && membership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only the payer or group owner can record a settlement');
  }

  const targetMemberships = await Membership.find({
    group: groupId,
    user: { $in: [fromUserId, toUserId] },
  })
    .select('user')
    .lean();

  const memberSet = new Set(targetMemberships.map((m) => String(m.user)));
  const offendingDetails = [];
  if (!memberSet.has(fromUserId)) {
    offendingDetails.push({ field: 'fromUserId', userId: fromUserId, message: 'User is not a member of this group' });
  }
  if (!memberSet.has(toUserId)) {
    offendingDetails.push({ field: 'toUserId', userId: toUserId, message: 'User is not a member of this group' });
  }
  if (offendingDetails.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Settlement participants must be group members', offendingDetails);
  }

  // Idempotency check BEFORE any money conversion work
  const existing = await Settlement.findOne({ group: groupId, idempotencyKey }).lean();
  if (existing) {
    if (
      String(existing.fromUser) !== String(fromUserId) ||
      String(existing.toUser) !== String(toUserId) ||
      existing.spentOn.toISOString().slice(0, 10) !== spentOn
    ) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key already used for a different settlement');
    }

    const expectedAmountBaseMinor = await computeAmountBaseMinor(
      amount,
      currency,
      group.baseCurrency,
      spentOn,
    );
    if (existing.amountBaseMinor !== expectedAmountBaseMinor) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key already used for a different settlement');
    }

    return { settlement: formatSettlement(existing), replayed: true };
  }

  const amountBaseMinor = await computeAmountBaseMinor(amount, currency, group.baseCurrency, spentOn);
  if (amountBaseMinor <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Converted settlement amount must be greater than zero');
  }

  const spentOnDate = new Date(`${spentOn}T00:00:00.000Z`);
  const session = await mongoose.startSession();
  let createdDoc;

  try {
    await session.withTransaction(async () => {
      const [doc] = await Settlement.create(
        [
          {
            group: groupId,
            fromUser: fromUserId,
            toUser: toUserId,
            amountBaseMinor,
            ...(note !== undefined ? { note } : {}),
            spentOn: spentOnDate,
            createdBy: actorId,
            idempotencyKey,
          },
        ],
        { session },
      );

      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'create',
            entityType: 'Settlement',
            entityId: doc._id,
            before: null,
            after: {
              fromUser: String(fromUserId),
              toUser: String(toUserId),
              amountBaseMinor,
              spentOn,
            },
          },
        ],
        { session },
      );

      createdDoc = doc;
    });
  } catch (err) {
    if (err?.code === 11000) {
      const raced = await Settlement.findOne({ group: groupId, idempotencyKey }).lean();
      if (
        raced &&
        matchesFingerprint(raced, { fromUserId, toUserId, spentOn, amountBaseMinor })
      ) {
        return { settlement: formatSettlement(raced), replayed: true };
      }
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key already used for a different settlement');
    }
    throw err;
  } finally {
    await session.endSession();
  }

  return { settlement: formatSettlement(createdDoc), replayed: false };
}

export async function listSettlements(actorId, groupId, query = {}) {
  const parsed = listSettlementsQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', mapZodIssues(parsed.error));
  }

  await getGroupForMember(actorId, groupId);

  const { limit, cursor } = parsed.data;
  const filter = { group: groupId, voided: false };

  if (cursor) {
    const cursorId = decodeCursor(cursor);
    if (!cursorId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cursor', [
        { field: 'cursor', message: 'Invalid cursor' },
      ]);
    }
    filter._id = { $lt: cursorId };
  }

  const docs = await Settlement.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = docs.length > limit;
  const page = hasMore ? docs.slice(0, limit) : docs;
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]._id) : null;

  return {
    items: page.map(formatSettlement),
    nextCursor,
  };
}

export async function deleteSettlement(actorId, groupId, settlementId) {
  if (!mongoose.Types.ObjectId.isValid(settlementId)) {
    throw new AppError(404, 'NOT_FOUND', 'Settlement not found');
  }

  const { membership } = await getGroupForMember(actorId, groupId);
  if (membership.role !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only the group owner can void a settlement');
  }

  const session = await mongoose.startSession();
  let updatedDoc;

  try {
    await session.withTransaction(async () => {
      updatedDoc = await Settlement.findOneAndUpdate(
        { _id: settlementId, group: groupId, voided: false },
        {
          $set: {
            voided: true,
            voidedAt: new Date(),
            voidedBy: actorId,
          },
        },
        { new: true, session },
      ).lean();

      if (!updatedDoc) {
        throw new AppError(404, 'NOT_FOUND', 'Settlement not found');
      }

      const snapshot = {
        fromUser: String(updatedDoc.fromUser),
        toUser: String(updatedDoc.toUser),
        amountBaseMinor: updatedDoc.amountBaseMinor,
        spentOn: updatedDoc.spentOn.toISOString().slice(0, 10),
      };

      await AuditLog.create(
        [
          {
            group: groupId,
            actor: actorId,
            action: 'delete',
            entityType: 'Settlement',
            entityId: updatedDoc._id,
            before: { ...snapshot, voided: false },
            after: { ...snapshot, voided: true },
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  return { settlement: formatSettlement(updatedDoc) };
}
