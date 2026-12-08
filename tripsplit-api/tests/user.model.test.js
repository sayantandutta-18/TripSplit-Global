process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');

describe('User model', () => {
  let mongod;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await User.init();
  }, 60000);

  afterEach(async () => {
    await User.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('creates a valid user with defaultCurrency USD', async () => {
    const user = await User.create({
      name: '  Alice Smith  ',
      email: 'Alice@Example.com',
      passwordHash: '$2b$12$hashedpasswordvaluehere',
    });

    expect(user._id).toBeDefined();
    expect(user.name).toBe('Alice Smith');
    expect(user.email).toBe('alice@example.com');
    expect(user.defaultCurrency).toBe('USD');
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects a missing email', async () => {
    await expect(
      User.create({
        name: 'Bob',
        passwordHash: '$2b$12$hashedpasswordvaluehere',
      }),
    ).rejects.toThrow();
  });

  it('rejects a duplicate email (case-insensitive)', async () => {
    await User.create({
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: '$2b$12$hashedpasswordvaluehere',
    });

    await expect(
      User.create({
        name: 'Alice Two',
        email: 'ALICE@EXAMPLE.COM',
        passwordHash: '$2b$12$anotherhashvaluehere',
      }),
    ).rejects.toThrow();
  });

  it('rejects invalid defaultCurrency values like "usd" or "US"', async () => {
    await expect(
      User.create({
        name: 'Charlie',
        email: 'charlie@example.com',
        passwordHash: '$2b$12$hashedpasswordvaluehere',
        defaultCurrency: 'usd',
      }),
    ).rejects.toThrow();

    await expect(
      User.create({
        name: 'Charlie',
        email: 'charlie2@example.com',
        passwordHash: '$2b$12$hashedpasswordvaluehere',
        defaultCurrency: 'US',
      }),
    ).rejects.toThrow();
  });

  it('does not return passwordHash by default in find()', async () => {
    await User.create({
      name: 'Dana',
      email: 'dana@example.com',
      passwordHash: '$2b$12$hashedpasswordvaluehere',
    });

    const found = await User.find({ email: 'dana@example.com' });
    expect(found).toHaveLength(1);
    expect(found[0].passwordHash).toBeUndefined();
  });

  it('removes passwordHash and __v in toJSON output', async () => {
    const created = await User.create({
      name: 'Evan',
      email: 'evan@example.com',
      passwordHash: '$2b$12$hashedpasswordvaluehere',
    });

    const jsonFromCreated = created.toJSON();
    expect(jsonFromCreated.passwordHash).toBeUndefined();
    expect(jsonFromCreated.__v).toBeUndefined();

    const withHash = await User.findById(created._id).select('+passwordHash');
    const jsonFromSelected = withHash.toJSON();
    expect(jsonFromSelected.passwordHash).toBeUndefined();
    expect(jsonFromSelected.__v).toBeUndefined();
  });
});
