import { jest } from '@jest/globals';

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
const { AuditLog } = await import('../src/models/AuditLog.js');
const { registerUser } = await import('../src/modules/auth/service.js');
const { signAccessToken } = await import('../src/modules/auth/tokens.js');
const { default: app } = await import('../src/app.js');

describe('Expenses update and soft delete', () => {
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
      AuditLog.init(),
    ]);
  }, 60000);

  afterEach(async () => {
    mockGetRate.mockReset();
    await Promise.all([
      AuditLog.deleteMany({}),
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

  async function createUserWithToken(email, name = 'User') {
    const user = await registerUser({ name, email, password: 'Password1' });
    const token = signAccessToken(user);
    return { user, token };
  }

  async function setupGroupAndExpense() {
    const owner = await createUserWithToken(`own.${Date.now()}.${Math.random()}@example.com`, 'Owner');
    const creator = await createUserWithToken(`cre.${Date.now()}.${Math.random()}@example.com`, 'Creator');
    const otherMember = await createUserWithToken(`oth.${Date.now()}.${Math.random()}@example.com`, 'Other');

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Trip', baseCurrency: 'USD' });
    const group = groupRes.body.group;

    for (const u of [creator, otherMember]) {
      await request(app)
        .post('/api/groups/join')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ inviteCode: group.inviteCode, displayName: u.user.name });
    }

    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const expRes = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({
        description: 'Original Dinner',
        category: 'Food',
        amount: '60.00',
        currency: 'USD',
        paidBy: creator.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: owner.user._id }, { userId: creator.user._id }],
      });

    return { owner, creator, otherMember, group, expense: expRes.body.expense };
  }

  it('creator updates description with matching version -> 200, version=1, AuditLog written', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    const res = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0, description: 'Updated Dinner' });

    expect(res.status).toBe(200);
    expect(res.body.expense.description).toBe('Updated Dinner');
    expect(res.body.expense.version).toBe(1);

    const log = await AuditLog.findOne({
      group: group._id,
      action: 'update',
      entityId: expense.id,
    }).lean();
    expect(log).not.toBeNull();
    expect(log.before).toEqual({ description: 'Original Dinner' });
    expect(log.after).toEqual({ description: 'Updated Dinner' });
  });

  it('group owner (not creator) can update and clear category with null', async () => {
    const { owner, group, expense } = await setupGroupAndExpense();

    const res = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ version: 0, category: null });

    expect(res.status).toBe(200);
    expect(res.body.expense.category).toBeUndefined();
    expect(res.body.expense.version).toBe(1);
  });

  it('non-creator non-owner member trying to update returns 403 FORBIDDEN', async () => {
    const { otherMember, group, expense } = await setupGroupAndExpense();

    const res = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${otherMember.token}`)
      .send({ version: 0, description: 'Hacked' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('stale version returns 409 VERSION_CONFLICT with currentVersion', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0, description: 'First Update' });

    const stale = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0, description: 'Stale Update' });

    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect(stale.body.error.details[0]).toEqual({ currentVersion: 1 });
  });

  it('rejects disallowed fields (amount, currency, paidBy, splitType, participants) and empty patch with 400 VALIDATION_ERROR', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    const badField = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0, amount: '99.00' });

    expect(badField.status).toBe(400);
    expect(badField.body.error.code).toBe('VALIDATION_ERROR');

    const emptyPatch = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0 });

    expect(emptyPatch.status).toBe(400);
    expect(emptyPatch.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('non-creator non-owner member trying to delete returns 403 FORBIDDEN', async () => {
    const { otherMember, group, expense } = await setupGroupAndExpense();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/expenses/${expense.id}?version=0`)
      .set('Authorization', `Bearer ${otherMember.token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('delete without version returns 400 VALIDATION_ERROR', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('delete with stale version returns 409 VERSION_CONFLICT with currentVersion', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0, description: 'Updated Before Delete' });

    const stale = await request(app)
      .delete(`/api/groups/${group._id}/expenses/${expense.id}?version=0`)
      .set('Authorization', `Bearer ${creator.token}`);

    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect(stale.body.error.details[0]).toEqual({ currentVersion: 1 });
  });

  it('soft-deletes expense (204), preserves ExpenseShare rows, writes AuditLog, and hides from GET/PATCH/DELETE', async () => {
    const { creator, group, expense } = await setupGroupAndExpense();

    const delRes = await request(app)
      .delete(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 0 });
    expect(delRes.status).toBe(204);

    const dbExpense = await Expense.findById(expense.id);
    expect(dbExpense.isDeleted).toBe(true);

    const shareCount = await ExpenseShare.countDocuments({ expense: expense.id });
    expect(shareCount).toBe(2);

    const log = await AuditLog.findOne({
      group: group._id,
      action: 'delete',
      entityId: expense.id,
    }).lean();
    expect(log).not.toBeNull();
    expect(log.after).toEqual({ isDeleted: true });

    const listRes = await request(app)
      .get(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${creator.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(0);

    const getRes = await request(app)
      .get(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`);
    expect(getRes.status).toBe(404);

    const patchRes = await request(app)
      .patch(`/api/groups/${group._id}/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ version: 1, description: 'After Delete' });
    expect(patchRes.status).toBe(404);

    const delAgain = await request(app)
      .delete(`/api/groups/${group._id}/expenses/${expense.id}?version=1`)
      .set('Authorization', `Bearer ${creator.token}`);
    expect(delAgain.status).toBe(404);
  });
});
