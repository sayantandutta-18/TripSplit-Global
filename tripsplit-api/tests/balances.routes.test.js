import { jest } from '@jest/globals';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Group } from '../src/models/Group.js';
import { Membership } from '../src/models/Membership.js';
import { Expense } from '../src/models/Expense.js';
import { ExpenseShare } from '../src/models/ExpenseShare.js';
import { Settlement } from '../src/models/Settlement.js';
import { registerUser } from '../src/modules/auth/service.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import app from '../src/app.js';

describe('Balances and suggested settlements routes', () => {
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
    ]);
  }, 60000);

  afterEach(async () => {
    jest.restoreAllMocks();
    await Promise.all([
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

  async function createUserWithToken(email, name) {
    const user = await registerUser({ name, email, password: 'Password1' });
    const token = signAccessToken(user);
    return { user, token };
  }

  async function setupGroup(memberSpecs) {
    const users = [];
    for (const spec of memberSpecs) {
      users.push(await createUserWithToken(spec.email, spec.name));
    }

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${users[0].token}`)
      .send({ name: 'Trip', baseCurrency: 'USD' });
    const group = groupRes.body.group;

    for (let i = 1; i < users.length; i += 1) {
      await request(app)
        .post('/api/groups/join')
        .set('Authorization', `Bearer ${users[i].token}`)
        .send({ inviteCode: group.inviteCode, displayName: users[i].user.name });
    }

    return { group, users };
  }

  async function insertExpense({ groupId, paidBy, amountBaseMinor, shares, isDeleted = false }) {
    const expense = await Expense.create({
      group: groupId,
      description: 'Test Expense',
      amountMinor: amountBaseMinor,
      currency: 'USD',
      exchangeRate: '1',
      rateDate: new Date('2026-01-15T00:00:00.000Z'),
      rateProvider: 'identity',
      amountBaseMinor,
      paidBy,
      splitType: 'equal',
      spentOn: new Date('2026-01-15'),
      isDeleted,
      createdBy: paidBy,
    });

    await ExpenseShare.insertMany(
      shares.map((s) => ({
        expense: expense._id,
        group: groupId,
        user: s.userId,
        shareBaseMinor: s.shareBaseMinor,
      })),
    );

    return expense;
  }

  it('returns empty balances, empty suggestedTransfers, and totalSpentBaseMinor 0 when group has no expenses', async () => {
    const { group, users } = await setupGroup([
      { email: 'a0@example.com', name: 'Alice' },
      { email: 'b0@example.com', name: 'Bob' },
    ]);

    const res = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${users[0].token}`);

    expect(res.status).toBe(200);
    expect(res.body.currency).toBe('USD');
    expect(res.body.balances).toEqual([]);
    expect(res.body.suggestedTransfers).toEqual([]);
    expect(res.body.totalSpentBaseMinor).toBe(0);
  });

  it('computes two-person balances and transfer, includes displayName in one Membership.find query, and leaks no secrets', async () => {
    const { group, users } = await setupGroup([
      { email: 'alice2@example.com', name: 'Alice' },
      { email: 'bob2@example.com', name: 'Bob' },
    ]);
    const [alice, bob] = users;

    await insertExpense({
      groupId: group._id,
      paidBy: alice.user._id,
      amountBaseMinor: 10000,
      shares: [
        { userId: alice.user._id, shareBaseMinor: 5000 },
        { userId: bob.user._id, shareBaseMinor: 5000 },
      ],
    });

    const findSpy = jest.spyOn(Membership, 'find');

    const res = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${alice.token}`);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledTimes(1);

    const aliceBal = res.body.balances.find((b) => b.userId === String(alice.user._id));
    const bobBal = res.body.balances.find((b) => b.userId === String(bob.user._id));
    expect(aliceBal).toMatchObject({ netBaseMinor: 5000, amountBase: '50.00', displayName: 'Alice' });
    expect(bobBal).toMatchObject({ netBaseMinor: -5000, amountBase: '-50.00', displayName: 'Bob' });

    const sum = res.body.balances.reduce((acc, b) => acc + b.netBaseMinor, 0);
    expect(sum).toBe(0);

    expect(res.body.suggestedTransfers).toEqual([
      {
        fromUser: String(bob.user._id),
        toUser: String(alice.user._id),
        amountBaseMinor: 5000,
        amountBase: '50.00',
      },
    ]);

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain(group.inviteCode);
    expect(serialized).not.toContain('alice2@example.com');
    expect(serialized).not.toContain('bob2@example.com');
    expect(serialized).not.toContain('passwordHash');
  });

  it('computes three-way balances (A pays 300.00) with 2 transfers into A and zeroes all balances when applied', async () => {
    const { group, users } = await setupGroup([
      { email: 'a3@example.com', name: 'Alice' },
      { email: 'b3@example.com', name: 'Bob' },
      { email: 'c3@example.com', name: 'Carol' },
    ]);
    const [a, b, c] = users;

    await insertExpense({
      groupId: group._id,
      paidBy: a.user._id,
      amountBaseMinor: 30000,
      shares: [
        { userId: a.user._id, shareBaseMinor: 10000 },
        { userId: b.user._id, shareBaseMinor: 10000 },
        { userId: c.user._id, shareBaseMinor: 10000 },
      ],
    });

    const res = await request(app)
      .get(`/api/groups/${group._id}/settlements/suggested`)
      .set('Authorization', `Bearer ${b.token}`);

    expect(res.status).toBe(200);
    expect(res.body.suggestedTransfers).toHaveLength(2);
    for (const t of res.body.suggestedTransfers) {
      expect(t.toUser).toBe(String(a.user._id));
      expect(t.amountBaseMinor).toBe(10000);
    }

    const balRes = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${a.token}`);
    const map = new Map(balRes.body.balances.map((x) => [x.userId, x.netBaseMinor]));
    for (const t of balRes.body.suggestedTransfers) {
      map.set(t.fromUser, map.get(t.fromUser) + t.amountBaseMinor);
      map.set(t.toUser, map.get(t.toUser) - t.amountBaseMinor);
    }
    for (const val of map.values()) {
      expect(val).toBe(0);
    }
  });

  it('excludes deleted expenses (isDeleted true) from balances and totalSpentBaseMinor', async () => {
    const { group, users } = await setupGroup([
      { email: 'a4@example.com', name: 'Alice' },
      { email: 'b4@example.com', name: 'Bob' },
    ]);
    const [a, b] = users;

    await insertExpense({
      groupId: group._id,
      paidBy: a.user._id,
      amountBaseMinor: 5000,
      shares: [
        { userId: a.user._id, shareBaseMinor: 2500 },
        { userId: b.user._id, shareBaseMinor: 2500 },
      ],
      isDeleted: true,
    });

    const res = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${a.token}`);

    expect(res.status).toBe(200);
    expect(res.body.totalSpentBaseMinor).toBe(0);
    expect(res.body.balances).toEqual([]);
  });

  it('returns 404 NOT_FOUND for non-members and invalid groupId', async () => {
    const { group } = await setupGroup([{ email: 'a5@example.com', name: 'Alice' }]);
    const outsider = await createUserWithToken('out5@example.com', 'Outsider');

    const r1 = await request(app)
      .get(`/api/groups/${group._id}/balances`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(r1.status).toBe(404);
    expect(r1.body.error.code).toBe('NOT_FOUND');

    const r2 = await request(app)
      .get(`/api/groups/${group._id}/settlements/suggested`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(r2.status).toBe(404);
    expect(r2.body.error.code).toBe('NOT_FOUND');

    const r3 = await request(app)
      .get('/api/groups/not-an-object-id/balances')
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(r3.status).toBe(404);
    expect(r3.body.error.code).toBe('NOT_FOUND');
  });
});
