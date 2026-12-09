import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { Settlement } from '../src/models/Settlement.js';

describe('Settlement voided fields and validation', () => {
  let mongod;
  const groupId = new mongoose.Types.ObjectId();
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await Settlement.init();
  }, 60000);

  afterEach(async () => {
    await Settlement.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('defaults voided to false, voidedAt to null, and voidedBy to null', async () => {
    const settlement = await Settlement.create({
      group: groupId,
      fromUser: userA,
      toUser: userB,
      amountBaseMinor: 5000,
      spentOn: new Date('2026-01-15T00:00:00.000Z'),
      createdBy: userA,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
    });

    expect(settlement.voided).toBe(false);
    expect(settlement.voidedAt).toBeNull();
    expect(settlement.voidedBy).toBeNull();
  });

  it('saves voided true with voidedAt and voidedBy correctly', async () => {
    const voidedAt = new Date('2026-01-16T10:00:00.000Z');
    const settlement = await Settlement.create({
      group: groupId,
      fromUser: userA,
      toUser: userB,
      amountBaseMinor: 5000,
      spentOn: new Date('2026-01-15T00:00:00.000Z'),
      createdBy: userA,
      idempotencyKey: '22222222-2222-4222-8222-222222222222',
      voided: true,
      voidedAt,
      voidedBy: ownerId,
    });

    const reloaded = await Settlement.findById(settlement._id).lean();
    expect(reloaded.voided).toBe(true);
    expect(reloaded.voidedAt.toISOString()).toBe(voidedAt.toISOString());
    expect(String(reloaded.voidedBy)).toBe(String(ownerId));
  });

  it('rejects when fromUser equals toUser', async () => {
    await expect(
      Settlement.create({
        group: groupId,
        fromUser: userA,
        toUser: userA,
        amountBaseMinor: 1000,
        spentOn: new Date('2026-01-15T00:00:00.000Z'),
        createdBy: userA,
        idempotencyKey: '33333333-3333-4333-8333-333333333333',
      }),
    ).rejects.toThrow(/fromUser and toUser must not be equal/);
  });

  it('rejects duplicate idempotencyKey within the same group', async () => {
    const key = '44444444-4444-4444-8444-444444444444';
    await Settlement.create({
      group: groupId,
      fromUser: userA,
      toUser: userB,
      amountBaseMinor: 2500,
      spentOn: new Date('2026-01-15T00:00:00.000Z'),
      createdBy: userA,
      idempotencyKey: key,
    });

    await expect(
      Settlement.create({
        group: groupId,
        fromUser: userA,
        toUser: userB,
        amountBaseMinor: 2500,
        spentOn: new Date('2026-01-15T00:00:00.000Z'),
        createdBy: userA,
        idempotencyKey: key,
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });
});
