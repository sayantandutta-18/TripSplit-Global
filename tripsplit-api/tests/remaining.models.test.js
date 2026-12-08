process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { ExchangeRate } = await import('../src/models/ExchangeRate.js');
const { ExpenseShare } = await import('../src/models/ExpenseShare.js');
const { Expense } = await import('../src/models/Expense.js');
const { Settlement } = await import('../src/models/Settlement.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { RefreshToken } = await import('../src/models/RefreshToken.js');

describe('Remaining models', () => {
  let mongod;
  const groupId = new mongoose.Types.ObjectId();
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();
  const expenseId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await Promise.all([
      ExchangeRate.init(),
      ExpenseShare.init(),
      Expense.init(),
      Settlement.init(),
      AuditLog.init(),
      RefreshToken.init(),
    ]);
  }, 60000);

  afterEach(async () => {
    await Promise.all([
      ExchangeRate.deleteMany({}),
      ExpenseShare.deleteMany({}),
      Expense.deleteMany({}),
      Settlement.deleteMany({}),
      AuditLog.deleteMany({}),
      RefreshToken.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  describe('ExchangeRate', () => {
    it('rejects duplicate (base, quote, date)', async () => {
      const date = new Date('2026-01-15T00:00:00.000Z');
      await ExchangeRate.create({
        base: 'EUR',
        quote: 'USD',
        date,
        rate: '1.085',
        provider: 'frankfurter',
      });

      await expect(
        ExchangeRate.create({
          base: 'EUR',
          quote: 'USD',
          date,
          rate: '1.09',
          provider: 'frankfurter',
        }),
      ).rejects.toThrow();
    });

    it('rejects invalid rate formats "1.2.3" and "abc"', async () => {
      const date = new Date('2026-01-15T00:00:00.000Z');

      await expect(
        ExchangeRate.create({
          base: 'EUR',
          quote: 'USD',
          date,
          rate: '1.2.3',
          provider: 'frankfurter',
        }),
      ).rejects.toThrow();

      await expect(
        ExchangeRate.create({
          base: 'EUR',
          quote: 'GBP',
          date,
          rate: 'abc',
          provider: 'frankfurter',
        }),
      ).rejects.toThrow();
    });
  });

  describe('ExpenseShare', () => {
    it('rejects duplicate (expense, user)', async () => {
      await ExpenseShare.create({
        expense: expenseId,
        group: groupId,
        user: userA,
        shareBaseMinor: 1500,
      });

      await expect(
        ExpenseShare.create({
          expense: expenseId,
          group: groupId,
          user: userA,
          shareBaseMinor: 2000,
        }),
      ).rejects.toThrow();
    });
  });

  describe('Expense', () => {
    const baseExpense = {
      group: groupId,
      description: 'Dinner in Paris',
      amountMinor: 4500,
      currency: 'EUR',
      exchangeRate: '1.085',
      rateDate: new Date('2026-01-15T00:00:00.000Z'),
      rateProvider: 'frankfurter',
      amountBaseMinor: 4883,
      paidBy: userA,
      splitType: 'equal',
      spentOn: new Date('2026-01-15'),
      createdBy: userA,
    };

    it('rejects amountMinor 0', async () => {
      await expect(Expense.create({ ...baseExpense, amountMinor: 0 })).rejects.toThrow();
    });

    it('rejects non-integer amountMinor 12.5', async () => {
      await expect(Expense.create({ ...baseExpense, amountMinor: 12.5 })).rejects.toThrow();
    });

    it('rejects invalid splitType "weird"', async () => {
      await expect(Expense.create({ ...baseExpense, splitType: 'weird' })).rejects.toThrow();
    });
  });

  describe('Settlement', () => {
    it('rejects fromUser equal to toUser', async () => {
      await expect(
        Settlement.create({
          group: groupId,
          fromUser: userA,
          toUser: userA,
          amountBaseMinor: 1000,
          spentOn: new Date('2026-01-16'),
          createdBy: userA,
          idempotencyKey: 'key-1',
        }),
      ).rejects.toThrow();
    });

    it('rejects duplicate (group, idempotencyKey)', async () => {
      await Settlement.create({
        group: groupId,
        fromUser: userA,
        toUser: userB,
        amountBaseMinor: 1000,
        spentOn: new Date('2026-01-16'),
        createdBy: userA,
        idempotencyKey: 'key-dup',
      });

      await expect(
        Settlement.create({
          group: groupId,
          fromUser: userA,
          toUser: userB,
          amountBaseMinor: 1000,
          spentOn: new Date('2026-01-16'),
          createdBy: userA,
          idempotencyKey: 'key-dup',
        }),
      ).rejects.toThrow();
    });
  });

  describe('AuditLog', () => {
    it('rejects invalid action "hack" and invalid entityType "User"', async () => {
      await expect(
        AuditLog.create({
          group: groupId,
          actor: userA,
          action: 'hack',
          entityType: 'Expense',
          entityId: expenseId,
        }),
      ).rejects.toThrow();

      await expect(
        AuditLog.create({
          group: groupId,
          actor: userA,
          action: 'create',
          entityType: 'User',
          entityId: userA,
        }),
      ).rejects.toThrow();
    });
  });

  describe('RefreshToken', () => {
    it('rejects duplicate tokenHash', async () => {
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await RefreshToken.create({
        user: userA,
        tokenHash: 'hash-abc-123',
        expiresAt,
      });

      await expect(
        RefreshToken.create({
          user: userB,
          tokenHash: 'hash-abc-123',
          expiresAt,
        }),
      ).rejects.toThrow();
    });
  });
});
