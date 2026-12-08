process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { Group } = await import('../src/models/Group.js');
const { Membership } = await import('../src/models/Membership.js');

describe('Group and Membership models', () => {
  let mongod;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await Group.init();
    await Membership.init();
  }, 60000);

  afterEach(async () => {
    await Membership.deleteMany({});
    await Group.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('creates a valid group and auto-generates a 10-character inviteCode', async () => {
    const group = await Group.create({
      name: '  Tokyo Trip  ',
      baseCurrency: 'JPY',
      createdBy: userId,
    });

    expect(group.name).toBe('Tokyo Trip');
    expect(group.baseCurrency).toBe('JPY');
    expect(group.inviteCode).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(group.isArchived).toBe(false);
    expect(group.deletedAt).toBeNull();
    expect(group.toJSON().__v).toBeUndefined();
  });

  it('generates unique inviteCodes across 50 groups', async () => {
    const docs = Array.from({ length: 50 }, (_, i) => ({
      name: `Trip ${i + 1}`,
      createdBy: userId,
    }));

    const groups = await Group.create(docs);
    const codes = new Set(groups.map((g) => g.inviteCode));
    expect(codes.size).toBe(50);
  });

  it('rejects invalid baseCurrency values like "usd" and "EURO"', async () => {
    await expect(
      Group.create({
        name: 'Bad Currency 1',
        baseCurrency: 'usd',
        createdBy: userId,
      }),
    ).rejects.toThrow();

    await expect(
      Group.create({
        name: 'Bad Currency 2',
        baseCurrency: 'EURO',
        createdBy: userId,
      }),
    ).rejects.toThrow();
  });

  it('rejects endDate before startDate', async () => {
    await expect(
      Group.create({
        name: 'Invalid Dates',
        startDate: new Date('2026-06-10'),
        endDate: new Date('2026-06-05'),
        createdBy: userId,
      }),
    ).rejects.toThrow();
  });

  it('accepts endDate equal to startDate', async () => {
    const day = new Date('2026-06-10');
    const group = await Group.create({
      name: 'One Day Trip',
      startDate: day,
      endDate: day,
      createdBy: userId,
    });

    expect(group.endDate.getTime()).toBe(group.startDate.getTime());
  });

  it('creates a Membership and rejects a duplicate (group, user)', async () => {
    const group = await Group.create({
      name: 'Paris',
      createdBy: userId,
    });

    const membership = await Membership.create({
      group: group._id,
      user: userId,
      role: 'owner',
      displayName: 'Alice',
    });

    expect(membership.role).toBe('owner');
    expect(membership.joinedAt).toBeInstanceOf(Date);

    await expect(
      Membership.create({
        group: group._id,
        user: userId,
        role: 'member',
        displayName: 'Alice Duplicate',
      }),
    ).rejects.toThrow();
  });

  it('rejects invalid role "admin"', async () => {
    const group = await Group.create({
      name: 'Berlin',
      createdBy: userId,
    });

    await expect(
      Membership.create({
        group: group._id,
        user: userId,
        role: 'admin',
        displayName: 'Bob',
      }),
    ).rejects.toThrow();
  });
});
