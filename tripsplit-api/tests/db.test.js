process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { connectDb, disconnectDb } = await import('../src/config/db.js');

describe('Database connection', () => {
  let mongod;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
  }, 60000);

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('connects to MongoDB and sets readyState to 1, then disconnects', async () => {
    await connectDb(mongod.getUri());
    expect(mongoose.connection.readyState).toBe(1);

    await disconnectDb();
    expect(mongoose.connection.readyState).toBe(0);
  });
});
