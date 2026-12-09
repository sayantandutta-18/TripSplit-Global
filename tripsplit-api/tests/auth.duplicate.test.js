import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { registerUser } from '../src/modules/auth/service.js';

describe('Concurrent registration duplicate key race', () => {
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

  it('handles concurrent registerUser calls for the same email with one success and one EMAIL_TAKEN', async () => {
    const payload = {
      name: 'Race User',
      email: 'race@example.com',
      password: 'Password1',
    };

    const results = await Promise.allSettled([registerUser(payload), registerUser(payload)]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
    });
  });
});
