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

describe('Expenses routes (create, list, get)', () => {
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

  async function setupGroupWithThreeMembers(baseCurrency = 'USD') {
    const u1 = await createUserWithToken(`u1.${Date.now()}.${Math.random()}@example.com`, 'U1');
    const u2 = await createUserWithToken(`u2.${Date.now()}.${Math.random()}@example.com`, 'U2');
    const u3 = await createUserWithToken(`u3.${Date.now()}.${Math.random()}@example.com`, 'U3');

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ name: 'Euro Trip', baseCurrency });
    const group = groupRes.body.group;

    for (const u of [u2, u3]) {
      await request(app)
        .post('/api/groups/join')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ inviteCode: group.inviteCode, displayName: u.user.name });
    }

    return { u1, u2, u3, group };
  }

  it('creates an equal-split EUR expense in a USD group with shares summing to amountBaseMinor', async () => {
    const { u1, u2, u3, group } = await setupGroupWithThreeMembers('USD');

    mockGetRate.mockResolvedValue({
      from: 'EUR',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1.0823',
      provider: 'frankfurter',
      stale: false,
    });

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Dinner in Paris',
        amount: '100.00',
        currency: 'EUR',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [
          { userId: u1.user._id },
          { userId: u2.user._id },
          { userId: u3.user._id },
        ],
      });

    expect(res.status).toBe(201);
    const { expense } = res.body;
    expect(expense.amountBaseMinor).toBe(10823);
    expect(expense.exchangeRate).toBe('1.0823');
    expect(expense.rateDate).toBe('2026-01-15');
    expect(expense.shares).toHaveLength(3);
    const shareSum = expense.shares.reduce((s, sh) => s + sh.shareBaseMinor, 0);
    expect(shareSum).toBe(expense.amountBaseMinor);
  });

  it('rejects exact split when values do not sum to amount with 400 VALIDATION_ERROR', async () => {
    const { u1, u2, group } = await setupGroupWithThreeMembers('USD');
    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Taxi',
        amount: '50.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'exact',
        participants: [
          { userId: u1.user._id, value: '20.00' },
          { userId: u2.user._id, value: '25.00' },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects percent split when percentages sum to 99.99 with 400 VALIDATION_ERROR', async () => {
    const { u1, u2, group } = await setupGroupWithThreeMembers('USD');
    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Hotel',
        amount: '100.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'percent',
        participants: [
          { userId: u1.user._id, value: '50.00' },
          { userId: u2.user._id, value: '49.99' },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects non-member participant with 400 VALIDATION_ERROR and userId in details only', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');
    const outsider = await createUserWithToken('out1@example.com', 'SecretName');

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Coffee',
        amount: '10.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: outsider.user._id }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body.error.details)).toContain(String(outsider.user._id));
    expect(JSON.stringify(res.body.error.details)).not.toContain('SecretName');
  });

  it('rejects non-member paidBy with 400 VALIDATION_ERROR', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');
    const outsider = await createUserWithToken('out2@example.com');

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Lunch',
        amount: '20.00',
        currency: 'USD',
        paidBy: outsider.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects amount "1.234" in USD with 400 VALIDATION_ERROR', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Bad decimals',
        amount: '1.234',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates a JPY expense "1200" in a USD group with exact minor units and converted base amount', async () => {
    const { u1, u2, group } = await setupGroupWithThreeMembers('USD');

    mockGetRate.mockResolvedValue({
      from: 'JPY',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '0.0065',
      provider: 'frankfurter',
      stale: false,
    });

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Ramen',
        amount: '1200',
        currency: 'JPY',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }, { userId: u2.user._id }],
      });

    expect(res.status).toBe(201);
    expect(res.body.expense.currency).toBe('JPY');
    expect(res.body.expense.amount).toBe('1200');
    expect(res.body.expense.amountBaseMinor).toBe(780);

    const dbExpense = await Expense.findById(res.body.expense.id);
    expect(dbExpense.amountMinor).toBe(1200);
  });

  it('allows creating an expense when getRate returns stale: true', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');

    mockGetRate.mockResolvedValue({
      from: 'EUR',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-10',
      rate: '1.08',
      provider: 'frankfurter',
      stale: true,
    });

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Museum',
        amount: '20.00',
        currency: 'EUR',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    expect(res.status).toBe(201);
    expect(res.body.expense.rateDate).toBe('2026-01-10');
  });

  it('non-member creating expense returns 404 NOT_FOUND', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');
    const outsider = await createUserWithToken('out3@example.com');

    const res = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({
        description: 'Sneaky',
        amount: '10.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('lists expenses sorted by spentOn desc without shares and supports cursor pagination & currency filter', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');

    mockGetRate.mockImplementation(async (from) => ({
      from,
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: from === 'USD' ? '1' : '1.1',
      provider: 'frankfurter',
      stale: false,
    }));

    await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Older USD',
        amount: '10.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-10',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Newer EUR',
        amount: '10.00',
        currency: 'EUR',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    const page1 = await request(app)
      .get(`/api/groups/${group._id}/expenses?limit=1`)
      .set('Authorization', `Bearer ${u1.token}`);

    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.items[0].description).toBe('Newer EUR');
    expect(page1.body.items[0].shares).toBeUndefined();
    expect(typeof page1.body.nextCursor).toBe('string');

    const page2 = await request(app)
      .get(`/api/groups/${group._id}/expenses?limit=1&cursor=${page1.body.nextCursor}`)
      .set('Authorization', `Bearer ${u1.token}`);

    expect(page2.status).toBe(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].description).toBe('Older USD');
    expect(page2.body.nextCursor).toBeNull();

    const filtered = await request(app)
      .get(`/api/groups/${group._id}/expenses?currency=EUR`)
      .set('Authorization', `Bearer ${u1.token}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].currency).toBe('EUR');
  });

  it('gets a single expense with shares, and returns 404 for another group or invalid id', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');
    const otherGroupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ name: 'Other Trip', baseCurrency: 'USD' });
    const otherGroup = otherGroupRes.body.group;

    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const created = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Flight',
        amount: '200.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    const ok = await request(app)
      .get(`/api/groups/${group._id}/expenses/${created.body.expense.id}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.expense.shares).toHaveLength(1);

    const wrongGroup = await request(app)
      .get(`/api/groups/${otherGroup._id}/expenses/${created.body.expense.id}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(wrongGroup.status).toBe(404);

    const invalidId = await request(app)
      .get(`/api/groups/${group._id}/expenses/not-an-id`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(invalidId.status).toBe(404);
  });

  it('writes AuditLog action "create" without shares or passwordHash', async () => {
    const { u1, group } = await setupGroupWithThreeMembers('USD');

    mockGetRate.mockResolvedValue({
      from: 'USD',
      to: 'USD',
      date: '2026-01-15',
      rateDate: '2026-01-15',
      rate: '1',
      provider: 'identity',
      stale: false,
    });

    const created = await request(app)
      .post(`/api/groups/${group._id}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        description: 'Audit Check',
        amount: '30.00',
        currency: 'USD',
        paidBy: u1.user._id,
        spentOn: '2026-01-15',
        splitType: 'equal',
        participants: [{ userId: u1.user._id }],
      });

    const log = await AuditLog.findOne({
      group: group._id,
      action: 'create',
      entityType: 'Expense',
      entityId: created.body.expense.id,
    }).lean();

    expect(log).not.toBeNull();
    expect(log.after.shares).toBeUndefined();
    expect(log.after.passwordHash).toBeUndefined();
  });
});
