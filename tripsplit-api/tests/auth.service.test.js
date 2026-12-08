process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { connectDb, disconnectDb } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { hashPassword, verifyPassword } = await import('../src/modules/auth/password.js');
const { registerUser, authenticateUser } = await import('../src/modules/auth/service.js');

describe('Auth password helper and service', () => {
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

  it('hashPassword produces a hash starting with $2b$12$', async () => {
    const hash = await hashPassword('Secret123');
    expect(hash.startsWith('$2b$12$')).toBe(true);
  });

  it('verifyPassword returns true for right password and false for wrong one', async () => {
    const hash = await hashPassword('Secret123');
    expect(await verifyPassword('Secret123', hash)).toBe(true);
    expect(await verifyPassword('Wrong1234', hash)).toBe(false);
  });

  it('throws PASSWORD_TOO_LONG when password exceeds 72 bytes', async () => {
    const tooLong = 'a'.repeat(73);
    await expect(hashPassword(tooLong)).rejects.toMatchObject({
      code: 'PASSWORD_TOO_LONG',
    });
  });

  it('registerUser creates a user and returns an object without passwordHash', async () => {
    const user = await registerUser({
      name: 'Alice',
      email: 'Alice@Example.com',
      password: 'Password1',
    });

    expect(user._id).toBeDefined();
    expect(user.email).toBe('alice@example.com');
    expect(user.passwordHash).toBeUndefined();
  });

  it('registerUser rejects duplicate email regardless of case with EMAIL_TAKEN', async () => {
    await registerUser({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1',
    });

    await expect(
      registerUser({
        name: 'Alice Two',
        email: 'ALICE@EXAMPLE.COM',
        password: 'Password2',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
    });
  });

  it('registerUser rejects password without a number with VALIDATION_ERROR', async () => {
    await expect(
      registerUser({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'abcdefgh',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('authenticateUser throws INVALID_CREDENTIALS for wrong password and unknown email with the same message', async () => {
    await registerUser({
      name: 'Charlie',
      email: 'charlie@example.com',
      password: 'Password1',
    });

    let wrongPassErr;
    try {
      await authenticateUser({ email: 'charlie@example.com', password: 'WrongPassword1' });
    } catch (err) {
      wrongPassErr = err;
    }

    let unknownEmailErr;
    try {
      await authenticateUser({ email: 'nobody@example.com', password: 'Password1' });
    } catch (err) {
      unknownEmailErr = err;
    }

    expect(wrongPassErr).toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });
    expect(unknownEmailErr).toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });
    expect(wrongPassErr.message).toBe(unknownEmailErr.message);
  });

  it('stores a passwordHash in the database that is not equal to the plain password', async () => {
    const plain = 'Password1';
    const created = await registerUser({
      name: 'Dana',
      email: 'dana@example.com',
      password: plain,
    });

    const dbUser = await User.findById(created._id).select('+passwordHash');
    expect(dbUser.passwordHash).toBeDefined();
    expect(dbUser.passwordHash).not.toBe(plain);
    expect(dbUser.passwordHash.startsWith('$2b$12$')).toBe(true);
  });
});
