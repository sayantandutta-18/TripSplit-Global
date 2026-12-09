import { jest } from '@jest/globals';
import crypto from 'node:crypto';

const mockGetRate = jest.fn();
jest.unstable_mockModule('../src/modules/currency/service.js', () => ({
  getRate: mockGetRate,
  getSupportedCurrencies: jest.fn(),
}));

const { MongoMemoryReplSet } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Group } = await import('../src/models/Group.js');
const { Membership } = await import('../src/models/Membership.js');
const { Settlement } = await import('../src/models/Settlement.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { registerUser } = await import('../src/modules/auth/service.js');
const { createGroup } = await import('../src/modules/groups/service.js');
const { joinGroupByInviteCode } = await import('../src/modules/groups/inviteService.js');
const {
  createSettlement,
  listSettlements,
  deleteSettlement,
} = await import('../src/modules/settlements/service.js');

describe('Settlements service', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDb(replSet.getUri());
    await Promise.all([
      User.init(),
      Group.init(),
      Membership.init(),
      Settlement.init(),
      AuditLog.init(),
    ]);
  }, 60000);

  afterEach(async () => {
    mockGetRate.mockReset();
    await Promise.all([
      AuditLog.deleteMany({}),
      Settlement.deleteMany({}),
      Membership.deleteMany({}),
      Group.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (replSet) {
      await replSet.stop();
    }
  });

  async function setupGroup(baseCurrency = 'USD') {
    const owner = await registerUser({
      name: 'Owner User',
      email: `owner.${crypto.randomUUID()}@example.com`,
      password: 'Password1',
    });
    const bob = await registerUser({
      name: 'Bob User',
      email: `bob.${crypto.randomUUID()}@example.com`,
      password: 'Password1',
    });
    const carol = await registerUser({
      name: 'Carol User',
      email: `carol.${crypto.randomUUID()}@example.com`,
      password: 'Password1',
    });

    const group = await createGroup(owner._id, {
      name: 'Trip Group',
      baseCurrency,
    });

    await joinGroupByInviteCode(bob._id, {
      inviteCode: group.inviteCode,
      displayName: 'Bob',
    });
    await joinGroupByInviteCode(carol._id, {
      inviteCode: group.inviteCode,
      displayName: 'Carol',
    });

    return { group, owner, bob, carol };
  }

  it('creates a settlement with replayed false and stores amountBaseMinor', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const key = crypto.randomUUID();

    const result = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '25.50',
        currency: 'USD',
        spentOn: '2026-01-10',
        note: 'Dinner settle up',
      },
      key,
    );

    expect(result.replayed).toBe(false);
    expect(result.settlement.amountBaseMinor).toBe(2550);
    expect(result.settlement.fromUserId).toBe(String(bob._id));
    expect(result.settlement.toUserId).toBe(String(owner._id));
    expect(result.settlement.voided).toBe(false);

    const docs = await Settlement.find({ group: group._id }).lean();
    expect(docs).toHaveLength(1);
    expect(docs[0].amountBaseMinor).toBe(2550);
  });

  it('replays identical idempotencyKey + payload with replayed true and no duplicate doc', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const key = crypto.randomUUID();
    const payload = {
      fromUserId: String(bob._id),
      toUserId: String(owner._id),
      amount: '40.00',
      currency: 'USD',
      spentOn: '2026-01-11',
    };

    const first = await createSettlement(bob._id, group._id, payload, key);
    const second = await createSettlement(bob._id, group._id, payload, key);

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.settlement.id).toBe(first.settlement.id);

    const count = await Settlement.countDocuments({ group: group._id });
    expect(count).toBe(1);
  });

  it('throws 409 IDEMPOTENCY_KEY_REUSED when same key is used with a different amount', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const key = crypto.randomUUID();

    await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '10.00',
        currency: 'USD',
        spentOn: '2026-01-11',
      },
      key,
    );

    await expect(
      createSettlement(
        bob._id,
        group._id,
        {
          fromUserId: String(bob._id),
          toUserId: String(owner._id),
          amount: '15.00',
          currency: 'USD',
          spentOn: '2026-01-11',
        },
        key,
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('rejects invalid or missing idempotencyKey with 400 VALIDATION_ERROR', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const payload = {
      fromUserId: String(bob._id),
      toUserId: String(owner._id),
      amount: '10.00',
      currency: 'USD',
      spentOn: '2026-01-11',
    };

    await expect(createSettlement(bob._id, group._id, payload, 'not-a-uuid')).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });

    await expect(createSettlement(bob._id, group._id, payload, undefined)).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('rejects when fromUserId equals toUserId with 400 VALIDATION_ERROR', async () => {
    const { group, bob } = await setupGroup('USD');

    await expect(
      createSettlement(
        bob._id,
        group._id,
        {
          fromUserId: String(bob._id),
          toUserId: String(bob._id),
          amount: '10.00',
          currency: 'USD',
          spentOn: '2026-01-11',
        },
        crypto.randomUUID(),
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
  });

  it('rejects non-owner who is not fromUser with 403 FORBIDDEN', async () => {
    const { group, owner, bob, carol } = await setupGroup('USD');

    await expect(
      createSettlement(
        carol._id,
        group._id,
        {
          fromUserId: String(bob._id),
          toUserId: String(owner._id),
          amount: '10.00',
          currency: 'USD',
          spentOn: '2026-01-11',
        },
        crypto.randomUUID(),
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('rejects when toUser is not a group member with 400 VALIDATION_ERROR listing only toUser', async () => {
    const { group, bob } = await setupGroup('USD');
    const outsiderId = new mongoose.Types.ObjectId();

    try {
      await createSettlement(
        bob._id,
        group._id,
        {
          fromUserId: String(bob._id),
          toUserId: String(outsiderId),
          amount: '10.00',
          currency: 'USD',
          spentOn: '2026-01-11',
        },
        crypto.randomUUID(),
      );
      throw new Error('Expected createSettlement to reject');
    } catch (err) {
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.details).toHaveLength(1);
      expect(err.details[0].userId).toBe(String(outsiderId));
    }
  });

  it('handles concurrent createSettlement with the same key via Promise.all', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const key = crypto.randomUUID();
    const payload = {
      fromUserId: String(bob._id),
      toUserId: String(owner._id),
      amount: '33.00',
      currency: 'USD',
      spentOn: '2026-01-12',
    };

    const results = await Promise.all([
      createSettlement(bob._id, group._id, payload, key),
      createSettlement(bob._id, group._id, payload, key),
    ]);

    const docs = await Settlement.find({ group: group._id }).lean();
    expect(docs).toHaveLength(1);

    const replayedFlags = results.map((r) => r.replayed).sort();
    expect(replayedFlags).toEqual([false, true]);
  });

  it('writes AuditLog action create without note text', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const secretNote = 'Private note should not be audited';

    const { settlement } = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '12.00',
        currency: 'USD',
        spentOn: '2026-01-12',
        note: secretNote,
      },
      crypto.randomUUID(),
    );

    const audit = await AuditLog.findOne({
      group: group._id,
      entityType: 'Settlement',
      entityId: settlement.id,
      action: 'create',
    }).lean();

    expect(audit).toBeTruthy();
    expect(audit.after).toEqual({
      fromUser: String(bob._id),
      toUser: String(owner._id),
      amountBaseMinor: 1200,
      spentOn: '2026-01-12',
    });
    expect(JSON.stringify(audit)).not.toContain(secretNote);
  });

  it('soft-voids settlement by owner, writes AuditLog delete, and keeps row', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const { settlement } = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '20.00',
        currency: 'USD',
        spentOn: '2026-01-12',
      },
      crypto.randomUUID(),
    );

    await deleteSettlement(owner._id, group._id, settlement.id);

    const row = await Settlement.findById(settlement.id).lean();
    expect(row).toBeTruthy();
    expect(row.voided).toBe(true);
    expect(row.voidedAt).toBeInstanceOf(Date);
    expect(String(row.voidedBy)).toBe(String(owner._id));

    const audit = await AuditLog.findOne({
      group: group._id,
      entityType: 'Settlement',
      entityId: settlement.id,
      action: 'delete',
    }).lean();
    expect(audit).toBeTruthy();
    expect(audit.before.voided).toBe(false);
    expect(audit.after.voided).toBe(true);
  });

  it('rejects deleteSettlement by non-owner with 403 FORBIDDEN', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    const { settlement } = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '20.00',
        currency: 'USD',
        spentOn: '2026-01-12',
      },
      crypto.randomUUID(),
    );

    await expect(deleteSettlement(bob._id, group._id, settlement.id)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  });

  it('lists settlements sorted by _id desc with working nextCursor and excludes voided', async () => {
    const { group, owner, bob, carol } = await setupGroup('USD');

    const s1 = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '10.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      },
      crypto.randomUUID(),
    );
    const s2 = await createSettlement(
      carol._id,
      group._id,
      {
        fromUserId: String(carol._id),
        toUserId: String(owner._id),
        amount: '20.00',
        currency: 'USD',
        spentOn: '2026-01-11',
      },
      crypto.randomUUID(),
    );
    const s3 = await createSettlement(
      owner._id,
      group._id,
      {
        fromUserId: String(owner._id),
        toUserId: String(bob._id),
        amount: '30.00',
        currency: 'USD',
        spentOn: '2026-01-12',
      },
      crypto.randomUUID(),
    );

    await deleteSettlement(owner._id, group._id, s3.settlement.id);

    const page1 = await listSettlements(bob._id, group._id, { limit: 1 });
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0].id).toBe(s2.settlement.id);
    expect(page1.nextCursor).toBeTruthy();

    const page2 = await listSettlements(bob._id, group._id, {
      limit: 1,
      cursor: page1.nextCursor,
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).toBe(s1.settlement.id);
    expect(page2.nextCursor).toBeNull();
  });

  it('converts JPY settlement in USD group using mocked getRate', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    mockGetRate.mockResolvedValue({
      from: 'JPY',
      to: 'USD',
      date: '2026-01-10',
      rateDate: '2026-01-10',
      rate: '0.0065',
      provider: 'frankfurter',
      stale: false,
    });

    const { settlement } = await createSettlement(
      bob._id,
      group._id,
      {
        fromUserId: String(bob._id),
        toUserId: String(owner._id),
        amount: '1000',
        currency: 'JPY',
        spentOn: '2026-01-10',
      },
      crypto.randomUUID(),
    );

    expect(mockGetRate).toHaveBeenCalledWith('JPY', 'USD', '2026-01-10');
    expect(settlement.amountBaseMinor).toBe(650);
  });
});
