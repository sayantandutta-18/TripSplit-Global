import { jest } from '@jest/globals';
import crypto from 'node:crypto';

const mockGetRate = jest.fn();
jest.unstable_mockModule('../src/modules/currency/service.js', () => ({
  getRate: mockGetRate,
  getSupportedCurrencies: jest.fn(),
}));

const { default: request } = await import('supertest');
const { MongoMemoryReplSet } = await import('mongodb-memory-server');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Group } = await import('../src/models/Group.js');
const { Membership } = await import('../src/models/Membership.js');
const { Expense } = await import('../src/models/Expense.js');
const { ExpenseShare } = await import('../src/models/ExpenseShare.js');
const { Settlement } = await import('../src/models/Settlement.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { registerUser } = await import('../src/modules/auth/service.js');
const { signAccessToken } = await import('../src/modules/auth/tokens.js');
const { default: app } = await import('../src/app.js');

describe('Settlements routes and balance integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDb(replSet.getUri());
    await Promise.all([
      User.init(),
      Group.init(),
      Membership.init(),
      Expense.init(),
      ExpenseShare.init(),
      Settlement.init(),
      AuditLog.init(),
    ]);
  }, 60000);

  afterEach(async () => {
    mockGetRate.mockReset();
    await Promise.all([
      AuditLog.deleteMany({}),
      Settlement.deleteMany({}),
      ExpenseShare.deleteMany({}),
      Expense.deleteMany({}),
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

  async function createUserWithToken(name, email) {
    const user = await registerUser({ name, email, password: 'Password1' });
    const token = signAccessToken(user);
    return { user, token };
  }

  async function setupGroup(baseCurrency = 'USD') {
    const owner = await createUserWithToken('Alice', `alice.${crypto.randomUUID()}@example.com`);
    const bob = await createUserWithToken('Bob', `bob.${crypto.randomUUID()}@example.com`);
    const carol = await createUserWithToken('Carol', `carol.${crypto.randomUUID()}@example.com`);

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Trip Group', baseCurrency });

    const group = groupRes.body.group;

    await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Bob' });

    await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${carol.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Carol' });

    return { group, owner, bob, carol };
  }

  it('POST without Idempotency-Key returns 400 VALIDATION_ERROR', async () => {
    const { group, owner, bob } = await setupGroup();

    const res = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '25.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST with valid key returns 201, replayed false, and omits idempotencyKey and createdBy', async () => {
    const { group, owner, bob } = await setupGroup();
    const key = crypto.randomUUID();

    const res = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', key)
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '25.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });

    expect(res.status).toBe(201);
    expect(res.body.replayed).toBe(false);
    expect(res.body.settlement.amountBaseMinor).toBe(2500);
    expect(res.body.settlement.idempotencyKey).toBeUndefined();
    expect(res.body.settlement.createdBy).toBeUndefined();
  });

  it('POST same key twice returns 200 with replayed true and Idempotent-Replayed: true on second call', async () => {
    const { group, owner, bob } = await setupGroup();
    const key = crypto.randomUUID();
    const body = {
      fromUserId: String(bob.user._id),
      toUserId: String(owner.user._id),
      amount: '30.00',
      currency: 'USD',
      spentOn: '2026-01-10',
    };

    const first = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(second.status).toBe(200);
    expect(second.body.replayed).toBe(true);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.settlement.id).toBe(first.body.settlement.id);
  });

  it('POST same key with different amount returns 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const { group, owner, bob } = await setupGroup();
    const key = crypto.randomUUID();

    await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', key)
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '30.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });

    const conflict = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', key)
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '35.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('POST by non-owner non-fromUser returns 403 FORBIDDEN', async () => {
    const { group, owner, bob, carol } = await setupGroup();

    const res = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${carol.token}`)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '10.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('GET list excludes voided settlements; DELETE by owner returns 204 and keeps DB row voided=true', async () => {
    const { group, owner, bob } = await setupGroup();

    const createRes = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '20.00',
        currency: 'USD',
        spentOn: '2026-01-10',
      });
    const settlementId = createRes.body.settlement.id;

    const listBefore = await request(app)
      .get(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(listBefore.status).toBe(200);
    expect(listBefore.body.items).toHaveLength(1);

    const delNonOwner = await request(app)
      .delete(`/api/groups/${group._id}/settlements/${settlementId}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(delNonOwner.status).toBe(403);
    expect(delNonOwner.body.error.code).toBe('FORBIDDEN');

    const delOwner = await request(app)
      .delete(`/api/groups/${group._id}/settlements/${settlementId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delOwner.status).toBe(204);

    const listAfter = await request(app)
      .get(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(listAfter.status).toBe(200);
    expect(listAfter.body.items).toHaveLength(0);

    const row = await Settlement.findById(settlementId).lean();
    expect(row).toBeTruthy();
    expect(row.voided).toBe(true);

    const delAgain = await request(app)
      .delete(`/api/groups/${group._id}/settlements/${settlementId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delAgain.status).toBe(404);
    expect(delAgain.body.error.code).toBe('NOT_FOUND');
  });

  it('INTEGRATION: expense 10000 equal split -> settlement 5000 zeroes balances -> voided settlement restores balance', async () => {
    const { group, owner, bob } = await setupGroup('USD');
    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-10',
      rateDate: '2026-01-10',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const expRes = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        description: 'Hotel',
        amount: '100.00',
        currency: 'USD',
        paidBy: String(owner.user._id),
        spentOn: '2026-01-10',
        splitType: 'equal',
        participants: [
          { userId: String(owner.user._id) },
          { userId: String(bob.user._id) },
        ],
      });
    expect(expRes.status).toBe(201);

    const bal1 = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(bal1.status).toBe(200);
    expect(bal1.body.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: String(owner.user._id), netBaseMinor: 5000 }),
        expect.objectContaining({ userId: String(bob.user._id), netBaseMinor: -5000 }),
      ]),
    );
    expect(bal1.body.suggestedTransfers).toEqual([
      expect.objectContaining({
        fromUser: String(bob.user._id),
        toUser: String(owner.user._id),
        amountBaseMinor: 5000,
      }),
    ]);

    const settleRes = await request(app)
      .post(`/api/groups/${group._id}/settlements`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({
        fromUserId: String(bob.user._id),
        toUserId: String(owner.user._id),
        amount: '50.00',
        currency: 'USD',
        spentOn: '2026-01-11',
      });
    expect(settleRes.status).toBe(201);

    const bal2 = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(bal2.status).toBe(200);
    for (const b of bal2.body.balances) {
      expect(b.netBaseMinor).toBe(0);
    }
    expect(bal2.body.suggestedTransfers).toEqual([]);

    const serializedBal2 = JSON.stringify(bal2.body);
    expect(serializedBal2).not.toContain(group.inviteCode);
    expect(serializedBal2).not.toContain('@example.com');
    expect(serializedBal2).not.toContain('passwordHash');

    const voidRes = await request(app)
      .delete(`/api/groups/${group._id}/settlements/${settleRes.body.settlement.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(voidRes.status).toBe(204);

    const bal3 = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(bal3.status).toBe(200);
    expect(bal3.body.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: String(owner.user._id), netBaseMinor: 5000 }),
        expect.objectContaining({ userId: String(bob.user._id), netBaseMinor: -5000 }),
      ]),
    );
  });
});
